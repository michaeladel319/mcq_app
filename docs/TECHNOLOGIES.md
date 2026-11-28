# Technologies Used & Architectural Rationale

This document lists all technologies used in the **MCQ Exam Scanner & Automatic Grading** application (100% offline standalone Android architecture with embedded Python) and explains why each technology was selected.

---

## 1. Mobile Frontend (React Native + Expo)

| Technology | Role in Project | Reason for Choosing |
|---|---|---|
| **React Native (`0.88.1`) + React (`19.3.0`)** | Core cross-platform mobile UI framework rendered natively on Android. | Provides responsive native Android components, smooth list rendering, and direct Native Module bridging (`NativeModules`) to Kotlin/Python. |
| **JavaScript (ES6+)** | Frontend implementation language (no TypeScript). | Matches project requirements for simplicity, fast iteration, and minimal build overhead for a university mini-project. |
| **Expo SDK (`~58.1.0`) & Prebuild** | Project tooling, camera/gallery/file plugins, and native Android project generation (`expo prebuild`). | Accelerates camera, image picker, file-system, and sharing integrations while allowing ejection into a full native Gradle project to embed Python. |
| **Hermes JS Engine** | JavaScript bytecode engine bundled into the Android release APK. | Reduces APK startup time, memory usage, and JS bundle size compared to JSC. |
| **React Navigation (`@react-navigation/native`, `@react-navigation/native-stack`)** | Screen stack routing (`Home` → `CreateExam` / `ExamWorkspace` → `ScanExam` → `StudentReview` → `StudentsList` / `ExportSummary`). | Industry-standard, lightweight native stack navigation that keeps sequential scanning (`Next Student`) smooth and responsive. |
| **Expo Camera (`expo-camera`)** | Live camera viewfinder and shutter capture for physical answer sheets. | Clean declarative `CameraView` API with built-in permission hooks (`useCameraPermissions`). |
| **Expo Image Picker (`expo-image-picker`)** | Selecting pre-captured answer sheet photos from the Android gallery. | Essential fallback and testing convenience alongside live camera capture. |
| **Expo File System (`expo-file-system/legacy`) & Storage Access Framework** | Accessing app cache paths and saving generated `.xlsx` files to user-selected Android folders (`Downloads`, `Documents`, etc.). | Android 11+ scoped storage requires Storage Access Framework (`requestDirectoryPermissionsAsync`) so users can reliably choose where exported Excel files are saved. |
| **Expo Sharing (`expo-sharing`)** | Opening or sharing exported `.xlsx` workbooks via Android's native Share sheet. | Lets instructors immediately open results in Excel/Google Sheets or send them via email/messaging apps. |
| **AsyncStorage (`@react-native-async-storage/async-storage`)** | Lightweight key-value storage for legacy standalone answer keys. | Preserves standalone quick-scan compatibility offline with zero setup. |

---

## 2. Native Android Bridge & Offline OCR

| Technology | Role in Project | Reason for Choosing |
|---|---|---|
| **Kotlin (Android Native Module: `PythonOmrModule`, `PythonOmrPackage`)** | Connects React Native JavaScript to the embedded Python runtime on background I/O threads (`kotlinx-coroutines-android`), and resolves Android `content://` image URIs to readable files. | React Native JS cannot call CPython directly; a single JSON-RPC Kotlin bridge keeps UI non-blocking and avoids dozens of boilerplate native methods. |
| **Chaquopy (`com.chaquo.python:gradle:17.2.0`)** | Embeds a full **CPython 3.10** runtime and Android-compiled Python packages directly inside the Android `.apk`. | Allows running real Python (`cv2`, `numpy`, `openpyxl`, `sqlite3`) 100% locally on the phone with zero external server, zero PC, and zero Wi-Fi. |
| **Tesseract4Android (`cz.adaptech.tesseract4android:tesseract4android-openmp:4.9.0`)** | On-device C++ Tesseract 5 OCR engine compiled for Android (`TessBaseAPI`). | Standard `pytesseract` relies on a desktop `/usr/bin/tesseract` executable that does not exist inside an Android APK; `Tesseract4Android` runs completely offline inside the app via `TesseractOcrHelper.kt`. |
| **Tesseract `eng.traineddata` (`4.0 MB` bundled asset)** | English OCR language model packaged inside `android/app/src/main/assets/tessdata/`. | Guarantees day-one offline Student Name recognition without requiring internet downloads on first launch. |

---

## 3. On-Device Python Engine (`ondevice_engine.py`)

| Technology | Role in Project | Reason for Choosing |
|---|---|---|
| **Python 3.10 (via Chaquopy)** | Executes all computer vision, OMR bubble detection, grading, SQLite session persistence, and Excel export inside the APK. | Prebuilt Android wheels for `opencv-python-headless` (`cp310`) are officially published on Chaquopy PyPI for Python 3.10, keeping the CV/grading code clean and modular. |
| **OpenCV (`opencv-python-headless 4.5.1.48`)** | Image decoding, adaptive thresholding, nested-bullseye contour detection (`RETR_TREE`), perspective homography warp (`1800×2670`), Laplacian blur checking, morphological illumination normalization, and OMR binarization. | Handles camera rotation, perspective tilt, shadows, and uneven lighting accurately without needing GUI/X11 dependencies (`headless` variant). |
| **NumPy (`1.26.2`)** | Fast matrix operations, coordinate ordering, pixel masks, and array math for OpenCV. | Native C-backed array operations keep image warping and 40-question OMR scoring fast on mobile CPUs. |
| **SQLite 3 (Python `sqlite3` built-in)** | Local relational database (`exam_sessions.db` in Android `filesDir`) storing `exams`, `exam_models`, `student_results`, `export_records`, and `schema_migrations`. | Zero-configuration ACID database built into Python; enforces exam isolation, foreign-key cascade deletes, unique Student ID checks per exam, and persistence across app/phone restarts. |
| **OpenPyXL (`openpyxl`)** | Generates formatted multi-sheet Excel (`.xlsx`) workbooks (`Summary` + `Question Details`) with bold frozen headers, borders, auto-filters, column widths, and `0.0%` percentage formatting. | Produces genuine, professionally styled `.xlsx` files directly on-device without cloud APIs. |

---

## 4. Standardized Printable Answer Sheet Tooling (`answer_sheet/`)

| Technology | Role in Project | Reason for Choosing |
|---|---|---|
| **ReportLab (`reportlab`)** | Programmatically generates printable A4 PDF answer sheets (`template_generator.py` / `sample_sheet_20q.pdf`) for 1–40 questions. | Shares exact millimeter-to-pixel constants (`sheet_layout.py` at `10 px/mm`) with the OpenCV pipeline so printed sheets align 1:1 with OMR/OCR regions. |

---

## 5. Build & Automated Testing Tools

| Technology | Role in Project | Reason for Choosing |
|---|---|---|
| **Android SDK (`API 36`) & NDK (`27.1.12297006`) + Gradle (`9.4.1`) + JDK 21** | Compiles Kotlin, React Native Hermes JS bundle, CMake C++ libs, Chaquopy Python packages, and signs the standalone `app-release.apk`. | Required toolchain to package native C++/Python/OCR runtimes into a single self-contained Android APK. |
| **Pytest (`pytest`) + `pdftoppm` + `pytesseract`** | Runs automated end-to-end verification (`tests/test_ondevice_engine.py`) against `ondevice_engine.py` using rendered PDFs, simulated rotation/shadows, live Tesseract OCR, SQLite sessions, and `openpyxl` workbook inspection. | Ensures CV, OMR, OCR, grading, duplicate detection, and Excel output are verified objectively after edits. |
