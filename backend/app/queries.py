from __future__ import annotations

import sqlite3
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .database import build_row_base_key, compute_row_fingerprint
from .excel_parser import ParseResult, _parse_month_num, _parse_week_num


@dataclass
class FilterParams:
    q: str = ""
    dealer_q: str = ""
    model_q: str = ""
    chipset_q: str = ""
    weeks: list[str] = field(default_factory=list)
    months: list[str] = field(default_factory=list)
    disties: list[str] = field(default_factory=list)
    categories: list[str] = field(default_factory=list)
    chipsets: list[str] = field(default_factory=list)
    chip_brands: list[str] = field(default_factory=list)
    dealer: str = ""
    model: str = ""
    date_from: str = ""
    date_to: str = ""


def _build_where(filters: FilterParams) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    q = (filters.q or "").strip()
    if q:
        like = f"%{q}%"
        clauses.append(
            "("
            "dealer_name LIKE ? OR dealer_raw LIKE ? OR "
            "model_name LIKE ? OR model_raw LIKE ? OR "
            "invoice_no LIKE ? OR category LIKE ? OR "
            "chipset LIKE ? OR chip_brand LIKE ? OR "
            "disty LIKE ? OR week LIKE ?"
            ")"
        )
        params.extend([like] * 10)

    dealer_q = (filters.dealer_q or "").strip()
    if dealer_q:
        like = f"%{dealer_q}%"
        clauses.append("(dealer_name LIKE ? OR dealer_raw LIKE ?)")
        params.extend([like, like])

    model_q = (filters.model_q or "").strip()
    if model_q:
        like = f"%{model_q}%"
        clauses.append("(model_name LIKE ? OR model_raw LIKE ?)")
        params.extend([like, like])

    chipset_q = (filters.chipset_q or "").strip()
    if chipset_q:
        like = f"%{chipset_q}%"
        clauses.append("(chipset LIKE ? OR chip_brand LIKE ? OR model_name LIKE ?)")
        params.extend([like, like, like])

    def add_in(col: str, values: list[str]) -> None:
        clean = [v.strip() for v in values if v and v.strip()]
        if clean:
            placeholders = ",".join("?" for _ in clean)
            clauses.append(f"{col} IN ({placeholders})")
            params.extend(clean)

    add_in("week", filters.weeks)
    add_in("month", filters.months)
    add_in("disty", filters.disties)
    add_in("category", filters.categories)
    add_in("chipset", filters.chipsets)
    add_in("chip_brand", filters.chip_brands)

    if filters.dealer and filters.dealer.strip():
        clauses.append("dealer_name = ?")
        params.append(filters.dealer.strip())

    if filters.model and filters.model.strip():
        clauses.append("model_name = ?")
        params.append(filters.model.strip())

    if filters.date_from and filters.date_from.strip():
        clauses.append("invoice_date >= ?")
        params.append(filters.date_from.strip())

    if filters.date_to and filters.date_to.strip():
        clauses.append("invoice_date <= ?")
        params.append(filters.date_to.strip())

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    return where_sql, params


def set_app_settings(conn: sqlite3.Connection, values: dict[str, str]) -> None:
    if not values:
        return
    conn.executemany(
        """
        INSERT INTO app_settings (key, value, updated_at)
        VALUES (?, ?, datetime('now'))
        ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = datetime('now')
        """,
        [(k, str(v)) for k, v in values.items()],
    )


def get_app_settings(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


def import_parsed_rows(
    conn: sqlite3.Connection,
    filename: str,
    result: ParseResult,
    mode: str = "merge",
    file_path: str = "",
) -> dict[str, Any]:
    if mode not in ("merge", "replace", "append"):
        raise ValueError("mode must be 'merge', 'replace', or 'append'")

    # Treat legacy 'append' as smart duplicate-proof 'merge'
    effective_mode = "merge" if mode == "append" else mode

    if effective_mode == "replace":
        conn.execute("DELETE FROM sales_records")
        existing_fps: set[str] = set()
    else:
        existing_fps = {
            r[0]
            for r in conn.execute(
                "SELECT row_fingerprint FROM sales_records WHERE row_fingerprint != ''"
            ).fetchall()
        }

    batch_occ: dict[str, int] = {}
    to_insert: list[tuple[Any, str]] = []
    duplicate_count = 0

    for r in result.rows:
        base_key = build_row_base_key(
            week=r.week,
            disty=r.disty,
            month=r.month,
            invoice_date=r.invoice_date,
            invoice_no=r.invoice_no,
            dealer_name=r.dealer_name,
            model_name=r.model_name,
            category=r.category,
            quantity=r.quantity,
            unit_price=r.unit_price,
            revenue=r.revenue,
        )
        occ = batch_occ.get(base_key, 0)
        batch_occ[base_key] = occ + 1
        fp = compute_row_fingerprint(base_key, occ)
        if fp in existing_fps:
            duplicate_count += 1
            continue
        existing_fps.add(fp)
        to_insert.append((r, fp))

    added_count = len(to_insert)
    added_qty = round(sum(r.quantity for r, _ in to_insert), 4)
    added_rev = round(sum(r.revenue for r, _ in to_insert), 2)
    weeks_str = ", ".join(result.weeks_covered)

    cur = conn.execute(
        """
        INSERT INTO imports (
            filename, sheet_name, mode, row_count, skipped_count,
            duplicate_count, total_qty, total_revenue, weeks_covered, file_path
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            filename,
            result.sheet_name,
            effective_mode,
            added_count,
            result.skipped_count,
            duplicate_count,
            added_qty,
            added_rev,
            weeks_str,
            file_path,
        ),
    )
    import_id = cur.lastrowid

    if to_insert:
        conn.executemany(
            """
            INSERT OR IGNORE INTO sales_records (
                import_id, week, week_num, disty, month, month_num,
                invoice_date, invoice_no, dealer_raw, dealer_name,
                model_raw, model_name, category, quantity, unit_price,
                revenue, chipset, chip_brand, city, region, row_fingerprint
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    import_id,
                    r.week,
                    r.week_num,
                    r.disty,
                    r.month,
                    r.month_num,
                    r.invoice_date,
                    r.invoice_no,
                    r.dealer_raw,
                    r.dealer_name,
                    r.model_raw,
                    r.model_name,
                    r.category,
                    r.quantity,
                    r.unit_price,
                    r.revenue,
                    r.chipset,
                    r.chip_brand,
                    r.city,
                    r.region,
                    fp,
                )
                for r, fp in to_insert
            ],
        )

    total_db_rows = conn.execute("SELECT COUNT(*) FROM sales_records").fetchone()[0]
    row = conn.execute("SELECT * FROM imports WHERE id = ?", (import_id,)).fetchone()

    set_app_settings(
        conn,
        {
            "last_file_name": filename,
            "last_sheet_name": result.sheet_name,
            "last_import_mode": effective_mode,
            "last_import_weeks": weeks_str,
            "last_import_at": row["imported_at"] if row else "",
        },
    )

    return {
        "import": dict(row),
        "added_count": added_count,
        "duplicate_count": duplicate_count,
        "skipped_count": result.skipped_count,
        "parsed_count": len(result.rows),
        "warnings": result.warnings,
        "total_db_rows": total_db_rows,
    }


def get_storage_info(conn: sqlite3.Connection, db_path: Path) -> dict[str, Any]:
    sales_count = conn.execute("SELECT COUNT(*) FROM sales_records").fetchone()[0]
    tam_count = conn.execute("SELECT COUNT(*) FROM weekly_tam").fetchone()[0]
    import_count = conn.execute("SELECT COUNT(*) FROM imports").fetchone()[0]
    settings = get_app_settings(conn)
    latest_imp = conn.execute("SELECT * FROM imports ORDER BY id DESC LIMIT 1").fetchone()

    db_size = 0
    if db_path.exists():
        db_size += db_path.stat().st_size
    wal_path = Path(f"{db_path}-wal")
    if wal_path.exists():
        db_size += wal_path.stat().st_size

    return {
        "db_path": str(db_path),
        "db_dir": str(db_path.parent),
        "db_size_bytes": db_size,
        "sales_count": sales_count,
        "tam_count": tam_count,
        "import_count": import_count,
        "last_file_name": settings.get("last_file_name")
        or (latest_imp["filename"] if latest_imp else ""),
        "last_sheet_name": settings.get("last_sheet_name")
        or (latest_imp["sheet_name"] if latest_imp else "All Disti"),
        "last_import_mode": settings.get("last_import_mode")
        or (latest_imp["mode"] if latest_imp else "merge"),
        "last_import_weeks": settings.get("last_import_weeks")
        or (latest_imp["weeks_covered"] if latest_imp else ""),
        "last_import_at": settings.get("last_import_at")
        or (latest_imp["imported_at"] if latest_imp else ""),
    }


def get_imports(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM imports ORDER BY id DESC LIMIT 50").fetchall()
    return [dict(r) for r in rows]


def get_filter_options(conn: sqlite3.Connection) -> dict[str, Any]:
    weeks = [
        r[0]
        for r in conn.execute(
            """
            SELECT week FROM (
                SELECT week, week_num FROM sales_records WHERE week != ''
                UNION
                SELECT week, week_num FROM weekly_tam WHERE week != ''
            )
            GROUP BY week
            ORDER BY MIN(week_num) ASC, week ASC
            """
        ).fetchall()
    ]
    months = [
        r[0]
        for r in conn.execute(
            """
            SELECT month FROM (
                SELECT month, month_num FROM sales_records WHERE month != ''
                UNION
                SELECT month, month_num FROM weekly_tam WHERE month != ''
            )
            GROUP BY month
            ORDER BY MIN(month_num) ASC, month ASC
            """
        ).fetchall()
    ]
    disties = [
        r[0]
        for r in conn.execute(
            "SELECT DISTINCT disty FROM sales_records WHERE disty != '' ORDER BY disty ASC"
        ).fetchall()
    ]
    categories = [
        r[0]
        for r in conn.execute(
            "SELECT category FROM sales_records WHERE category != '' GROUP BY category ORDER BY SUM(revenue) DESC, category ASC"
        ).fetchall()
    ]
    tam_extra_cats = [
        r[0]
        for r in conn.execute(
            "SELECT DISTINCT category FROM weekly_tam WHERE category != '' AND UPPER(category) != 'ALL' ORDER BY category ASC"
        ).fetchall()
    ]
    for cat in tam_extra_cats:
        if cat not in categories:
            categories.append(cat)
    chipsets = [
        r[0]
        for r in conn.execute(
            "SELECT chipset FROM sales_records WHERE chipset != '' GROUP BY chipset ORDER BY SUM(revenue) DESC, chipset ASC"
        ).fetchall()
    ]
    chip_brands = [
        r[0]
        for r in conn.execute(
            "SELECT DISTINCT chip_brand FROM sales_records WHERE chip_brand != '' ORDER BY chip_brand ASC"
        ).fetchall()
    ]
    bounds = conn.execute(
        """
        SELECT
            COUNT(*) AS total_rows,
            MIN(NULLIF(invoice_date, '')) AS date_min,
            MAX(NULLIF(invoice_date, '')) AS date_max
        FROM sales_records
        """
    ).fetchone()
    last_import_row = conn.execute(
        "SELECT * FROM imports ORDER BY id DESC LIMIT 1"
    ).fetchone()
    tam_count = conn.execute("SELECT COUNT(*) FROM weekly_tam").fetchone()[0]

    return {
        "weeks": weeks,
        "months": months,
        "disties": disties,
        "categories": categories,
        "chipsets": chipsets,
        "chip_brands": chip_brands,
        "total_rows": bounds["total_rows"] if bounds else 0,
        "tam_count": tam_count,
        "date_min": bounds["date_min"] if bounds else None,
        "date_max": bounds["date_max"] if bounds else None,
        "last_import": dict(last_import_row) if last_import_row else None,
    }


def get_dashboard(conn: sqlite3.Connection, filters: FilterParams) -> dict[str, Any]:
    where_sql, params = _build_where(filters)

    kpi_row = conn.execute(
        f"""
        SELECT
            COUNT(*) AS line_items,
            COALESCE(SUM(revenue), 0) AS total_revenue,
            COALESCE(SUM(quantity), 0) AS total_qty,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS active_dealers,
            COUNT(DISTINCT NULLIF(model_name, '')) AS unique_models,
            COUNT(DISTINCT NULLIF(category, '')) AS active_categories,
            COUNT(DISTINCT NULLIF(invoice_no, '')) AS invoice_count,
            COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0) AS eci_revenue,
            COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0) AS it_revenue,
            COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN quantity ELSE 0 END), 0) AS eci_qty,
            COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN quantity ELSE 0 END), 0) AS it_qty
        FROM sales_records
        {where_sql}
        """,
        params,
    ).fetchone()

    total_rev = float(kpi_row["total_revenue"] or 0)
    total_qty = float(kpi_row["total_qty"] or 0)
    avg_unit_price = round(total_rev / total_qty, 2) if total_qty > 0 else 0.0
    avg_order_value = (
        round(total_rev / kpi_row["invoice_count"], 2)
        if kpi_row["invoice_count"] > 0
        else 0.0
    )

    kpis = {
        "line_items": kpi_row["line_items"],
        "total_revenue": round(total_rev, 2),
        "total_qty": round(total_qty, 2),
        "active_dealers": kpi_row["active_dealers"],
        "unique_models": kpi_row["unique_models"],
        "active_categories": kpi_row["active_categories"],
        "invoice_count": kpi_row["invoice_count"],
        "avg_unit_price": avg_unit_price,
        "avg_order_value": avg_order_value,
        "eci_revenue": round(float(kpi_row["eci_revenue"] or 0), 2),
        "it_revenue": round(float(kpi_row["it_revenue"] or 0), 2),
        "eci_qty": round(float(kpi_row["eci_qty"] or 0), 2),
        "it_qty": round(float(kpi_row["it_qty"] or 0), 2),
    }

    weekly_rows = conn.execute(
        f"""
        SELECT
            week,
            week_num,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers,
            COUNT(*) AS line_items,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN quantity ELSE 0 END), 0), 2) AS eci_qty,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN quantity ELSE 0 END), 0), 2) AS it_qty
        FROM sales_records
        {where_sql}
        GROUP BY week, week_num
        ORDER BY week_num ASC, week ASC
        """,
        params,
    ).fetchall()

    monthly_rows = conn.execute(
        f"""
        SELECT
            month,
            month_num,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
        FROM sales_records
        {where_sql}
        GROUP BY month, month_num
        ORDER BY month_num ASC, month ASC
        """,
        params,
    ).fetchall()

    cat_rows = conn.execute(
        f"""
        SELECT
            category,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers,
            COUNT(DISTINCT NULLIF(model_name, '')) AS models,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
        FROM sales_records
        {where_sql}
        GROUP BY category
        ORDER BY revenue DESC, quantity DESC
        """,
        params,
    ).fetchall()
    by_category = []
    for r in cat_rows:
        item = dict(r)
        item["share_pct"] = round((item["revenue"] / total_rev * 100), 1) if total_rev > 0 else 0.0
        by_category.append(item)

    disty_rows = conn.execute(
        f"""
        SELECT
            disty,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers,
            COUNT(DISTINCT NULLIF(model_name, '')) AS models,
            COUNT(*) AS line_items
        FROM sales_records
        {where_sql}
        GROUP BY disty
        ORDER BY revenue DESC
        """,
        params,
    ).fetchall()
    by_disty = []
    for r in disty_rows:
        item = dict(r)
        item["share_pct"] = round((item["revenue"] / total_rev * 100), 1) if total_rev > 0 else 0.0
        by_disty.append(item)

    top_dealers = [
        {
            **dict(r),
            "share_pct": round((float(r["revenue"]) / total_rev * 100), 1) if total_rev > 0 else 0.0,
        }
        for r in conn.execute(
            f"""
            SELECT
                dealer_name,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                COUNT(DISTINCT NULLIF(category, '')) AS categories,
                COUNT(DISTINCT NULLIF(model_name, '')) AS models,
                ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
                ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
            FROM sales_records
            {where_sql}
            GROUP BY dealer_name
            ORDER BY revenue DESC
            LIMIT 10
            """,
            params,
        ).fetchall()
    ]

    top_models = [
        {
            **dict(r),
            "share_pct": round((float(r["revenue"]) / total_rev * 100), 1) if total_rev > 0 else 0.0,
        }
        for r in conn.execute(
            f"""
            SELECT
                model_name,
                MAX(category) AS category,
                MAX(chipset) AS chipset,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers,
                ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price
            FROM sales_records
            {where_sql}
            GROUP BY model_name
            ORDER BY revenue DESC
            LIMIT 10
            """,
            params,
        ).fetchall()
    ]

    return {
        "kpis": kpis,
        "weekly_trend": [dict(r) for r in weekly_rows],
        "monthly_trend": [dict(r) for r in monthly_rows],
        "by_category": by_category,
        "by_disty": by_disty,
        "top_dealers": top_dealers,
        "top_models": top_models,
    }


DEALER_SORT_COLUMNS = {
    "revenue": "revenue",
    "quantity": "quantity",
    "dealer_name": "dealer_name",
    "models_count": "models_count",
    "categories_count": "categories_count",
    "active_weeks": "active_weeks",
    "last_invoice_date": "last_invoice_date",
}


def get_dealers(
    conn: sqlite3.Connection,
    filters: FilterParams,
    sort_by: str = "revenue",
    sort_dir: str = "desc",
) -> dict[str, Any]:
    where_sql, params = _build_where(filters)
    order_col = DEALER_SORT_COLUMNS.get(sort_by, "revenue")
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

    total_rev = float(
        conn.execute(
            f"SELECT COALESCE(SUM(revenue), 0) FROM sales_records {where_sql}", params
        ).fetchone()[0]
        or 0
    )

    rows = conn.execute(
        f"""
        SELECT
            dealer_name,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            COUNT(*) AS line_items,
            COUNT(DISTINCT NULLIF(invoice_no, '')) AS invoices,
            COUNT(DISTINCT NULLIF(model_name, '')) AS models_count,
            COUNT(DISTINCT NULLIF(category, '')) AS categories_count,
            COUNT(DISTINCT NULLIF(week, '')) AS active_weeks,
            GROUP_CONCAT(DISTINCT disty) AS disties,
            GROUP_CONCAT(DISTINCT category) AS categories_list,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue,
            MAX(invoice_date) AS last_invoice_date
        FROM sales_records
        {where_sql}
        GROUP BY dealer_name
        ORDER BY {order_col} {direction}, revenue DESC
        """,
        params,
    ).fetchall()

    # Determine each dealer's top category by revenue
    cat_top_rows = conn.execute(
        f"""
        SELECT dealer_name, category, SUM(revenue) AS rev
        FROM sales_records
        {where_sql}
        GROUP BY dealer_name, category
        ORDER BY dealer_name, rev DESC
        """,
        params,
    ).fetchall()
    top_cat_map: dict[str, str] = {}
    for cr in cat_top_rows:
        if cr["dealer_name"] not in top_cat_map:
            top_cat_map[cr["dealer_name"]] = cr["category"]

    items = []
    for idx, r in enumerate(rows, start=1):
        d = dict(r)
        d["rank"] = idx
        d["share_pct"] = round((d["revenue"] / total_rev * 100), 1) if total_rev > 0 else 0.0
        d["top_category"] = top_cat_map.get(d["dealer_name"], "")
        d["disties"] = sorted([x for x in (d["disties"] or "").split(",") if x])
        items.append(d)

    return {"total_revenue": round(total_rev, 2), "count": len(items), "items": items}


def get_dealer_detail(
    conn: sqlite3.Connection,
    dealer_name: str,
    filters: FilterParams,
) -> dict[str, Any]:
    scoped = FilterParams(
        q=filters.q,
        weeks=filters.weeks,
        months=filters.months,
        disties=filters.disties,
        categories=filters.categories,
        chipsets=filters.chipsets,
        chip_brands=filters.chip_brands,
        dealer=dealer_name,
        model=filters.model,
        date_from=filters.date_from,
        date_to=filters.date_to,
    )
    where_sql, params = _build_where(scoped)

    summary = conn.execute(
        f"""
        SELECT
            COUNT(*) AS line_items,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS total_revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS total_qty,
            COUNT(DISTINCT NULLIF(model_name, '')) AS unique_models,
            COUNT(DISTINCT NULLIF(category, '')) AS categories_count,
            COUNT(DISTINCT NULLIF(invoice_no, '')) AS invoice_count,
            COUNT(DISTINCT NULLIF(week, '')) AS active_weeks,
            MIN(NULLIF(invoice_date, '')) AS first_invoice_date,
            MAX(NULLIF(invoice_date, '')) AS last_invoice_date,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
        FROM sales_records
        {where_sql}
        """,
        params,
    ).fetchone()

    total_rev = float(summary["total_revenue"] or 0)

    by_category = [
        {
            **dict(r),
            "share_pct": round((float(r["revenue"]) / total_rev * 100), 1) if total_rev > 0 else 0.0,
        }
        for r in conn.execute(
            f"""
            SELECT
                category,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                COUNT(DISTINCT NULLIF(model_name, '')) AS models
            FROM sales_records
            {where_sql}
            GROUP BY category
            ORDER BY revenue DESC
            """,
            params,
        ).fetchall()
    ]

    weekly_trend = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                week,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity
            FROM sales_records
            {where_sql}
            GROUP BY week, week_num
            ORDER BY week_num ASC, week ASC
            """,
            params,
        ).fetchall()
    ]

    models = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                model_name,
                MAX(category) AS category,
                MAX(chipset) AS chipset,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
                GROUP_CONCAT(DISTINCT disty) AS disties,
                MAX(invoice_date) AS last_invoice_date
            FROM sales_records
            {where_sql}
            GROUP BY model_name
            ORDER BY revenue DESC, quantity DESC
            """,
            params,
        ).fetchall()
    ]

    invoices = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                id, week, disty, month, invoice_date, invoice_no,
                model_name, category, quantity, unit_price, revenue, chipset
            FROM sales_records
            {where_sql}
            ORDER BY invoice_date DESC, id DESC
            LIMIT 100
            """,
            params,
        ).fetchall()
    ]

    return {
        "dealer_name": dealer_name,
        "summary": dict(summary),
        "by_category": by_category,
        "weekly_trend": weekly_trend,
        "models": models,
        "invoices": invoices,
    }


MODEL_SORT_COLUMNS = {
    "revenue": "revenue",
    "quantity": "quantity",
    "model_name": "model_name",
    "category": "category",
    "avg_unit_price": "avg_unit_price",
    "dealers_count": "dealers_count",
}


def get_models(
    conn: sqlite3.Connection,
    filters: FilterParams,
    sort_by: str = "revenue",
    sort_dir: str = "desc",
) -> dict[str, Any]:
    where_sql, params = _build_where(filters)
    order_col = MODEL_SORT_COLUMNS.get(sort_by, "revenue")
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

    total_rev = float(
        conn.execute(
            f"SELECT COALESCE(SUM(revenue), 0) FROM sales_records {where_sql}", params
        ).fetchone()[0]
        or 0
    )

    rows = conn.execute(
        f"""
        SELECT
            model_name,
            MAX(category) AS category,
            MAX(chipset) AS chipset,
            MAX(chip_brand) AS chip_brand,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
            ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
            ROUND(MIN(unit_price), 2) AS min_unit_price,
            ROUND(MAX(unit_price), 2) AS max_unit_price,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers_count,
            COUNT(DISTINCT NULLIF(week, '')) AS active_weeks,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN quantity ELSE 0 END), 0), 2) AS eci_qty,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN quantity ELSE 0 END), 0), 2) AS it_qty,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
        FROM sales_records
        {where_sql}
        GROUP BY model_name
        ORDER BY {order_col} {direction}, revenue DESC
        """,
        params,
    ).fetchall()

    items = []
    for idx, r in enumerate(rows, start=1):
        d = dict(r)
        d["rank"] = idx
        d["share_pct"] = round((d["revenue"] / total_rev * 100), 1) if total_rev > 0 else 0.0
        items.append(d)

    return {"total_revenue": round(total_rev, 2), "count": len(items), "items": items}


def get_model_detail(
    conn: sqlite3.Connection,
    model_name: str,
    filters: FilterParams,
) -> dict[str, Any]:
    scoped = FilterParams(
        q=filters.q,
        weeks=filters.weeks,
        months=filters.months,
        disties=filters.disties,
        categories=filters.categories,
        chipsets=filters.chipsets,
        chip_brands=filters.chip_brands,
        dealer=filters.dealer,
        model=model_name,
        date_from=filters.date_from,
        date_to=filters.date_to,
    )
    where_sql, params = _build_where(scoped)

    summary = conn.execute(
        f"""
        SELECT
            MAX(category) AS category,
            MAX(chipset) AS chipset,
            MAX(chip_brand) AS chip_brand,
            COUNT(*) AS line_items,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS total_revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS total_qty,
            ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
            ROUND(MIN(unit_price), 2) AS min_unit_price,
            ROUND(MAX(unit_price), 2) AS max_unit_price,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers_count,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN revenue ELSE 0 END), 0), 2) AS eci_revenue,
            ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN revenue ELSE 0 END), 0), 2) AS it_revenue
        FROM sales_records
        {where_sql}
        """,
        params,
    ).fetchone()

    weekly_trend = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                week,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity
            FROM sales_records
            {where_sql}
            GROUP BY week, week_num
            ORDER BY week_num ASC, week ASC
            """,
            params,
        ).fetchall()
    ]

    dealers = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                dealer_name,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
                GROUP_CONCAT(DISTINCT disty) AS disties,
                MAX(invoice_date) AS last_invoice_date
            FROM sales_records
            {where_sql}
            GROUP BY dealer_name
            ORDER BY revenue DESC, quantity DESC
            """,
            params,
        ).fetchall()
    ]

    return {
        "model_name": model_name,
        "summary": dict(summary),
        "weekly_trend": weekly_trend,
        "dealers": dealers,
    }


def get_chipsets(conn: sqlite3.Connection, filters: FilterParams) -> dict[str, Any]:
    where_sql, params = _build_where(filters)
    chip_clause = "chipset != ''"
    full_where = f"{where_sql} AND {chip_clause}" if where_sql else f"WHERE {chip_clause}"

    summary = conn.execute(
        f"""
        SELECT
            COUNT(*) AS line_items,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS total_revenue,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS total_qty,
            COUNT(DISTINCT chipset) AS chipset_count,
            COUNT(DISTINCT NULLIF(model_name, '')) AS model_count,
            COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealer_count
        FROM sales_records
        {full_where}
        """,
        params,
    ).fetchone()

    total_rev = float(summary["total_revenue"] or 0)

    by_chipset = [
        {
            **dict(r),
            "share_pct": round((float(r["revenue"]) / total_rev * 100), 1) if total_rev > 0 else 0.0,
        }
        for r in conn.execute(
            f"""
            SELECT
                chipset,
                MAX(chip_brand) AS chip_brand,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                COUNT(DISTINCT NULLIF(model_name, '')) AS models_count,
                COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers_count,
                ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
                ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'ECI' THEN quantity ELSE 0 END), 0), 2) AS eci_qty,
                ROUND(COALESCE(SUM(CASE WHEN UPPER(disty) = 'IT' THEN quantity ELSE 0 END), 0), 2) AS it_qty
            FROM sales_records
            {full_where}
            GROUP BY chipset
            ORDER BY revenue DESC, quantity DESC
            """,
            params,
        ).fetchall()
    ]

    by_brand = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                COALESCE(NULLIF(chip_brand, ''), 'Unspecified') AS chip_brand,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                COUNT(DISTINCT chipset) AS chipsets
            FROM sales_records
            {full_where}
            GROUP BY chip_brand
            ORDER BY revenue DESC
            """,
            params,
        ).fetchall()
    ]

    models = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                model_name,
                chipset,
                chip_brand,
                MAX(category) AS category,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue,
                ROUND(CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END, 2) AS avg_unit_price,
                COUNT(DISTINCT NULLIF(dealer_name, '')) AS dealers_count
            FROM sales_records
            {full_where}
            GROUP BY model_name, chipset, chip_brand
            ORDER BY revenue DESC
            """,
            params,
        ).fetchall()
    ]

    dealers = [
        dict(r)
        for r in conn.execute(
            f"""
            SELECT
                dealer_name,
                GROUP_CONCAT(DISTINCT chipset) AS chipsets,
                ROUND(COALESCE(SUM(quantity), 0), 2) AS quantity,
                ROUND(COALESCE(SUM(revenue), 0), 2) AS revenue
            FROM sales_records
            {full_where}
            GROUP BY dealer_name
            ORDER BY revenue DESC
            """,
            params,
        ).fetchall()
    ]

    return {
        "summary": dict(summary),
        "by_chipset": by_chipset,
        "by_brand": by_brand,
        "models": models,
        "dealers": dealers,
    }


RECORD_SORT_COLUMNS = {
    "invoice_date": "invoice_date",
    "week": "week_num",
    "disty": "disty",
    "dealer_name": "dealer_name",
    "model_name": "model_name",
    "category": "category",
    "quantity": "quantity",
    "unit_price": "unit_price",
    "revenue": "revenue",
    "invoice_no": "invoice_no",
}


def get_records(
    conn: sqlite3.Connection,
    filters: FilterParams,
    sort_by: str = "invoice_date",
    sort_dir: str = "desc",
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    where_sql, params = _build_where(filters)
    order_col = RECORD_SORT_COLUMNS.get(sort_by, "invoice_date")
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

    totals = conn.execute(
        f"""
        SELECT
            COUNT(*) AS total,
            ROUND(COALESCE(SUM(quantity), 0), 2) AS total_qty,
            ROUND(COALESCE(SUM(revenue), 0), 2) AS total_revenue
        FROM sales_records
        {where_sql}
        """,
        params,
    ).fetchone()

    rows = conn.execute(
        f"""
        SELECT
            id, week, disty, month, invoice_date, invoice_no,
            dealer_name, dealer_raw, model_name, model_raw,
            category, quantity, unit_price, revenue, chipset, chip_brand
        FROM sales_records
        {where_sql}
        ORDER BY {order_col} {direction}, id DESC
        LIMIT ? OFFSET ?
        """,
        [*params, limit, offset],
    ).fetchall()

    return {
        "total": totals["total"],
        "total_qty": totals["total_qty"],
        "total_revenue": totals["total_revenue"],
        "limit": limit,
        "offset": offset,
        "items": [dict(r) for r in rows],
    }


def get_all_filtered_records(
    conn: sqlite3.Connection,
    filters: FilterParams,
) -> list[dict[str, Any]]:
    where_sql, params = _build_where(filters)
    rows = conn.execute(
        f"""
        SELECT
            week, disty, month, invoice_date, invoice_no,
            dealer_name, model_name, category, quantity,
            unit_price, revenue, chipset, chip_brand
        FROM sales_records
        {where_sql}
        ORDER BY week_num ASC, invoice_date ASC, id ASC
        """,
        params,
    ).fetchall()
    return [dict(r) for r in rows]


def get_workbench(
    conn: sqlite3.Connection,
    filters: FilterParams,
    group_by: str = "raw",
) -> dict[str, Any]:
    """
    Returns high-density Excel-style table data with dynamic weekly columns and
    server-computed TOTAL row values for all workbench modes:
      - 'raw': individual invoice lines
      - 'dealer': summed by Dealer (with per-week Qty & Revenue columns)
      - 'model': summed by Model (with per-week Qty & Revenue columns)
      - 'dealer_model': summed by Dealer + Model (when both checkboxes active)
      - 'weekly': weekly summary breakdown
    """
    where_sql, params = _build_where(filters)

    weeks = [
        r[0]
        for r in conn.execute(
            f"SELECT DISTINCT week FROM sales_records {where_sql} ORDER BY week_num ASC, week ASC",
            params,
        ).fetchall()
        if r[0]
    ]

    raw_rows = conn.execute(
        f"""
        SELECT
            id, week, week_num, disty, month, invoice_date, invoice_no,
            dealer_name, model_name, category, quantity, unit_price,
            revenue, chipset, chip_brand
        FROM sales_records
        {where_sql}
        ORDER BY revenue DESC, id DESC
        """,
        params,
    ).fetchall()

    total_qty = round(sum(float(r["quantity"] or 0) for r in raw_rows), 2)
    total_rev = round(sum(float(r["revenue"] or 0) for r in raw_rows), 2)
    total_eci_qty = round(
        sum(float(r["quantity"] or 0) for r in raw_rows if (r["disty"] or "").upper() == "ECI"),
        2,
    )
    total_it_qty = round(
        sum(float(r["quantity"] or 0) for r in raw_rows if (r["disty"] or "").upper() == "IT"),
        2,
    )
    total_eci_rev = round(
        sum(float(r["revenue"] or 0) for r in raw_rows if (r["disty"] or "").upper() == "ECI"),
        2,
    )
    total_it_rev = round(
        sum(float(r["revenue"] or 0) for r in raw_rows if (r["disty"] or "").upper() == "IT"),
        2,
    )
    week_qty_totals = {w: 0.0 for w in weeks}
    week_rev_totals = {w: 0.0 for w in weeks}
    for r in raw_rows:
        w = r["week"]
        if w in week_qty_totals:
            week_qty_totals[w] = round(week_qty_totals[w] + float(r["quantity"] or 0), 2)
            week_rev_totals[w] = round(week_rev_totals[w] + float(r["revenue"] or 0), 2)

    base_totals: dict[str, Any] = {
        "row_count": len(raw_rows),
        "quantity": total_qty,
        "revenue": total_rev,
        "avg_unit_price": round(total_rev / total_qty, 2) if total_qty > 0 else 0.0,
        "eci_qty": total_eci_qty,
        "it_qty": total_it_qty,
        "eci_revenue": total_eci_rev,
        "it_revenue": total_it_rev,
        "week_qty": week_qty_totals,
        "week_rev": week_rev_totals,
    }

    if group_by == "raw":
        items = [dict(r) for r in raw_rows]
        return {"group_by": "raw", "weeks": weeks, "totals": base_totals, "items": items}

    if group_by == "weekly":
        buckets: dict[str, dict[str, Any]] = {}
        for r in raw_rows:
            w = r["week"] or "Unknown"
            if w not in buckets:
                buckets[w] = {
                    "week": w,
                    "week_num": r["week_num"],
                    "months": set(),
                    "line_items": 0,
                    "dealers": set(),
                    "models": set(),
                    "categories": set(),
                    "quantity": 0.0,
                    "revenue": 0.0,
                    "eci_qty": 0.0,
                    "it_qty": 0.0,
                    "eci_revenue": 0.0,
                    "it_revenue": 0.0,
                }
            b = buckets[w]
            b["line_items"] += 1
            if r["month"]:
                b["months"].add(r["month"])
            if r["dealer_name"]:
                b["dealers"].add(r["dealer_name"])
            if r["model_name"]:
                b["models"].add(r["model_name"])
            if r["category"]:
                b["categories"].add(r["category"])
            q = float(r["quantity"] or 0)
            rev = float(r["revenue"] or 0)
            b["quantity"] += q
            b["revenue"] += rev
            if (r["disty"] or "").upper() == "ECI":
                b["eci_qty"] += q
                b["eci_revenue"] += rev
            elif (r["disty"] or "").upper() == "IT":
                b["it_qty"] += q
                b["it_revenue"] += rev

        items = []
        for b in sorted(buckets.values(), key=lambda x: (x["week_num"], x["week"])):
            qty = round(b["quantity"], 2)
            rev = round(b["revenue"], 2)
            items.append(
                {
                    "week": b["week"],
                    "month": ", ".join(sorted(b["months"])),
                    "line_items": b["line_items"],
                    "dealers_count": len(b["dealers"]),
                    "models_count": len(b["models"]),
                    "categories_count": len(b["categories"]),
                    "quantity": qty,
                    "revenue": rev,
                    "avg_unit_price": round(rev / qty, 2) if qty > 0 else 0.0,
                    "eci_qty": round(b["eci_qty"], 2),
                    "it_qty": round(b["it_qty"], 2),
                    "eci_revenue": round(b["eci_revenue"], 2),
                    "it_revenue": round(b["it_revenue"], 2),
                    "share_pct": round(rev / total_rev * 100, 1) if total_rev > 0 else 0.0,
                }
            )
        base_totals["row_count"] = len(items)
        return {"group_by": "weekly", "weeks": weeks, "totals": base_totals, "items": items}

    # Grouped matrices: dealer, model, or dealer_model
    grouped: dict[tuple[str, ...], dict[str, Any]] = {}
    for r in raw_rows:
        if group_by == "dealer":
            key = (r["dealer_name"],)
        elif group_by == "model":
            key = (r["model_name"],)
        else:
            key = (r["dealer_name"], r["model_name"])

        if key not in grouped:
            grouped[key] = {
                "dealer_name": r["dealer_name"] if group_by in ("dealer", "dealer_model") else "",
                "model_name": r["model_name"] if group_by in ("model", "dealer_model") else "",
                "category": r["category"] or "",
                "chipset": r["chipset"] or "",
                "chip_brand": r["chip_brand"] or "",
                "cat_rev": {},
                "dealers": set(),
                "models": set(),
                "categories": set(),
                "disties": set(),
                "invoices": set(),
                "line_items": 0,
                "quantity": 0.0,
                "revenue": 0.0,
                "eci_qty": 0.0,
                "it_qty": 0.0,
                "eci_revenue": 0.0,
                "it_revenue": 0.0,
                "last_invoice_date": "",
                "week_qty": {w: 0.0 for w in weeks},
                "week_rev": {w: 0.0 for w in weeks},
            }

        g = grouped[key]
        q = float(r["quantity"] or 0)
        rev = float(r["revenue"] or 0)
        g["line_items"] += 1
        g["quantity"] += q
        g["revenue"] += rev
        if r["dealer_name"]:
            g["dealers"].add(r["dealer_name"])
        if r["model_name"]:
            g["models"].add(r["model_name"])
        if r["category"]:
            g["categories"].add(r["category"])
            g["cat_rev"][r["category"]] = g["cat_rev"].get(r["category"], 0.0) + rev
        if r["disty"]:
            g["disties"].add(r["disty"])
        if r["invoice_no"]:
            g["invoices"].add(r["invoice_no"])
        if r["chipset"] and not g["chipset"]:
            g["chipset"] = r["chipset"]
        if r["chip_brand"] and not g["chip_brand"]:
            g["chip_brand"] = r["chip_brand"]
        if r["invoice_date"] and r["invoice_date"] > g["last_invoice_date"]:
            g["last_invoice_date"] = r["invoice_date"]

        if (r["disty"] or "").upper() == "ECI":
            g["eci_qty"] += q
            g["eci_revenue"] += rev
        elif (r["disty"] or "").upper() == "IT":
            g["it_qty"] += q
            g["it_revenue"] += rev

        w = r["week"]
        if w in g["week_qty"]:
            g["week_qty"][w] = round(g["week_qty"][w] + q, 2)
            g["week_rev"][w] = round(g["week_rev"][w] + rev, 2)

    items = []
    for g in sorted(grouped.values(), key=lambda x: (-x["revenue"], -x["quantity"])):
        qty = round(g["quantity"], 2)
        rev = round(g["revenue"], 2)
        top_cat = (
            max(g["cat_rev"].items(), key=lambda kv: kv[1])[0]
            if g["cat_rev"]
            else g["category"]
        )
        items.append(
            {
                "dealer_name": g["dealer_name"],
                "model_name": g["model_name"],
                "category": top_cat,
                "chipset": g["chipset"],
                "chip_brand": g["chip_brand"],
                "disties": ", ".join(sorted(g["disties"])),
                "line_items": g["line_items"],
                "invoices": len(g["invoices"]),
                "dealers_count": len(g["dealers"]),
                "models_count": len(g["models"]),
                "categories_count": len(g["categories"]),
                "quantity": qty,
                "revenue": rev,
                "avg_unit_price": round(rev / qty, 2) if qty > 0 else 0.0,
                "eci_qty": round(g["eci_qty"], 2),
                "it_qty": round(g["it_qty"], 2),
                "eci_revenue": round(g["eci_revenue"], 2),
                "it_revenue": round(g["it_revenue"], 2),
                "share_pct": round(rev / total_rev * 100, 1) if total_rev > 0 else 0.0,
                "last_invoice_date": g["last_invoice_date"],
                "week_qty": g["week_qty"],
                "week_rev": g["week_rev"],
            }
        )

    base_totals["row_count"] = len(items)
    return {"group_by": group_by, "weeks": weeks, "totals": base_totals, "items": items}


def _normalize_tam_week(week: str) -> str:
    w = (week or "").strip()
    if len(w) >= 2 and w[0].lower() == "w" and w[1:].isdigit():
        return f"W{int(w[1:]):02d}"
    return w


def _normalize_tam_category(category: str | None) -> str:
    cat = (category or "").strip()
    if not cat or cat.upper() == "ALL":
        return "ALL"
    return cat


def upsert_tam_entries(
    conn: sqlite3.Connection,
    entries: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    saved: list[dict[str, Any]] = []
    for raw in entries:
        week = _normalize_tam_week(str(raw.get("week") or ""))
        if not week:
            raise ValueError("Week is required for each TAM entry.")
        category = _normalize_tam_category(raw.get("category"))
        month = str(raw.get("month") or "").strip()
        if not month:
            row_m = conn.execute(
                "SELECT month FROM sales_records WHERE week = ? AND month != '' LIMIT 1",
                (week,),
            ).fetchone()
            month = row_m[0] if row_m else ""
        tam_qty = float(raw.get("tam_qty") if raw.get("tam_qty") is not None else 0)
        if tam_qty < 0:
            raise ValueError("TAM quantity must be 0 or greater.")
        notes = str(raw.get("notes") or "").strip()
        week_num = _parse_week_num(week)
        month_num = _parse_month_num(month)

        conn.execute(
            """
            INSERT INTO weekly_tam (
                week, week_num, month, month_num, category, tam_qty, notes, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(week, category) DO UPDATE SET
                week_num = excluded.week_num,
                month = excluded.month,
                month_num = excluded.month_num,
                tam_qty = excluded.tam_qty,
                notes = excluded.notes,
                updated_at = datetime('now')
            """,
            (week, week_num, month, month_num, category, round(tam_qty, 2), notes),
        )
        row = conn.execute(
            "SELECT * FROM weekly_tam WHERE week = ? AND category = ?",
            (week, category),
        ).fetchone()
        if row:
            saved.append(dict(row))
    return saved


def delete_tam_entry(conn: sqlite3.Connection, tam_id: int) -> bool:
    cur = conn.execute("DELETE FROM weekly_tam WHERE id = ?", (tam_id,))
    return cur.rowcount > 0


def get_tam_analysis(
    conn: sqlite3.Connection,
    filters: FilterParams,
) -> dict[str, Any]:
    tam_clauses: list[str] = []
    tam_params: list[Any] = []

    if filters.weeks:
        clean = [w.strip() for w in filters.weeks if w and w.strip()]
        if clean:
            ph = ",".join("?" for _ in clean)
            tam_clauses.append(f"week IN ({ph})")
            tam_params.extend(clean)

    if filters.months:
        clean = [m.strip() for m in filters.months if m and m.strip()]
        if clean:
            ph = ",".join("?" for _ in clean)
            tam_clauses.append(f"month IN ({ph})")
            tam_params.extend(clean)

    if filters.categories:
        clean = [c.strip() for c in filters.categories if c and c.strip()]
        if clean:
            ph = ",".join("?" for _ in clean)
            tam_clauses.append(f"category IN ({ph})")
            tam_params.extend(clean)

    q = (filters.q or "").strip()
    if q:
        like = f"%{q}%"
        tam_clauses.append(
            "(week LIKE ? OR month LIKE ? OR category LIKE ? OR notes LIKE ?)"
        )
        tam_params.extend([like, like, like, like])

    tam_where = f"WHERE {' AND '.join(tam_clauses)}" if tam_clauses else ""

    tam_rows = conn.execute(
        f"""
        SELECT id, week, week_num, month, month_num, category, tam_qty, notes, updated_at
        FROM weekly_tam
        {tam_where}
        ORDER BY week_num ASC, week ASC,
                 CASE WHEN UPPER(category) = 'ALL' THEN 0 ELSE 1 END ASC,
                 category ASC
        """,
        tam_params,
    ).fetchall()

    # Build filtered sales slice (applying disty, dealer/model/chipset, date filters)
    sales_filters = FilterParams(
        q="",
        dealer_q=filters.dealer_q,
        model_q=filters.model_q,
        chipset_q=filters.chipset_q,
        weeks=filters.weeks,
        months=filters.months,
        disties=filters.disties,
        categories=[],  # match per TAM row category (or ALL)
        chipsets=filters.chipsets,
        chip_brands=filters.chip_brands,
        dealer=filters.dealer,
        model=filters.model,
        date_from=filters.date_from,
        date_to=filters.date_to,
    )
    sales_where, sales_params = _build_where(sales_filters)

    sales_by_week_cat: dict[tuple[str, str], tuple[float, float]] = {}
    sales_by_week_all: dict[str, tuple[float, float]] = {}

    for sr in conn.execute(
        f"""
        SELECT
            week,
            category,
            COALESCE(SUM(quantity), 0) AS qty,
            COALESCE(SUM(revenue), 0) AS rev
        FROM sales_records
        {sales_where}
        GROUP BY week, category
        """,
        sales_params,
    ).fetchall():
        w = sr["week"]
        cat = sr["category"]
        qty = float(sr["qty"] or 0)
        rev = float(sr["rev"] or 0)
        sales_by_week_cat[(w, cat)] = (qty, rev)
        prev_q, prev_r = sales_by_week_all.get(w, (0.0, 0.0))
        sales_by_week_all[w] = (prev_q + qty, prev_r + rev)

    items: list[dict[str, Any]] = []
    total_tam = 0.0
    total_asus_qty = 0.0
    total_asus_rev = 0.0

    for tr in tam_rows:
        week = tr["week"]
        cat = tr["category"]
        tam_qty = round(float(tr["tam_qty"] or 0), 2)
        if cat.upper() == "ALL":
            a_qty, a_rev = sales_by_week_all.get(week, (0.0, 0.0))
        else:
            a_qty, a_rev = sales_by_week_cat.get((week, cat), (0.0, 0.0))

        a_qty = round(a_qty, 2)
        a_rev = round(a_rev, 2)
        share_pct = round((a_qty / tam_qty) * 100, 1) if tam_qty > 0 else 0.0
        gap = round(tam_qty - a_qty, 2)

        total_tam += tam_qty
        total_asus_qty += a_qty
        total_asus_rev += a_rev

        items.append(
            {
                "id": tr["id"],
                "week": week,
                "month": tr["month"],
                "category": cat,
                "tam_qty": tam_qty,
                "asus_qty": a_qty,
                "asus_revenue": a_rev,
                "market_share_pct": share_pct,
                "gap": gap,
                "notes": tr["notes"],
                "updated_at": tr["updated_at"],
            }
        )

    total_tam = round(total_tam, 2)
    total_asus_qty = round(total_asus_qty, 2)
    total_asus_rev = round(total_asus_rev, 2)
    total_share = round((total_asus_qty / total_tam) * 100, 1) if total_tam > 0 else 0.0
    total_gap = round(total_tam - total_asus_qty, 2)

    return {
        "totals": {
            "row_count": len(items),
            "total_tam": total_tam,
            "asus_qty": total_asus_qty,
            "asus_revenue": total_asus_rev,
            "market_share_pct": total_share,
            "gap": total_gap,
        },
        "items": items,
    }
