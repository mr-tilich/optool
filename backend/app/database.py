from __future__ import annotations

import os
import sqlite3
import sys
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

if getattr(sys, "frozen", False):
    PROJECT_ROOT = Path(sys.executable).resolve().parent
else:
    PROJECT_ROOT = Path(__file__).resolve().parents[2]

DEFAULT_DATA_DIR = PROJECT_ROOT / "data"
DEFAULT_SEED_FILE = DEFAULT_DATA_DIR / "2026 PSI_ACKH All Disty.xlsx"


def _default_user_db_path() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        return Path(local_app_data) / "ASUS OP System" / "sales.db"
    return Path.home() / ".asus-op-system" / "sales.db"


DEFAULT_DB_PATH = _default_user_db_path()


def get_db_path() -> Path:
    env_path = os.environ.get("ASUS_OP_DB_PATH")
    if env_path:
        path = Path(env_path)
    else:
        path = _default_user_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    path = db_path or get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    mode TEXT NOT NULL CHECK(mode IN ('replace', 'append')),
    row_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    total_qty REAL NOT NULL DEFAULT 0,
    total_revenue REAL NOT NULL DEFAULT 0,
    weeks_covered TEXT NOT NULL DEFAULT '',
    imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    import_id INTEGER NOT NULL,
    week TEXT NOT NULL DEFAULT '',
    week_num INTEGER NOT NULL DEFAULT 999,
    disty TEXT NOT NULL DEFAULT '',
    month TEXT NOT NULL DEFAULT '',
    month_num INTEGER NOT NULL DEFAULT 99,
    invoice_date TEXT NOT NULL DEFAULT '',
    invoice_no TEXT NOT NULL DEFAULT '',
    dealer_raw TEXT NOT NULL DEFAULT '',
    dealer_name TEXT NOT NULL DEFAULT '',
    model_raw TEXT NOT NULL DEFAULT '',
    model_name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL DEFAULT 0,
    unit_price REAL NOT NULL DEFAULT 0,
    revenue REAL NOT NULL DEFAULT 0,
    chipset TEXT NOT NULL DEFAULT '',
    chip_brand TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (import_id) REFERENCES imports(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sales_week ON sales_records(week_num, week);
CREATE INDEX IF NOT EXISTS idx_sales_month ON sales_records(month_num, month);
CREATE INDEX IF NOT EXISTS idx_sales_disty ON sales_records(disty);
CREATE INDEX IF NOT EXISTS idx_sales_category ON sales_records(category);
CREATE INDEX IF NOT EXISTS idx_sales_dealer ON sales_records(dealer_name);
CREATE INDEX IF NOT EXISTS idx_sales_model ON sales_records(model_name);
CREATE INDEX IF NOT EXISTS idx_sales_chipset ON sales_records(chipset);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_date ON sales_records(invoice_date);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_no ON sales_records(invoice_no);

CREATE TABLE IF NOT EXISTS weekly_tam (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week TEXT NOT NULL,
    week_num INTEGER NOT NULL DEFAULT 999,
    month TEXT NOT NULL DEFAULT '',
    month_num INTEGER NOT NULL DEFAULT 99,
    category TEXT NOT NULL DEFAULT 'ALL',
    tam_qty REAL NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(week, category)
);

CREATE INDEX IF NOT EXISTS idx_tam_week ON weekly_tam(week_num, week);
CREATE INDEX IF NOT EXISTS idx_tam_month ON weekly_tam(month_num, month);
CREATE INDEX IF NOT EXISTS idx_tam_category ON weekly_tam(category);
"""


def init_db(db_path: Path | None = None) -> None:
    with db_session(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
