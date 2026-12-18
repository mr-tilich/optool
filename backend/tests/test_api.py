from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.database import DEFAULT_SEED_FILE, init_db
from app.excel_parser import parse_excel_workbook
from app.main import app
from app.updater import APP_VERSION, is_newer_version, parse_version


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_path = tmp_path / "test_asus_op.db"
    monkeypatch.setenv("ASUS_OP_DB_PATH", str(db_path))
    monkeypatch.setenv("ASUS_OP_SEED_FILE", str(DEFAULT_SEED_FILE))
    monkeypatch.delenv("ASUS_OP_SKIP_SEED", raising=False)
    init_db(db_path)
    with TestClient(app) as tc:
        yield tc


def test_parse_real_excel_workbook() -> None:
    result = parse_excel_workbook(DEFAULT_SEED_FILE)
    assert result.sheet_name == "All Disti"
    assert len(result.rows) == 215
    assert result.total_qty == 644.0
    assert result.total_revenue == pytest.approx(111950.14, abs=0.01)
    assert result.weeks_covered == ["W01", "W02", "W03"]
    # Verify normalized labels and date parsing on first few rows
    first = result.rows[0]
    assert first.week == "W01"
    assert first.disty == "ECI"
    assert first.invoice_date == "2026-01-02"
    assert first.dealer_name == "PC Parts Extreme"
    assert first.model_name == "B850 MAX GAMING WIFI W"
    assert first.category == "MB"


def test_seeded_health_and_filters(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["row_count"] == 215
    assert body["last_import"]["filename"] == "2026 PSI_ACKH All Disty.xlsx"

    f_resp = client.get("/api/filters")
    assert f_resp.status_code == 200
    f = f_resp.json()
    assert f["weeks"] == ["W01", "W02", "W03"]
    assert f["months"] == ["Jan"]
    assert f["disties"] == ["ECI", "IT"]
    assert len(f["categories"]) == 11
    assert set(f["chipsets"]) == {"5060 8G", "5060TI 16G", "5050"}
    assert f["total_rows"] == 215


def test_dashboard_and_multi_filtering(client: TestClient) -> None:
    resp = client.get("/api/dashboard")
    assert resp.status_code == 200
    dash = resp.json()
    kpis = dash["kpis"]
    assert kpis["line_items"] == 215
    assert kpis["total_qty"] == 644.0
    assert kpis["total_revenue"] == pytest.approx(111950.14, abs=0.01)
    assert kpis["active_dealers"] == 54
    assert kpis["unique_models"] == 89
    assert len(dash["weekly_trend"]) == 3
    assert len(dash["by_disty"]) == 2
    assert len(dash["top_dealers"]) == 10
    assert len(dash["top_models"]) == 10

    # Multi-filter: ECI + W02 + LCD
    filtered = client.get("/api/dashboard", params={"disties": "ECI", "weeks": "W02", "categories": "LCD"}).json()
    assert filtered["kpis"]["line_items"] > 0
    assert filtered["kpis"]["it_revenue"] == 0
    assert len(filtered["by_category"]) == 1
    assert filtered["by_category"][0]["category"] == "LCD"


def test_dealers_models_chipsets_and_drilldowns(client: TestClient) -> None:
    dealers = client.get("/api/dealers").json()
    assert dealers["count"] == 54
    top_dealer = dealers["items"][0]["dealer_name"]

    detail = client.get(f"/api/dealers/{top_dealer}").json()
    assert detail["dealer_name"] == top_dealer
    assert detail["summary"]["total_revenue"] > 0
    assert len(detail["models"]) > 0
    assert len(detail["by_category"]) > 0

    models = client.get("/api/models", params={"categories": "VGA"}).json()
    assert models["count"] > 0
    top_vga = models["items"][0]["model_name"]
    m_detail = client.get(f"/api/models/{top_vga}").json()
    assert m_detail["model_name"] == top_vga
    assert len(m_detail["dealers"]) > 0

    chipsets = client.get("/api/chipsets").json()
    assert chipsets["summary"]["line_items"] == 10
    assert chipsets["summary"]["chipset_count"] == 3
    assert len(chipsets["by_chipset"]) == 3


def test_records_search_and_exports(client: TestClient) -> None:
    rec = client.get("/api/records", params={"q": "RTX5060", "limit": 20}).json()
    assert rec["total"] > 0
    assert all("5060" in r["model_name"] or "5060" in r["chipset"] for r in rec["items"])

    csv_resp = client.get("/api/export/csv", params={"disties": "IT"})
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    lines = csv_resp.text.strip().splitlines()
    assert len(lines) == 82  # header + 81 IT rows

    xlsx_resp = client.get("/api/export/xlsx", params={"weeks": "W01"})
    assert xlsx_resp.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_resp.content))
    assert wb.sheetnames == ["Filtered Sales", "Dealer Summary"]
    assert wb["Filtered Sales"].max_row == 40  # header + 39 W01 rows


def test_import_replace_and_append(client: TestClient) -> None:
    raw_bytes = DEFAULT_SEED_FILE.read_bytes()

    # Replace mode keeps exactly 215 rows
    r1 = client.post(
        "/api/import",
        data={"mode": "replace"},
        files={"file": ("weekly_snapshot.xlsx", raw_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert r1.status_code == 200
    assert r1.json()["total_db_rows"] == 215

    # Append mode doubles to 430 rows
    r2 = client.post(
        "/api/import",
        data={"mode": "append"},
        files={"file": ("weekly_delta.xlsx", raw_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert r2.status_code == 200
    assert r2.json()["total_db_rows"] == 430

    imports = client.get("/api/imports").json()["items"]
    assert len(imports) >= 3


def test_workbench_grouping_and_inline_filters(client: TestClient) -> None:
    # Dealer matrix mode with weekly columns & exact totals
    dm = client.get("/api/workbench", params={"group_by": "dealer"}).json()
    assert dm["weeks"] == ["W01", "W02", "W03"]
    assert dm["totals"]["row_count"] == 54
    assert dm["totals"]["quantity"] == 644.0
    assert dm["totals"]["revenue"] == pytest.approx(111950.14, abs=0.01)
    assert sum(dm["totals"]["week_qty"].values()) == 644.0

    # Inline dealer_q + chipset_q filtering
    gpu = client.get("/api/workbench", params={"group_by": "raw", "chipset_q": "5060"}).json()
    assert gpu["totals"]["row_count"] > 0
    assert all("5060" in (r["chipset"] + r["model_name"]) for r in gpu["items"])

    # Sum by Dealer + Model combined
    both = client.get("/api/workbench", params={"group_by": "dealer_model", "dealer_q": "Nika"}).json()
    assert both["totals"]["row_count"] > 0
    assert all("nika" in r["dealer_name"].lower() for r in both["items"])

    # Weekly report mode
    wk = client.get("/api/workbench", params={"group_by": "weekly"}).json()
    assert len(wk["items"]) == 3
    assert wk["totals"]["quantity"] == 644.0

    # Multi-value filters across Category, Week, and Disty
    multi = client.get(
        "/api/workbench",
        params={"group_by": "raw", "categories": "LCD,VGA", "weeks": "W01,W03", "disties": "ECI,IT"},
    ).json()
    assert multi["totals"]["row_count"] > 0
    assert all(r["category"] in {"LCD", "VGA"} for r in multi["items"])
    assert all(r["week"] in {"W01", "W03"} for r in multi["items"])

    csv_multi = client.get(
        "/api/export/csv",
        params={"categories": "LCD,VGA", "weeks": "W01,W03"},
    )
    assert csv_multi.status_code == 200
    assert len(csv_multi.text.strip().splitlines()) == multi["totals"]["row_count"] + 1


def test_version_and_semver_comparison(client: TestClient) -> None:
    resp = client.get("/api/version")
    assert resp.status_code == 200
    body = resp.json()
    assert body["version"] == APP_VERSION
    assert body["repo"] == "mr-tilich/optool"

    assert parse_version("v0.0.2") == (0, 0, 2)
    assert is_newer_version("v0.0.2", "0.0.1") is True
    assert is_newer_version("0.1.0", "0.0.1") is True
    assert is_newer_version("v0.0.1", "0.0.1") is False
    assert is_newer_version("0.0.0", "0.0.1") is False


def test_weekly_tam_crud_filtering_export_and_persistence(client: TestClient) -> None:
    # 1. Batch upsert Weekly TAM entries (overall ALL + specific categories)
    r_save = client.post(
        "/api/tam",
        json={
            "items": [
                {"week": "W01", "month": "Jan", "category": "ALL", "tam_qty": 300, "notes": "Jan W1 total"},
                {"week": "W02", "month": "Jan", "category": "LCD", "tam_qty": 250, "notes": "LCD market"},
                {"week": "W02", "month": "Jan", "category": "MB", "tam_qty": 120, "notes": "MB market"},
                {"week": "w4", "month": "Feb", "category": "VGA", "tam_qty": 80, "notes": "Future week"},
            ]
        },
    )
    assert r_save.status_code == 200
    assert r_save.json()["count"] == 4

    # 2. Upsert same (week, category) updates in place without duplicating
    r_upd = client.post(
        "/api/tam",
        json={"week": "W02", "month": "Jan", "category": "LCD", "tam_qty": 400, "notes": "Updated LCD TAM"},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["saved"][0]["tam_qty"] == 400.0

    # 3. Verify all rows & totals + market share math
    all_tam = client.get("/api/tam").json()
    assert all_tam["totals"]["row_count"] == 4
    assert all_tam["totals"]["total_tam"] == pytest.approx(900.0)
    assert all_tam["totals"]["asus_qty"] > 0
    assert all_tam["totals"]["gap"] == pytest.approx(
        all_tam["totals"]["total_tam"] - all_tam["totals"]["asus_qty"], abs=0.01
    )
    expected_share = round(all_tam["totals"]["asus_qty"] / 900.0 * 100, 1)
    assert all_tam["totals"]["market_share_pct"] == expected_share

    # Confirm W04 normalized and appears in filter options
    filters = client.get("/api/filters").json()
    assert "W04" in filters["weeks"]
    assert "Feb" in filters["months"]

    # 4. Multi-select filtering by Week + Category + Disty (including distys alias)
    filtered = client.get(
        "/api/tam",
        params={"weeks": "W02", "categories": "LCD,MB", "distys": "ECI"},
    ).json()
    assert filtered["totals"]["row_count"] == 2
    assert filtered["totals"]["total_tam"] == pytest.approx(520.0)
    assert {r["category"] for r in filtered["items"]} == {"LCD", "MB"}
    # Compare ECI-only vs all disties on W02 LCD+MB
    filtered_all = client.get(
        "/api/tam",
        params={"weeks": "W02", "categories": "LCD,MB"},
    ).json()
    assert filtered["totals"]["asus_qty"] <= filtered_all["totals"]["asus_qty"]

    # 5. TAM persists untouched when replacing the Excel snapshot
    raw_bytes = DEFAULT_SEED_FILE.read_bytes()
    imp = client.post(
        "/api/import",
        data={"mode": "replace"},
        files={"file": ("next_week.xlsx", raw_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert imp.status_code == 200
    after_replace = client.get("/api/tam").json()
    assert after_replace["totals"]["row_count"] == 4
    assert after_replace["totals"]["total_tam"] == pytest.approx(900.0)

    # 6. Export CSV & Excel
    csv_resp = client.get("/api/tam/export", params={"format": "csv", "weeks": "W02"})
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    csv_lines = csv_resp.text.strip().splitlines()
    assert len(csv_lines) == 4  # header + TOTAL + 2 W02 rows

    xlsx_resp = client.get("/api/tam/export", params={"format": "xlsx", "weeks": "W02"})
    assert xlsx_resp.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_resp.content))
    assert wb.sheetnames == ["Weekly TAM Analysis"]
    assert wb["Weekly TAM Analysis"].max_row == 4

    # 7. Delete one entry
    w04_id = next(r["id"] for r in after_replace["items"] if r["week"] == "W04")
    del_resp = client.delete(f"/api/tam/{w04_id}")
    assert del_resp.status_code == 200
    assert client.get("/api/tam").json()["totals"]["row_count"] == 3


def test_empty_database_startup_works_cleanly(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "fresh_user.db"
    monkeypatch.setenv("ASUS_OP_DB_PATH", str(db_path))
    monkeypatch.setenv("ASUS_OP_SKIP_SEED", "1")
    init_db(db_path)
    with TestClient(app) as tc:
        h = tc.get("/api/health").json()
        assert h["status"] == "ok"
        assert h["row_count"] == 0
        wb = tc.get("/api/workbench", params={"group_by": "raw"}).json()
        assert wb["totals"]["row_count"] == 0
        assert wb["items"] == []
