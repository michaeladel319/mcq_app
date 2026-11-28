# Requirements Analysis, System Architecture & Technical Decisions

> **Phase 1 Planning Document** — Covers Sections A (Requirements Analysis), B (System Architecture), and C (Technical Decisions).

---

## A. Requirements Analysis

### 1. Project Scope
A university mini-project implementing an **Optical Mark Recognition (OMR) and Text Capture System for Automatic MCQ Exam Grading**. The user (instructor/grader) creates and stores exam answer keys on a mobile app, prints a standardized answer sheet PDF, and scans completed student sheets using the phone camera or gallery. A local Python backend processes the image, extracts student metadata and the exam model via OCR, detects marked bubbles via OpenCV OMR, matches the model to the corresponding answer key, and returns a transparent, auditable grade.

### 2. Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| FR-01 | Answer Keys | Create an answer key with a unique **Exam Model Number**, **Question Count** (1–40, default 20), and one correct answer (`A`, `B`, `C`, or `D`) per question. |
| FR-02 | Answer Keys | Persist answer keys locally on the mobile device across app restarts. |
| FR-03 | Answer Keys | View, edit, and delete saved answer keys with validation preventing duplicate model numbers or incomplete keys. |
| FR-04 | Template | Generate and download/export a standardized printable A4 PDF answer sheet compatible with the OMR/OCR pipeline, configurable by question count (default 20). |
| FR-05 | Scan Exam | Capture an answer sheet photo via mobile camera or pick an existing image from the device gallery, preview it, and confirm or retake. |
| FR-06 | Scan Exam | Upload the confirmed image and saved answer keys to the Python FastAPI backend over Wi-Fi/HTTP and show a loading state. |
| FR-07 | Image Pipeline | Validate uploaded file type, readability, file size, dimensions, and image sharpness (blur check). |
| FR-08 | Image Pipeline | Detect the 4 corner reference markers and apply perspective transformation to normalize the sheet to canonical dimensions. |
| FR-09 | OCR | Extract **Student Name**, **Student ID** (if provided), and **Exam Model Number** using Tesseract OCR with confidence evaluation; flag low-confidence text for review. |
| FR-10 | OMR | Detect bubble states for every question (`A–D`) and classify each question as `valid`, `unanswered`, `multiple_answers`, or `uncertain`. |
| FR-11 | Model Matching | Match the OCR-detected Exam Model Number against the available answer keys; refuse to grade if no matching key exists. |
| FR-12 | Grading | Compute total questions, correct, wrong, unanswered, review-flagged counts, final score (`+1` correct, `0` otherwise), and percentage. |
| FR-13 | Results UI | Display student metadata, detected model, final score, percentage, summary counts, and a question-by-question comparison highlighting uncertain/review items. |

### 3. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Simplicity | Minimal two-section app (**Answer Keys** and **Scan Exam**). No authentication, cloud services, payments, or admin dashboards. |
| NFR-02 | Accuracy & Honesty | Never fabricate OCR/OMR results or guess ambiguous markings; flag uncertain items and surface clear error messages on failure. |
| NFR-03 | Performance | End-to-end backend processing (`POST /api/scan`) should complete within ~1–3 seconds per sheet on a standard laptop CPU. |
| NFR-04 | Robustness | Handle mild camera rotation, perspective tilt, uneven lighting/shadows, and varying phone camera resolutions. |
| NFR-05 | Maintainability | Clean modular Python services (`image_processing`, `omr`, `ocr`, `grading`), Pydantic schemas, and plain JavaScript React Native components. |
| NFR-06 | Local Networking | Configurable backend base URL in the mobile app so a physical Android device can reach the developer's machine over local Wi-Fi (not hardcoded to `localhost`). |
| NFR-07 | Testability | Automated unit/integration tests in `pytest` plus real-world/synthetic warped and noisy sheet validation. |

---

## B. System Architecture

### 1. High-Level Component Architecture

```mermaid
flowchart LR
    subgraph Mobile["Mobile App (React Native JS)"]
        UI["Screens: Home, Answer Keys, Create/Edit Key, Scan Exam, Results"]
        Storage["Local Persistent Storage (AsyncStorage)"]
        Net["REST API Client (fetch / FormData)"]
    end

    subgraph Network["Local Wi-Fi (HTTP REST)"]
        API["FastAPI Server (0.0.0.0:8000)"]
    end

    subgraph Backend["Python Backend (FastAPI + CV)"]
        Val["Input Validator"]
        Prep["OpenCV Preprocessing & Perspective Warp"]
        OCR["Tesseract OCR (Name, ID, Model)"]
        OMR["OpenCV OMR Bubble Detector"]
        Grade["Model Matcher & Grading Engine"]
        PDF["Template PDF Generator (ReportLab)"]
        DB["Optional SQLite Scan Log"]
    end

    UI <--> Storage
    UI --> Net
    Net <-->|"GET /health, GET /api/template, POST /api/scan"| API
    API --> Val --> Prep
    Prep --> OCR
    Prep --> OMR
    OCR --> Grade
    OMR --> Grade
    API --> PDF
    Grade -.->|"Audit log (optional)"| DB
```

### 2. End-to-End Data Flow (`POST /api/scan`)

```mermaid
sequenceDiagram
    actor User
    participant App as React Native App
    participant Store as AsyncStorage
    participant API as FastAPI Backend
    participant CV as OpenCV + Tesseract

    User->>App: Capture or select sheet photo & Confirm
    App->>Store: Load saved answer keys
    Store-->>App: [{ model_number, question_count, answers }, ...]
    App->>API: POST /api/scan (multipart: image + answer_keys JSON)
    API->>CV: 1. Validate image (format, size, resolution)
    API->>CV: 2. Detect 4 corner fiducials & perspective warp
    API->>CV: 3. Check blur (Laplacian variance)
    API->>CV: 4. OCR Student Name, Student ID, Exam Model
    alt Model unreadable or not in answer_keys
        API-->>App: 422 Unprocessable Entity (clear error + extracted hints)
        App-->>User: Show error & Retry button
    else Model matched to Answer Key
        API->>CV: 5. OMR detect bubbles for Q1..N
        API->>API: 6. Grade against matched key & compute stats
        API-->>App: 200 OK (ScanResult JSON)
        App-->>User: Navigate to Results Screen
    end
```

### 3. Architectural Responsibilities
- **Mobile Frontend (React Native JS)**:
  - Owns UI, camera/gallery capture, local CRUD for answer keys (`AsyncStorage`), backend URL configuration (persisted locally for Wi-Fi testing), and rendering grading results.
  - Performs **zero** OCR, OMR, or grading calculations.
- **Python Backend (FastAPI)**:
  - Statelessly receives the image and the user's available answer keys per scan request (preventing sync drift between phone storage and backend storage).
  - Performs all validation, perspective warping, OCR, OMR, model matching, grading, and standardized PDF template generation (`GET /api/template`).
  - Optionally records anonymized scan summaries in SQLite (`backend/scan_history.db`) if lightweight backend persistence/logging is desired for demonstration.

### 4. Proposed Directory Structure

```text
project/
├── mobile/
│   ├── src/
│   │   ├── screens/
│   │   │   ├── HomeScreen.js
│   │   │   ├── AnswerKeysScreen.js
│   │   │   ├── AnswerKeyFormScreen.js
│   │   │   ├── ScanExamScreen.js
│   │   │   └── ResultsScreen.js
│   │   ├── components/
│   │   │   ├── QuestionRow.js
│   │   │   ├── StatusBadge.js
│   │   │   └── ServerConfigModal.js
│   │   ├── navigation/
│   │   │   └── AppNavigator.js
│   │   ├── services/
│   │   │   └── api.js
│   │   └── storage/
│   │       ├── answerKeysStorage.js
│   │       └── settingsStorage.js
│   ├── App.js
│   └── package.json
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── routes/
│   │   │   ├── health.py
│   │   │   ├── scan.py
│   │   │   └── template.py
│   │   ├── services/
│   │   │   ├── image_processing.py
│   │   │   ├── ocr.py
│   │   │   ├── omr.py
│   │   │   └── grading.py
│   │   ├── schemas/
│   │   │   └── scan_schema.py
│   │   └── utils/
│   │       └── sheet_layout.py
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_grading.py
│   │   ├── test_omr.py
│   │   ├── test_ocr.py
│   │   ├── test_image_processing.py
│   │   ├── test_api.py
│   │   └── generate_synthetic_sheets.py
│   └── requirements.txt
│
├── answer_sheet/
│   ├── template_generator.py
│   └── sample_sheet_20q.pdf
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── ANSWER_SHEET_AND_OMR_SPEC.md
│   ├── API.md
│   ├── UI_UX_PLAN.md
│   └── IMPLEMENTATION_PLAN.md
│
└── README.md
```

---

## C. Technical Decisions

| Area | Choice | Rationale | Potential Compatibility / Environment Issues |
|---|---|---|---|
| **Mobile Framework** | **React Native (JavaScript)** with **React Navigation** (Native Stack) — recommended via **Expo JS blank workflow** (`expo-camera`, `expo-image-picker`) | Keeps 100% JS + React Navigation stack while allowing instant testing on a physical Android phone over Wi-Fi via Expo Go without requiring a full local Android Studio/NDK installation. | Environment check showed `/home/michaeladel/Android/Sdk` does not exist yet. If bare React Native CLI is strictly required over Expo, the Android SDK (`platforms`, `build-tools`) must be installed first and `JAVA_HOME` pointed to `/home/michaeladel/.jdk/jdk-21.0.2` (not OpenJDK 25). |
| **Mobile Local Storage** | `@react-native-async-storage/async-storage` | Simple, battle-tested JSON key-value persistence for a small number of answer keys and the backend server IP setting. | Must validate JSON parse on load and guard against corrupt state. |
| **Backend Framework** | **FastAPI + Uvicorn + Pydantic v2** | Clean multipart file upload (`UploadFile`), automatic OpenAPI docs (`/docs`), strict request/response validation, fast startup. | System Python is `3.14.10` without global `pip`. Need to verify PyPI binary wheels for `cp314` (`opencv-python-headless`, `numpy`, `pydantic-core`) or use Python 3.12 via `dnf`. |
| **Image Processing & OMR** | **OpenCV (`opencv-python-headless`) + NumPy** | Industry-standard CV toolkit for contour hierarchy detection, homography/perspective warping, adaptive thresholding, and masked pixel counting. | `headless` variant avoids unnecessary GUI/Qt/X11 dependencies on Linux servers. |
| **OCR Engine** | **Tesseract OCR (`pytesseract` + system `tesseract`)** | Explicitly required by project spec; runs locally offline with word-level confidence scores (`image_to_data`). | `tesseract` binary is not yet installed on this Fedora 44 machine (`sudo dnf install tesseract tesseract-langpack-eng` required). Handwriting accuracy depends heavily on neat block printing inside clean boxes. |
| **PDF Generation** | **ReportLab** | Pure-Python programmatic PDF generator allowing exact millimeter coordinates shared via `sheet_layout.py` with the OpenCV pipeline. | Requires matching the exact coordinate constants between `template_generator.py` and `image_processing.py` / `omr.py` / `ocr.py`. |
| **Answer Key Ownership** | **Frontend-owned (`AsyncStorage`), passed in `POST /api/scan`** | Eliminates dual-database sync bugs while ensuring all matching and grading logic remains 100% in Python. | Payload size for 10–50 keys is tiny (< 10 KB JSON), adding negligible network overhead. |
| **Local Wi-Fi Connectivity** | **User-configurable Server IP in App + `0.0.0.0:8000` bind** | On a physical Android phone, `localhost` refers to the phone itself. App defaults to a clear setup prompt / editable IP (`http://<LAN_IP>:8000`) and tests connectivity via `GET /health`. | Fedora firewall (`firewalld`) may block port `8000/tcp` on LAN unless opened (`sudo firewall-cmd --add-port=8000/tcp`) or `adb reverse tcp:8000 tcp:8000` is used over USB. |
