from __future__ import annotations

import os
import sys
from pathlib import Path

import uvicorn

if not getattr(sys, "frozen", False):
    BACKEND_DIR = Path(__file__).resolve().parent
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402


def main() -> None:
    host = os.environ.get("ASUS_OP_HOST", "127.0.0.1")
    port = int(os.environ.get("ASUS_OP_PORT", "8765"))
    # PyInstaller --noconsole sets stdout/stderr to None; disable default TTY log_config safely
    log_config = None if (sys.stdout is None or sys.stderr is None) else uvicorn.config.LOGGING_CONFIG
    uvicorn.run(app, host=host, port=port, log_config=log_config)


if __name__ == "__main__":
    main()
