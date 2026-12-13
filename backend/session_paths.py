"""Locate persistent files when running a side-by-side dashboard update."""
import os
from pathlib import Path

from dotenv import load_dotenv

SOURCE = Path(__file__).resolve().parent
INSTALL = Path(os.environ.get("NATRO_INSTALL_ROOT", SOURCE.parent))
load_dotenv(INSTALL / "backend" / ".env")
DATA = INSTALL / "backend" / Path(os.getenv("NATRO_DATA_DIR") or ".")
