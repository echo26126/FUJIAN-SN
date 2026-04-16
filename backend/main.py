import os
import sqlite3
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from ai_analysis import AIAnalysisRequest, AIAnalysisResponse, analyze_request
from excel_engine import ExcelEngine, TemplateParseError, TemplateRecognitionError

load_dotenv()

app = FastAPI(title="福建水泥 AI 价策智联 API (POC)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent


def _normalize_sqlite_url(db_url: str) -> str:
    if not db_url.startswith("sqlite:///"):
        return db_url
    raw_path = db_url.replace("sqlite:///", "", 1)
    if raw_path.startswith("/"):
        return db_url
    absolute_path = (BASE_DIR / raw_path).resolve()
    return f"sqlite:////{absolute_path}"


def _fact_record_count(db_path: Path) -> int:
    if not db_path.exists():
        return 0
    try:
        with sqlite3.connect(db_path) as connection:
            cursor = connection.execute(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='fact_unified_records'"
            )
            if int(cursor.fetchone()[0] or 0) == 0:
                return 0
            return int(connection.execute("SELECT COUNT(*) FROM fact_unified_records").fetchone()[0] or 0)
    except sqlite3.Error:
        return 0


def _resolve_database_url() -> str:
    configured_raw = os.getenv("DATABASE_URL")
    configured_url = _normalize_sqlite_url(configured_raw or "sqlite:///./fj_cement_poc.db")
    auto_pick_database = str(os.getenv("AUTO_PICK_DATABASE", "0")).lower() in {"1", "true", "yes"}
    if not configured_url.startswith("sqlite:///"):
        return configured_url

    configured_path = Path(configured_url.replace("sqlite:////", "/", 1))
    # If DATABASE_URL is explicitly configured, trust it by default to keep demo baseline stable.
    if configured_raw and configured_path.exists() and not auto_pick_database:
        return configured_url

    if _fact_record_count(configured_path) > 0:
        return configured_url

    if not auto_pick_database:
        return configured_url

    best_path = configured_path
    best_count = 0
    for candidate in BASE_DIR.glob("*.db"):
        count = _fact_record_count(candidate)
        if count > best_count:
            best_count = count
            best_path = candidate.resolve()

    if best_count > 0:
        return f"sqlite:////{best_path}"
    return configured_url


DB_URL = _resolve_database_url()
excel_engine = ExcelEngine(DB_URL)


@app.get("/")
def read_root():
    return {"message": "福建水泥 AI 价策智联 API (POC) 已拉起"}


@app.post("/api/data/upload")
async def upload_excel(file: UploadFile = File(...)):
    filename = file.filename or ""
    if not filename.lower().endswith((".xls", ".xlsx")):
        raise HTTPException(status_code=400, detail="仅支持 .xls / .xlsx 文件上传")

    suffix = os.path.splitext(filename)[1] or ".xlsx"
    temp_file = NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        contents = await file.read()
        temp_file.write(contents)
        temp_file.close()
        result = excel_engine.upload_workbook(temp_file.name, filename)
        return {"filename": filename, "result": result}
    except (TemplateRecognitionError, TemplateParseError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if os.path.exists(temp_file.name):
            os.remove(temp_file.name)


@app.get("/api/data/schema")
def get_data_schema():
    return excel_engine.get_schema()


@app.get("/api/data/templates")
def get_templates():
    return {"templates": excel_engine.get_template_catalog()}


@app.get("/api/data/batches")
def get_upload_batches(limit: int = Query(10, ge=1, le=50)):
    return excel_engine.list_upload_batches(limit=limit)


@app.get("/api/data/batches/{batch_id}")
def get_upload_batch_detail(batch_id: str):
    try:
        return excel_engine.get_upload_batch_detail(batch_id)
    except TemplateParseError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/api/data/summary")
def get_data_summary(
    grain: str = Query("day"),
    batch_id: Optional[str] = Query(None),
    template_type: Optional[str] = Query(None),
    metric_name: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "template_type": template_type,
        "metric_name": metric_name,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.query_summary(grain, filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/details")
def get_data_details(
    batch_id: Optional[str] = Query(None),
    template_type: Optional[str] = Query(None),
    metric_name: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    raw_org_name: Optional[str] = Query(None),
    raw_region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    customer_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    limit: int = Query(200, ge=1, le=50000),
    offset: int = Query(0, ge=0),
):
    filters = {
        "batch_id": batch_id,
        "template_type": template_type,
        "metric_name": metric_name,
        "org_name": org_name,
        "region_name": region_name,
        "raw_org_name": raw_org_name,
        "raw_region_name": raw_region_name,
        "product_name": product_name,
        "customer_name": customer_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    return excel_engine.query_details(filters, limit=limit, offset=offset)


@app.get("/api/data/sales-region-breakdown")
def get_sales_region_breakdown(
    raw_region_name: str = Query(...),
    dimension: str = Query("product"),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
):
    filters = {
        "global_year": global_year,
        "global_month": global_month,
        "start_date": start_date,
        "end_date": end_date,
    }
    try:
        return excel_engine.query_sales_region_breakdown(
            raw_region_name=raw_region_name,
            dimension=dimension,
            filters=filters,
            limit=limit,
        )
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/domain-view")
def get_domain_view(
    domain: str = Query(...),
    grain: str = Query("day"),
    batch_id: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.query_domain_view(domain=domain, grain=grain, filters=filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/overview-contract")
def get_overview_contract(
    grain: str = Query("month"),
    batch_id: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.query_overview_contract(grain=grain, filters=filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/ai-office-contract")
def get_ai_office_contract(
    grain: str = Query("month"),
    issue_id: Optional[str] = Query(None),
    batch_id: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "issue_id": issue_id,
        "batch_id": batch_id,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.query_ai_office_contract(grain=grain, filters=filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/sales-l2-contract")
def get_sales_l2_contract(
    region_name: Optional[str] = Query(None),
    raw_region_name: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=1000),
):
    filters = {
        "region_name": region_name,
        "raw_region_name": raw_region_name,
        "global_year": global_year,
        "global_month": global_month,
        "start_date": start_date,
        "end_date": end_date,
    }
    return excel_engine.query_sales_l2_contract(filters=filters, limit=limit)


@app.get("/api/data/sales-l3-contract")
def get_sales_l3_contract(
    region_name: Optional[str] = Query(None),
    raw_region_name: Optional[str] = Query(None),
    model_spec_name: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(200, ge=1, le=1000),
):
    filters = {
        "region_name": region_name,
        "raw_region_name": raw_region_name,
        "model_spec_name": model_spec_name,
        "global_year": global_year,
        "global_month": global_month,
        "start_date": start_date,
        "end_date": end_date,
    }
    return excel_engine.query_sales_l3_contract(filters=filters, limit=limit)


@app.get("/api/data/sales-flow-contract")
def get_sales_flow_contract(
    model_spec_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    raw_region_name: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(3000, ge=1, le=5000),
):
    filters = {
        "model_spec_name": model_spec_name,
        "region_name": region_name,
        "raw_region_name": raw_region_name,
        "global_year": global_year,
        "global_month": global_month,
        "start_date": start_date,
        "end_date": end_date,
    }
    return excel_engine.query_sales_flow_contract(filters=filters, limit=limit)


@app.get("/api/data/sales-dashboard-contract")
def get_sales_dashboard_contract(
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "global_year": global_year,
        "global_month": global_month,
    }
    return excel_engine.query_sales_dashboard_contract(filters=filters)


@app.get("/api/data/inventory-dashboard-contract")
def get_inventory_dashboard_contract(
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "global_year": global_year,
        "global_month": global_month,
    }
    return excel_engine.query_inventory_dashboard_contract(filters=filters)


@app.get("/api/data/production-dashboard-contract")
def get_production_dashboard_contract(
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "global_year": global_year,
        "global_month": global_month,
    }
    return excel_engine.query_production_dashboard_contract(filters=filters)


@app.get("/api/data/pricing-dashboard-contract")
def get_pricing_dashboard_contract(
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "global_year": global_year,
        "global_month": global_month,
    }
    return excel_engine.query_pricing_dashboard_contract(filters=filters)


@app.get("/api/data/time-options")
def get_time_options(
    batch_id: Optional[str] = Query(None),
    template_type: Optional[str] = Query(None),
    metric_name: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "template_type": template_type,
        "metric_name": metric_name,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
    }
    return excel_engine.get_time_options(filters)


@app.get("/api/data/gis-mapping")
def get_gis_mapping(
    grain: str = Query("month"),
    batch_id: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.query_gis_mapping(grain=grain, filters=filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/data/ai-context")
def get_ai_context(
    tab: str = Query(...),
    time_grain: str = Query("day"),
    drill_level: str = Query("L1"),
    batch_id: Optional[str] = Query(None),
    org_name: Optional[str] = Query(None),
    region_name: Optional[str] = Query(None),
    product_name: Optional[str] = Query(None),
    inventory_category: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
    detail_limit: int = Query(5, ge=1, le=20),
):
    filters = {
        "batch_id": batch_id,
        "org_name": org_name,
        "region_name": region_name,
        "product_name": product_name,
        "inventory_category": inventory_category,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.build_ai_context_payload(
            tab=tab,
            time_grain=time_grain,
            drill_level=drill_level,
            filters=filters,
            detail_limit=detail_limit,
        )
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/dashboard/stats")
def get_dashboard_stats(
    grain: str = Query("day"),
    batch_id: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    global_year: Optional[int] = Query(None),
    global_month: Optional[int] = Query(None),
):
    filters = {
        "batch_id": batch_id,
        "start_date": start_date,
        "end_date": end_date,
        "global_year": global_year,
        "global_month": global_month,
    }
    try:
        return excel_engine.get_dashboard_stats(grain, filters=filters)
    except TemplateParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/ai/analyze", response_model=AIAnalysisResponse)
async def analyze_data(data: AIAnalysisRequest):
    return analyze_request(data)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
