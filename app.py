"""Vercel / WSGI entrypoint that exposes the Flask app from lead_tracker/server.py."""

import sys
from pathlib import Path

LEAD_TRACKER_DIR = Path(__file__).resolve().parent / "lead_tracker"
if str(LEAD_TRACKER_DIR) not in sys.path:
    sys.path.insert(0, str(LEAD_TRACKER_DIR))

from server import app  # noqa: E402, F401
