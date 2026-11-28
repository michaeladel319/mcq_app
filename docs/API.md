# REST API Specification

> **Phase 1 Planning Document** — Covers Section F (API Specification).

Base URL during local development: `http://<HOST_LAN_IP>:8000` (FastAPI + Uvicorn bound to `0.0.0.0:8000`).  
Interactive OpenAPI documentation is automatically served at `/docs` and `/redoc`.

---

## Endpoints Summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Check backend availability and Tesseract/OpenCV readiness |
| `GET` | `/api/template` | Generate and download standardized printable A4 PDF answer sheet |
| `POST` | `/api/scan` | Process sheet photo (OCR + OMR + Model Match + Grading) |

---

## 1. `GET /health`

Checks that the backend server is reachable from the mobile app and that system dependencies (`tesseract`) are available.

### Response (`200 OK`)

```json
{
  "status": "ok",
  "service": "mcq-omr-grader",
  "tesseract_available": true,
  "opencv_version": "4.10.0"
}
```

---

## 2. `GET /api/template`

Generates and returns the standardized printable A4 PDF answer sheet compatible with the OMR/OCR pipeline.

### Query Parameters

| Parameter | Type | Default | Constraints | Description |
|---|---|---|---|---|
| `questions` | `integer` | `20` | `1 <= questions <= 40` | Number of MCQ items rendered on the PDF |

### Response (`200 OK`)
- **Content-Type**: `application/pdf`
- **Content-Disposition**: `attachment; filename="mcq_answer_sheet_20q.pdf"`
- Body: Binary PDF document.

### Error Response (`422 Unprocessable Entity`)
Returned when `questions` is outside `[1, 40]`.

---

## 3. `POST /api/scan`

Accepts a captured/selected answer sheet image and the list of saved answer keys from the mobile device, runs image preprocessing, OCR, OMR, model matching, and grading, and returns full structured results.

### Request (`multipart/form-data`)

| Field | Type | Required | Description |
|---|---|---|---|
| `image` | `UploadFile` (`image/jpeg`, `image/png`, `image/webp`) | Yes | Physical sheet photo or gallery image (max `15 MB`) |
| `answer_keys` | `string` (JSON array) | Yes | JSON-encoded list of saved answer keys from local storage |

#### `answer_keys` JSON Schema (Pydantic-validated)

```json
[
  {
    "model_number": "01",
    "question_count": 20,
    "answers": {
      "1": "A",
      "2": "C",
      "3": "B",
      "4": "D",
      "5": "A"
    }
  }
]
```

**Validation Rules on `answer_keys`**:
- At least 1 answer key must be provided (`400` if empty list).
- `model_number`: non-empty string, unique across the array.
- `question_count`: integer between `1` and `40`.
- `answers`: keys `"1"` through `str(question_count)` must all be present, each with value `"A"`, `"B"`, `"C"`, or `"D"`.

---

### Success Response (`200 OK`)

```json
{
  "status": "graded",
  "student_info": {
    "name": "AHMED HASSAN",
    "name_confidence": 86.4,
    "name_needs_review": false,
    "student_id": "20230145",
    "student_id_confidence": 91.0
  },
  "detected_model": {
    "model_number": "01",
    "confidence": 94.0,
    "needs_review": false
  },
  "grading": {
    "total_questions": 20,
    "correct_count": 16,
    "wrong_count": 2,
    "unanswered_count": 1,
    "review_count": 1,
    "final_score": 16,
    "percentage": 80.0
  },
  "questions": [
    {
      "question": 1,
      "detected_answer": "A",
      "correct_answer": "A",
      "status": "valid",
      "is_correct": true,
      "requires_review": false,
      "fill_ratios": { "A": 0.82, "B": 0.03, "C": 0.02, "D": 0.04 }
    },
    {
      "question": 14,
      "detected_answer": null,
      "correct_answer": "C",
      "status": "multiple_answers",
      "is_correct": false,
      "requires_review": true,
      "fill_ratios": { "A": 0.75, "B": 0.02, "C": 0.69, "D": 0.03 }
    },
    {
      "question": 19,
      "detected_answer": null,
      "correct_answer": "B",
      "status": "uncertain",
      "is_correct": false,
      "requires_review": true,
      "fill_ratios": { "A": 0.04, "B": 0.29, "C": 0.05, "D": 0.02 }
    }
  ],
  "warnings": [
    {
      "code": "QUESTIONS_REQUIRE_REVIEW",
      "message": "2 question(s) have multiple or uncertain markings and require manual review."
    }
  ]
}
```

#### Question `status` Enum
- `"valid"`: Single clearly filled bubble detected.
- `"unanswered"`: All four bubbles appear empty.
- `"multiple_answers"`: Two or more bubbles are clearly filled.
- `"uncertain"`: Partial, faint, smudged, or insufficiently dominant mark; never guessed as correct/incorrect.

---

### Error Responses

All errors use a consistent JSON envelope:

```json
{
  "error": {
    "code": "UNKNOWN_EXAM_MODEL",
    "message": "Detected exam model '03' does not match any saved answer key.",
    "details": {
      "detected_model": "03",
      "available_models": ["01", "02"]
    }
  }
}
```

| HTTP Status | Error `code` | Trigger Condition |
|---|---|---|
| `400` | `INVALID_IMAGE_TYPE` | Unsupported MIME type or extension |
| `400` | `CORRUPT_IMAGE` | File cannot be decoded as an image |
| `400` | `IMAGE_TOO_LARGE` | File exceeds `15 MB` |
| `400` | `INVALID_ANSWER_KEYS` | Malformed JSON, empty list, duplicate model numbers, or incomplete key |
| `422` | `IMAGE_RESOLUTION_TOO_LOW` | Image dimensions below `600 × 800 px` |
| `422` | `MISSING_CORNER_MARKERS` | Fewer than 4 corner fiducial markers could be reliably detected |
| `422` | `BLURRY_IMAGE` | Laplacian sharpness variance on warped sheet is below minimum threshold |
| `422` | `UNREADABLE_MODEL_NUMBER` | No Exam Model bubble (`A–D`) was marked |
| `422` | `AMBIGUOUS_EXAM_MODEL` | Multiple or unclear Exam Model bubbles (`A–D`) were marked |
| `422` | `UNKNOWN_EXAM_MODEL` | Detected Exam Model (`A–D`) does not match any key in `answer_keys` |
| `500` | `OCR_ENGINE_UNAVAILABLE` | `tesseract` binary missing or failed unexpectedly |
