# MCQ Exam Scanner & Automatic Grading App (Offline Android + Embedded Python)

A standalone **100% offline** Android mobile application for **Optical Mark Recognition (OMR)**, **OCR**, **Exam Sessions Management**, and **Excel (`.xlsx`) Export**, running Python, OpenCV, NumPy, SQLite, `openpyxl`, and Tesseract directly inside the Android APK via **Chaquopy** and **Tesseract4Android** — no external server or Wi-Fi required.

---

## Project Structure

```text
.
├── answer_sheet/
│   ├── sheet_layout.py            # Shared A4 millimeter/pixel layout constants
│   ├── template_generator.py      # Generates standardized printable A4 PDF sheets
│   └── sample_sheet_20q.pdf       # Pre-generated 20-question sample sheet
├── mobile/
│   ├── src/
│   │   ├── screens/               # Exams List, Create Exam, Workspace, Scan, Review, Students, Export
│   │   ├── components/            # QuestionRow, EditableQuestionRow, StatusBadge
│   │   ├── navigation/            # React Navigation Native Stack
│   │   ├── services/api.js        # NativeModules.PythonOmrModule bridge client
│   │   └── storage/               # AsyncStorage helper for standalone keys
│   └── android/
│       └── app/src/main/
│           ├── python/ondevice_engine.py   # Embedded Python 3.10 CV/OMR/SQLite/Excel engine
│           ├── assets/tessdata/eng.traineddata
│           └── java/com/mcqscanner/app/    # Kotlin Chaquopy + Tesseract4Android bridge
├── tests/
│   └── test_ondevice_engine.py    # Offline Python engine + live Tesseract pytest suite
└── README.md
```

---

## 1. Generating Printable Answer Sheets

```bash
".venv/bin/python" answer_sheet/template_generator.py --questions 20 --output answer_sheet/sample_sheet_20q.pdf
```

Supports `1–40` questions per A4 sheet (`20` default), with:
- 4 nested-square bullseye corner markers for perspective correction
- `STUDENT NAME` OCR box
- `EXAM MODEL` OMR bubble choices (`A`, `B`, `C`, `D`)
- `STUDENT ID (6 DIGITS)` OMR bubble grid (`D1–D6`, `0–9`)
- Question answer bubbles (`A–D`)

---

## 2. Building the Standalone Offline Android APK

Prerequisites:
- Node.js 20+, JDK 21, Android SDK (`platforms;android-36`, `build-tools;36.0.0`, `ndk;27.1.12297006`), Python 3.10 (`buildPython` for Chaquopy).

```bash
cd mobile/android
./gradlew assembleRelease --no-daemon
```

Output APK: `mobile/android/app/build/outputs/apk/release/app-release.apk`

Install onto a connected Android phone via USB:
```bash
adb install -r mobile/android/app/build/outputs/apk/release/app-release.apk
```

---

## 3. Running Local Python Engine Tests

```bash
".venv/bin/python" -m pytest tests -v
```
