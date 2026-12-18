from __future__ import annotations

import csv
import io
import os
import sqlite3
import subprocess
import tempfile
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel

from .database import DEFAULT_SEED_FILE, db_session, get_db_path, init_db
from .excel_parser import parse_excel_workbook
from .updater import APP_VERSION, GITHUB_REPO, check_for_update, download_manager
from .queries import (
    FilterParams,
    delete_tam_entry,
    get_all_filtered_records,
    get_chipsets,
    get_dashboard,
    get_dealer_detail,
    get_dealers,
    get_filter_options,
    get_imports,
    get_model_detail,
    get_models,
    get_records,
    get_storage_info,
    get_tam_analysis,
    get_workbench,
    import_parsed_rows,
    upsert_tam_entries,
)


def _seed_if_empty() -> None:
    if os.environ.get("ASUS_OP_SKIP_SEED") == "1":
        return
    seed_path = Path(os.environ.get("ASUS_OP_SEED_FILE", str(DEFAULT_SEED_FILE)))
    with db_session() as conn:
        count = conn.execute("SELECT COUNT(*) FROM sales_records").fetchone()[0]
        if count == 0 and seed_path.exists():
            parsed = parse_excel_workbook(seed_path)
            if parsed.rows:
                import_parsed_rows(conn, seed_path.name, parsed, mode="replace")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    _seed_if_empty()
    yield


app = FastAPI(
    title="ASUS OP System Sales Analytics API",
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:1420",
        "http://127.0.0.1:1420",
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _split_csv(val: str | None) -> list[str]:
    if not val:
        return []
    return [part.strip() for part in val.split(",") if part.strip()]


def parse_filters(
    q: str = Query(default="", description="Global search text"),
    dealer_q: str = Query(default="", description="Partial dealer name search"),
    model_q: str = Query(default="", description="Partial model name search"),
    chipset_q: str = Query(default="", description="Partial chipset/GPU search"),
    weeks: str = Query(default="", description="Comma-separated weeks"),
    months: str = Query(default="", description="Comma-separated months"),
    disties: str = Query(default="", description="Comma-separated distributors"),
    distys: str = Query(default="", description="Alias for comma-separated distributors"),
    categories: str = Query(default="", description="Comma-separated product categories"),
    chipsets: str = Query(default="", description="Comma-separated chipsets"),
    chip_brands: str = Query(default="", description="Comma-separated chip brands"),
    dealer: str = Query(default="", description="Exact dealer name filter"),
    model: str = Query(default="", description="Exact model name filter"),
    date_from: str = Query(default="", description="Start invoice date YYYY-MM-DD"),
    date_to: str = Query(default="", description="End invoice date YYYY-MM-DD"),
) -> FilterParams:
    merged_disties = list(dict.fromkeys([*_split_csv(disties), *_split_csv(distys)]))
    return FilterParams(
        q=q,
        dealer_q=dealer_q,
        model_q=model_q,
        chipset_q=chipset_q,
        weeks=_split_csv(weeks),
        months=_split_csv(months),
        disties=merged_disties,
        categories=_split_csv(categories),
        chipsets=_split_csv(chipsets),
        chip_brands=_split_csv(chip_brands),
        dealer=dealer,
        model=model,
        date_from=date_from,
        date_to=date_to,
    )


@app.get("/api/health")
def health() -> dict[str, Any]:
    with db_session() as conn:
        row_count = conn.execute("SELECT COUNT(*) FROM sales_records").fetchone()[0]
        last_import = conn.execute("SELECT * FROM imports ORDER BY id DESC LIMIT 1").fetchone()
    return {
        "status": "ok",
        "version": APP_VERSION,
        "db_path": str(get_db_path()),
        "row_count": row_count,
        "last_import": dict(last_import) if last_import else None,
    }


@app.get("/api/version")
def api_version() -> dict[str, Any]:
    return {
        "version": APP_VERSION,
        "repo": GITHUB_REPO,
        "db_path": str(get_db_path()),
    }


@app.get("/api/update/check")
def api_update_check() -> dict[str, Any]:
    try:
        return check_for_update()
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


class UpdateDownloadRequest(BaseModel):
    download_url: str
    asset_name: str = "ASUS-OP-System-Setup.exe"


@app.post("/api/update/download")
def api_update_download(body: UpdateDownloadRequest) -> dict[str, Any]:
    try:
        return download_manager.start_download(body.download_url, body.asset_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/update/status")
def api_update_status() -> dict[str, Any]:
    return download_manager.get_status()


@app.post("/api/update/install")
def api_update_install() -> dict[str, Any]:
    try:
        return download_manager.launch_installer()
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/filters")
def api_filters() -> dict[str, Any]:
    with db_session() as conn:
        return get_filter_options(conn)


@app.get("/api/dashboard")
def api_dashboard(filters: FilterParams = Depends(parse_filters)) -> dict[str, Any]:
    with db_session() as conn:
        return get_dashboard(conn, filters)


@app.get("/api/dealers")
def api_dealers(
    filters: FilterParams = Depends(parse_filters),
    sort_by: str = Query(default="revenue"),
    sort_dir: str = Query(default="desc"),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_dealers(conn, filters, sort_by=sort_by, sort_dir=sort_dir)


@app.get("/api/dealers/{dealer_name:path}")
def api_dealer_detail(
    dealer_name: str,
    filters: FilterParams = Depends(parse_filters),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_dealer_detail(conn, dealer_name, filters)


@app.get("/api/models")
def api_models(
    filters: FilterParams = Depends(parse_filters),
    sort_by: str = Query(default="revenue"),
    sort_dir: str = Query(default="desc"),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_models(conn, filters, sort_by=sort_by, sort_dir=sort_dir)


@app.get("/api/models/{model_name:path}")
def api_model_detail(
    model_name: str,
    filters: FilterParams = Depends(parse_filters),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_model_detail(conn, model_name, filters)


@app.get("/api/chipsets")
def api_chipsets(filters: FilterParams = Depends(parse_filters)) -> dict[str, Any]:
    with db_session() as conn:
        return get_chipsets(conn, filters)


@app.get("/api/workbench")
def api_workbench(
    filters: FilterParams = Depends(parse_filters),
    group_by: str = Query(default="raw", pattern="^(raw|dealer|model|dealer_model|weekly)$"),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_workbench(conn, filters, group_by=group_by)


class TamEntryInput(BaseModel):
    week: str
    month: str = ""
    category: str = "ALL"
    tam_qty: float
    notes: str = ""


class TamBatchInput(BaseModel):
    items: list[TamEntryInput]


@app.get("/api/tam")
def api_get_tam(filters: FilterParams = Depends(parse_filters)) -> dict[str, Any]:
    with db_session() as conn:
        return get_tam_analysis(conn, filters)


@app.post("/api/tam")
def api_upsert_tam(payload: TamEntryInput | TamBatchInput) -> dict[str, Any]:
    entries = (
        [item.model_dump() for item in payload.items]
        if isinstance(payload, TamBatchInput)
        else [payload.model_dump()]
    )
    if not entries:
        raise HTTPException(status_code=400, detail="At least one TAM entry is required.")
    try:
        with db_session() as conn:
            saved = upsert_tam_entries(conn, entries)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"saved": saved, "count": len(saved)}


@app.delete("/api/tam/{tam_id}")
def api_delete_tam(tam_id: int) -> dict[str, Any]:
    with db_session() as conn:
        deleted = delete_tam_entry(conn, tam_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"TAM entry {tam_id} not found.")
    return {"deleted": True, "id": tam_id}


TAM_EXPORT_COLUMNS = [
    ("week", "Week"),
    ("month", "Month"),
    ("category", "Category"),
    ("tam_qty", "Weekly TAM"),
    ("asus_qty", "ASUS Qty"),
    ("market_share_pct", "Market Share (%)"),
    ("gap", "Gap (TAM - ASUS)"),
    ("asus_revenue", "ASUS Revenue ($)"),
    ("notes", "Notes"),
]


@app.get("/api/tam/export")
def api_export_tam(
    filters: FilterParams = Depends(parse_filters),
    format: str = Query(default="xlsx", pattern="^(csv|xlsx)$"),
) -> StreamingResponse:
    with db_session() as conn:
        data = get_tam_analysis(conn, filters)

    items = data["items"]
    totals = data["totals"]
    stamp = datetime.now().strftime("%Y%m%d_%H%M")

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([label for _, label in TAM_EXPORT_COLUMNS])
        writer.writerow([
            f"TOTAL ({totals['row_count']})",
            "",
            "",
            totals["total_tam"],
            totals["asus_qty"],
            totals["market_share_pct"],
            totals["gap"],
            totals["asus_revenue"],
            "",
        ])
        for r in items:
            writer.writerow([r[key] for key, _ in TAM_EXPORT_COLUMNS])
        filename = f"asus_weekly_tam_{stamp}.csv"
        return StreamingResponse(
            iter([buf.getvalue().encode("utf-8-sig")]),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    wb = Workbook()
    ws = wb.active
    ws.title = "Weekly TAM Analysis"
    header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)
    total_fill = PatternFill(start_color="EAF2FF", end_color="EAF2FF", fill_type="solid")
    total_font = Font(color="1D4ED8", bold=True, size=10)

    ws.append([label for _, label in TAM_EXPORT_COLUMNS])
    for col_idx in range(1, len(TAM_EXPORT_COLUMNS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    ws.append([
        f"TOTAL ({totals['row_count']})",
        "",
        "",
        totals["total_tam"],
        totals["asus_qty"],
        totals["market_share_pct"],
        totals["gap"],
        totals["asus_revenue"],
        "",
    ])
    for col_idx in range(1, len(TAM_EXPORT_COLUMNS) + 1):
        cell = ws.cell(row=2, column=col_idx)
        cell.fill = total_fill
        cell.font = total_font

    for r in items:
        ws.append([r[key] for key, _ in TAM_EXPORT_COLUMNS])

    ws.freeze_panes = "A3"
    ws.auto_filter.ref = ws.dimensions

    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    filename = f"asus_weekly_tam_{stamp}.xlsx"
    return StreamingResponse(
        out,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/records")
def api_records(
    filters: FilterParams = Depends(parse_filters),
    sort_by: str = Query(default="invoice_date"),
    sort_dir: str = Query(default="desc"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    with db_session() as conn:
        return get_records(
            conn,
            filters,
            sort_by=sort_by,
            sort_dir=sort_dir,
            limit=limit,
            offset=offset,
        )


@app.get("/api/imports")
def api_imports() -> dict[str, Any]:
    with db_session() as conn:
        return {"items": get_imports(conn)}


@app.post("/api/import")
async def api_import(
    file: UploadFile = File(...),
    mode: str = Form(default="merge"),
    sheet_name: str = Form(default="All Disti"),
    file_path: str = Form(default=""),
) -> dict[str, Any]:
    if mode not in ("merge", "replace", "append"):
        raise HTTPException(
            status_code=400,
            detail="Mode must be 'merge', 'replace', or 'append'.",
        )

    filename = file.filename or "upload.xlsx"
    if not filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="Please upload an Excel .xlsx file.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        parsed = parse_excel_workbook(content, preferred_sheet=sheet_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to read Excel workbook: {exc}",
        ) from exc

    if not parsed.rows:
        raise HTTPException(
            status_code=400,
            detail=f"No valid sales rows found in sheet '{parsed.sheet_name}'.",
        )

    with db_session() as conn:
        result = import_parsed_rows(
            conn,
            filename,
            parsed,
            mode=mode,
            file_path=file_path.strip(),
        )

    return result


@app.get("/api/storage")
def api_storage() -> dict[str, Any]:
    db_path = get_db_path()
    with db_session(db_path) as conn:
        return get_storage_info(conn, db_path)


@app.post("/api/storage/open-folder")
def api_storage_open_folder() -> dict[str, Any]:
    db_path = get_db_path()
    folder = db_path.parent
    folder.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        if db_path.exists():
            subprocess.Popen(["explorer", f"/select,{db_path}"])
        else:
            os.startfile(str(folder))  # type: ignore[attr-defined]
    return {"opened": True, "db_dir": str(folder), "db_path": str(db_path)}


@app.get("/api/storage/backup")
def api_storage_backup() -> StreamingResponse:
    db_path = get_db_path()
    init_db(db_path)
    tmp_fd, tmp_name = tempfile.mkstemp(prefix="asus_op_backup_", suffix=".db")
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)
    try:
        src = sqlite3.connect(str(db_path))
        dst = sqlite3.connect(str(tmp_path))
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        data = tmp_path.read_bytes()
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    filename = f"asus_op_backup_{stamp}.db"
    return StreamingResponse(
        iter([data]),
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/storage/restore")
async def api_storage_restore(file: UploadFile = File(...)) -> dict[str, Any]:
    content = await file.read()
    if not content or len(content) < 100 or not content.startswith(b"SQLite format 3\x00"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a valid SQLite database backup (.db) file.",
        )

    tmp_fd, tmp_name = tempfile.mkstemp(prefix="asus_op_restore_", suffix=".db")
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)
    try:
        tmp_path.write_bytes(content)

        # Validate SQLite integrity & expected ASUS OP schema
        check_conn = sqlite3.connect(str(tmp_path))
        try:
            integrity = check_conn.execute("PRAGMA integrity_check;").fetchone()
            if not integrity or str(integrity[0]).lower() != "ok":
                raise HTTPException(
                    status_code=400,
                    detail="Uploaded database failed SQLite integrity check.",
                )
            tables = {
                r[0]
                for r in check_conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
                ).fetchall()
            }
            if not ({"sales_records", "weekly_tam"} & tables):
                raise HTTPException(
                    status_code=400,
                    detail="This .db file does not look like an ASUS OP System backup.",
                )
        finally:
            check_conn.close()

        db_path = get_db_path()
        db_path.parent.mkdir(parents=True, exist_ok=True)

        # Save safety backup of current database before restoring
        if db_path.exists():
            safety_path = db_path.with_suffix(".pre_restore.bak")
            cur_src = sqlite3.connect(str(db_path))
            cur_bak = sqlite3.connect(str(safety_path))
            try:
                cur_src.backup(cur_bak)
            finally:
                cur_bak.close()
                cur_src.close()

        # Restore cleanly into active DB via SQLite online backup API
        src_conn = sqlite3.connect(str(tmp_path))
        dst_conn = sqlite3.connect(str(db_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        # Ensure restored backup is upgraded to latest schema (handles v0.0.1/v0.0.2 backups!)
        init_db(db_path)

        with db_session(db_path) as conn:
            storage = get_storage_info(conn, db_path)
        return {"restored": True, "storage": storage}
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


EXPORT_COLUMNS = [
    ("week", "Week"),
    ("disty", "Disty"),
    ("month", "Month"),
    ("invoice_date", "Invoice Date"),
    ("invoice_no", "Invoice No."),
    ("dealer_name", "Dealer"),
    ("model_name", "Model"),
    ("category", "Category"),
    ("quantity", "Quantity"),
    ("unit_price", "Unit Price"),
    ("revenue", "Revenue"),
    ("chipset", "Chipset"),
    ("chip_brand", "Chip Brand"),
]


@app.get("/api/export/csv")
def api_export_csv(filters: FilterParams = Depends(parse_filters)) -> StreamingResponse:
    with db_session() as conn:
        rows = get_all_filtered_records(conn, filters)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([label for _, label in EXPORT_COLUMNS])
    for r in rows:
        writer.writerow([r[key] for key, _ in EXPORT_COLUMNS])

    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    filename = f"asus_sales_export_{stamp}.csv"
    return StreamingResponse(
        iter([buf.getvalue().encode("utf-8-sig")]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/export/xlsx")
def api_export_xlsx(filters: FilterParams = Depends(parse_filters)) -> StreamingResponse:
    with db_session() as conn:
        rows = get_all_filtered_records(conn, filters)
        dealers = get_dealers(conn, filters)["items"]

    wb = Workbook()

    # Sheet 1: Filtered Transactions
    ws = wb.active
    ws.title = "Filtered Sales"
    header_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)

    ws.append([label for _, label in EXPORT_COLUMNS])
    for col_idx in range(1, len(EXPORT_COLUMNS) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for r in rows:
        ws.append([r[key] for key, _ in EXPORT_COLUMNS])

    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    # Sheet 2: Dealer Summary
    ws_d = wb.create_sheet(title="Dealer Summary")
    d_headers = ["Rank", "Dealer", "Revenue ($)", "Units", "Share (%)", "Top Category", "ECI ($)", "IT ($)", "Active Weeks"]
    ws_d.append(d_headers)
    for col_idx in range(1, len(d_headers) + 1):
        cell = ws_d.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for d in dealers:
        ws_d.append([
            d["rank"],
            d["dealer_name"],
            d["revenue"],
            d["quantity"],
            d["share_pct"],
            d["top_category"],
            d["eci_revenue"],
            d["it_revenue"],
            d["active_weeks"],
        ])
    ws_d.freeze_panes = "A2"

    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    filename = f"asus_sales_export_{stamp}.xlsx"
    return StreamingResponse(
        out,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
