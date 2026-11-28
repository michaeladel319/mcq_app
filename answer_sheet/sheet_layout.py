"""Single-source-of-truth geometry for the standardized MCQ answer sheet.

Matches mobile/android/app/src/main/python/ondevice_engine.py 1:1.
"""

from dataclasses import dataclass
from typing import Dict, List, Tuple

PAGE_WIDTH_MM: float = 210.0
PAGE_HEIGHT_MM: float = 297.0
FIDUCIAL_MARGIN_MM: float = 15.0
FRAME_WIDTH_MM: float = PAGE_WIDTH_MM - 2 * FIDUCIAL_MARGIN_MM   # 180.0 mm
FRAME_HEIGHT_MM: float = PAGE_HEIGHT_MM - 2 * FIDUCIAL_MARGIN_MM # 267.0 mm

PX_PER_MM: int = 10
WARPED_WIDTH_PX: int = int(FRAME_WIDTH_MM * PX_PER_MM)    # 1800 px
WARPED_HEIGHT_PX: int = int(FRAME_HEIGHT_MM * PX_PER_MM)  # 2670 px

FIDUCIAL_OUTER_MM: float = 10.0
FIDUCIAL_MIDDLE_MM: float = 6.0
FIDUCIAL_INNER_MM: float = 2.8

FIDUCIAL_FRAME_CENTERS_MM: Tuple[Tuple[float, float], ...] = (
    (0.0, 0.0),
    (FRAME_WIDTH_MM, 0.0),
    (FRAME_WIDTH_MM, FRAME_HEIGHT_MM),
    (0.0, FRAME_HEIGHT_MM),
)

OPTIONS: Tuple[str, ...] = ("A", "B", "C", "D")
DIGITS: Tuple[str, ...] = tuple(str(d) for d in range(10))
STUDENT_ID_LENGTH: int = 6

ROWS_PER_COLUMN: int = 20
MAX_QUESTIONS: int = 40
DEFAULT_QUESTIONS: int = 20

BUBBLE_RADIUS_MM: float = 2.5
BUBBLE_RADIUS_PX: int = int(round(BUBBLE_RADIUS_MM * PX_PER_MM))
INNER_MASK_SCALE: float = 0.76

ID_BUBBLE_RADIUS_MM: float = 2.2
ID_BUBBLE_RADIUS_PX: int = int(round(ID_BUBBLE_RADIUS_MM * PX_PER_MM))
ID_COL_X_MM: Tuple[float, ...] = (122.0, 130.5, 139.0, 147.5, 156.0, 164.5)
ID_ROW_START_Y_MM: float = 33.5
ID_ROW_PITCH_MM: float = 6.2
ID_LABEL_X_MM: float = 116.5

DIVIDER_Y_MM: float = 97.0
HEADER_Y_MM: float = 104.0
ROW_START_Y_MM: float = 112.0
ROW_PITCH_MM: float = 7.3

COL1_LABEL_X_MM: float = 20.0
COL1_BUBBLE_X_MM: Tuple[float, ...] = (30.0, 43.0, 56.0, 69.0)

COL2_LABEL_X_MM: float = 102.0
COL2_BUBBLE_X_MM: Tuple[float, ...] = (112.0, 125.0, 138.0, 151.0)


@dataclass(frozen=True)
class BoxMM:
    x: float
    y: float
    w: float
    h: float

    def to_inner_px(self, inset_mm: float = 2.5) -> Tuple[int, int, int, int]:
        x_px = int(round((self.x + inset_mm) * PX_PER_MM))
        y_px = int(round((self.y + inset_mm) * PX_PER_MM))
        w_px = int(round((self.w - 2 * inset_mm) * PX_PER_MM))
        h_px = int(round((self.h - 2 * inset_mm) * PX_PER_MM))
        return (x_px, y_px, w_px, h_px)


STUDENT_NAME_BOX = BoxMM(x=12.0, y=22.0, w=94.0, h=14.0)
EXAM_MODEL_BOX = BoxMM(x=12.0, y=44.0, w=50.0, h=14.0)
INSTRUCTIONS_BOX = BoxMM(x=12.0, y=64.0, w=94.0, h=29.0)
STUDENT_ID_BOX = BoxMM(x=112.0, y=22.0, w=58.0, h=71.0)

EXAM_MODEL_LABEL_Y_MM: float = 46.7
EXAM_MODEL_BUBBLE_Y_MM: float = 52.5
EXAM_MODEL_BUBBLE_X_MM: Tuple[float, ...] = (20.0, 31.0, 42.0, 53.0)

OCR_ROIS_PX: Dict[str, Tuple[int, int, int, int]] = {
    "student_name": STUDENT_NAME_BOX.to_inner_px(inset_mm=2.5),
}


def get_exam_model_bubble_centers_mm() -> Dict[str, Tuple[float, float]]:
    return {opt: (cx_mm, EXAM_MODEL_BUBBLE_Y_MM) for opt, cx_mm in zip(OPTIONS, EXAM_MODEL_BUBBLE_X_MM)}


def get_exam_model_bubble_centers_px() -> Dict[str, Tuple[int, int]]:
    return {
        opt: (int(round(cx * PX_PER_MM)), int(round(cy * PX_PER_MM)))
        for opt, (cx, cy) in get_exam_model_bubble_centers_mm().items()
    }


def get_student_id_column_centers_mm(col_idx: int) -> Dict[str, Tuple[float, float]]:
    if not 0 <= col_idx < STUDENT_ID_LENGTH:
        raise ValueError(f"col_idx must be 0..{STUDENT_ID_LENGTH - 1}, got {col_idx}")
    cx_mm = ID_COL_X_MM[col_idx]
    return {digit: (cx_mm, ID_ROW_START_Y_MM + idx * ID_ROW_PITCH_MM) for idx, digit in enumerate(DIGITS)}


def get_student_id_column_centers_px(col_idx: int) -> Dict[str, Tuple[int, int]]:
    return {
        digit: (int(round(cx * PX_PER_MM)), int(round(cy * PX_PER_MM)))
        for digit, (cx, cy) in get_student_id_column_centers_mm(col_idx).items()
    }


def get_question_bubble_centers_mm(question_number: int) -> Dict[str, Tuple[float, float]]:
    if not 1 <= question_number <= MAX_QUESTIONS:
        raise ValueError(f"question_number must be between 1 and {MAX_QUESTIONS}, got {question_number}")
    if question_number <= ROWS_PER_COLUMN:
        row_idx = question_number - 1
        bubble_xs = COL1_BUBBLE_X_MM
    else:
        row_idx = question_number - ROWS_PER_COLUMN - 1
        bubble_xs = COL2_BUBBLE_X_MM
    cy_mm = ROW_START_Y_MM + row_idx * ROW_PITCH_MM
    return {opt: (cx_mm, cy_mm) for opt, cx_mm in zip(OPTIONS, bubble_xs)}


def get_question_bubble_centers_px(question_number: int) -> Dict[str, Tuple[int, int]]:
    mm_map = get_question_bubble_centers_mm(question_number)
    return {
        opt: (int(round(cx * PX_PER_MM)), int(round(cy * PX_PER_MM)))
        for opt, (cx, cy) in mm_map.items()
    }
