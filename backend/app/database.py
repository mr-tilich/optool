from __future__ import annotations

import hashlib
import os
import sqlite3
import sys
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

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


def build_row_base_key(
    *,
    week: Any,
    disty: Any,
    month: Any,
    invoice_date: Any,
    invoice_no: Any,
    dealer_name: Any,
    model_name: Any,
    category: Any,
    quantity: Any,
    unit_price: Any,
    revenue: Any,
) -> str:
    def _t(v: Any) -> str:
        return str(v or "").strip().lower()

    qty_s = f"{float(quantity or 0):.4f}"
    price_s = f"{float(unit_price or 0):.2f}"
    rev_s = f"{float(revenue or 0):.2f}"
    return "|".join(
        [
            _t(week),
            _t(disty),
            _t(month),
            _t(invoice_date),
            _t(invoice_no),
            _t(dealer_name),
            _t(model_name),
            _t(category),
            qty_s,
            price_s,
            rev_s,
        ]
    )


def compute_row_fingerprint(base_key: str, occurrence_index: int = 0) -> str:
    payload = f"{base_key}#{occurrence_index}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    sheet_name TEXT NOT NULL,
    mode TEXT NOT NULL CHECK(mode IN ('merge', 'replace', 'append')),
    row_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    total_qty REAL NOT NULL DEFAULT 0,
    total_revenue REAL NOT NULL DEFAULT 0,
    weeks_covered TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT '',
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
    row_fingerprint TEXT NOT NULL DEFAULT '',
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


def _migrate_imports_table(conn: sqlite3.Connection) -> None:
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'imports'"
    ).fetchone()
    if not row or not row[0]:
        return
    ddl = str(row[0])
    cols = {r[1] for r in conn.execute("PRAGMA table_info(imports)").fetchall()}
    needs_rebuild = (
        "'merge'" not in ddl
        or "duplicate_count" not in cols
        or "file_path" not in cols
    )
    if not needs_rebuild:
        return

    dup_expr = "duplicate_count" if "duplicate_count" in cols else "0"
    path_expr = "file_path" if "file_path" in cols else "''"

    # PRAGMA foreign_keys only takes effect outside a transaction; using imports_new -> drop -> rename
    # avoids SQLite 3.26+ rewriting sales_records's FOREIGN KEY reference to a temp table name.
    conn.commit()
    conn.execute("PRAGMA foreign_keys=OFF;")
    try:
        conn.execute("DROP TABLE IF EXISTS imports_new;")
        conn.execute(
            """
            CREATE TABLE imports_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                sheet_name TEXT NOT NULL,
                mode TEXT NOT NULL CHECK(mode IN ('merge', 'replace', 'append')),
                row_count INTEGER NOT NULL DEFAULT 0,
                skipped_count INTEGER NOT NULL DEFAULT 0,
                duplicate_count INTEGER NOT NULL DEFAULT 0,
                total_qty REAL NOT NULL DEFAULT 0,
                total_revenue REAL NOT NULL DEFAULT 0,
                weeks_covered TEXT NOT NULL DEFAULT '',
                file_path TEXT NOT NULL DEFAULT '',
                imported_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        conn.execute(
            f"""
            INSERT INTO imports_new (
                id, filename, sheet_name, mode, row_count, skipped_count,
                duplicate_count, total_qty, total_revenue, weeks_covered,
                file_path, imported_at
            )
            SELECT
                id, filename, sheet_name, mode, row_count, skipped_count,
                {dup_expr}, total_qty, total_revenue, weeks_covered,
                {path_expr}, imported_at
            FROM imports;
            """
        )
        conn.execute("DROP TABLE imports;")
        conn.execute("ALTER TABLE imports_new RENAME TO imports;")
        conn.commit()
    finally:
        conn.execute("PRAGMA foreign_keys=ON;")


def _migrate_sales_fingerprints(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(sales_records)").fetchall()}
    if "row_fingerprint" not in cols:
        conn.execute(
            "ALTER TABLE sales_records ADD COLUMN row_fingerprint TEXT NOT NULL DEFAULT ''"
        )

    missing = conn.execute(
        """
        SELECT id, week, disty, month, invoice_date, invoice_no,
               dealer_name, model_name, category, quantity, unit_price, revenue
        FROM sales_records
        WHERE row_fingerprint IS NULL OR row_fingerprint = ''
        ORDER BY id ASC
        """
    ).fetchall()

    if missing:
        existing_fps = {
            r[0]
            for r in conn.execute(
                "SELECT row_fingerprint FROM sales_records WHERE row_fingerprint != ''"
            ).fetchall()
        }
        seen_counts: dict[str, int] = {}
        updates: list[tuple[str, int]] = []
        for r in missing:
            base_key = build_row_base_key(
                week=r["week"],
                disty=r["disty"],
                month=r["month"],
                invoice_date=r["invoice_date"],
                invoice_no=r["invoice_no"],
                dealer_name=r["dealer_name"],
                model_name=r["model_name"],
                category=r["category"],
                quantity=r["quantity"],
                unit_price=r["unit_price"],
                revenue=r["revenue"],
            )
            occ = seen_counts.get(base_key, 0)
            fp = compute_row_fingerprint(base_key, occ)
            while fp in existing_fps:
                occ += 1
                fp = compute_row_fingerprint(base_key, occ)
            seen_counts[base_key] = occ + 1
            existing_fps.add(fp)
            updates.append((fp, r["id"]))

        conn.executemany(
            "UPDATE sales_records SET row_fingerprint = ? WHERE id = ?",
            updates,
        )

    conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_row_fingerprint
        ON sales_records(row_fingerprint)
        WHERE row_fingerprint != '';
        """
    )


def _seed_settings_from_latest_import(conn: sqlite3.Connection) -> None:
    existing = conn.execute(
        "SELECT value FROM app_settings WHERE key = 'last_file_name'"
    ).fetchone()
    if existing and existing[0]:
        return
    latest = conn.execute(
        "SELECT filename, sheet_name, mode, weeks_covered, imported_at FROM imports ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if not latest:
        return
    pairs = [
        ("last_file_name", latest["filename"] or ""),
        ("last_sheet_name", latest["sheet_name"] or "All Disti"),
        ("last_import_mode", latest["mode"] or "merge"),
        ("last_import_weeks", latest["weeks_covered"] or ""),
        ("last_import_at", latest["imported_at"] or ""),
    ]
    conn.executemany(
        """
        INSERT INTO app_settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
        """,
        pairs,
    )


def init_db(db_path: Path | None = None) -> None:
    with db_session(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        _migrate_imports_table(conn)
        _migrate_sales_fingerprints(conn)
        _seed_settings_from_latest_import(conn)
