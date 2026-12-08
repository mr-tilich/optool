from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

EXCEL_ERROR_TOKENS = {
    "#N/A",
    "#REF!",
    "#VALUE!",
    "#DIV/0!",
    "#NAME?",
    "#NUM!",
    "#NULL!",
    "N/A",
}

MONTH_MAP = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}

EXCEL_EPOCH = datetime(1899, 12, 30)


@dataclass
class ParsedRow:
    week: str
    week_num: int
    disty: str
    month: str
    month_num: int
    invoice_date: str
    invoice_no: str
    dealer_raw: str
    dealer_name: str
    model_raw: str
    model_name: str
    category: str
    quantity: float
    unit_price: float
    revenue: float
    chipset: str
    chip_brand: str
    city: str
    region: str


@dataclass
class ParseResult:
    sheet_name: str
    rows: list[ParsedRow]
    skipped_count: int = 0
    warnings: list[str] = field(default_factory=list)

    @property
    def total_qty(self) -> float:
        return round(sum(r.quantity for r in self.rows), 4)

    @property
    def total_revenue(self) -> float:
        return round(sum(r.revenue for r in self.rows), 2)

    @property
    def weeks_covered(self) -> list[str]:
        seen: dict[str, int] = {}
        for r in self.rows:
            if r.week and r.week not in seen:
                seen[r.week] = r.week_num
        return [w for w, _ in sorted(seen.items(), key=lambda x: (x[1], x[0]))]


def _clean_text(val: Any) -> str:
    if val is None:
        return ""
    text = str(val).strip()
    if text.upper() in EXCEL_ERROR_TOKENS:
        return ""
    return text


def _clean_invoice_no(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    return _clean_text(val)


def _to_float(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    text = _clean_text(val).replace(",", "").replace("$", "")
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def _parse_week_num(week: str) -> int:
    m = re.search(r"(\d+)", week)
    return int(m.group(1)) if m else 999


def _parse_month_num(month: str) -> int:
    key = month.strip().lower()
    if key in MONTH_MAP:
        return MONTH_MAP[key]
    m = re.match(r"^(\d{1,2})$", key)
    if m:
        num = int(m.group(1))
        if 1 <= num <= 12:
            return num
    return 99


def _parse_date(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, date):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, (int, float)) and val > 1000:
        try:
            dt = EXCEL_EPOCH + timedelta(days=float(val))
            return dt.strftime("%Y-%m-%d")
        except (OverflowError, ValueError):
            return ""
    text = _clean_text(val)
    if not text:
        return ""
    # Try numeric string serial date
    if re.match(r"^\d{4,6}(\.\d+)?$", text):
        try:
            dt = EXCEL_EPOCH + timedelta(days=float(text))
            return dt.strftime("%Y-%m-%d")
        except (OverflowError, ValueError):
            pass
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%d-%b-%Y", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text[:10], fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return text[:20]


def _normalize_header(h: Any) -> str:
    if h is None:
        return ""
    return re.sub(r"\s+", " ", str(h).strip().lower())


def _select_sheet(wb: Any, preferred_name: str = "All Disti") -> str:
    # Exact match first
    if preferred_name in wb.sheetnames:
        return preferred_name
    # Case-insensitive / trimmed match
    target = preferred_name.strip().lower()
    for name in wb.sheetnames:
        if name.strip().lower() == target:
            return name
    # Fallback: sheet containing "all dist"
    for name in wb.sheetnames:
        low = name.strip().lower()
        if "all dist" in low or "all_dist" in low:
            return name
    raise ValueError(
        f"Could not find sheet '{preferred_name}'. Available sheets: {', '.join(wb.sheetnames)}"
    )


def parse_excel_workbook(
    source: str | Path | bytes,
    preferred_sheet: str = "All Disti",
) -> ParseResult:
    if isinstance(source, bytes):
        stream: Any = io.BytesIO(source)
    else:
        stream = source

    wb = load_workbook(stream, data_only=True, read_only=True)
    try:
        sheet_name = _select_sheet(wb, preferred_sheet)
        ws = wb[sheet_name]

        header_row_idx: int | None = None
        col_map: dict[str, int] = {}
        rows: list[ParsedRow] = []
        skipped_count = 0
        warnings: list[str] = []

        for row_idx, raw_row in enumerate(ws.iter_rows(values_only=True), start=1):
            if header_row_idx is None:
                norm_headers = [_normalize_header(c) for c in raw_row]
                if "dealer name" in norm_headers or "model name" in norm_headers or "quantity" in norm_headers:
                    header_row_idx = row_idx
                    for idx, name in enumerate(norm_headers):
                        if name and name not in col_map:
                            col_map[name] = idx
                continue

            def get_col(*candidates: str) -> Any:
                for cand in candidates:
                    idx = col_map.get(cand)
                    if idx is not None and idx < len(raw_row):
                        return raw_row[idx]
                return None

            # Quick skip for completely blank trailing rows
            if not any(v is not None and str(v).strip() != "" for v in raw_row):
                continue

            dealer_raw = _clean_text(get_col("dealer name"))
            dealer_norm = _clean_text(get_col("dealer name 1", "dealer normalized", "dealer"))
            dealer_name = dealer_norm or dealer_raw

            model_raw = _clean_text(get_col("model name"))
            model_norm = _clean_text(get_col("model name 2", "model normalized", "model"))
            model_name = model_norm or model_raw

            qty_val = _to_float(get_col("quantity", "qty"))
            unit_price_val = _to_float(get_col("unit price", "price"))
            rev_val = _to_float(get_col("revenue", "amount", "total"))

            week = _clean_text(get_col("week"))
            disty = _clean_text(get_col("disty", "distributor"))
            month = _clean_text(get_col("month"))
            invoice_date = _parse_date(get_col("invoice date", "date"))
            invoice_no = _clean_invoice_no(get_col("invoice no.", "invoice no", "invoice"))
            category = _clean_text(get_col("description", "category", "product category"))
            chipset = _clean_text(get_col("chipset"))
            chip_brand = _clean_text(get_col("chip brand", "brand"))
            city = _clean_text(get_col("city"))
            region = _clean_text(get_col("region"))

            # Ignore template / summary / formula-blank rows lacking core transaction fields
            if not dealer_name and not model_name:
                skipped_count += 1
                continue
            if qty_val is None and rev_val is None:
                skipped_count += 1
                continue

            quantity = qty_val if qty_val is not None else 0.0
            unit_price = unit_price_val if unit_price_val is not None else 0.0
            if rev_val is not None:
                revenue = rev_val
            else:
                revenue = round(quantity * unit_price, 2)

            rows.append(
                ParsedRow(
                    week=week,
                    week_num=_parse_week_num(week),
                    disty=disty,
                    month=month,
                    month_num=_parse_month_num(month),
                    invoice_date=invoice_date,
                    invoice_no=invoice_no,
                    dealer_raw=dealer_raw or dealer_name,
                    dealer_name=dealer_name,
                    model_raw=model_raw or model_name,
                    model_name=model_name,
                    category=category or "Uncategorized",
                    quantity=quantity,
                    unit_price=unit_price,
                    revenue=revenue,
                    chipset=chipset,
                    chip_brand=chip_brand,
                    city=city,
                    region=region,
                )
            )

        if header_row_idx is None:
            raise ValueError(f"Could not find header row in sheet '{sheet_name}'.")

        if not rows:
            warnings.append(f"No valid sales rows found in sheet '{sheet_name}'.")

        return ParseResult(
            sheet_name=sheet_name,
            rows=rows,
            skipped_count=skipped_count,
            warnings=warnings,
        )
    finally:
        wb.close()
