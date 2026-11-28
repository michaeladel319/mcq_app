"""Pytest configuration for testing the on-device Python OMR/OCR/Excel engine."""

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
ANDROID_PY_DIR = PROJECT_ROOT / "mobile" / "android" / "app" / "src" / "main" / "python"
ANSWER_SHEET_DIR = PROJECT_ROOT / "answer_sheet"

for p in (str(ANDROID_PY_DIR), str(ANSWER_SHEET_DIR), str(PROJECT_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)
