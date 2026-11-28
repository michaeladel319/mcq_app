# Answer Sheet Specification & OMR/OCR Technical Strategy

> **Phase 1 Planning Document** — Covers Sections D (Answer Sheet Specification) and E (OMR/OCR Technical Strategy).

---

## D. Answer Sheet Specification

### 1. Page Format & Single-Source-of-Truth Coordinate System
- **Paper Size**: A4 Portrait (`210.0 mm × 297.0 mm`).
- **Active Reference Frame**: Defined by the centers of **4 corner fiducial markers** placed `15.0 mm` inward from all four page edges:
  - **Top-Left (TL)**: `(15.0 mm, 15.0 mm)` from page top-left
  - **Top-Right (TR)**: `(195.0 mm, 15.0 mm)`
  - **Bottom-Left (BL)**: `(15.0 mm, 282.0 mm)`
  - **Bottom-Right (BR)**: `(195.0 mm, 282.0 mm)`
- **Active Frame Span**: `180.0 mm` (width) × `267.0 mm` (height).
- **Canonical Warped Image Resolution**: `10 px/mm` → **`1800 px × 2670 px`**.
  - Because `1 mm = 10 px` exactly, every layout coordinate `(x_mm, y_mm)` relative to the TL marker center maps deterministically to pixel `(x_mm * 10, y_mm * 10)` in the warped image. Both `answer_sheet/template_generator.py` and `backend/app/utils/sheet_layout.py` import the exact same constants.

### 2. Visual Markers & Page Boundary
1. **4 Corner Nested-Square Bullseye Fiducials**:
   - Centered at TL `(0, 0)`, TR `(180, 0)`, BL `(0, 267)`, BR `(180, 267)` in frame coordinates.
   - Each marker consists of 3 concentric squares:
     - Outer black square: `10.0 mm × 10.0 mm` (`100 × 100 px`)
     - Middle white square: `6.0 mm × 6.0 mm` (`60 × 60 px`)
     - Inner black square: `2.8 mm × 2.8 mm` (`28 × 28 px`)
   - Surrounded by at least a `4.0 mm` white quiet zone so no text or border touches the markers.
2. **Outer Frame Border**:
   - Thin `0.4 mm` solid frame border inset inside the markers (`x = 8..172 mm`, `y = 8..259 mm`) to visually guide the user while framing the camera shot without touching the fiducials.

### 3. Standardized Layout Map (Relative to TL Marker `(0, 0)`)

```text
+---------------------------------------------------------------+ (0,0) TL Bullseye
| [■]              UNIVERSITY MCQ ANSWER SHEET             [■] | (180,0) TR Bullseye
|                                                               |
|  +-----------------------------+  +------------------------+  |
|  | Student Name:               |  | Student ID:            |  |
|  | [                         ] |  | [                    ] |  |
|  +-----------------------------+  +------------------------+  |
|  | Exam Model: [     ]         |  Instructions: Fill dark  |  |
|  +-----------------------------+                           |  |
|---------------------------------------------------------------| y = 66 mm
|  COLUMN 1 (Q1 - Q20)            COLUMN 2 (Q21 - Q40)          |
|      A    B    C    D               A    B    C    D          |
|  1  ( )  ( )  ( )  ( )          21 ( )  ( )  ( )  ( )         |
|  2  ( )  ( )  ( )  ( )          22 ( )  ( )  ( )  ( )         |
|  ...                            ...                           |
| 20  ( )  ( )  ( )  ( )          40 ( )  ( )  ( )  ( )         |
|                                                               |
| [■]                                                      [■] | (180,267) BR Bullseye
+---------------------------------------------------------------+ (0,267) BL Bullseye
```

### 4. Exact Region Coordinates (`frame_mm` / `warped_px`)

#### Student Information & Exam Model Boxes
Printed labels sit **above** each input box so OCR crops only the white interior of the box (with a `2.5 mm` / `25 px` inner margin to exclude the black border stroke).

| Field | Outer Box (`x, y, w, h` in mm) | OCR Crop ROI (`x, y, w, h` in warped px) | Purpose |
|---|---|---|---|
| **Header Title** | `x=16, y=3, w=148, h=11` | N/A | Printed exam header |
| **Student Name** | `x=12, y=22, w=94, h=14` | `(145, 245, 890, 90)` | Printed/handwritten student name (OCR) |
| **Exam Model** | `x=12, y=44, w=50, h=14` | OMR Bubbles `A, B, C, D` at `x=[20, 31, 42, 53] mm`, `y=52.5 mm` | 4-bubble Exam Model selector (`A–D`) |
| **Instructions Box** | `x=12, y=64, w=94, h=29` | N/A | Visual instructions & vector fill examples |
| **Student ID (6 Digits)** | `x=112, y=22, w=58, h=71` | 6 columns (`D1–D6`) × 10 rows (`0–9`) OMR | 6-digit Student ID bubble grid |

#### MCQ Answer Grid (1 to 40 Questions, Default = 20)
- **Column Geometry**:
  - **Column 1 (Q1–Q20)**: Question number right-aligned at `x = 20 mm`; bubbles `A, B, C, D` centered at `x = [30, 43, 56, 69] mm`.
  - **Column 2 (Q21–Q40)**: Question number right-aligned at `x = 102 mm`; bubbles `A, B, C, D` centered at `x = [112, 125, 138, 151] mm`.
- **Row Geometry**:
  - Divider line at `y = 97 mm`; Column headers `A  B  C  D` printed at `y = 104 mm`.
  - Row `r` (`0` to `19`, where `q = 1..20` uses `r = q - 1` in Col 1, and `q = 21..40` uses `r = q - 21` in Col 2):
    - Center `y_mm(r) = 112.0 + r * 7.3` (spans `112.0 mm` to `250.7 mm`, leaving `16.3 mm` bottom margin above BR/BL markers).
    - Warped pixel center: `cy = int(y_mm(r) * 10)`.
- **Bubble Geometry**:
  - Question & Model bubble diameter: `5.0 mm` (`radius R = 25 px` in warped image).
  - Student ID bubble diameter: `4.4 mm` (`radius R = 22 px` in warped image).
  - Horizontal center-to-center pitch: `13.0 mm` (`130 px`, `7.4 mm` clear gap between edges).
  - Vertical center-to-center pitch: `8.6 mm` (`86 px`, `3.0 mm` clear gap between edges).
  - Light option letter (`A`, `B`, `C`, `D`) printed in thin light-gray (`#B0B0B0`) inside or above header so light gray vanishes under thresholding and does not trigger false fills! (In fact, placing `A B C D` only in the column header row + very faint `#CCCCCC` inside each bubble keeps the empty bubble interior nearly `0%` dark after adaptive/Otsu thresholding.)
- **Configurable Question Count**:
  - `GET /api/template?questions=20` prints only questions `1..questions` (default `20`, range `1..40`).
  - Because `Q1..Q20` always occupy fixed Column 1 coordinates and `Q21..Q40` occupy fixed Column 2 coordinates, the OMR coordinates for question `q` never shift when `questions` changes.

---

## E. OMR/OCR Technical Strategy

### Step 1: Image Input Validation
1. Verify MIME type (`image/jpeg`, `image/png`, `image/webp`) and file size (`<= 15 MB`).
2. Decode bytes via `np.frombuffer` + `cv2.imdecode`. Reject invalid/corrupt streams (`400 Bad Request`).
3. Verify dimensions: minimum short side `>= 600 px` and long side `>= 800 px` (`422` if too small).
4. Downscale oversized camera images proportionally only if longest side `> 2400 px` (preserving detail while bounding memory and latency).

### Step 2: Preprocessing & Perspective Correction
1. **Grayscale & Denoising**: Convert BGR → Grayscale, apply `5 × 5` Gaussian blur (`sigma=0`).
2. **Thresholding for Marker Detection**: Compute `cv2.adaptiveThreshold` (`ADAPTIVE_THRESH_GAUSSIAN_C`, `THRESH_BINARY_INV`, `blockSize=31`, `C=10`) so shadows across the desk do not hide corner markers.
3. **Fiducial Marker Detection (Primary Strategy)**:
   - Run `cv2.findContours(..., cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)`.
   - Filter for **3-level nested square contours** (outer square → white child → inner black grandchild):
     - Bounding-box aspect ratio within `[0.70, 1.42]`.
     - Rectangularity (`contourArea / (w * h) > 0.60`).
     - Minimum size (`w >= 14 px`) to reject tiny noise specks.
     - Inner child area ratio roughly matches the bullseye geometry (`0.15..0.55` of outer).
   - Assign candidates to image quadrants (TL, TR, BL, BR). If multiple candidates exist in a quadrant, pick the one closest to the outer corner with highest squareness score.
4. **Fallback Strategy**:
   - If fewer than 4 bullseyes are detected, check for a strong outer page/frame quadrilateral (`approxPolyDP` with 4 vertices covering `> 35%` of image area); if still `< 4` reliable corners, abort immediately with `MISSING_CORNER_MARKERS` (`422`) — never fabricate coordinates.
5. **Perspective Transform**:
   - Compute homography using `cv2.getPerspectiveTransform(src_corners, dst_corners)` where `dst_corners = [(0,0), (1800,0), (0,2670), (1800,2670)]`.
   - Apply `cv2.warpPerspective(..., (1800, 2670), flags=cv2.INTER_CUBIC)`.
6. **Sharpness / Blur Gate**:
   - Compute Variance of Laplacian `cv2.Laplacian(warped_gray, cv2.CV_64F).var()` on the central text/grid region.
   - If variance `< 45.0` (calibrated during real-world testing), reject with `BLURRY_IMAGE` (`422`) and ask the user to retake a steady photo.

### Step 3: OCR — Text Extraction (`pytesseract`)
For each ROI (`exam_model`, `student_name`, `student_id`):
1. **ROI Crop & Border Removal**: Crop strictly inside the printed box (`25 px` inset).
2. **Illumination & Contrast Normalization**:
   - Divide grayscale ROI by a heavy Gaussian blur (`ksize=(51, 51)`) or apply CLAHE to flatten shadows.
   - Upscale `2×` with `cv2.INTER_CUBIC`, add a `20 px` white padding border (Tesseract performs poorly when characters touch image edges), and binarize with Otsu (`THRESH_BINARY | THRESH_OTSU`).
   - Run a small `2 × 2` morphological cleanup if speckled.
3. **Tesseract Invocation**:
   - **`exam_model`**: `--oem 3 --psm 7 -c tessedit_char_whitelist=0123456789` (if numeric model numbers are confirmed; otherwise uppercase alphanumeric whitelist).
   - **`student_name`**: `--oem 3 --psm 7` (English `eng`).
   - **`student_id`**: `--oem 3 --psm 7 -c tessedit_char_whitelist=0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-`.
4. **Confidence Calculation & Review Flags**:
   - Call `pytesseract.image_to_data(..., output_type=Output.DICT)`.
   - Filter tokens with non-empty stripped `text` and `conf >= 0`, and compute character-weighted mean confidence.
   - **Exam Model Gate**:
     - If extracted `exam_model` is empty OR mean confidence `< 60.0` (configurable): do **not** guess; return `422` (`UNREADABLE_MODEL_NUMBER`) with `extracted_text` and `confidence` so the user can retake or verify.
   - **Student Name / ID Review Flag**:
     - If `student_name` is empty or confidence `< 55.0`: attach warning flag `LOW_CONFIDENCE_STUDENT_NAME` and mark `student_info.name_needs_review = true`, while still allowing grading if the model is clearly identified.

### Step 4: OMR — Bubble Detection
To remain resilient to shadows, angled lighting, and differing pen/pencil darkness:
1. **Shadow Normalization**:
   - Take `warped_gray`, estimate background illumination with `cv2.medianBlur(warped_gray, 51)` (or large Gaussian), normalize `norm = cv2.divide(warped_gray, bg, scale=255)`.
2. **Local Question-Row Binarization**:
   - For each question `q`, extract a horizontal strip covering its 4 bubbles (`A, B, C, D`) plus `15 px` padding.
   - Apply `cv2.threshold(strip, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)` **combined with a global minimum-darkness guard** (so an empty white strip doesn't amplify paper grain noise via Otsu!). Specifically: compute `binary = (norm < local_otsu_thresh) & (norm < 185)`. That hybrid rule prevents paper texture on an unanswered row from looking "filled"!
3. **Circular Inner-Mask Scoring**:
   - For each option `opt in ['A', 'B', 'C', 'D']` centered at `(cx, cy)`:
   - Apply a circular mask of radius `r_inner = int(0.76 * R)` (`~21 px`, area `~1385 px`). Using `0.76 * R` excludes the printed outer circle stroke (`R = 28 px`), so empty bubbles score near `0.00–0.06` while filled bubbles score `0.45–0.98`.
   - `fill_ratio[opt] = countNonZero(masked_binary) / mask_area`.
4. **4-State Classification per Question**:
   Using configurable thresholds (`EMPTY_MAX = 0.18`, `FILLED_MIN = 0.38`, `DOMINANCE_DELTA = 0.14`):
   - Partition options into:
     - `filled`: `ratio >= FILLED_MIN`
     - `ambiguous`: `EMPTY_MAX <= ratio < FILLED_MIN`
     - `empty`: `ratio < EMPTY_MAX`
   - Classification rules:
     1. **`unanswered`**: `len(filled) == 0 and len(ambiguous) == 0` → `detected_answer = null`
     2. **`multiple_answers`**: `len(filled) >= 2` → `detected_answer = null`, `requires_review = true`
     3. **`uncertain`**: `len(filled) == 0 and len(ambiguous) >= 1` → `detected_answer = null`, `requires_review = true`
     4. If `len(filled) == 1`:
        - Let `top_opt` have `r1`, second highest have `r2`.
        - If `(r1 - r2) < DOMINANCE_DELTA` (e.g., heavily erased bubble `0.33` next to filled `0.41`): classify as **`uncertain`**, `detected_answer = null`, `requires_review = true`.
        - Otherwise: **`valid`**, `detected_answer = top_opt`, `requires_review = false`.
5. **All-Empty Sheet Guard**:
   - If **all** questions are `unanswered`, include an explicit warning (`NO_MARKED_ANSWERS`) in the response (still returning the `0/N` structured result or flagging clearly so the user knows the sheet appeared blank).

### Step 5: Model Matching & Grading
1. Normalize `detected_model` (strip whitespace). Match against `answer_keys` submitted by the mobile app.
2. If no match exists → return `422` (`UNKNOWN_EXAM_MODEL`) without computing any grade.
3. Grade questions `1..matched_key.question_count`:
   - `valid` & `detected == correct` → `+1` (`is_correct = true`)
   - `valid` & `detected != correct` → `0` (`is_correct = false`)
   - `unanswered` → `0` (`unanswered_count += 1`)
   - `multiple_answers` or `uncertain` → `0` (`review_count += 1`, `requires_review = true`)
4. Compute `final_score`, `total_questions`, and `percentage = round((final_score / total_questions) * 100, 2)`.
