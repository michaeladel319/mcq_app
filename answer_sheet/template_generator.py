"""Standardized printable MCQ Answer Sheet PDF generator.

Uses the exact geometry constants from backend/app/utils/sheet_layout.py so
generated PDFs align 1:1 with the OpenCV perspective warp, OCR, and OMR pipeline.
"""

import io
import os
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

_THIS_DIR = Path(__file__).resolve().parent
if str(_THIS_DIR) not in sys.path:
    sys.path.insert(0, str(_THIS_DIR))

from sheet_layout import (  # noqa: E402
    BUBBLE_RADIUS_MM,
    COL1_BUBBLE_X_MM,
    COL1_LABEL_X_MM,
    COL2_BUBBLE_X_MM,
    COL2_LABEL_X_MM,
    DEFAULT_QUESTIONS,
    DIGITS,
    DIVIDER_Y_MM,
    EXAM_MODEL_BOX,
    EXAM_MODEL_LABEL_Y_MM,
    FIDUCIAL_FRAME_CENTERS_MM,
    FIDUCIAL_INNER_MM,
    FIDUCIAL_MARGIN_MM,
    FIDUCIAL_MIDDLE_MM,
    FIDUCIAL_OUTER_MM,
    FRAME_HEIGHT_MM,
    FRAME_WIDTH_MM,
    HEADER_Y_MM,
    ID_BUBBLE_RADIUS_MM,
    ID_COL_X_MM,
    ID_LABEL_X_MM,
    ID_ROW_PITCH_MM,
    ID_ROW_START_Y_MM,
    INSTRUCTIONS_BOX,
    MAX_QUESTIONS,
    OPTIONS,
    PAGE_HEIGHT_MM,
    ROWS_PER_COLUMN,
    STUDENT_ID_BOX,
    STUDENT_ID_LENGTH,
    STUDENT_NAME_BOX,
    get_exam_model_bubble_centers_mm,
    get_question_bubble_centers_mm,
    get_student_id_column_centers_mm,
)


def _fx(x_frame_mm: float) -> float:
    return (FIDUCIAL_MARGIN_MM + x_frame_mm) * mm


def _fy(y_frame_mm: float) -> float:
    return (PAGE_HEIGHT_MM - (FIDUCIAL_MARGIN_MM + y_frame_mm)) * mm


def _draw_bullseye_marker(c: canvas.Canvas, cx_frame_mm: float, cy_frame_mm: float) -> None:
    cx = _fx(cx_frame_mm)
    cy = _fy(cy_frame_mm)

    half_outer = (FIDUCIAL_OUTER_MM / 2.0) * mm
    c.setFillColor(colors.black)
    c.rect(cx - half_outer, cy - half_outer, FIDUCIAL_OUTER_MM * mm, FIDUCIAL_OUTER_MM * mm, stroke=0, fill=1)

    half_mid = (FIDUCIAL_MIDDLE_MM / 2.0) * mm
    c.setFillColor(colors.white)
    c.rect(cx - half_mid, cy - half_mid, FIDUCIAL_MIDDLE_MM * mm, FIDUCIAL_MIDDLE_MM * mm, stroke=0, fill=1)

    half_in = (FIDUCIAL_INNER_MM / 2.0) * mm
    c.setFillColor(colors.black)
    c.rect(cx - half_in, cy - half_in, FIDUCIAL_INNER_MM * mm, FIDUCIAL_INNER_MM * mm, stroke=0, fill=1)


def _draw_labeled_box(c: canvas.Canvas, label: str, box, hint: str = "") -> None:
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 9.0)
    c.drawString(_fx(box.x), _fy(box.y - 1.8), label)

    if hint:
        c.setFillColor(colors.Color(0.45, 0.45, 0.45))
        c.setFont("Helvetica", 7.2)
        c.drawRightString(_fx(box.x + box.w), _fy(box.y - 1.8), hint)

    c.setStrokeColor(colors.black)
    c.setLineWidth(1.0)
    c.setFillColor(colors.white)
    c.rect(_fx(box.x), _fy(box.y + box.h), box.w * mm, box.h * mm, stroke=1, fill=1)


def generate_answer_sheet_pdf_bytes(question_count: int = DEFAULT_QUESTIONS) -> bytes:
    """Generate a standardized A4 MCQ answer sheet PDF and return raw bytes."""
    if not 1 <= question_count <= MAX_QUESTIONS:
        raise ValueError(f"question_count must be between 1 and {MAX_QUESTIONS}, got {question_count}")

    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    c.setTitle(f"MCQ Answer Sheet ({question_count} Questions)")

    # 1. Four corner nested-square bullseye fiducial markers
    for cx_mm, cy_mm in FIDUCIAL_FRAME_CENTERS_MM:
        _draw_bullseye_marker(c, cx_mm, cy_mm)

    # 2. Subtle inner guide frame (well clear of fiducial quiet zones and header)
    c.setStrokeColor(colors.Color(0.75, 0.75, 0.75))
    c.setLineWidth(0.5)
    c.rect(_fx(8.0), _fy(FRAME_HEIGHT_MM - 8.0), (FRAME_WIDTH_MM - 16.0) * mm, (FRAME_HEIGHT_MM - 21.5) * mm, stroke=1, fill=0)

    # 3. Header title
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 14)
    c.drawCentredString(_fx(FRAME_WIDTH_MM / 2.0), _fy(4.5), "UNIVERSITY MCQ EXAMINATION ANSWER SHEET")
    c.setFont("Helvetica", 8.5)
    c.setFillColor(colors.Color(0.3, 0.3, 0.3))
    c.drawCentredString(
        _fx(FRAME_WIDTH_MM / 2.0),
        _fy(9.5),
        "Write name in CAPITAL letters. Fill bubbles completely for Exam Model, Student ID, and Answers.",
    )

    # 4. Student Name (OCR), Exam Model (A-D OMR), and Instructions
    _draw_labeled_box(c, "STUDENT NAME", STUDENT_NAME_BOX, "BLOCK LETTERS")
    _draw_labeled_box(c, "EXAM MODEL", EXAM_MODEL_BOX, "FILL ONE")

    model_centers = get_exam_model_bubble_centers_mm()
    for opt in OPTIONS:
        bx_mm, by_mm = model_centers[opt]
        c.setFillColor(colors.black)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawCentredString(_fx(bx_mm), _fy(EXAM_MODEL_LABEL_Y_MM), opt)

        c.setStrokeColor(colors.black)
        c.setLineWidth(1.0)
        c.setFillColor(colors.white)
        c.circle(_fx(bx_mm), _fy(by_mm), BUBBLE_RADIUS_MM * mm, stroke=1, fill=1)

        c.setFillColor(colors.Color(0.86, 0.86, 0.86))
        c.setFont("Helvetica", 6.8)
        c.drawCentredString(_fx(bx_mm), _fy(by_mm + 0.8), opt)

    # Instructions Box
    c.setStrokeColor(colors.Color(0.55, 0.55, 0.55))
    c.setLineWidth(0.7)
    c.setFillColor(colors.Color(0.97, 0.97, 0.97))
    c.rect(
        _fx(INSTRUCTIONS_BOX.x),
        _fy(INSTRUCTIONS_BOX.y + INSTRUCTIONS_BOX.h),
        INSTRUCTIONS_BOX.w * mm,
        INSTRUCTIONS_BOX.h * mm,
        stroke=1,
        fill=1,
    )
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 8.5)
    c.drawString(_fx(INSTRUCTIONS_BOX.x + 3.0), _fy(INSTRUCTIONS_BOX.y + 5.2), "MARKING INSTRUCTIONS:")
    c.setFont("Helvetica", 7.8)
    c.drawString(_fx(INSTRUCTIONS_BOX.x + 3.0), _fy(INSTRUCTIONS_BOX.y + 10.5), "- Use dark pen or pencil and fill ONE bubble per row/column.")
    c.drawString(_fx(INSTRUCTIONS_BOX.x + 3.0), _fy(INSTRUCTIONS_BOX.y + 15.2), "- For 6-digit Student ID, fill one digit (0-9) in each column.")

    ex_y = INSTRUCTIONS_BOX.y + 22.0
    c.drawString(_fx(INSTRUCTIONS_BOX.x + 3.0), _fy(ex_y), "- Correct:")
    c.setFillColor(colors.black)
    c.circle(_fx(INSTRUCTIONS_BOX.x + 21.0), _fy(ex_y - 0.8), 1.8 * mm, stroke=1, fill=1)

    c.drawString(_fx(INSTRUCTIONS_BOX.x + 26.5), _fy(ex_y), "Incorrect:")
    cx1 = _fx(INSTRUCTIONS_BOX.x + 43.0)
    cy1 = _fy(ex_y - 0.8)
    c.setFillColor(colors.white)
    c.circle(cx1, cy1, 1.8 * mm, stroke=1, fill=1)
    c.setLineWidth(0.8)
    c.line(cx1 - 0.9 * mm, cy1, cx1 - 0.2 * mm, cy1 - 0.8 * mm)
    c.line(cx1 - 0.2 * mm, cy1 - 0.8 * mm, cx1 + 1.0 * mm, cy1 + 0.9 * mm)

    cx2 = _fx(INSTRUCTIONS_BOX.x + 49.0)
    c.circle(cx2, cy1, 1.8 * mm, stroke=1, fill=1)
    c.line(cx2 - 0.9 * mm, cy1 - 0.9 * mm, cx2 + 0.9 * mm, cy1 + 0.9 * mm)
    c.line(cx2 - 0.9 * mm, cy1 + 0.9 * mm, cx2 + 0.9 * mm, cy1 - 0.9 * mm)

    c.setFillColor(colors.black)
    c.drawString(_fx(INSTRUCTIONS_BOX.x + 54.0), _fy(ex_y), "Leave blank if unsure.")

    # 5. Student ID (6-Digit Bubble Grid: 6 columns x digits 0-9)
    _draw_labeled_box(c, "STUDENT ID (6 DIGITS)", STUDENT_ID_BOX, "1 BUBBLE / COL")

    # Digit position header labels (#1..#6)
    c.setFillColor(colors.Color(0.35, 0.35, 0.35))
    c.setFont("Helvetica-Bold", 7.0)
    for col_idx, cx_mm in enumerate(ID_COL_X_MM):
        c.drawCentredString(_fx(cx_mm), _fy(27.2), f"D{col_idx + 1}")

    # Subtle vertical column shading + bubbles 0..9
    for d_idx, digit in enumerate(DIGITS):
        row_y_mm = ID_ROW_START_Y_MM + d_idx * ID_ROW_PITCH_MM
        if d_idx % 2 == 1:
            c.setFillColor(colors.Color(0.96, 0.96, 0.96))
            c.rect(_fx(STUDENT_ID_BOX.x + 1.5), _fy(row_y_mm + 2.8), (STUDENT_ID_BOX.w - 3.0) * mm, 5.6 * mm, stroke=0, fill=1)

        c.setFillColor(colors.black)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawRightString(_fx(ID_LABEL_X_MM), _fy(row_y_mm + 0.9), digit)

    for col_idx in range(STUDENT_ID_LENGTH):
        col_centers = get_student_id_column_centers_mm(col_idx)
        for digit in DIGITS:
            bx_mm, by_mm = col_centers[digit]
            c.setStrokeColor(colors.black)
            c.setLineWidth(0.9)
            c.setFillColor(colors.white)
            c.circle(_fx(bx_mm), _fy(by_mm), ID_BUBBLE_RADIUS_MM * mm, stroke=1, fill=1)

            c.setFillColor(colors.Color(0.86, 0.86, 0.86))
            c.setFont("Helvetica", 6.0)
            c.drawCentredString(_fx(bx_mm), _fy(by_mm + 0.7), digit)

    # Divider line above answer grid
    c.setStrokeColor(colors.black)
    c.setLineWidth(0.9)
    c.line(_fx(10.0), _fy(DIVIDER_Y_MM), _fx(FRAME_WIDTH_MM - 10.0), _fy(DIVIDER_Y_MM))

    # 6. Column Headers (A B C D)
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 10)
    c.drawRightString(_fx(COL1_LABEL_X_MM), _fy(HEADER_Y_MM), "Q#")
    for opt, bx_mm in zip(OPTIONS, COL1_BUBBLE_X_MM):
        c.drawCentredString(_fx(bx_mm), _fy(HEADER_Y_MM), opt)

    if question_count > ROWS_PER_COLUMN:
        c.drawRightString(_fx(COL2_LABEL_X_MM), _fy(HEADER_Y_MM), "Q#")
        for opt, bx_mm in zip(OPTIONS, COL2_BUBBLE_X_MM):
            c.drawCentredString(_fx(bx_mm), _fy(HEADER_Y_MM), opt)

    # 7. Question Rows & Bubbles
    for q in range(1, question_count + 1):
        centers = get_question_bubble_centers_mm(q)
        first_cy_mm = centers["A"][1]
        label_x_mm = COL1_LABEL_X_MM if q <= ROWS_PER_COLUMN else COL2_LABEL_X_MM

        if q % 2 == 0:
            row_left = 12.0 if q <= ROWS_PER_COLUMN else 94.0
            c.setFillColor(colors.Color(0.96, 0.96, 0.96))
            c.rect(_fx(row_left), _fy(first_cy_mm + 3.2), 68.0 * mm, 6.4 * mm, stroke=0, fill=1)

        c.setFillColor(colors.black)
        c.setFont("Helvetica-Bold", 9.0)
        c.drawRightString(_fx(label_x_mm), _fy(first_cy_mm + 1.0), f"{q}.")

        for opt in OPTIONS:
            bx_mm, by_mm = centers[opt]
            c.setStrokeColor(colors.black)
            c.setLineWidth(0.95)
            c.setFillColor(colors.white)
            c.circle(_fx(bx_mm), _fy(by_mm), BUBBLE_RADIUS_MM * mm, stroke=1, fill=1)

            c.setFillColor(colors.Color(0.86, 0.86, 0.86))
            c.setFont("Helvetica", 6.8)
            c.drawCentredString(_fx(bx_mm), _fy(by_mm + 0.8), opt)

    c.showPage()
    c.save()
    return buffer.getvalue()


def generate_answer_sheet_pdf_file(output_path: str, question_count: int = DEFAULT_QUESTIONS) -> str:
    pdf_bytes = generate_answer_sheet_pdf_bytes(question_count=question_count)
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(pdf_bytes)
    return str(out)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Generate standardized printable MCQ answer sheet PDF.")
    parser.add_argument("--questions", type=int, default=DEFAULT_QUESTIONS, help="Number of questions (1..40)")
    parser.add_argument(
        "--output",
        type=str,
        default=os.path.join(os.path.dirname(__file__), "sample_sheet_20q.pdf"),
        help="Output PDF file path",
    )
    args = parser.parse_args()
    saved = generate_answer_sheet_pdf_file(args.output, question_count=args.questions)
    print(f"Generated {saved} ({args.questions} questions)")
