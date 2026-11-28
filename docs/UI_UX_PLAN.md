# Mobile UI/UX Plan

> **Phase 1 Planning Document** — Covers Section G (UI/UX Plan).

---

## 1. Design Principles
- **Focused Scope**: Only two primary functional sections (**Answer Keys** and **Scan Exam**) with clean React Navigation Stack routing.
- **No Unnecessary Complexity**: Plain JavaScript components, clear typography, high-contrast status colors (emerald for correct, red for wrong, amber for review/uncertain, slate for unanswered), and zero clutter.
- **Offline-First Answer Keys**: All answer-key management works offline on the phone; backend connectivity is only needed during `Scan Exam` (and optionally checking connection status).

---

## 2. Navigation Graph

```mermaid
flowchart TD
    Home["HomeScreen"] -->|"Scan Exam CTA"| Scan["ScanExamScreen"]
    Home -->|"Answer Keys CTA"| Keys["AnswerKeysScreen"]
    Keys -->|"Add Key (+)"| Form["AnswerKeyFormScreen (Create)"]
    Keys -->|"Tap Edit"| FormEdit["AnswerKeyFormScreen (Edit)"]
    Scan -->|"Confirm & Grade OK"| Results["ResultsScreen"]
    Results -->|"Scan Another"| Scan
    Results -->|"Back Home"| Home
```

---

## 3. Screen Specifications

### Screen 1: `HomeScreen`
- **Header / Hero**:
  - Application Name: **MCQ Exam Scanner**
  - Short description: *"Manage exam answer keys and grade physical MCQ sheets using your camera."*
- **Primary Actions**:
  - Prominent **Scan Exam** button (navigates to `ScanExamScreen`; if 0 answer keys are saved, shows a clear prompt guiding the user to create one first).
  - **Answer Keys** button (shows count badge, e.g. `3 saved`, navigates to `AnswerKeysScreen`).
- **Backend Connection Strip (Compact)**:
  - Displays current Backend URL (e.g., `http://192.168.1.15:8000`) with a quick **Test Connection** pill (`GET /health`) and an **Edit Server IP** modal (`ServerConfigModal`) so connecting a physical Android phone over Wi-Fi is effortless.

---

### Screen 2: `AnswerKeysScreen`
- **Header**: Title `"Answer Keys"` + `"Add Key"` primary button.
- **List Content**:
  - FlatList of saved answer keys sorted by `model_number`:
    - **Exam Model Number** (e.g., `Model 01`)
    - **Question Count** (e.g., `20 Questions`)
    - **Actions**: `Edit` button and `Delete` button (with confirmation alert before deletion).
- **Empty State**:
  - Clean card explaining `"No answer keys saved yet. Create your first exam model key to start grading."`

---

### Screen 3: `AnswerKeyFormScreen` (Create & Edit)
- **Inputs**:
  - **Exam Model Number**: Text input (e.g. `01`), validated for uniqueness (excluding current key when editing) and non-empty.
  - **Question Count**: Numeric input / stepper (`1–40`, default `20`). Changing count dynamically adds/truncates question rows while preserving already-selected answers for overlapping question numbers.
- **Question List**:
  - Scrollable list of `Q1` .. `QN`, each rendering 4 large, tappable pill buttons: `A`, `B`, `C`, `D`.
  - Highlighted selected option; visually marks unanswered questions on validation failure.
- **Progress Indicator**:
  - Shows `"Answered: 16 / 20"` so the user sees immediately if any question is incomplete.
- **Save Action**:
  - Validates: unique model number, valid question count, and 100% of questions assigned an answer (`A/B/C/D`).
  - Saves to `AsyncStorage` and returns to `AnswerKeysScreen`.

---

### Screen 4: `ScanExamScreen`
Two clean states inside one screen:

#### State A: Capture / Select
- **Live Camera Preview** (`CameraView` / camera component) with subtle corner framing guides matching the 4 fiducial markers on the paper sheet.
- **Capture Button** (prominent circular shutter button).
- **Gallery Button** (`"Choose from Gallery"` via image picker).
- Helpful framing tip banner: *"Keep all 4 corner squares inside the frame under even lighting."*

#### State B: Preview & Submit
- Full-screen **Image Preview** of the captured/selected sheet.
- **Retake / Choose Another** button (returns to State A).
- **Grade Sheet** (Confirm) button:
  - Sends `POST /api/scan` with the image and saved `answer_keys`.
  - Displays a clear loading overlay (`"Processing OCR & OMR..."`).
  - On **Success (`200`)**: navigates to `ResultsScreen`.
  - On **Error (`400`/`422`/Network)**: displays an informative error card explaining the exact reason (e.g., missing corner markers, blurry image, unreadable model number, unknown model `'03'`, or unreachable backend IP) and lets the user **Retry** or **Retake Photo**.

---

### Screen 5: `ResultsScreen`
- **Student & Model Header Card**:
  - **Student Name** (with amber `"Needs Review"` badge if `name_needs_review` is true or empty)
  - **Student ID** (shown if extracted)
  - **Detected Exam Model** (e.g. `Model 01`)
- **Score Summary Card**:
  - Prominent **Final Score** (`16 / 20`) and **Percentage** (`80%`)
  - 4 compact stat chips:
    - **Correct**: `16` (green)
    - **Wrong**: `2` (red)
    - **Unanswered**: `1` (gray)
    - **Needs Review**: `1` (amber)
- **Warnings Banner** (if any warnings exist, e.g. low-confidence student name or ambiguous answers).
- **Question-by-Question Breakdown**:
  - List of `Q1..QN` showing:
    - Question number (`Q14`)
    - Detected Answer (`A` or `—` if null)
    - Correct Answer (`C`)
    - Status badge (`Valid / Correct`, `Wrong`, `Unanswered`, `Multiple Marks - Review`, `Uncertain - Review`)
  - Uncertain and multiple-answer rows are visually highlighted in amber so the grader can verify them manually in seconds.
- **Bottom Actions**:
  - **Scan Next Sheet** (returns to `ScanExamScreen`)
  - **Back to Home** (returns to `HomeScreen`)
