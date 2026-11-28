"""End-to-end tests for the on-device Python engine (CV, OMR, live OCR, SQLite, openpyxl)."""

import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
import pytesseract
from openpyxl import load_workbook
from pytesseract import Output

import ondevice_engine as eng
from answer_sheet.sheet_layout import (
    BUBBLE_RADIUS_PX,
    FIDUCIAL_MARGIN_MM,
    ID_BUBBLE_RADIUS_PX,
    OCR_ROIS_PX,
    PX_PER_MM,
    get_exam_model_bubble_centers_px,
    get_question_bubble_centers_px,
    get_student_id_column_centers_px,
)
from answer_sheet.template_generator import generate_answer_sheet_pdf_bytes


class LiveTesseractCallback:
    """Mirrors Kotlin TesseractOcrHelper using local Tesseract 5 binary for test verification."""

    def recognizeName(self, thick_path: str, raw_path: str) -> str:
        best_text = ""
        best_conf = -1.0
        for img_path in (thick_path, raw_path):
            img = cv2.imread(img_path, cv2.IMREAD_GRAYSCALE)
            for psm in (7, 6):
                data = pytesseract.image_to_data(img, lang="eng", config=f"--oem 3 --psm {psm}", output_type=Output.DICT)
                words, wsum, chars = [], 0.0, 0
                for t_raw, c_raw in zip(data.get("text", []), data.get("conf", [])):
                    tok = str(t_raw).strip()
                    if not tok:
                        continue
                    try:
                        conf = float(c_raw)
                    except (TypeError, ValueError):
                        conf = -1.0
                    if conf >= 0:
                        words.append(tok)
                        wsum += conf * len(tok)
                        chars += len(tok)
                txt = " ".join(words).strip()
                mean_c = (wsum / chars) if chars else 0.0
                if txt and mean_c > best_conf:
                    best_text, best_conf = txt, mean_c
        return json.dumps({"text": best_text, "confidence": max(0.0, best_conf)})


def _render_a4(question_count: int = 20) -> np.ndarray:
    pdf_bytes = generate_answer_sheet_pdf_bytes(question_count=question_count)
    with tempfile.TemporaryDirectory() as td:
        pdf_p = Path(td) / "sheet.pdf"
        png_p = Path(td) / "sheet"
        pdf_p.write_bytes(pdf_bytes)
        subprocess.run(["pdftoppm", "-png", "-r", "254", "-singlefile", str(pdf_p), str(png_p)], check=True)
        img = cv2.imread(str(png_p) + ".png", cv2.IMREAD_COLOR)
    return cv2.resize(img, (int(210 * PX_PER_MM), int(297 * PX_PER_MM)), interpolation=cv2.INTER_AREA)


def _decorate_sheet(
    question_count: int,
    name: str,
    model: str,
    student_id_digits: str,
    answers: dict,
    angle_deg: float = 0.0,
    shadow: float = 0.0,
) -> np.ndarray:
    img = _render_a4(question_count)
    off = int(round(FIDUCIAL_MARGIN_MM * PX_PER_MM))

    # Name
    x, y, _w, h = OCR_ROIS_PX["student_name"]
    cv2.putText(img, name, (x + off + 18, y + off + int(h * 0.72)), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (15, 15, 15), 3, cv2.LINE_AA)

    # Model bubble
    mcx, mcy = get_exam_model_bubble_centers_px()[model]
    cv2.circle(img, (mcx + off, mcy + off), int(BUBBLE_RADIUS_PX * 0.85), (15, 15, 15), -1)

    # 6-digit Student ID bubbles
    for ci, ch in enumerate(student_id_digits):
        icx, icy = get_student_id_column_centers_px(ci)[ch]
        cv2.circle(img, (icx + off, icy + off), int(ID_BUBBLE_RADIUS_PX * 0.85), (15, 15, 15), -1)

    # Answer bubbles
    for q_num, opt in answers.items():
        if opt is None:
            continue
        qcx, qcy = get_question_bubble_centers_px(q_num)[opt]
        cv2.circle(img, (qcx + off, qcy + off), int(BUBBLE_RADIUS_PX * 0.85), (15, 15, 15), -1)

    # Desk padding + rotation + shadow
    ih, iw = img.shape[:2]
    pad = 200
    canvas = np.full((ih + 2 * pad, iw + 2 * pad, 3), 160, dtype=np.uint8)
    canvas[pad : pad + ih, pad : pad + iw] = img
    ch, cw = canvas.shape[:2]
    if abs(angle_deg) > 1e-3:
        m = cv2.getRotationMatrix2D((cw / 2.0, ch / 2.0), angle_deg, 0.92)
        canvas = cv2.warpAffine(canvas, m, (cw, ch), borderValue=(160, 160, 160))
    if shadow > 1e-3:
        xg = np.linspace(1.0, 1.0 - shadow, cw, dtype=np.float32)
        yg = np.linspace(1.0, 1.0 - shadow * 0.4, ch, dtype=np.float32)
        canvas = np.clip(canvas.astype(np.float32) * np.outer(yg, xg)[:, :, None], 0, 255).astype(np.uint8)
    return canvas


def _call(action: str, payload: dict, db: str, cache: str, ocr=None) -> dict:
    return json.loads(eng.dispatch(action, json.dumps(payload), db, cache, ocr))


def test_full_offline_exam_lifecycle(tmp_path):
    db = str(tmp_path / "local.db")
    cache = str(tmp_path / "cache")
    Path(cache).mkdir()
    ocr = LiveTesseractCallback()

    h = _call("health", {}, db, cache, ocr)
    assert h["ok"] is True

    # Create Exam 1 with Models A & B
    ex1 = _call(
        "create_exam",
        {
            "name": "Mathematics Final",
            "total_questions": 5,
            "models": [
                {"model_number": "A", "answers": {"1": "A", "2": "B", "3": "C", "4": "D", "5": "A"}},
                {"model_number": "B", "answers": {"1": "D", "2": "C", "3": "B", "4": "A", "5": "D"}},
            ],
        },
        db,
        cache,
    )["data"]
    eid = ex1["id"]

    # Scan Student 1 (4/5 = 80%)
    img1 = _decorate_sheet(5, "ALICE SMITH", "A", "104829", {1: "A", 2: "B", 3: "C", 4: "D", 5: "B"}, angle_deg=6.0, shadow=0.25)
    p1 = str(tmp_path / "s1.png")
    cv2.imwrite(p1, img1)

    s1 = _call("scan", {"image_path": p1, "exam_id": eid}, db, cache, ocr)
    assert s1["ok"] is True
    assert s1["data"]["detected_model"]["model_number"] == "A"
    assert "ALICE" in s1["data"]["student_info"]["name"].upper()
    assert s1["data"]["student_info"]["student_id"] == "104829"
    assert s1["data"]["grading"]["final_score"] == 4

    # Unconfirmed scan must NOT appear in students list
    assert _call("list_students", {"exam_id": eid}, db, cache)["data"] == []

    # Confirm Student 1
    c1 = _call(
        "confirm_student",
        {
            "exam_id": eid,
            "student_name": "ALICE SMITH",
            "student_identifier": "104829",
            "model_number": "A",
            "answers": s1["data"]["questions"],
        },
        db,
        cache,
    )
    assert c1["ok"] is True
    sid1 = c1["data"]["id"]

    # Duplicate ID rejected with 409
    dup = _call(
        "confirm_student",
        {
            "exam_id": eid,
            "student_name": "DUP",
            "student_identifier": "104829",
            "model_number": "A",
            "answers": s1["data"]["questions"],
        },
        db,
        cache,
    )
    assert dup["ok"] is False and dup["error"]["code"] == "DUPLICATE_STUDENT_ID"

    # Edit Q5 -> A (score recalculates 4 -> 5)
    edited = list(c1["data"]["questions"])
    edited[4]["detected_answer"] = "A"
    edited[4]["status"] = "valid"
    upd = _call("update_student", {"exam_id": eid, "student_id": sid1, "answers": edited}, db, cache)
    assert upd["ok"] is True and upd["data"]["grading"]["final_score"] == 5

    # Finish & Export Excel
    fin = _call("finish_exam", {"exam_id": eid}, db, cache)
    assert fin["data"]["exam"]["status"] == "finished"

    exp = _call("export_excel", {"exam_id": eid}, db, cache)
    assert exp["ok"] is True
    wb = load_workbook(exp["data"]["file_path"])
    assert "Summary" in wb.sheetnames and "Question Details" in wb.sheetnames
    assert wb["Summary"]["A7"].value == "104829"
    assert wb["Summary"]["G7"].value == 5
    assert wb["Summary"]["H7"].value == 1.0
