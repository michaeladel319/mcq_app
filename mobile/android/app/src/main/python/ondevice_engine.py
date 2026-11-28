"""Self-contained on-device Python engine for Chaquopy (OpenCV + NumPy + SQLite + openpyxl).

Runs completely offline inside the Android APK. Mirrors the FastAPI backend's
exact sheet geometry, CV/OMR pipeline, grading rules, SQLite Exam Sessions schema,
and openpyxl Excel workbook generation without requiring FastAPI or Pydantic.
"""

import json
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

import cv2
import numpy as np
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

# --- Sheet Layout Constants (identical to backend/app/utils/sheet_layout.py) ---
PAGE_WIDTH_MM = 210.0
PAGE_HEIGHT_MM = 297.0
FIDUCIAL_MARGIN_MM = 15.0
FRAME_WIDTH_MM = PAGE_WIDTH_MM - 2 * FIDUCIAL_MARGIN_MM
FRAME_HEIGHT_MM = PAGE_HEIGHT_MM - 2 * FIDUCIAL_MARGIN_MM

PX_PER_MM = 10
WARPED_WIDTH_PX = int(FRAME_WIDTH_MM * PX_PER_MM)    # 1800
WARPED_HEIGHT_PX = int(FRAME_HEIGHT_MM * PX_PER_MM)  # 2670

OPTIONS = ("A", "B", "C", "D")
DIGITS = tuple(str(d) for d in range(10))
STUDENT_ID_LENGTH = 6
ROWS_PER_COLUMN = 20
MAX_QUESTIONS = 40

BUBBLE_RADIUS_MM = 2.5
BUBBLE_RADIUS_PX = int(round(BUBBLE_RADIUS_MM * PX_PER_MM))  # 25
INNER_MASK_SCALE = 0.76

ID_BUBBLE_RADIUS_MM = 2.2
ID_BUBBLE_RADIUS_PX = int(round(ID_BUBBLE_RADIUS_MM * PX_PER_MM))  # 22
ID_COL_X_MM = (122.0, 130.5, 139.0, 147.5, 156.0, 164.5)
ID_ROW_START_Y_MM = 33.5
ID_ROW_PITCH_MM = 6.2

ROW_START_Y_MM = 112.0
ROW_PITCH_MM = 7.3
COL1_BUBBLE_X_MM = (30.0, 43.0, 56.0, 69.0)
COL2_BUBBLE_X_MM = (112.0, 125.0, 138.0, 151.0)

EXAM_MODEL_BUBBLE_Y_MM = 52.5
EXAM_MODEL_BUBBLE_X_MM = (20.0, 31.0, 42.0, 53.0)

# Student Name OCR ROI inside STUDENT_NAME_BOX(12, 22, 94, 14) inset 2.5mm -> (145, 245, 890, 90)
STUDENT_NAME_ROI_PX = (145, 245, 890, 90)

# Tunable thresholds (identical to backend/app/config.py)
MIN_SHORT_SIDE_PX = 600
MIN_LONG_SIDE_PX = 800
MAX_PROCESSING_SIDE_PX = 2400
MIN_LAPLACIAN_SHARPNESS = 45.0
MIN_NAME_OCR_CONFIDENCE = 50.0
OMR_EMPTY_MAX_RATIO = 0.18
OMR_FILLED_MIN_RATIO = 0.38
OMR_DOMINANCE_DELTA = 0.14
OMR_ROW_DARKNESS_GUARD = 195


class PipelineError(Exception):
    def __init__(self, status: int, code: str, message: str, details: Optional[Dict[str, Any]] = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# --- Geometry Helpers ---

def _get_exam_model_centers_px() -> Dict[str, Tuple[int, int]]:
    return {
        opt: (int(round(cx * PX_PER_MM)), int(round(EXAM_MODEL_BUBBLE_Y_MM * PX_PER_MM)))
        for opt, cx in zip(OPTIONS, EXAM_MODEL_BUBBLE_X_MM)
    }


def _get_student_id_column_centers_px(col_idx: int) -> Dict[str, Tuple[int, int]]:
    cx_px = int(round(ID_COL_X_MM[col_idx] * PX_PER_MM))
    return {
        digit: (cx_px, int(round((ID_ROW_START_Y_MM + idx * ID_ROW_PITCH_MM) * PX_PER_MM)))
        for idx, digit in enumerate(DIGITS)
    }


def _get_question_centers_px(question_number: int) -> Dict[str, Tuple[int, int]]:
    if question_number <= ROWS_PER_COLUMN:
        row_idx = question_number - 1
        bubble_xs = COL1_BUBBLE_X_MM
    else:
        row_idx = question_number - ROWS_PER_COLUMN - 1
        bubble_xs = COL2_BUBBLE_X_MM
    cy_px = int(round((ROW_START_Y_MM + row_idx * ROW_PITCH_MM) * PX_PER_MM))
    return {opt: (int(round(cx * PX_PER_MM)), cy_px) for opt, cx in zip(OPTIONS, bubble_xs)}


# --- Image Preprocessing & Perspective Warp ---

def _decode_image(image_path: str) -> np.ndarray:
    bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise PipelineError(400, "CORRUPT_IMAGE", "Selected image could not be decoded.")
    h, w = bgr.shape[:2]
    if min(h, w) < MIN_SHORT_SIDE_PX or max(h, w) < MIN_LONG_SIDE_PX:
        raise PipelineError(
            422,
            "IMAGE_RESOLUTION_TOO_LOW",
            f"Image resolution ({w}x{h}) is too low. Capture a clearer photo.",
        )
    longest = max(h, w)
    if longest > MAX_PROCESSING_SIDE_PX:
        scale = MAX_PROCESSING_SIDE_PX / float(longest)
        bgr = cv2.resize(bgr, (int(round(w * scale)), int(round(h * scale))), interpolation=cv2.INTER_AREA)
    return bgr


def _contour_centroid(contour: np.ndarray) -> Optional[Tuple[float, float]]:
    m = cv2.moments(contour)
    if m["m00"] <= 1e-6:
        return None
    return (m["m10"] / m["m00"], m["m01"] / m["m00"])


def _find_bullseye_candidates(gray: np.ndarray) -> List[Tuple[float, float, float]]:
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    candidates: List[Tuple[float, float, float]] = []

    for block_size, c_val in ((31, 10), (51, 12)):
        binary = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, block_size, c_val
        )
        contours, hierarchy = cv2.findContours(binary, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
        if hierarchy is None or len(contours) == 0:
            continue

        hier = hierarchy[0]
        for idx, c0 in enumerate(contours):
            first_child = hier[idx][2]
            if first_child == -1:
                continue
            area0 = cv2.contourArea(c0)
            if area0 < 150.0:
                continue
            _, _, w0, h0 = cv2.boundingRect(c0)
            if w0 < 12 or h0 < 12:
                continue
            aspect0 = w0 / float(h0)
            if not (0.65 <= aspect0 <= 1.54):
                continue
            rect_fill0 = area0 / float(w0 * h0)
            if rect_fill0 < 0.55:
                continue

            c1_idx = first_child
            while c1_idx != -1:
                c1 = contours[c1_idx]
                area1 = cv2.contourArea(c1)
                ratio10 = area1 / area0 if area0 > 0 else 0.0
                if 0.15 <= ratio10 <= 0.65:
                    c2_idx = hier[c1_idx][2]
                    best_c2 = None
                    best_area2 = 0.0
                    while c2_idx != -1:
                        a2 = cv2.contourArea(contours[c2_idx])
                        if a2 > best_area2:
                            best_area2 = a2
                            best_c2 = contours[c2_idx]
                        c2_idx = hier[c2_idx][0]
                    if best_c2 is not None and area1 > 0:
                        ratio21 = best_area2 / area1
                        if 0.08 <= ratio21 <= 0.55:
                            _, _, w2, h2 = cv2.boundingRect(best_c2)
                            aspect2 = w2 / float(max(h2, 1))
                            if 0.60 <= aspect2 <= 1.65:
                                c0_c = _contour_centroid(c0)
                                c2_c = _contour_centroid(best_c2)
                                if c0_c and c2_c:
                                    dist = np.hypot(c0_c[0] - c2_c[0], c0_c[1] - c2_c[1])
                                    if dist <= 0.30 * max(w0, h0):
                                        score = (
                                            rect_fill0
                                            + (1.0 - abs(1.0 - aspect0))
                                            + (1.0 - abs(ratio10 - 0.36))
                                            + (1.0 - abs(ratio21 - 0.22))
                                        )
                                        candidates.append((c2_c[0], c2_c[1], float(score)))
                c1_idx = hier[c1_idx][0]
        if len(candidates) >= 4:
            break

    candidates.sort(key=lambda item: item[2], reverse=True)
    deduped: List[Tuple[float, float, float]] = []
    for cx, cy, score in candidates:
        if all(np.hypot(cx - dx, cy - dy) > 20.0 for dx, dy, _ in deduped):
            deduped.append((cx, cy, score))
    return deduped


def _order_quad_points(pts: np.ndarray) -> np.ndarray:
    rect = np.zeros((4, 2), dtype=np.float32)
    s = pts.sum(axis=1)
    diff = np.diff(pts, axis=1).reshape(-1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


def _select_four_corners(candidates: List[Tuple[float, float, float]], img_w: int, img_h: int) -> Optional[np.ndarray]:
    if len(candidates) < 4:
        return None
    half_w, half_h = img_w / 2.0, img_h / 2.0
    quads: Dict[str, List[Tuple[float, float, float]]] = {"TL": [], "TR": [], "BL": [], "BR": []}
    for cx, cy, score in candidates:
        if cx < half_w and cy < half_h:
            quads["TL"].append((cx, cy, score))
        elif cx >= half_w and cy < half_h:
            quads["TR"].append((cx, cy, score))
        elif cx < half_w and cy >= half_h:
            quads["BL"].append((cx, cy, score))
        else:
            quads["BR"].append((cx, cy, score))

    if all(len(v) > 0 for v in quads.values()):
        pts = np.array(
            [
                max(quads["TL"], key=lambda p: p[2])[:2],
                max(quads["TR"], key=lambda p: p[2])[:2],
                max(quads["BR"], key=lambda p: p[2])[:2],
                max(quads["BL"], key=lambda p: p[2])[:2],
            ],
            dtype=np.float32,
        )
    else:
        pts = _order_quad_points(np.array([(cx, cy) for cx, cy, _ in candidates[:8]], dtype=np.float32))

    ordered = _order_quad_points(pts)
    if cv2.contourArea(ordered.reshape(-1, 1, 2)) < 0.10 * (img_w * img_h):
        return None
    if not cv2.isContourConvex(ordered.astype(np.int32)):
        return None
    return ordered


def _warp_sheet(bgr: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    candidates = _find_bullseye_candidates(gray)
    src = _select_four_corners(candidates, w, h)
    if src is None:
        raise PipelineError(
            422,
            "MISSING_CORNER_MARKERS",
            "Could not detect all 4 corner markers. Ensure all 4 corner squares are clearly visible.",
            {"detected_markers": len(candidates)},
        )

    dst = np.array(
        [[0.0, 0.0], [WARPED_WIDTH_PX - 1.0, 0.0], [WARPED_WIDTH_PX - 1.0, WARPED_HEIGHT_PX - 1.0], [0.0, WARPED_HEIGHT_PX - 1.0]],
        dtype=np.float32,
    )
    mat = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(bgr, mat, (WARPED_WIDTH_PX, WARPED_HEIGHT_PX), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    warped_gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    sharpness = float(cv2.Laplacian(warped_gray[200:2500, 100:1700], cv2.CV_64F).var())
    if sharpness < MIN_LAPLACIAN_SHARPNESS:
        raise PipelineError(
            422,
            "BLURRY_IMAGE",
            "The captured image is too blurry. Please hold the camera steady and retake.",
            {"sharpness": round(sharpness, 2)},
        )
    return warped


# --- OMR Pipeline ---

def _normalize_illumination(gray: np.ndarray) -> np.ndarray:
    h, w = gray.shape[:2]
    small = cv2.resize(gray, (max(1, w // 4), max(1, h // 4)), interpolation=cv2.INTER_AREA)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))
    bg_small = cv2.morphologyEx(small, cv2.MORPH_CLOSE, kernel)
    bg_small = cv2.GaussianBlur(bg_small, (15, 15), 0)
    bg = np.maximum(cv2.resize(bg_small, (w, h), interpolation=cv2.INTER_LINEAR), 1)
    return cv2.divide(gray, bg, scale=255)


def _build_circle_mask(radius: int) -> np.ndarray:
    mask = np.zeros((2 * radius + 1, 2 * radius + 1), dtype=np.uint8)
    cv2.circle(mask, (radius, radius), radius, 255, thickness=-1)
    return mask


def _classify_bubble_group(fill_ratios: Dict[str, float]) -> Dict[str, Any]:
    filled_opts = [opt for opt, r in fill_ratios.items() if r >= OMR_FILLED_MIN_RATIO]
    ambiguous_opts = [opt for opt, r in fill_ratios.items() if OMR_EMPTY_MAX_RATIO <= r < OMR_FILLED_MIN_RATIO]
    detected = None
    requires_review = False

    if not filled_opts and not ambiguous_opts:
        status = "unanswered"
    elif len(filled_opts) >= 2:
        status = "multiple_answers"
        requires_review = True
    elif not filled_opts and ambiguous_opts:
        status = "uncertain"
        requires_review = True
    else:
        ranked = sorted(fill_ratios.items(), key=lambda kv: kv[1], reverse=True)
        top_opt, top_val = ranked[0]
        if (top_val - ranked[1][1]) < OMR_DOMINANCE_DELTA:
            status = "uncertain"
            requires_review = True
        else:
            status = "valid"
            detected = top_opt

    return {
        "detected_answer": detected,
        "status": status,
        "requires_review": requires_review,
        "fill_ratios": {opt: round(val, 4) for opt, val in fill_ratios.items()},
    }


def _measure_bubble_group(
    norm: np.ndarray,
    centers: Dict[str, Tuple[int, int]],
    bubble_r: int,
    inner_r: int,
    mask: np.ndarray,
    mask_area: float,
    labels_order: Tuple[str, ...],
    pad_x: int,
    pad_y: int,
) -> Dict[str, Any]:
    h, w = norm.shape[:2]
    xs = [pt[0] for pt in centers.values()]
    ys = [pt[1] for pt in centers.values()]
    y1, y2 = max(0, min(ys) - pad_y), min(h, max(ys) + pad_y)
    x1, x2 = max(0, min(xs) - pad_x), min(w, max(xs) + pad_x)

    strip = norm[y1:y2, x1:x2]
    otsu_t, _ = cv2.threshold(strip, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    eff_t = min(max(float(otsu_t), 180.0), float(OMR_ROW_DARKNESS_GUARD))
    strip_bin = (strip < eff_t).astype(np.uint8) * 255

    ratios: Dict[str, float] = {}
    for label in labels_order:
        cx, cy = centers[label]
        lx, ly = cx - x1, cy - y1
        patch = strip_bin[ly - inner_r : ly + inner_r + 1, lx - inner_r : lx + inner_r + 1]
        if patch.shape != mask.shape:
            ratios[label] = 0.0
        else:
            ratios[label] = cv2.countNonZero(cv2.bitwise_and(patch, patch, mask=mask)) / mask_area
    return _classify_bubble_group(ratios)


def _preprocess_student_name_roi(warped_bgr: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    x, y, w, h = STUDENT_NAME_ROI_PX
    roi_bgr = warped_bgr[y : y + h, x : x + w]
    gray = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2GRAY)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
    bg = np.maximum(cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel), 1)
    norm = cv2.divide(gray, bg, scale=255)
    upscaled = cv2.resize(norm, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
    denoised = cv2.GaussianBlur(upscaled, (3, 3), 0)
    otsu_t, binary = cv2.threshold(denoised, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    if otsu_t > 215 or np.mean(binary) < 127:
        _, binary = cv2.threshold(denoised, 185, 255, cv2.THRESH_BINARY)

    inv = (binary == 0).astype(np.uint8)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(inv, connectivity=8)
    cleaned_inv = np.zeros_like(inv)
    for lid in range(1, num_labels):
        if stats[lid, cv2.CC_STAT_AREA] >= 20:
            cleaned_inv[labels == lid] = 255
    binary = 255 - cleaned_inv

    ys, xs = np.where(binary == 0)
    if len(xs) > 0 and len(ys) > 0:
        x1, x2 = max(0, int(xs.min()) - 12), min(binary.shape[1], int(xs.max()) + 13)
        y1, y2 = max(0, int(ys.min()) - 12), min(binary.shape[0], int(ys.max()) + 13)
        binary = binary[y1:y2, x1:x2]
        cur_h = binary.shape[0]
        if 10 < cur_h < 70:
            scale = 90.0 / cur_h
            binary = cv2.resize(binary, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)

    raw_padded = cv2.copyMakeBorder(binary, 28, 28, 28, 28, cv2.BORDER_CONSTANT, value=255)
    thick_padded = cv2.erode(raw_padded, np.ones((2, 2), dtype=np.uint8), iterations=1)
    return thick_padded, raw_padded


# --- Grading Helpers ---

def _evaluate_questions(omr_results: List[Dict[str, Any]], answer_key: Dict[str, Any]) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    total_q = int(answer_key["question_count"])
    answers_map = answer_key["answers"]
    by_q = {int(item["question"]): item for item in omr_results}

    correct_count = 0
    wrong_count = 0
    unanswered_count = 0
    review_count = 0
    rows: List[Dict[str, Any]] = []

    for q_num in range(1, total_q + 1):
        item = by_q.get(q_num, {})
        detected = item.get("detected_answer")
        raw_status = str(item.get("status") or ("valid" if detected else "unanswered"))
        fill_ratios = item.get("fill_ratios") or {"A": 0.0, "B": 0.0, "C": 0.0, "D": 0.0}
        correct = answers_map[str(q_num)]

        if raw_status == "valid" and detected in OPTIONS:
            is_correct = detected == correct
            requires_review = False
            if is_correct:
                correct_count += 1
            else:
                wrong_count += 1
        elif raw_status == "unanswered" or (raw_status == "valid" and not detected):
            raw_status = "unanswered"
            detected = None
            is_correct = False
            requires_review = False
            unanswered_count += 1
        else:
            is_correct = False
            requires_review = True
            review_count += 1

        rows.append(
            {
                "question": q_num,
                "detected_answer": detected,
                "correct_answer": correct,
                "status": raw_status,
                "is_correct": is_correct,
                "requires_review": requires_review,
                "fill_ratios": fill_ratios,
            }
        )

    pct = round((correct_count / total_q) * 100.0, 2) if total_q > 0 else 0.0
    summary = {
        "total_questions": total_q,
        "correct_count": correct_count,
        "wrong_count": wrong_count,
        "unanswered_count": unanswered_count,
        "review_count": review_count,
        "final_score": correct_count,
        "percentage": pct,
    }
    return summary, rows


# --- SQLite Exam Sessions Persistence ---

@contextmanager
def _get_conn(db_path: str) -> Iterator[sqlite3.Connection]:
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _init_db(db_path: str) -> None:
    with _get_conn(db_path) as conn:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));"
        )
        row = conn.execute("SELECT MAX(version) AS v FROM schema_migrations;").fetchone()
        cur_v = int(row["v"]) if row and row["v"] is not None else 0
        if cur_v < 1:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS exams (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    total_questions INTEGER NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    data_version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS exam_models (
                    id TEXT PRIMARY KEY,
                    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
                    model_number TEXT NOT NULL,
                    answer_key_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(exam_id, model_number)
                );
                CREATE TABLE IF NOT EXISTS student_results (
                    id TEXT PRIMARY KEY,
                    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
                    student_name TEXT NOT NULL,
                    student_identifier TEXT,
                    model_id TEXT NOT NULL REFERENCES exam_models(id) ON DELETE CASCADE,
                    model_number TEXT NOT NULL,
                    detected_answers_json TEXT NOT NULL,
                    grading_result_json TEXT NOT NULL,
                    image_reference TEXT,
                    confirmed_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_student_id_per_exam
                ON student_results(exam_id, student_identifier)
                WHERE student_identifier IS NOT NULL AND student_identifier != '';
                CREATE TABLE IF NOT EXISTS export_records (
                    id TEXT PRIMARY KEY,
                    exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
                    filename TEXT NOT NULL,
                    exported_at TEXT NOT NULL,
                    result_version INTEGER NOT NULL
                );
                """
            )
            conn.execute("INSERT INTO schema_migrations(version) VALUES (1);")


def _build_exam_summary(conn: sqlite3.Connection, row: sqlite3.Row) -> Dict[str, Any]:
    eid = row["id"]
    m_cnt = conn.execute("SELECT COUNT(*) AS c FROM exam_models WHERE exam_id = ?;", (eid,)).fetchone()["c"]
    s_cnt = conn.execute("SELECT COUNT(*) AS c FROM student_results WHERE exam_id = ?;", (eid,)).fetchone()["c"]
    latest_exp = conn.execute(
        "SELECT * FROM export_records WHERE exam_id = ? ORDER BY exported_at DESC LIMIT 1;", (eid,)
    ).fetchone()
    dv = int(row["data_version"])
    outdated = bool(latest_exp is not None and dv > int(latest_exp["result_version"]))
    return {
        "id": eid,
        "name": row["name"],
        "total_questions": int(row["total_questions"]),
        "status": row["status"],
        "data_version": dv,
        "model_count": int(m_cnt),
        "student_count": int(s_cnt),
        "confirmed_count": int(s_cnt),
        "last_exported_at": latest_exp["exported_at"] if latest_exp else None,
        "last_exported_filename": latest_exp["filename"] if latest_exp else None,
        "export_outdated": outdated,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _row_to_student(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "exam_id": row["exam_id"],
        "student_name": row["student_name"],
        "student_identifier": row["student_identifier"],
        "model_id": row["model_id"],
        "model_number": row["model_number"],
        "grading": json.loads(row["grading_result_json"]),
        "questions": json.loads(row["detected_answers_json"]),
        "image_reference": row["image_reference"],
        "confirmed_at": row["confirmed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _require_exam(conn: sqlite3.Connection, exam_id: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM exams WHERE id = ?;", (exam_id,)).fetchone()
    if row is None:
        raise PipelineError(404, "EXAM_NOT_FOUND", f"Exam session '{exam_id}' was not found.")
    return row


def _bump_version(conn: sqlite3.Connection, exam_id: str, now: str) -> None:
    conn.execute("UPDATE exams SET data_version = data_version + 1, updated_at = ? WHERE id = ?;", (now, exam_id))


# --- Excel Workbook Generator (openpyxl) ---

def _generate_xlsx_file(exam: Dict[str, Any], students: List[Dict[str, Any]], exported_at: str, out_path: str) -> None:
    thin = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )
    hdr_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    hdr_font = Font(bold=True, color="FFFFFF", size=11)
    title_font = Font(bold=True, color="0F172A", size=14)
    meta_font = Font(bold=True, color="334155", size=10)
    alt_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws["A1"] = exam["name"]
    ws["A1"].font = title_font

    export_str = exported_at[:19].replace("T", " ") + " UTC"
    for idx, (l1, v1, l2, v2) in enumerate(
        [
            ("Exam Name:", exam["name"], "Total Questions:", exam["total_questions"]),
            ("Export Date:", export_str, "Confirmed Students:", len(students)),
        ],
        start=3,
    ):
        ws.cell(row=idx, column=1, value=l1).font = meta_font
        ws.cell(row=idx, column=2, value=v1)
        ws.cell(row=idx, column=4, value=l2).font = meta_font
        ws.cell(row=idx, column=5, value=v2)

    headers = ["Student ID", "Student Name", "Model", "Correct", "Wrong", "Unanswered", "Score", "Percentage"]
    hrow = 6
    for ci, txt in enumerate(headers, start=1):
        c = ws.cell(row=hrow, column=ci, value=txt)
        c.font, c.fill, c.border = hdr_font, hdr_fill, thin
        c.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[hrow].height = 24

    for offset, st in enumerate(students, start=1):
        r = hrow + offset
        g = st["grading"]
        vals = [
            st["student_identifier"] or "—",
            st["student_name"],
            st["model_number"],
            g["correct_count"],
            g["wrong_count"],
            g["unanswered_count"],
            g["final_score"],
            round(g["percentage"] / 100.0, 4),
        ]
        for ci, val in enumerate(vals, start=1):
            c = ws.cell(row=r, column=ci, value=val)
            c.border = thin
            if offset % 2 == 0:
                c.fill = alt_fill
            c.alignment = Alignment(horizontal="left" if ci == 2 else "center", vertical="center")
            if ci == 8:
                c.number_format = "0.0%"

    last_row = max(hrow, hrow + len(students))
    ws.freeze_panes = f"A{hrow + 1}"
    ws.auto_filter.ref = f"A{hrow}:H{last_row}"
    for col in ws.columns:
        letter = get_column_letter(col[0].column)
        longest = max((len(str(c.value or "")) for c in col), default=0)
        ws.column_dimensions[letter].width = max(12, min(36, longest + 4))
    ws.column_dimensions["B"].width = max(ws.column_dimensions["B"].width or 20, 24)

    ws2 = wb.create_sheet(title="Question Details")
    d_headers = ["Student ID", "Student Name", "Model", "Question #", "Detected Answer", "Correct Answer", "Status", "Points"]
    for ci, txt in enumerate(d_headers, start=1):
        c = ws2.cell(row=1, column=ci, value=txt)
        c.font, c.fill, c.border = hdr_font, hdr_fill, thin
        c.alignment = Alignment(horizontal="center", vertical="center")
    ws2.row_dimensions[1].height = 22

    dr = 2
    for st in students:
        for q in st["questions"]:
            vals = [
                st["student_identifier"] or "—",
                st["student_name"],
                st["model_number"],
                q["question"],
                q["detected_answer"] or "—",
                q["correct_answer"],
                q["status"],
                1 if q["is_correct"] else 0,
            ]
            for ci, val in enumerate(vals, start=1):
                c = ws2.cell(row=dr, column=ci, value=val)
                c.border = thin
                c.alignment = Alignment(horizontal="left" if ci == 2 else "center", vertical="center")
            dr += 1

    ws2.freeze_panes = "A2"
    ws2.auto_filter.ref = f"A1:H{max(1, dr - 1)}"
    for col in ws2.columns:
        letter = get_column_letter(col[0].column)
        longest = max((len(str(c.value or "")) for c in col), default=0)
        ws2.column_dimensions[letter].width = max(12, min(36, longest + 4))

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)


# --- Action Dispatcher ---

def _run_scan(payload: Dict[str, Any], db_path: str, cache_dir: str, ocr_callback: Any) -> Dict[str, Any]:
    image_path = payload["image_path"]
    exam_id = payload.get("exam_id")
    answer_keys = payload.get("answer_keys") or []

    if exam_id:
        with _get_conn(db_path) as conn:
            exam_row = _require_exam(conn, exam_id)
            total_q = int(exam_row["total_questions"])
            m_rows = conn.execute(
                "SELECT * FROM exam_models WHERE exam_id = ? ORDER BY model_number ASC;", (exam_id,)
            ).fetchall()
            if not m_rows:
                raise PipelineError(
                    422,
                    "NO_MODELS_IN_EXAM",
                    f"Exam '{exam_row['name']}' has no answer keys configured yet. Add at least one model first.",
                )
            answer_keys = [
                {"model_number": r["model_number"], "question_count": total_q, "answers": json.loads(r["answer_key_json"])}
                for r in m_rows
            ]
    elif not answer_keys:
        raise PipelineError(400, "INVALID_ANSWER_KEYS", "At least one answer key is required.")

    bgr = _decode_image(image_path)
    warped = _warp_sheet(bgr)

    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    norm = _normalize_illumination(gray)

    # 1. Exam Model OMR (A-D)
    r_inner = max(4, int(round(BUBBLE_RADIUS_PX * INNER_MASK_SCALE)))
    mask = _build_circle_mask(r_inner)
    mask_area = float(cv2.countNonZero(mask))
    model_res = _measure_bubble_group(
        norm, _get_exam_model_centers_px(), BUBBLE_RADIUS_PX, r_inner, mask, mask_area, OPTIONS,
        BUBBLE_RADIUS_PX + 16, BUBBLE_RADIUS_PX + 14,
    )
    if model_res["status"] == "unanswered":
        raise PipelineError(
            422, "UNREADABLE_MODEL_NUMBER",
            "No Exam Model bubble (A, B, C, or D) was marked. Fill one Exam Model bubble and retake.",
            {"fill_ratios": model_res["fill_ratios"]},
        )
    if model_res["status"] != "valid" or not model_res["detected_answer"]:
        raise PipelineError(
            422, "AMBIGUOUS_EXAM_MODEL",
            "Exam Model marking is ambiguous or multiple model bubbles were filled. Mark only one Exam Model (A-D).",
            {"status": model_res["status"], "fill_ratios": model_res["fill_ratios"]},
        )

    detected_model = str(model_res["detected_answer"]).strip().upper()
    matched_key = next(
        (k for k in answer_keys if str(k["model_number"]).strip().upper() == detected_model),
        None,
    )
    if matched_key is None:
        raise PipelineError(
            422,
            "UNKNOWN_EXAM_MODEL",
            f"Detected Exam Model '{detected_model}' does not match any saved answer key.",
            {"detected_model": detected_model, "available_models": [k["model_number"] for k in answer_keys]},
        )

    # 2. Student Name OCR via Kotlin Tesseract4Android callback
    thick_roi, raw_roi = _preprocess_student_name_roi(warped)
    thick_path = os.path.join(cache_dir, "ocr_name_thick.png")
    raw_path = os.path.join(cache_dir, "ocr_name_raw.png")
    cv2.imwrite(thick_path, thick_roi)
    cv2.imwrite(raw_path, raw_roi)

    ocr_json_str = str(ocr_callback.recognizeName(thick_path, raw_path))
    ocr_data = json.loads(ocr_json_str)
    name_text = str(ocr_data.get("text") or "").strip()
    name_conf = float(ocr_data.get("confidence") or 0.0)
    name_needs_review = (not name_text) or (name_conf < MIN_NAME_OCR_CONFIDENCE)

    # 3. 6-digit Student ID OMR
    id_inner_r = max(4, int(round(ID_BUBBLE_RADIUS_PX * INNER_MASK_SCALE)))
    id_mask = _build_circle_mask(id_inner_r)
    id_area = float(cv2.countNonZero(id_mask))
    id_cols = [
        _measure_bubble_group(
            norm, _get_student_id_column_centers_px(ci), ID_BUBBLE_RADIUS_PX, id_inner_r,
            id_mask, id_area, DIGITS, ID_BUBBLE_RADIUS_PX + 10, ID_BUBBLE_RADIUS_PX + 10,
        )
        for ci in range(STUDENT_ID_LENGTH)
    ]
    if all(r["status"] == "unanswered" for r in id_cols):
        student_id, id_conf, id_review = None, None, False
    else:
        digits_out, valid_ratios = [], []
        id_review = False
        for r in id_cols:
            if r["status"] == "valid" and r["detected_answer"] is not None:
                d = str(r["detected_answer"])
                digits_out.append(d)
                valid_ratios.append(float(r["fill_ratios"][d]))
            else:
                digits_out.append("?")
                id_review = True
        student_id = "".join(digits_out)
        id_conf = round(min(100.0, (min(valid_ratios) * 100.0) if valid_ratios else 0.0), 2)

    # 4. Question Answers OMR
    q_count = int(matched_key["question_count"])
    omr_results = []
    for q_num in range(1, q_count + 1):
        res = _measure_bubble_group(
            norm, _get_question_centers_px(q_num), BUBBLE_RADIUS_PX, r_inner,
            mask, mask_area, OPTIONS, BUBBLE_RADIUS_PX + 20, BUBBLE_RADIUS_PX + 16,
        )
        omr_results.append({"question": q_num, **res})

    summary, question_rows = _evaluate_questions(omr_results, matched_key)

    warnings = []
    if name_needs_review:
        warnings.append({"code": "LOW_CONFIDENCE_STUDENT_NAME", "message": "Student name OCR confidence is low or blank. Please verify manually."})
    if id_review:
        warnings.append({"code": "LOW_CONFIDENCE_STUDENT_ID", "message": "One or more Student ID bubble columns were blank or unclear. Please verify manually."})
    if summary["review_count"] > 0:
        warnings.append({"code": "QUESTIONS_REQUIRE_REVIEW", "message": f"{summary['review_count']} question(s) had multiple or uncertain markings and require review."})
    if summary["unanswered_count"] == summary["total_questions"]:
        warnings.append({"code": "NO_MARKED_ANSWERS", "message": "No filled bubbles were detected on this answer sheet."})

    model_conf = round(min(100.0, float(model_res["fill_ratios"][detected_model]) * 100.0), 2)
    return {
        "status": "graded",
        "student_info": {
            "name": name_text if name_text else "Unreadable",
            "name_confidence": round(name_conf, 2),
            "name_needs_review": name_needs_review,
            "student_id": student_id,
            "student_id_confidence": id_conf,
            "student_id_needs_review": id_review,
        },
        "detected_model": {"model_number": matched_key["model_number"], "confidence": model_conf, "needs_review": False},
        "grading": summary,
        "questions": question_rows,
        "warnings": warnings,
    }


def dispatch(action: str, payload_json: str, db_path: str, cache_dir: str, ocr_callback: Any = None) -> str:
    """Single JSON-RPC entry point invoked from Kotlin NativeModule on a background thread."""
    try:
        _init_db(db_path)
        payload = json.loads(payload_json) if payload_json else {}
        result: Any = None

        if action == "health":
            result = {
                "status": "ok",
                "service": "mcq-omr-ondevice-python",
                "tesseract_available": True,
                "opencv_version": cv2.__version__,
            }

        elif action == "scan":
            result = _run_scan(payload, db_path, cache_dir, ocr_callback)

        elif action == "list_exams":
            with _get_conn(db_path) as conn:
                rows = conn.execute("SELECT * FROM exams ORDER BY created_at DESC;").fetchall()
                result = [_build_exam_summary(conn, r) for r in rows]

        elif action == "create_exam":
            name = str(payload.get("name") or "").strip()
            total_q = int(payload.get("total_questions") or 0)
            if not name:
                raise PipelineError(400, "INVALID_EXAM", "Exam name cannot be blank.")
            if not (1 <= total_q <= MAX_QUESTIONS):
                raise PipelineError(400, "INVALID_EXAM", f"Total questions must be 1..{MAX_QUESTIONS}.")
            models = payload.get("models") or []
            seen = set()
            expected = {str(i) for i in range(1, total_q + 1)}
            for m in models:
                mn = str(m.get("model_number") or "").strip().upper()
                if not mn or mn in seen:
                    raise PipelineError(400, "INVALID_ANSWER_KEYS", f"Invalid or duplicate model '{mn}'.")
                seen.add(mn)
                if set(m.get("answers", {}).keys()) != expected:
                    raise PipelineError(400, "INVALID_ANSWER_KEYS", f"Model '{mn}' must cover questions 1..{total_q}.")

            eid = str(uuid.uuid4())
            now = _now_iso()
            with _get_conn(db_path) as conn:
                conn.execute(
                    "INSERT INTO exams (id, name, total_questions, status, data_version, created_at, updated_at) VALUES (?, ?, ?, 'active', 1, ?, ?);",
                    (eid, name, total_q, now, now),
                )
                for m in models:
                    mn = str(m["model_number"]).strip().upper()
                    conn.execute(
                        "INSERT INTO exam_models (id, exam_id, model_number, answer_key_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);",
                        (str(uuid.uuid4()), eid, mn, json.dumps(m["answers"]), now, now),
                    )
                exam_row = _require_exam(conn, eid)
                m_rows = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? ORDER BY model_number ASC;", (eid,)).fetchall()
                result = {
                    **_build_exam_summary(conn, exam_row),
                    "models": [
                        {
                            "id": r["id"], "exam_id": r["exam_id"], "model_number": r["model_number"],
                            "question_count": total_q, "answers": json.loads(r["answer_key_json"]),
                            "created_at": r["created_at"], "updated_at": r["updated_at"],
                        }
                        for r in m_rows
                    ],
                }

        elif action == "get_exam":
            eid = payload["exam_id"]
            with _get_conn(db_path) as conn:
                erow = _require_exam(conn, eid)
                total_q = int(erow["total_questions"])
                m_rows = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? ORDER BY model_number ASC;", (eid,)).fetchall()
                result = {
                    **_build_exam_summary(conn, erow),
                    "models": [
                        {
                            "id": r["id"], "exam_id": r["exam_id"], "model_number": r["model_number"],
                            "question_count": total_q, "answers": json.loads(r["answer_key_json"]),
                            "created_at": r["created_at"], "updated_at": r["updated_at"],
                        }
                        for r in m_rows
                    ],
                }

        elif action == "rename_exam":
            eid, new_name = payload["exam_id"], str(payload.get("name") or "").strip()
            if not new_name:
                raise PipelineError(400, "INVALID_EXAM", "Exam name cannot be blank.")
            now = _now_iso()
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                conn.execute("UPDATE exams SET name = ?, updated_at = ? WHERE id = ?;", (new_name, now, eid))
                result = _build_exam_summary(conn, _require_exam(conn, eid))

        elif action == "delete_exam":
            eid = payload["exam_id"]
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                conn.execute("DELETE FROM exams WHERE id = ?;", (eid,))
                result = None

        elif action == "upsert_model":
            eid = payload["exam_id"]
            mn = str(payload.get("model_number") or "").strip().upper()
            orig = payload.get("original_model_number")
            orig = str(orig).strip().upper() if orig else mn
            answers = payload.get("answers") or {}
            now = _now_iso()
            with _get_conn(db_path) as conn:
                erow = _require_exam(conn, eid)
                total_q = int(erow["total_questions"])
                if set(answers.keys()) != {str(i) for i in range(1, total_q + 1)}:
                    raise PipelineError(400, "INVALID_ANSWER_KEYS", f"Model '{mn}' must define questions 1..{total_q}.")
                existing = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? AND model_number = ?;", (eid, orig)).fetchone()
                if existing is not None:
                    if mn != orig and conn.execute("SELECT id FROM exam_models WHERE exam_id = ? AND model_number = ?;", (eid, mn)).fetchone():
                        raise PipelineError(409, "DUPLICATE_EXAM_MODEL", f"Model '{mn}' already exists in this exam.")
                    conn.execute("UPDATE exam_models SET model_number = ?, answer_key_json = ?, updated_at = ? WHERE id = ?;", (mn, json.dumps(answers), now, existing["id"]))
                    mid = existing["id"]
                else:
                    mid = str(uuid.uuid4())
                    conn.execute("INSERT INTO exam_models (id, exam_id, model_number, answer_key_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?);", (mid, eid, mn, json.dumps(answers), now, now))
                _bump_version(conn, eid, now)
                r = conn.execute("SELECT * FROM exam_models WHERE id = ?;", (mid,)).fetchone()
                result = {
                    "id": r["id"], "exam_id": r["exam_id"], "model_number": r["model_number"],
                    "question_count": total_q, "answers": json.loads(r["answer_key_json"]),
                    "created_at": r["created_at"], "updated_at": r["updated_at"],
                }

        elif action == "delete_model":
            eid = payload["exam_id"]
            mn = str(payload["model_number"]).strip().upper()
            now = _now_iso()
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                r = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? AND model_number = ?;", (eid, mn)).fetchone()
                if r is None:
                    raise PipelineError(404, "MODEL_NOT_FOUND", f"Model '{mn}' not found.")
                used = conn.execute("SELECT COUNT(*) AS c FROM student_results WHERE exam_id = ? AND model_id = ?;", (eid, r["id"])).fetchone()["c"]
                if used > 0:
                    raise PipelineError(409, "MODEL_IN_USE", f"Cannot delete Model '{mn}' because {used} confirmed student(s) reference it.")
                conn.execute("DELETE FROM exam_models WHERE id = ?;", (r["id"],))
                _bump_version(conn, eid, now)
                result = None

        elif action == "list_students":
            eid = payload["exam_id"]
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                rows = conn.execute("SELECT * FROM student_results WHERE exam_id = ? ORDER BY confirmed_at DESC;", (eid,)).fetchall()
                result = [_row_to_student(r) for r in rows]

        elif action == "get_student":
            eid, sid = payload["exam_id"], payload["student_id"]
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                r = conn.execute("SELECT * FROM student_results WHERE id = ? AND exam_id = ?;", (sid, eid)).fetchone()
                if r is None:
                    raise PipelineError(404, "STUDENT_NOT_FOUND", "Student record not found.")
                result = _row_to_student(r)

        elif action == "confirm_student":
            eid = payload["exam_id"]
            sname = str(payload.get("student_name") or "").strip()
            if not sname:
                raise PipelineError(400, "INVALID_STUDENT_NAME", "Student name cannot be blank.")
            s_ident_raw = payload.get("student_identifier")
            s_ident = str(s_ident_raw).strip() if s_ident_raw else None
            s_ident = s_ident if s_ident else None
            mn = str(payload["model_number"]).strip().upper()
            replace_existing = bool(payload.get("replace_existing", False))
            now = _now_iso()

            with _get_conn(db_path) as conn:
                erow = _require_exam(conn, eid)
                total_q = int(erow["total_questions"])
                mrow = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? AND model_number = ?;", (eid, mn)).fetchone()
                if mrow is None:
                    raise PipelineError(422, "UNKNOWN_EXAM_MODEL", f"Exam Model '{mn}' does not exist in this exam.")
                akey = {"model_number": mrow["model_number"], "question_count": total_q, "answers": json.loads(mrow["answer_key_json"])}
                summary, q_rows = _evaluate_questions(payload.get("answers") or [], akey)
                q_json, g_json = json.dumps(q_rows), json.dumps(summary)

                dup = None
                if s_ident:
                    dup = conn.execute("SELECT * FROM student_results WHERE exam_id = ? AND student_identifier = ?;", (eid, s_ident)).fetchone()

                if dup is not None:
                    if not replace_existing:
                        raise PipelineError(
                            409,
                            "DUPLICATE_STUDENT_ID",
                            f"Student ID '{s_ident}' is already recorded in this exam ({dup['student_name']}).",
                            {"existing_student": _row_to_student(dup)},
                        )
                    s_row_id = dup["id"]
                    conn.execute(
                        "UPDATE student_results SET student_name=?, model_id=?, model_number=?, detected_answers_json=?, grading_result_json=?, image_reference=?, confirmed_at=?, updated_at=? WHERE id=?;",
                        (sname, mrow["id"], mrow["model_number"], q_json, g_json, payload.get("image_reference"), now, now, s_row_id),
                    )
                else:
                    s_row_id = str(uuid.uuid4())
                    conn.execute(
                        "INSERT INTO student_results (id, exam_id, student_name, student_identifier, model_id, model_number, detected_answers_json, grading_result_json, image_reference, confirmed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
                        (s_row_id, eid, sname, s_ident, mrow["id"], mrow["model_number"], q_json, g_json, payload.get("image_reference"), now, now, now),
                    )
                _bump_version(conn, eid, now)
                saved = conn.execute("SELECT * FROM student_results WHERE id = ?;", (s_row_id,)).fetchone()
                result = _row_to_student(saved)

        elif action == "update_student":
            eid, sid = payload["exam_id"], payload["student_id"]
            now = _now_iso()
            with _get_conn(db_path) as conn:
                erow = _require_exam(conn, eid)
                total_q = int(erow["total_questions"])
                existing = conn.execute("SELECT * FROM student_results WHERE id = ? AND exam_id = ?;", (sid, eid)).fetchone()
                if existing is None:
                    raise PipelineError(404, "STUDENT_NOT_FOUND", "Student record not found.")

                new_name = str(payload["student_name"]).strip() if payload.get("student_name") is not None else existing["student_name"]
                if not new_name:
                    raise PipelineError(400, "INVALID_STUDENT_NAME", "Student name cannot be blank.")

                if "student_identifier" in payload and payload["student_identifier"] is not None:
                    cleaned_id = str(payload["student_identifier"]).strip()
                    new_ident = cleaned_id if cleaned_id else None
                else:
                    new_ident = existing["student_identifier"]

                if new_ident:
                    col = conn.execute("SELECT * FROM student_results WHERE exam_id = ? AND student_identifier = ? AND id != ?;", (eid, new_ident, sid)).fetchone()
                    if col is not None:
                        raise PipelineError(409, "DUPLICATE_STUDENT_ID", f"Another student ({col['student_name']}) already uses ID '{new_ident}'.", {"existing_student": _row_to_student(col)})

                target_mn = str(payload["model_number"]).strip().upper() if payload.get("model_number") else existing["model_number"]
                mrow = conn.execute("SELECT * FROM exam_models WHERE exam_id = ? AND model_number = ?;", (eid, target_mn)).fetchone()
                if mrow is None:
                    raise PipelineError(422, "UNKNOWN_EXAM_MODEL", f"Exam Model '{target_mn}' not found in exam.")

                raw_ans = payload["answers"] if payload.get("answers") is not None else json.loads(existing["detected_answers_json"])
                akey = {"model_number": mrow["model_number"], "question_count": total_q, "answers": json.loads(mrow["answer_key_json"])}
                summary, q_rows = _evaluate_questions(raw_ans, akey)

                conn.execute(
                    "UPDATE student_results SET student_name=?, student_identifier=?, model_id=?, model_number=?, detected_answers_json=?, grading_result_json=?, updated_at=? WHERE id=?;",
                    (new_name, new_ident, mrow["id"], mrow["model_number"], json.dumps(q_rows), json.dumps(summary), now, sid),
                )
                _bump_version(conn, eid, now)
                result = _row_to_student(conn.execute("SELECT * FROM student_results WHERE id = ?;", (sid,)).fetchone())

        elif action == "delete_student":
            eid, sid = payload["exam_id"], payload["student_id"]
            now = _now_iso()
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                cur = conn.execute("DELETE FROM student_results WHERE id = ? AND exam_id = ?;", (sid, eid))
                if cur.rowcount == 0:
                    raise PipelineError(404, "STUDENT_NOT_FOUND", "Student record not found.")
                _bump_version(conn, eid, now)
                result = None

        elif action in ("finish_exam", "get_summary"):
            eid = payload["exam_id"]
            mark_finished = action == "finish_exam"
            now = _now_iso()
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                if mark_finished:
                    conn.execute("UPDATE exams SET status = 'finished', updated_at = ? WHERE id = ?;", (now, eid))
                exam_summary = _build_exam_summary(conn, _require_exam(conn, eid))
                students = [_row_to_student(r) for r in conn.execute("SELECT * FROM student_results WHERE exam_id = ? ORDER BY confirmed_at ASC;", (eid,)).fetchall()]
                cnt = len(students)
                latest = conn.execute("SELECT * FROM export_records WHERE exam_id = ? ORDER BY exported_at DESC LIMIT 1;", (eid,)).fetchone()
                result = {
                    "exam": exam_summary,
                    "total_confirmed_students": cnt,
                    "total_correct": sum(s["grading"]["correct_count"] for s in students),
                    "total_wrong": sum(s["grading"]["wrong_count"] for s in students),
                    "total_unanswered": sum(s["grading"]["unanswered_count"] for s in students),
                    "results_requiring_review": sum(1 for s in students if s["grading"]["review_count"] > 0),
                    "average_score": round(sum(s["grading"]["final_score"] for s in students) / cnt, 2) if cnt else 0.0,
                    "average_percentage": round(sum(s["grading"]["percentage"] for s in students) / cnt, 2) if cnt else 0.0,
                    "latest_export": {
                        "id": latest["id"], "exam_id": latest["exam_id"], "filename": latest["filename"],
                        "exported_at": latest["exported_at"], "result_version": int(latest["result_version"]),
                    } if latest else None,
                }

        elif action == "reopen_exam":
            eid = payload["exam_id"]
            now = _now_iso()
            with _get_conn(db_path) as conn:
                _require_exam(conn, eid)
                conn.execute("UPDATE exams SET status = 'active', updated_at = ? WHERE id = ?;", (now, eid))
                result = _build_exam_summary(conn, _require_exam(conn, eid))

        elif action == "export_excel":
            eid = payload["exam_id"]
            now = _now_iso()
            with _get_conn(db_path) as conn:
                erow = _require_exam(conn, eid)
                slug = re.sub(r"[^A-Za-z0-9]+", "_", erow["name"].strip()).strip("_") or "Exam_Results"
                filename = f"{slug}_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M')}.xlsx"
                out_path = os.path.join(cache_dir, filename)
                students = [_row_to_student(r) for r in conn.execute("SELECT * FROM student_results WHERE exam_id = ? ORDER BY confirmed_at ASC;", (eid,)).fetchall()]
                res_ver = int(erow["data_version"])
                conn.execute(
                    "INSERT INTO export_records (id, exam_id, filename, exported_at, result_version) VALUES (?, ?, ?, ?, ?);",
                    (str(uuid.uuid4()), eid, filename, now, res_ver),
                )
                exam_summary = _build_exam_summary(conn, _require_exam(conn, eid))
            _generate_xlsx_file(exam_summary, students, now, out_path)
            result = {"file_path": out_path, "filename": filename, "exported_at": now, "result_version": res_ver}

        else:
            raise PipelineError(400, "UNKNOWN_ACTION", f"Unknown action '{action}'.")

        return json.dumps({"ok": True, "data": result})

    except PipelineError as exc:
        return json.dumps({"ok": False, "error": {"status": exc.status, "code": exc.code, "message": exc.message, "details": exc.details}})
    except Exception as exc:
        return json.dumps({"ok": False, "error": {"status": 500, "code": "INTERNAL_ERROR", "message": str(exc), "details": {}}})
