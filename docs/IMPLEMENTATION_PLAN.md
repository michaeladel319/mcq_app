# Implementation Roadmap, Testing Strategy & Risks

> **Phase 1 Planning Document** — Covers Sections H (Implementation Roadmap), I (Testing Strategy), and J (Risks and Limitations).

---

## H. Implementation Roadmap

Phase 2 will execute incrementally, verifying each milestone before moving to the next:

| Step | Milestone | Deliverables | Verification Gate |
|---|---|---|---|
| **1** | **Environment & Repo Bootstrap** | Create `backend/`, `answer_sheet/`, `mobile/` skeleton; configure Python venv & dependencies; verify `tesseract` binary; create `sheet_layout.py` single-source-of-truth geometry. | `uvicorn` starts; `GET /health` reports `tesseract_available: true`. |
| **2** | **Standardized Answer Sheet Generator** | Implement `answer_sheet/template_generator.py` using ReportLab + `sheet_layout.py`; generate `sample_sheet_20q.pdf`. | Render PDF to PNG and visually inspect fiducials, OCR boxes, and bubble alignment. |
| **3** | **Image Preprocessing & Perspective Warp** | Implement `backend/app/services/image_processing.py` (validation, bullseye contour detection, homography warp to `1800×2670`, Laplacian blur check). | `pytest` passes on synthetic rotated/perspective/shadowed sheets and missing-marker rejection. |
| **4** | **OMR Bubble Detection** | Implement `backend/app/services/omr.py` (background illumination normalization, local row Otsu + darkness guard, circular inner-mask ratio, 4-state classifier). | `pytest` passes on valid, unanswered, multiple-marked, faint/erased (`uncertain`), and shaded test sheets. |
| **5** | **OCR Text Extraction** | Implement `backend/app/services/ocr.py` (`pytesseract` ROI extraction, preprocessing, confidence scoring, low-confidence flags). | `pytest` passes on printed/handwritten-style test images and blank/low-confidence rejection. |
| **6** | **Grading Engine & FastAPI Endpoints** | Implement `grading.py`, Pydantic `scan_schema.py`, and routes `/health`, `/api/template`, `/api/scan`. | Full backend `pytest` suite passes (unit + FastAPI `TestClient` integration tests). |
| **7** | **Mobile App Scaffolding & Answer Key CRUD** | Initialize React Native JS app, React Navigation, `AsyncStorage` helpers, `HomeScreen`, `AnswerKeysScreen`, `AnswerKeyFormScreen`, and `ServerConfigModal`. | Manual/component verification: create, validate uniqueness/completeness, edit, delete, persist across restart. |
| **8** | **Scan Exam & Results UI Integration** | Implement `ScanExamScreen` (camera + gallery + preview + upload), `ResultsScreen`, and `services/api.js`. | Test end-to-end communication from Android device (over Wi-Fi) to local FastAPI server. |
| **9** | **Real-World Calibration & Final Docs** | Print sample sheets, fill with real pen/pencil under varied lighting/angles, capture via phone camera, tune thresholds if needed, record measured accuracy, finalize `README.md`. | Document real-world test results and exact setup/run commands in `README.md`. |

---

## I. Testing Strategy

### 1. Backend Unit & Pipeline Tests (`pytest`)
- **Grading Engine (`test_grading.py`)**:
  - Exact model matching, unknown model error (`UNKNOWN_EXAM_MODEL`), `+1` correct / `0` wrong / `0` unanswered, `multiple_answers` & `uncertain` flagged with `requires_review = true`, score & percentage math.
- **Image Processing (`test_image_processing.py`)**:
  - Reject corrupt bytes, unsupported MIME, oversized payload, low-resolution image, missing corner markers, and blurry images.
  - Verify perspective warp accuracy on rotated (`±15°`), tilted (perspective homography), and unevenly lit synthetic sheet images.
- **OMR Detection (`test_omr.py`)**:
  - Verify fill-ratio classification across: cleanly filled bubbles, empty bubbles, double-marked bubbles (`multiple_answers`), half-erased/smudged bubbles (`uncertain`), and shadows across columns.
- **OCR Extraction (`test_ocr.py`)**:
  - Verify extraction of `student_name`, `student_id`, and `exam_model` from clean and mildly rotated sheets; verify low-confidence / empty ROIs trigger `UNREADABLE_MODEL_NUMBER` or `name_needs_review`.

### 2. API Integration Tests (`test_api.py`)
- FastAPI `TestClient`:
  - `GET /health` returns `200` with dependency status.
  - `GET /api/template?questions=20` returns valid `%PDF` bytes; `questions=0` or `questions=99` returns `422`.
  - `POST /api/scan` end-to-end with multipart image + `answer_keys` JSON returns `200` graded response; invalid `answer_keys` JSON returns `400`; unknown model returns `422`.

### 3. Real-World Accuracy Measurement
We will generate and print physical `sample_sheet_20q.pdf` sheets and capture test photos covering:
1. Cleanly filled pen vs. pencil marks.
2. Mild camera rotation (`5°–15°`) and perspective skew.
3. Indoor room lighting vs. mild desk shadow across half the page.
4. Intentionally double-marked, unanswered, and erased questions.
5. Neat block-printed handwriting vs. messy handwriting for Student Name and Exam Model.

Measured metrics to report after Phase 2 execution (never fabricated):
- **Corner detection & warp success rate** (`%` of valid photos warped cleanly)
- **Bubble classification accuracy** (`correct classifications / total questions tested`)
- **Exam Model OCR exact-match rate** and **Student Name character/word accuracy**

---

## J. Risks and Limitations

| Risk / Limitation | Impact | Mitigation in Design |
|---|---|---|
| **Handwritten OCR Accuracy (Tesseract)** | Tesseract is trained primarily for printed text; cursive or messy handwriting in `Student Name` or `Exam Model` can cause misreads or low confidence. | Instruct students to write in neat block letters/digits inside dedicated boxes; apply digit-only whitelist on `Exam Model` (if numeric); enforce confidence gate so low-confidence models are never silently misgraded. |
| **Shadows, Glare & Poor Camera Focus** | Heavy glare over bubbles or severe motion blur causes false positives or unreadable text. | Shadow-normalized local thresholding (`medianBlur` division + Otsu) and Laplacian blur check (`BLURRY_IMAGE` rejection) prompt the user to retake instead of fabricating results. |
| **Erased or Very Light Pencil Marks** | Faint marks or incomplete erasures sit between empty and filled ink density. | Explicit `uncertain` state + dominance margin check (`r1 - r2 < DOMINANCE_DELTA`) flags ambiguous questions for human review rather than guessing. |
| **Missing Corner Markers / Tight Framing** | Cropping out one corner fiducial prevents perspective homography. | Camera screen shows framing guide lines; 3-level nested bullseye markers make detection distinct from desk clutter; missing markers trigger a clear retry message. |
| **Local Wi-Fi Firewall / IP Changes** | Physical Android phone cannot reach `127.0.0.1` on the host laptop, and Fedora `firewalld` may block port `8000`. | Editable Server URL in the mobile app with a `Test Connection` button, plus documented `firewall-cmd` / `adb reverse` instructions in `README.md`. |
| **Python 3.14 Binary Wheel Availability** | System Python is `3.14.10`; some CV/native packages may not publish `cp314` wheels yet. | Verify wheel installation at Step 1 of Phase 2; fall back cleanly to Python 3.12 (`dnf install python3.12`) if any dependency lacks a `3.14` wheel. |
