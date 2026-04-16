import json
import re
import uuid
from collections import OrderedDict
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from sqlalchemy import create_engine, inspect


class ExcelEngineError(Exception):
    pass


class TemplateRecognitionError(ExcelEngineError):
    pass


class TemplateParseError(ExcelEngineError):
    pass


class ExcelEngine:
    def __init__(self, db_url: str):
        engine_kwargs: Dict[str, Any] = {}
        if db_url.startswith("sqlite:"):
            engine_kwargs["connect_args"] = {"timeout": 60}
        self.engine = create_engine(db_url, **engine_kwargs)
        self._records_cache: Optional[pd.DataFrame] = None
        self._filtered_records_cache: "OrderedDict[str, pd.DataFrame]" = OrderedDict()
        self._filtered_records_cache_limit = 24
        self.standard_products = ["P.O 52.5", "P.C 42.5", "P.O 42.5R", "M32.5", "P.O 42.5", "熟料"]
        self.standard_orgs = ["福州炼石", "福建永安建福", "安砂建福", "宁德建福", "泉州建福"]
        self.standard_inventory_categories = ["水泥库存", "熟料库存"]
        self.standard_regions = ["福州", "南平", "宁德", "三明", "莆田", "泉州", "厦漳"]
        self.template_registry = {
            "sales_data": {
                "template_name": "12月销售数据.xls",
                "stability": "稳定",
                "risk_level": "低",
                "recognized_by": ["文件名", "列头签名"],
                "risk_notes": [],
            },
            "sales_order": {
                "template_name": "12月销售订单数据.xls",
                "stability": "稳定",
                "risk_level": "低",
                "recognized_by": ["文件名", "列头签名"],
                "risk_notes": [],
            },
            "production_daily": {
                "template_name": "福建水泥2025年12月生产日报表.xlsx",
                "stability": "有风险",
                "risk_level": "中",
                "recognized_by": ["文件名", "sheet签名"],
                "risk_notes": ["存在隐藏 sheet 和合并单元格，库存部分依赖行位置信息解析。"],
            },
            "operations_plan": {
                "template_name": "福建水泥2025年生产运营.xlsx",
                "stability": "稳定",
                "risk_level": "低",
                "recognized_by": ["文件名", "sheet签名"],
                "risk_notes": [],
            },
            "market_price": {
                "template_name": "市场价格模板.xlsx",
                "stability": "稳定",
                "risk_level": "低",
                "recognized_by": ["文件名", "列头签名"],
                "risk_notes": [],
            },
            "competitor_price": {
                "template_name": "竞对价格模板.xlsx",
                "stability": "稳定",
                "risk_level": "低",
                "recognized_by": ["文件名", "列头签名"],
                "risk_notes": [],
            },
        }
        self.org_aliases = [
            ("福建永安建福水泥有限公司", "福建永安建福"),
            ("福建永安建福", "福建永安建福"),
            ("永安建福", "福建永安建福"),
            ("永安", "福建永安建福"),
            ("安砂建福", "安砂建福"),
            ("安砂", "安砂建福"),
            ("宁德建福", "宁德建福"),
            ("宁德", "宁德建福"),
            ("金银湖水泥", "泉州建福"),
            ("金银湖", "泉州建福"),
            ("德化分公司", "泉州建福"),
            ("德化", "泉州建福"),
            ("福州炼石水泥有限公司", "福州炼石"),
            ("福州炼石", "福州炼石"),
            ("顺昌炼石", "福州炼石"),
            ("炼石", "福州炼石"),
            ("泉州建福", "泉州建福"),
        ]
        self.region_aliases = [
            ("福州北销售区域", "福州"),
            ("福州南销售区域", "福州"),
            ("福州市", "福州"),
            ("福州", "福州"),
            ("顺昌", "南平"),
            ("南平", "南平"),
            ("宁德", "宁德"),
            ("安砂销售部", "三明"),
            ("三明销售区域", "三明"),
            ("三明市", "三明"),
            ("三明", "三明"),
            ("莆田", "莆田"),
            ("泉州销售区域", "泉州"),
            ("泉州市", "泉州"),
            ("泉州", "泉州"),
            ("德化", "泉州"),
            ("厦门", "厦漳"),
            ("漳州", "厦漳"),
            ("厦漳", "厦漳"),
        ]
        self.product_aliases = [
            ("熟料", "熟料"),
            ("52.5", "P.O 52.5"),
            ("42.5r", "P.O 42.5R"),
            ("pc42.6", "P.C 42.5"),
            ("pc42.5", "P.C 42.5"),
            ("pp32.5", "M32.5"),
            ("m32.5", "M32.5"),
            ("po42.5", "P.O 42.5"),
            ("42.5", "P.O 42.5"),
        ]
        self.column_aliases = {
            "出库日期": "出库日期",
            "库存组织": "库存组织",
            "部门": "部门",
            "业务员": "业务员",
            "订单客户": "订单客户",
            "开票客户": "开票客户",
            "所属省份": "所属省份",
            "地区分类": "地区分类",
            "客户类型细分": "客户类型细分",
            "到达地": "到达地",
            "运输方式": "运输方式",
            "合同类型": "合同类型",
            "市场类型": "市场类型",
            "销售类型": "销售类型",
            "客户类型": "客户类型",
            "物料名称": "物料名称",
            "型号": "型号",
            "规格": "规格",
            "数量": "数量",
            "含税净价": "含税净价",
            "价税合计": "价税合计",
            "销售组织": "销售组织",
            "订单类型": "订单类型",
            "单据号": "单据号",
            "建创时间": "建创时间",
            "单据日期": "单据日期",
            "客户": "客户",
            "客户销售细分": "客户销售细分",
            "币种": "币种",
            "物料编码": "物料编码",
            "主单位": "主单位",
            "主数量": "主数量",
            "赠品": "赠品",
            "订单状态": "订单状态",
            "出库主数量": "出库主数量",
            "待出库主数量": "待出库主数量",
            "开票主数量": "开票主数量",
            "暂估应收主数量": "暂估应收主数量",
            "暂估应收金额": "暂估应收金额",
            "应收主数量": "应收主数量",
            "应收金额": "应收金额",
            "收款金额": "收款金额",
            "应收余额": "应收余额",
            "成本结算主数量": "成本结算主数量",
            "关闭打开原因": "关闭打开原因",
            "基地": "基地",
            "品种": "品种",
            "项目": "项目",
            "月计划": "月计划",
            "熟料耗": "熟料耗",
            "日期": "日期",
            "时间": "日期",
            "区域名称": "区域名称",
            "区域": "区域名称",
            "市场区域": "区域名称",
            "产品名称": "产品名称",
            "产品": "产品名称",
            "品名": "产品名称",
            "市场价格": "市场价格",
            "市场价": "市场价格",
            "参考市场价": "市场价格",
            "竞对名称": "竞对名称",
            "竞争对手": "竞对名称",
            "竞品名称": "竞对名称",
            "竞对价格": "竞对价格",
            "竞对价": "竞对价格",
            "竞争对手价格": "竞对价格",
            "价格口径": "价格口径",
            "口径": "价格口径",
            "数据来源": "数据来源",
            "来源": "数据来源",
            "备注": "备注",
            "说明": "备注",
            "采集主体": "采集主体",
            "客户类型": "客户类型",
            "渠道类型": "渠道类型",
            "税口径": "税口径",
            "币种": "币种",
        }
        for month in range(1, 13):
            self.column_aliases[f"{month}月"] = f"{month}月"
            self.column_aliases[f"{month}"] = f"{month}"
        self._ensure_tables()

    def upload_workbook(self, file_path: str, source_filename: Optional[str] = None) -> Dict[str, Any]:
        source_name = source_filename or Path(file_path).name
        template_type = self.identify_template(file_path, source_name)
        records, parse_meta = self._parse_template(template_type, file_path, source_name)
        if not records:
            raise TemplateParseError("模板识别成功，但未解析出有效记录。")
        batch_id = uuid.uuid4().hex
        output_fields = self.get_schema()["core_fields"]
        for index, record in enumerate(records, start=1):
            record["batch_id"] = batch_id
            record["record_id"] = f"{batch_id}-{index}"
        detail_df = pd.DataFrame(records)
        batch_df = pd.DataFrame(
            [
                {
                    "batch_id": batch_id,
                    "source_filename": source_name,
                    "template_type": template_type,
                    "template_name": self.template_registry[template_type]["template_name"],
                    "stability": self.template_registry[template_type]["stability"],
                    "risk_level": self.template_registry[template_type]["risk_level"],
                    "recognized_by": ",".join(parse_meta["recognized_by"]),
                    "status": "success",
                    "record_count": len(detail_df),
                    "sheet_summary": json.dumps(parse_meta["sheet_summary"], ensure_ascii=False),
                    "issues": json.dumps(parse_meta["issues"], ensure_ascii=False),
                    "created_at": datetime.now().isoformat(timespec="seconds"),
                }
            ]
        )
        detail_df.to_sql("fact_unified_records", self.engine, if_exists="append", index=False, method="multi", chunksize=1000)
        batch_df.to_sql("upload_batches", self.engine, if_exists="append", index=False, method="multi", chunksize=1000)
        self._invalidate_record_caches()
        self._refresh_dashboard_caches()
        return {
            "status": "success",
            "batch_id": batch_id,
            "template_type": template_type,
            "template_name": self.template_registry[template_type]["template_name"],
            "stability": self.template_registry[template_type]["stability"],
            "risk_level": self.template_registry[template_type]["risk_level"],
            "recognized_by": parse_meta["recognized_by"],
            "record_count": len(detail_df),
            "sheet_summary": parse_meta["sheet_summary"],
            "issues": self._deduplicate(self.template_registry[template_type]["risk_notes"] + parse_meta["issues"]),
            "output_fields": output_fields,
        }

    def identify_template(self, file_path: str, source_filename: Optional[str] = None) -> str:
        source_name = self._clean_text(source_filename or Path(file_path).name)
        if "销售订单" in source_name:
            return "sales_order"
        if "销售数据" in source_name:
            return "sales_data"
        if "生产日报" in source_name:
            return "production_daily"
        if "生产运营" in source_name:
            return "operations_plan"
        if "市场价" in source_name or "市场价格" in source_name:
            return "market_price"
        if "竞对价" in source_name or "竞对价格" in source_name or "竞争对手" in source_name:
            return "competitor_price"
        try:
            xls = pd.ExcelFile(file_path)
            sheet_names = set(xls.sheet_names)
            if {"日销售量", "库存"}.issubset(sheet_names):
                return "production_daily"
            if {"2025年水泥生产计划", "2025年熟料消耗计划", "2025年熟料调拨计划"}.issubset(sheet_names):
                return "operations_plan"
        except Exception:
            pass
        try:
            head_df = self._standardize_columns(pd.read_excel(file_path, nrows=3))
        except Exception as exc:
            raise TemplateRecognitionError(f"无法读取 Excel 模板：{exc}") from exc
        columns = set(head_df.columns)
        if {"出库日期", "库存组织", "型号", "数量"}.issubset(columns):
            return "sales_data"
        if {"单据日期", "库存组织", "型号"}.issubset(columns) and ("主数量" in columns or "出库主数量" in columns):
            return "sales_order"
        if {"日期", "区域名称", "产品名称", "市场价格"}.issubset(columns):
            return "market_price"
        if {"日期", "区域名称", "产品名称", "竞对名称", "竞对价格"}.issubset(columns):
            return "competitor_price"
        raise TemplateRecognitionError("未识别的 Excel 模板类型，请确认文件名、sheet 名称或列头结构。")

    def parse_sales_data(self, file_path: str) -> Dict[str, Any]:
        records, meta = self._parse_sales_data(file_path, Path(file_path).name)
        return {"status": "success", "count": len(records), "sheet_summary": meta["sheet_summary"]}

    def parse_orders(self, file_path: str) -> Dict[str, Any]:
        records, meta = self._parse_sales_order(file_path, Path(file_path).name)
        return {"status": "success", "count": len(records), "sheet_summary": meta["sheet_summary"]}

    def parse_production_daily(self, file_path: str) -> Dict[str, Any]:
        records, meta = self._parse_production_daily(file_path, Path(file_path).name)
        return {"status": "success", "count": len(records), "sheet_summary": meta["sheet_summary"]}

    def parse_operations_plan(self, file_path: str) -> Dict[str, Any]:
        records, meta = self._parse_operations_plan(file_path, Path(file_path).name)
        return {"status": "success", "count": len(records), "sheet_summary": meta["sheet_summary"]}

    def get_schema(self) -> Dict[str, Any]:
        return {
            "core_fields": ["record_date", "org_name", "region_name", "product_name", "quantity", "price", "inventory_category"],
            "detail_fields": [
                "record_id",
                "batch_id",
                "template_type",
                "metric_name",
                "record_date",
                "org_name",
                "region_name",
                "product_name",
                "quantity",
                "price",
                "amount",
                "inventory_category",
                "customer_name",
                "destination",
                "source_file_name",
                "source_sheet_name",
                "source_row_no",
                "model_name",
                "spec_name",
                "model_spec_name",
                "customer_type",
                "price_type",
                "competitor_name",
                "price_caliber",
                "data_source",
                "remark",
                "raw_org_name",
                "raw_region_name",
                "raw_product_name",
                "raw_payload",
            ],
            "standard_orgs": self.standard_orgs,
            "standard_products": self.standard_products,
            "standard_inventory_categories": self.standard_inventory_categories,
            "standard_regions": self.standard_regions,
            "domain_metrics": {
                "overview": ["sales_delivery", "sales_order_actual", "daily_sales_quantity", "cement_production_plan", "inventory_balance", "mill_run_rate_plan", "kiln_run_rate_plan"],
                "sales": ["sales_delivery", "sales_order_actual"],
                "production": ["daily_sales_quantity", "cement_production_plan", "clinker_consumption_plan", "clinker_production_plan", "mill_run_rate_plan", "kiln_run_rate_plan"],
                "inventory": ["inventory_balance", "clinker_transfer_in_plan", "clinker_transfer_out_plan"],
            },
            "time_grains": ["day", "month", "year"],
            "drill_levels": ["L1", "L2", "L3"],
            "ai_context_fields": ["tab", "time_grain", "drill_level", "region_name", "org_name", "product_name", "metric_name", "summary", "metrics", "detail_sample"],
            "price_policy_fields": [
                "record_date",
                "region_name",
                "product_name",
                "price_type",
                "price",
                "quantity",
                "competitor_name",
                "price_caliber",
                "data_source",
                "remark",
            ],
            "sales_dimension_fields": ["model_name", "spec_name", "model_spec_name", "customer_type"],
        }

    def get_time_options(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        df = self._load_records(filters)
        if df.empty:
            return {"years": [], "months_by_year": {}}
        date_series = pd.to_datetime(df["record_date"], errors="coerce").dropna()
        years = sorted({int(value.year) for value in date_series})
        months_by_year: Dict[str, List[int]] = {}
        for year in years:
            months = sorted({int(value.month) for value in date_series if int(value.year) == year})
            months_by_year[str(year)] = months
        return {"years": years, "months_by_year": months_by_year}

    def get_template_catalog(self) -> List[Dict[str, Any]]:
        catalog = []
        for template_type, meta in self.template_registry.items():
            catalog.append(
                {
                    "template_type": template_type,
                    "template_name": meta["template_name"],
                    "stability": meta["stability"],
                    "risk_level": meta["risk_level"],
                    "recognized_by": meta["recognized_by"],
                    "risk_notes": meta["risk_notes"],
                }
            )
        return catalog

    def list_upload_batches(self, limit: int = 10) -> Dict[str, Any]:
        batches_df = pd.read_sql_query(
            """
            SELECT *
            FROM upload_batches
            ORDER BY created_at DESC, batch_id DESC
            LIMIT :limit
            """,
            self.engine,
            params={"limit": int(limit)},
        )
        if batches_df.empty:
            return {"total": 0, "rows": []}

        rows: List[Dict[str, Any]] = []
        total = self._count_upload_batches()
        for _, row in batches_df.iterrows():
            sheet_summary = self._safe_json_loads(row.get("sheet_summary"), default={})
            issues = self._safe_json_loads(row.get("issues"), default=[])
            rows.append(
                {
                    "batch_id": row.get("batch_id", ""),
                    "source_filename": row.get("source_filename", ""),
                    "template_type": row.get("template_type", ""),
                    "template_name": row.get("template_name", ""),
                    "stability": row.get("stability", ""),
                    "risk_level": row.get("risk_level", ""),
                    "recognized_by": self._split_recognized_by(row.get("recognized_by")),
                    "status": row.get("status", ""),
                    "record_count": int(row.get("record_count", 0) or 0),
                    "sheet_summary": sheet_summary,
                    "issues": issues,
                    "created_at": row.get("created_at", ""),
                }
            )
        return {"total": total, "rows": rows}

    def get_upload_batch_detail(self, batch_id: str) -> Dict[str, Any]:
        batch_df = pd.read_sql_query(
            "SELECT * FROM upload_batches WHERE batch_id = :batch_id LIMIT 1",
            self.engine,
            params={"batch_id": batch_id},
        )
        if batch_df.empty:
            raise TemplateParseError(f"未找到批次 {batch_id}。")

        batch = batch_df.iloc[0].to_dict()
        detail_df = self._load_records({"batch_id": batch_id})
        if not detail_df.empty:
            detail_df["record_date"] = pd.to_datetime(detail_df["record_date"], errors="coerce")
            detail_df["quantity"] = pd.to_numeric(detail_df["quantity"], errors="coerce")
            detail_df["price"] = pd.to_numeric(detail_df["price"], errors="coerce")

        sheet_summary = self._safe_json_loads(batch.get("sheet_summary"), default={})
        issues = self._safe_json_loads(batch.get("issues"), default=[])
        metric_counts = []
        org_counts = []
        region_counts = []
        date_span = {"start": "", "end": ""}
        latest_records: List[Dict[str, Any]] = []

        if not detail_df.empty:
            metric_counts = self._top_counts(detail_df, "metric_name")
            org_counts = self._top_counts(detail_df, "org_name")
            region_counts = self._top_counts(detail_df, "region_name")
            valid_dates = detail_df["record_date"].dropna()
            if not valid_dates.empty:
                date_span = {
                    "start": valid_dates.min().strftime("%Y-%m-%d"),
                    "end": valid_dates.max().strftime("%Y-%m-%d"),
                }
            latest_records = (
                detail_df.sort_values(["record_date", "source_row_no"], ascending=[False, False])
                .head(12)
                .fillna("")
                .assign(record_date=lambda frame: frame["record_date"].dt.strftime("%Y-%m-%d"))
                .to_dict(orient="records")
            )

        return {
            "batch": {
                "batch_id": batch.get("batch_id", ""),
                "source_filename": batch.get("source_filename", ""),
                "template_type": batch.get("template_type", ""),
                "template_name": batch.get("template_name", ""),
                "stability": batch.get("stability", ""),
                "risk_level": batch.get("risk_level", ""),
                "recognized_by": self._split_recognized_by(batch.get("recognized_by")),
                "status": batch.get("status", ""),
                "record_count": int(batch.get("record_count", 0) or 0),
                "sheet_summary": sheet_summary,
                "issues": issues,
                "created_at": batch.get("created_at", ""),
            },
            "summary": {
                "record_count": int(len(detail_df)),
                "date_span": date_span,
                "metric_counts": metric_counts,
                "org_counts": org_counts,
                "region_counts": region_counts,
                "latest_records": latest_records,
            },
        }

    def query_details(self, filters: Dict[str, Any], limit: int = 200, offset: int = 0) -> Dict[str, Any]:
        df = self._load_records(filters)
        if df.empty:
            return {"total": 0, "rows": []}
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df = df.sort_values(["record_date", "source_row_no"], ascending=[False, False]).reset_index(drop=True)
        total = len(df)
        page_df = df.iloc[offset: offset + limit].copy()
        page_df["record_date"] = page_df["record_date"].dt.strftime("%Y-%m-%d")
        rows = page_df.fillna("").to_dict(orient="records")
        return {"total": total, "rows": rows}

    def query_sales_region_breakdown(
        self,
        raw_region_name: str,
        dimension: str,
        filters: Dict[str, Any],
        limit: int = 50,
    ) -> Dict[str, Any]:
        dimension_map = {
            "product": ("product_name", "型号/规格"),
            "customer": ("customer_name", "客户"),
        }
        if dimension not in dimension_map:
            raise TemplateParseError("dimension 仅支持 product/customer。")
        column_name, label = dimension_map[dimension]
        merged_filters = dict(filters)
        merged_filters["template_type"] = "sales_data"
        merged_filters["metric_name"] = "sales_delivery"
        merged_filters["raw_region_name"] = self._clean_text(raw_region_name)
        df = self._load_records(merged_filters)
        if df.empty:
            return {"dimension": dimension, "dimension_label": label, "region": raw_region_name, "rows": []}
        grouped = (
            df.groupby(["raw_region_name", column_name], dropna=False)
            .agg(
                quantity_total=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["quantity_total"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["quantity_total"]) and float(row["quantity_total"]) != 0
            else 0.0,
            axis=1,
        )
        grouped = grouped.fillna("")
        grouped = grouped[grouped[column_name] != ""]
        grouped = grouped.sort_values(["quantity_total", "amount_total"], ascending=[False, False]).head(limit)
        rows = [
            {
                "region": row["raw_region_name"],
                "dimension": dimension,
                "dimension_label": label,
                "dimension_value": row[column_name],
                "quantity_total": round(float(row["quantity_total"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
                "detail_count": int(row["detail_count"]),
            }
            for _, row in grouped.iterrows()
        ]
        return {"dimension": dimension, "dimension_label": label, "region": raw_region_name, "rows": rows}

    def query_sales_l2_contract(self, filters: Dict[str, Any], limit: int = 200) -> Dict[str, Any]:
        merged_filters = dict(filters)
        merged_filters["template_type"] = "sales_data"
        merged_filters["metric_name"] = "sales_delivery"
        df = self._load_records(merged_filters)
        if df.empty:
            return {
                "level": "L2",
                "contract_version": "v2",
                "period": "",
                "rows": [],
            }
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce")
        latest_period = df["record_date"].dt.strftime("%Y-%m").max()
        grouped = (
            df.groupby(["region_name", "raw_region_name", "model_name", "spec_name", "model_spec_name"], dropna=False)
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped = grouped[grouped["model_spec_name"] != ""]
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped["can_drill"] = grouped["detail_count"].apply(lambda value: bool(int(value or 0) > 0))
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).head(limit)
        rows = [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "model_name": row["model_name"],
                "spec_name": row["spec_name"],
                "model_spec_name": row["model_spec_name"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
                "can_drill": bool(row["can_drill"]),
            }
            for _, row in grouped.iterrows()
        ]
        return {
            "level": "L2",
            "contract_version": "v2",
            "period": latest_period or "",
            "rows": rows,
        }

    def query_sales_l3_contract(self, filters: Dict[str, Any], limit: int = 200) -> Dict[str, Any]:
        merged_filters = dict(filters)
        merged_filters["template_type"] = "sales_data"
        merged_filters["metric_name"] = "sales_delivery"
        df = self._load_records(merged_filters)
        if df.empty:
            return {
                "level": "L3",
                "contract_version": "v2",
                "period": "",
                "rows": [],
            }
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce")
        latest_period = df["record_date"].dt.strftime("%Y-%m").max()
        grouped = (
            df.groupby(["region_name", "raw_region_name", "model_spec_name", "customer_type"], dropna=False)
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped = grouped[(grouped["model_spec_name"] != "") & (grouped["customer_type"] != "")]
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).head(limit)
        rows = [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "model_spec_name": row["model_spec_name"],
                "customer_type": row["customer_type"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
            }
            for _, row in grouped.iterrows()
        ]
        return {
            "level": "L3",
            "contract_version": "v2",
            "period": latest_period or "",
            "rows": rows,
        }

    def query_sales_flow_contract(self, filters: Dict[str, Any], limit: int = 300) -> Dict[str, Any]:
        merged_filters = dict(filters)
        merged_filters["template_type"] = "sales_data"
        merged_filters["metric_name"] = "sales_delivery"
        df = self._load_records(merged_filters)
        if df.empty:
            return {
                "level": "flow",
                "contract_version": "v1",
                "period": "",
                "rows": [],
            }
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce")
        latest_period = df["record_date"].dt.strftime("%Y-%m").max()
        grouped = (
            df.groupby(
                ["region_name", "raw_region_name", "org_name", "raw_org_name", "customer_type", "destination", "model_spec_name"],
                dropna=False,
            )
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped["final_flow"] = grouped["customer_type"].apply(
            lambda value: self._clean_text(value) or "未识别最终流向"
        )
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).head(limit)
        rows = [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "org_name": row["org_name"],
                "raw_org_name": row["raw_org_name"],
                "customer_type": row["customer_type"],
                "final_flow": row["final_flow"],
                "destination": row["destination"],
                "model_spec_name": row["model_spec_name"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
                "detail_count": int(row["detail_count"]),
            }
            for _, row in grouped.iterrows()
        ]
        return {
            "level": "flow",
            "contract_version": "v1",
            "period": latest_period or "",
            "rows": rows,
        }

    def query_sales_dashboard_contract(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        period = self._resolve_sales_period(filters)
        if not period:
            return {
                "contract_version": "v1",
                "period": "",
                "order_rows": [],
                "l2_rows": [],
                "l3_rows": [],
                "flow_rows": [],
            }
        payload = self._get_sales_dashboard_cache(period)
        if payload is None:
            self._refresh_sales_dashboard_cache()
            payload = self._get_sales_dashboard_cache(period)
        if payload is None:
            return {
                "contract_version": "v1",
                "period": period,
                "order_rows": [],
                "l2_rows": [],
                "l3_rows": [],
                "flow_rows": [],
            }
        return payload

    def query_inventory_dashboard_contract(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        period = self._resolve_cached_period("inventory_dashboard_cache", filters)
        if not period:
            return {
                "contract_version": "v1",
                "period": "",
                "l1": {},
                "base_rows": [],
                "day_trend_rows": [],
                "month_trend_rows": [],
            }
        payload = self._get_cached_payload("inventory_dashboard_cache", period)
        if payload is None:
            self._refresh_inventory_dashboard_cache()
            payload = self._get_cached_payload("inventory_dashboard_cache", period)
        return payload or {
            "contract_version": "v1",
            "period": period,
            "l1": {},
            "base_rows": [],
            "day_trend_rows": [],
            "month_trend_rows": [],
        }

    def query_production_dashboard_contract(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        period = self._resolve_cached_period("production_dashboard_cache", filters)
        if not period:
            return {
                "contract_version": "v1",
                "period": "",
                "l1": {},
                "base_rows": [],
            }
        payload = self._get_cached_payload("production_dashboard_cache", period)
        if payload is None:
            self._refresh_production_dashboard_cache()
            payload = self._get_cached_payload("production_dashboard_cache", period)
        if payload is None and (filters.get("global_year") or filters.get("global_month")):
            fallback_period = self._resolve_cached_period("production_dashboard_cache", {})
            if fallback_period and fallback_period != period:
                payload = self._get_cached_payload("production_dashboard_cache", fallback_period)
                if payload is not None:
                    payload = dict(payload)
                    payload["requested_period"] = period
                    payload["fallback_period"] = fallback_period
        return payload or {
            "contract_version": "v1",
            "period": period,
            "l1": {},
            "base_rows": [],
        }

    def query_pricing_dashboard_contract(self, filters: Dict[str, Any]) -> Dict[str, Any]:
        period = self._resolve_cached_period("pricing_dashboard_cache", filters)
        if not period:
            return {
                "contract_version": "v1",
                "period": "",
                "overview": {},
                "region_rows": [],
                "product_rows": [],
            }
        payload = self._get_cached_payload("pricing_dashboard_cache", period)
        if payload is None:
            self._refresh_pricing_dashboard_cache()
            payload = self._get_cached_payload("pricing_dashboard_cache", period)
        if payload is None and (filters.get("global_year") or filters.get("global_month")):
            fallback_period = self._resolve_cached_period("pricing_dashboard_cache", {})
            if fallback_period and fallback_period != period:
                payload = self._get_cached_payload("pricing_dashboard_cache", fallback_period)
                if payload is not None:
                    payload = dict(payload)
                    payload["requested_period"] = period
                    payload["fallback_period"] = fallback_period
        return payload or {
            "contract_version": "v1",
            "period": period,
            "overview": {},
            "region_rows": [],
            "product_rows": [],
        }

    def query_overview_contract(self, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        domain_payload = self.query_domain_view(domain="overview", grain=grain, filters=filters)
        gis_payload = self.query_gis_mapping(grain=grain, filters=filters)
        production_payload = self.query_domain_view(domain="production", grain=grain, filters=filters)
        inventory_payload = self.query_domain_view(domain="inventory", grain=grain, filters=filters)

        sales_summary = domain_payload.get("l1", {}).get("sales_summary", {})
        production_summary = domain_payload.get("l1", {}).get("production_summary", {})
        inventory_summary = domain_payload.get("l1", {}).get("inventory_summary", {})
        inventory_rows = inventory_payload.get("l2_rows", [])
        production_rows = production_payload.get("l2_rows", [])
        production_rows = [
            row for row in production_rows if self._clean_text(row.get("org_name")) and self._clean_text(row.get("region_name"))
        ]
        inventory_rows = [
            row for row in inventory_rows if self._clean_text(row.get("org_name")) and self._clean_text(row.get("region_name"))
        ]
        production_rank_rows = sorted(
            production_rows,
            key=lambda row: (
                float(row.get("production_output", 0) or 0),
                float(row.get("production_plan_completion_rate", 0) or 0),
            ),
            reverse=True,
        )[:8]
        warning_rows = sorted(
            inventory_rows,
            key=lambda row: (
                self._warning_level(str(row.get("warning_status", ""))),
                float(row.get("stock_ratio", 0) or 0),
            ),
            reverse=True,
        )[:8]
        issue_workspace = self._build_issue_workspace_payload(
            period=domain_payload.get("period", ""),
            sales_summary=sales_summary,
            production_summary=production_summary,
            inventory_summary=inventory_summary,
            warning_rows=warning_rows,
        )
        warning_count = domain_payload.get("l1", {}).get("warning_summary", {}).get("high_risk_org_count", 0)
        production_output = production_summary.get("production_output", 0)
        production_plan = production_summary.get("production_plan", 0)
        production_data_missing = production_plan <= 0

        # 生成 AI 协同与实时摘要
        current_issues = []
        if warning_count > 0:
            current_issues.append({
                "issue_id": "issue_inventory_warning",
                "title": f"库存预警基地 {warning_count} 个",
                "desc": f"当前有 {warning_count} 个基地触发库存高位预警，去化优先级需要重排",
                "source": "库存视角",
                "level": "high",
                "action": "先进入库存经营分析做证据校验"
            })
        
        if production_data_missing:
            current_issues.append({
                "issue_id": "issue_production_missing",
                "title": "生产数据待补齐",
                "desc": "生产计划量或运转率主字段缺失，生产专题判断需要先补数",
                "source": "生产视角",
                "level": "medium",
                "action": "优先补齐生产计划与运转率字段"
            })
        else:
            completion_rate = production_summary.get("production_plan_completion_rate", 0) * 100
            if completion_rate < 90:
                current_issues.append({
                    "issue_id": "issue_production_lag",
                    "title": f"生产达成率 {completion_rate:.1f}%",
                    "desc": "生产进度存在滞后风险，需核实订单-计划-实际差值",
                    "source": "生产视角",
                    "level": "medium",
                    "action": "先进入生产经营分析做证据校验"
                })

        current_issues.append({
            "issue_id": "issue_pricing_strategy",
            "title": "价格位置与策略分层",
            "desc": "部分核心市场我司价格存在倒挂或低价冲击风险，确认是否存在可执行窗口",
            "source": "价策视角",
            "level": "low",
            "action": "锁定重点区域与组织，避免泛化分析"
        })

        lead_issue = current_issues[0] if current_issues else None
        supporting_issues = current_issues[1:] if len(current_issues) > 1 else []

        agent_workspaces = [
            {"name": "市场", "status": "已判断", "source": "价策分析", "active": True, "tone": "blue", "note": "价格位置具备上行空间"},
            {"name": "销售", "status": "分析中", "source": "销售监控", "active": False, "tone": "green", "note": "区域结构仍需补证据"},
            {"name": "库存", "status": "已关注" if warning_count > 0 else "正常", "source": "库存监控", "active": False, "tone": "orange" if warning_count > 0 else "default", "note": "高位基地需优先去化" if warning_count > 0 else "库存压力可控"},
            {"name": "生产", "status": "待复核", "source": "生产监控", "active": False, "tone": "gold", "note": "计划与运转率待补" if production_data_missing else "排产执行中"},
            {"name": "价策", "status": "已判断", "source": "价策分析", "active": False, "tone": "blue", "note": "策略分层可执行"},
            {"name": "财务", "status": "待接入", "source": "财务口径", "active": False, "tone": "default", "note": "利润弹性待补数"},
        ]

        # current_issues is from issue_workspace, so we don't need the hardcoded ones.
        return {
            "contract_version": "v1",
            "grain": grain,
            "period": domain_payload.get("period", ""),
            "kpis": {
                "sales_volume": {
                    "value": sales_summary.get("sales_volume", 0),
                    "status": "ready",
                    "field_source": "fact_unified_records.quantity",
                    "filter": "metric_name=sales_delivery",
                    "aggregation": "sum(quantity)",
                    "proxy_logic": "",
                },
                "sales_avg_price": {
                    "value": sales_summary.get("avg_price", 0),
                    "status": "ready",
                    "field_source": "fact_unified_records.amount, fact_unified_records.quantity",
                    "filter": "metric_name=sales_delivery",
                    "aggregation": "sum(amount)/sum(quantity)",
                    "proxy_logic": "amount 缺失时退化为 mean(price)",
                },
                "inventory_total": {
                    "value": inventory_summary.get("total_inventory", 0),
                    "status": "ready",
                    "field_source": "fact_unified_records.quantity",
                    "filter": "metric_name=inventory_balance and latest_period",
                    "aggregation": "sum(quantity)",
                    "proxy_logic": "",
                },
                "inventory_risk": {
                    "value": inventory_summary.get("stock_ratio", 0),
                    "status": "degraded",
                    "field_source": "fact_unified_records.quantity",
                    "filter": "metric_name=inventory_balance and latest_period",
                    "aggregation": "current_inventory / max_base_inventory",
                    "proxy_logic": "以当期最大基地库存归一化代理库容风险",
                },
                "production_output": {
                    "value": production_summary.get("production_output", 0),
                    "status": "degraded",
                    "field_source": "fact_unified_records.quantity",
                    "filter": "metric_name=daily_sales_quantity",
                    "aggregation": "sum(quantity)",
                    "proxy_logic": "当前以 production_daily 的 daily_sales_quantity 代理当月累计产量",
                },
                "production_plan_completion_rate": {
                    "value": production_summary.get("production_plan_completion_rate", 0),
                    "status": "degraded",
                    "field_source": "fact_unified_records.quantity",
                    "filter": "metric_name in (daily_sales_quantity, cement_production_plan)",
                    "aggregation": "sum(actual_quantity)/sum(plan_quantity)",
                    "proxy_logic": "实际值使用代理产量，因此达成率同步为代理口径",
                },
            },
            "sales_summary": sales_summary,
            "production_summary": production_summary,
            "inventory_summary": inventory_summary,
            "warning_summary": domain_payload.get("l1", {}).get("warning_summary", {}),
            "map_rows": gis_payload.get("regions", []),
            "production_rank_rows": production_rank_rows,
            "warning_base_rows": warning_rows,
            "current_issues": issue_workspace.get("current_issues", []),
            "lead_issue": issue_workspace.get("lead_issue", ""),
            "supporting_issues": issue_workspace.get("supporting_issues", []),
            "agent_workspace": issue_workspace.get("agent_workspace", []),
            "workspace_collaboration_alert": issue_workspace.get("collaboration_alert", {}),
            "contracts": {
                "time_grain": grain,
                "region_dimension": "region_name",
                "sales_region_dimension": "raw_region_name",
                "map_source": "/api/data/gis-mapping",
                "kpi_source": "/api/data/overview-contract",
                "production_rank_source": "/api/data/overview-contract",
                "warning_base_source": "/api/data/overview-contract",
            },
        }

    def query_ai_office_contract(self, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        overview_payload = self.query_overview_contract(grain=grain, filters=filters)
        period = self._clean_text(overview_payload.get("period", ""))
        current_issues = overview_payload.get("current_issues", [])
        agent_workspace = overview_payload.get("agent_workspace", [])
        lead_issue = self._clean_text(overview_payload.get("lead_issue", ""))
        supporting_issues = overview_payload.get("supporting_issues", [])
        agent_timeline = self._build_agent_timeline(period=period, current_issues=current_issues)
        judgment_chain = self._build_judgment_chain(current_issues=current_issues)
        event_records = self._build_event_records(period=period, current_issues=current_issues)
        
        # Add frontend-expected summary, action_list, missing_history
        action_list = []
        for issue in current_issues:
            if issue.get("next_action"):
                action_list.append(self._clean_text(issue.get("next_action")))
                
        summary = f"基于 {period} 周期的数据，已聚合多个Agent的判断，形成统一结论。"
        missing_history = False

        return {
            "contract_version": "v1",
            "issue_id": filters.get("issue_id") or lead_issue,
            "period": period,
            "judgment_chain": judgment_chain,
            "action_list": action_list,
            "summary": summary,
            "missing_history": missing_history,
        }

    def _build_issue_workspace_payload(
        self,
        period: str,
        sales_summary: Dict[str, Any],
        production_summary: Dict[str, Any],
        inventory_summary: Dict[str, Any],
        warning_rows: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        inventory_risk = float(inventory_summary.get("stock_ratio", 0) or 0)
        production_completion = float(production_summary.get("production_plan_completion_rate", 0) or 0)
        sales_completion = float(sales_summary.get("plan_completion_rate", 0) or 0)
        red_count = len([row for row in warning_rows if str(row.get("warning_status", "")) == "红色预警"])
        current_issues: List[Dict[str, Any]] = []
        issue_index = 1
        if inventory_risk >= 0.75 or red_count > 0:
            severity = "high" if red_count > 0 else "medium"
            current_issues.append(
                {
                    "issue_id": f"ISSUE-{period or 'NA'}-I{issue_index:02d}",
                    "title": "部分重点基地出现累库压力，需优先核对去化节奏",
                    "summary": f"当前已有 {red_count} 个重点基地进入库存预警，若去化不及时，可能继续影响发运安排和后续排产。",
                    "severity": severity,
                    "source_agents": ["库存", "销售", "价策"],
                    "next_action": "进入库存页核对明细",
                    "linked_page": "inventory",
                    "status": "open",
                    "source_metric": "inventory_balance",
                }
            )
            issue_index += 1
        if production_completion < 0.90:
            severity = "high" if production_completion < 0.75 else "medium"
            current_issues.append(
                {
                    "issue_id": f"ISSUE-{period or 'NA'}-I{issue_index:02d}",
                    "title": "产销执行存在偏差，需校正排产节奏",
                    "summary": f"当前整体生产计划达成率偏低，建议按基地核查计划量与实际产量，识别偏差来源并重新评估排产合理性。",
                    "severity": severity,
                    "source_agents": ["生产", "销售"],
                    "next_action": "进入生产页核对明细",
                    "linked_page": "production",
                    "status": "tracking",
                    "source_metric": "daily_sales_quantity",
                }
            )
            issue_index += 1
        if sales_completion < 0.95:
            severity = "medium" if sales_completion >= 0.85 else "high"
            current_issues.append(
                {
                    "issue_id": f"ISSUE-{period or 'NA'}-I{issue_index:02d}",
                    "title": "部分核心区域订单承接存在压力，兑现进度滞后",
                    "summary": f"销售计划整体达成率偏低，订单兑现进度不及预期，需聚焦重点区域联动信用与价格策略提升流向效率。",
                    "severity": severity,
                    "source_agents": ["销售", "市场", "财务"],
                    "next_action": "进入销售页核对明细",
                    "linked_page": "sales",
                    "status": "tracking",
                    "source_metric": "sales_order_actual",
                }
            )
            issue_index += 1
        if not current_issues:
            current_issues.append(
                {
                    "issue_id": f"ISSUE-{period or 'NA'}-I01",
                    "title": "经营态势平稳",
                    "summary": "当前周期关键指标未触发高风险阈值，建议持续监测重点区域与库存变化。",
                    "severity": "low",
                    "source_agents": ["市场", "销售", "库存", "生产", "价策", "财务"],
                    "next_action": "保持例行监测，若出现异常波动立即升级为重点问题。",
                    "linked_page": "overview",
                    "status": "monitoring",
                    "source_metric": "sales_delivery",
                }
            )
        severity_rank = {"high": 3, "medium": 2, "low": 1}
        sorted_issues = sorted(
            current_issues,
            key=lambda item: severity_rank.get(str(item.get("severity", "low")), 1),
            reverse=True,
        )
        lead_issue = self._clean_text(sorted_issues[0].get("issue_id", "")) if sorted_issues else ""
        supporting_issues = [self._clean_text(item.get("issue_id", "")) for item in sorted_issues[1:]]
        agent_workspace = self._build_agent_workspace(current_issues=sorted_issues, lead_issue_id=lead_issue)
        collaboration_alert = self._build_collaboration_alert(agent_workspace)
        return {
            "current_issues": sorted_issues,
            "lead_issue": lead_issue,
            "supporting_issues": supporting_issues,
            "agent_workspace": agent_workspace,
            "collaboration_alert": collaboration_alert,
        }

    def _build_agent_workspace(self, current_issues: List[Dict[str, Any]], lead_issue_id: str) -> List[Dict[str, Any]]:
        lead_issue = next((item for item in current_issues if self._clean_text(item.get("issue_id")) == lead_issue_id), {})
        lead_agents = [self._clean_text(agent) for agent in lead_issue.get("source_agents", [])]
        lead_agents = [agent for agent in lead_agents if agent]
        roles = [
            ("市场", "跟踪需求与价格变化"),
            ("销售", "统筹订单兑现与区域动作"),
            ("库存", "监测库存风险与去化节奏"),
            ("生产", "跟踪计划执行与产能约束"),
            ("价策", "输出策略分层与动作建议"),
            ("财务", "评估信用与收益风险"),
        ]
        ordered_agents = lead_agents + [name for name, _ in roles if name not in lead_agents]
        rows: List[Dict[str, Any]] = []
        now = datetime.now()
        for idx, agent_name in enumerate(ordered_agents, start=1):
            role_text = next((role for name, role in roles if name == agent_name), "协同支持")
            related_issue = next(
                (issue for issue in current_issues if agent_name in issue.get("source_agents", [])),
                lead_issue if isinstance(lead_issue, dict) else {},
            )
            issue_summary = self._clean_text(related_issue.get("summary")) or "当前轮协同暂无需推进事项。"
            next_action = self._clean_text(related_issue.get("next_action")) or "持续跟踪并同步更新。"
            issue_status = self._clean_text(related_issue.get("status"))
            waiting_text = ("等待" in next_action) or ("待确认" in next_action)
            needs_confirmation = issue_status in {"tracking", "pending"} or waiting_text
            is_active = agent_name in lead_agents and not needs_confirmation and bool(self._clean_text(next_action))
            is_blocked = needs_confirmation

            # V1 时间衰减：open(<=24h)、tracking(24-72h)、monitoring(>72h) 作为默认兜底
            if issue_status == "open":
                updated_at_dt = now - pd.Timedelta(hours=2)
            elif issue_status in {"tracking", "pending"}:
                updated_at_dt = now - pd.Timedelta(hours=36)
            elif issue_status in {"monitoring", "resolved"}:
                updated_at_dt = now - pd.Timedelta(hours=96)
            else:
                updated_at_dt = now - pd.Timedelta(hours=120)
            age_hours = (now - updated_at_dt).total_seconds() / 3600.0

            # 状态优先级：工作 > 待确认 > 闲置
            has_action = bool(self._clean_text(next_action))
            if is_active and has_action and age_hours <= 24:
                role_status = "工作"
                status_reason = "存在明确动作，且24小时内有有效更新。"
            elif needs_confirmation:
                role_status = "待确认"
                status_reason = "已进入协同链，当前等待输入/确认结果。"
            else:
                role_status = "闲置"
                status_reason = "当前轮协同无明确动作且无待确认事项。"

            last_action_text = self._build_workspace_action_text(
                role_status=role_status,
                agent_name=agent_name,
                issue=related_issue,
                fallback=next_action,
            )
            compat_status = "active" if role_status == "工作" else ("pending" if role_status == "待确认" else "monitoring")
            rows.append(
                {
                    "role_name": agent_name,
                    "role_status": role_status,
                    "last_action_text": last_action_text,
                    "updated_at": updated_at_dt.isoformat(timespec="seconds"),
                    "needs_confirmation": needs_confirmation,
                    "is_active": is_active,
                    "is_blocked": is_blocked,
                    "status_reason": status_reason,
                    "agent_name": agent_name,
                    "agent_role": role_text,
                    "status": compat_status,
                    "current_finding": issue_summary,
                    "current_judgment": self._build_agent_judgment(agent_name, related_issue),
                    "next_action": next_action,
                    "linked_page": self._clean_text(related_issue.get("linked_page")) or "overview",
                    "priority_rank": idx,
                    "is_primary": idx == 1,
                }
            )
        return rows

    def _build_workspace_action_text(
        self,
        role_status: str,
        agent_name: str,
        issue: Dict[str, Any],
        fallback: str,
    ) -> str:
        # Default action texts mapped by role for independent perspective
        default_actions = {
            "市场": "关注重点区域需求波动信号",
            "销售": "正在分析订单承接结构合理性",
            "库存": "正在排查基地库存分布情况",
            "生产": "当前产能平稳，暂无干预事项",
            "价策": "跟进最新价格信号及策略预判",
            "财务": "当前利润空间在目标范围内"
        }
        
        action = self._clean_text(fallback)
        if role_status == "工作":
            return default_actions.get(agent_name, f"正在关注相关协同动作")
            
        if role_status == "待确认":
            # Remove explicit flow/wait language and replace with independent attention points
            return default_actions.get(agent_name, f"关注相关数据及策略预判")
            
        return default_actions.get(agent_name, f"当前产能平稳，暂无干预事项")

    def _build_collaboration_alert(self, agent_workspace: List[Dict[str, Any]]) -> Dict[str, Any]:
        working_count = len([row for row in agent_workspace if self._clean_text(row.get("role_status")) == "工作"])
        pending_rows = [row for row in agent_workspace if self._clean_text(row.get("role_status")) == "待确认"]
        overdue_pending = 0
        now = datetime.now()
        for row in pending_rows:
            updated_at = self._clean_text(row.get("updated_at"))
            try:
                ts = datetime.fromisoformat(updated_at)
                if (now - ts).total_seconds() / 3600.0 > 72:
                    overdue_pending += 1
            except Exception:
                continue
        should_escalate = working_count >= 2 or overdue_pending > 0 or (working_count >= 1 and len(pending_rows) >= 1)
        reasons: List[str] = []
        if working_count >= 2:
            reasons.append("当前有2个及以上角色处于工作状态")
        if overdue_pending > 0:
            reasons.append("存在待确认事项超过72小时未闭环")
        if working_count >= 1 and len(pending_rows) >= 1:
            reasons.append("协同动作与待确认事项并存，建议进入AI办公室做完整推演")
        return {
            "should_escalate": should_escalate,
            "alert_level": "提示" if should_escalate else "正常",
            "title": "建议进入AI办公室" if should_escalate else "协同状态稳定",
            "reason": "；".join(reasons) if reasons else "当前工作台暂无协同升级信号。",
            "working_count": working_count,
            "pending_count": len(pending_rows),
            "overdue_pending_count": overdue_pending,
        }

    def _build_agent_judgment(self, agent_name: str, issue: Dict[str, Any]) -> str:
        title = self._clean_text(issue.get("title"))
        if not title:
            return f"{agent_name}当前以例行监测为主。"
        return f"{agent_name}判断当前重点为“{title}”，需按优先级推进。"

    def _build_agent_timeline(self, period: str, current_issues: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        base_time = self._period_anchor_time(period=period, day=1, hour=9)
        event_index = 1
        for issue in current_issues:
            issue_id = self._clean_text(issue.get("issue_id"))
            source_agents = [self._clean_text(agent) for agent in issue.get("source_agents", []) if self._clean_text(agent)]
            for step, agent_name in enumerate(source_agents, start=1):
                event_time = base_time + pd.Timedelta(minutes=event_index * 7)
                rows.append(
                    {
                        "event_id": f"TL-{issue_id}-{step:02d}",
                        "event_time": event_time.strftime("%Y-%m-%d %H:%M:%S"),
                        "agent_name": agent_name,
                        "event_type": "issue_sync" if step > 1 else "issue_detected",
                        "summary": self._clean_text(issue.get("summary")) or "问题同步。",
                        "related_issue_id": issue_id,
                    }
                )
                event_index += 1
        return rows

    def _build_judgment_chain(self, current_issues: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        chain_index = 1
        for issue in current_issues:
            issue_id = self._clean_text(issue.get("issue_id"))
            source_agents = [self._clean_text(agent) for agent in issue.get("source_agents", []) if self._clean_text(agent)]
            if not source_agents:
                source_agents = ["市场"]
            step_order = 1
            for agent_name in source_agents[:2]:
                rows.append(
                    {
                        "chain_id": f"CHAIN-{issue_id}-{chain_index:02d}",
                        "issue_id": issue_id,
                        "step_order": step_order,
                        "source_agent": agent_name,
                        "input_summary": self._clean_text(issue.get("summary")) or "输入信息待补充。",
                        "judgment_summary": self._build_agent_judgment(agent_name, issue),
                        "action_summary": self._clean_text(issue.get("next_action")) or "持续跟踪。",
                    }
                )
                step_order += 1
                chain_index += 1
        return rows

    def _build_event_records(self, period: str, current_issues: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        base_time = self._period_anchor_time(period=period, day=1, hour=10)
        for idx, issue in enumerate(current_issues, start=1):
            issue_id = self._clean_text(issue.get("issue_id"))
            event_time = base_time + pd.Timedelta(minutes=idx * 11)
            rows.append(
                {
                    "record_id": f"REC-{issue_id}-{idx:02d}",
                    "record_time": event_time.strftime("%Y-%m-%d %H:%M:%S"),
                    "title": self._clean_text(issue.get("title")) or "协同事件",
                    "description": self._clean_text(issue.get("summary")) or "暂无详情。",
                    "severity": self._clean_text(issue.get("severity")) or "low",
                    "related_agents": [self._clean_text(agent) for agent in issue.get("source_agents", []) if self._clean_text(agent)],
                    "related_issue_id": issue_id,
                }
            )
        return rows

    def _period_anchor_time(self, period: str, day: int, hour: int) -> pd.Timestamp:
        period_text = self._clean_text(period)
        try:
            anchor = datetime.strptime(f"{period_text}-{day:02d} {hour:02d}:00:00", "%Y-%m-%d %H:%M:%S")
            return pd.Timestamp(anchor)
        except Exception:
            return pd.Timestamp(datetime.now().replace(hour=hour, minute=0, second=0, microsecond=0))

    def query_summary(self, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        summary_df = self._build_summary_frame(grain, filters)
        if summary_df.empty:
            return {"grain": grain, "rows": []}
        rows = summary_df.fillna("").to_dict(orient="records")
        return {"grain": grain, "rows": rows}

    def query_ai_office_contract(self, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        overview_payload = self.query_overview_contract(grain=grain, filters=filters)
        period = self._clean_text(overview_payload.get("period", ""))
        issues = overview_payload.get("current_issues", []) or []
        requested_issue_id = self._clean_text(filters.get("issue_id"))
        lead_issue_id = self._clean_text(overview_payload.get("lead_issue", ""))
        issue_id = requested_issue_id or lead_issue_id

        issue_map = {
            self._clean_text(item.get("issue_id", "")): item
            for item in issues
            if isinstance(item, dict)
        }
        target_issue = issue_map.get(issue_id) if issue_id else None
        if target_issue is None and issues:
            target_issue = issues[0]
            issue_id = self._clean_text(target_issue.get("issue_id", ""))

        if target_issue is not None:
            chain_issues = [target_issue] + [item for item in issues if item is not target_issue]
        else:
            chain_issues = issues

        judgment_chain: List[Dict[str, Any]] = []
        for issue in chain_issues:
            title = self._clean_text(issue.get("title")) or "当前问题"
            desc = self._clean_text(issue.get("summary")) or "暂无问题描述。"
            agents = [self._clean_text(agent) for agent in issue.get("source_agents", []) if self._clean_text(agent)]
            if not agents:
                agents = ["市场"]
            judgment_chain.append({"title": title, "desc": desc, "agents": agents})

        action_list = [
            self._clean_text(issue.get("next_action"))
            for issue in chain_issues
            if self._clean_text(issue.get("next_action"))
        ]

        if target_issue is not None:
            summary = self._clean_text(target_issue.get("summary")) or "当前问题需进一步复核。"
            missing_history = self._clean_text(target_issue.get("severity")) == "high" and "计划" in summary
        else:
            summary = f"基于 {period or '当前'} 周期数据，暂未识别高风险问题，建议持续监测。"
            missing_history = False

        return {
            "contract_version": "v1",
            "issue_id": issue_id,
            "period": period,
            "judgment_chain": judgment_chain,
            "action_list": action_list,
            "summary": summary,
            "missing_history": missing_history,
        }

    def query_domain_view(self, domain: str, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        if grain not in {"day", "month", "year"}:
            raise TemplateParseError("grain 仅支持 day/month/year。")
        domain_metric_map = {
            "overview": ["sales_delivery", "sales_order_actual", "daily_sales_quantity", "cement_production_plan", "inventory_balance", "mill_run_rate_plan", "kiln_run_rate_plan"],
            "sales": ["sales_delivery", "sales_order_actual"],
            "production": ["daily_sales_quantity", "cement_production_plan", "clinker_consumption_plan", "clinker_production_plan", "mill_run_rate_plan", "kiln_run_rate_plan"],
            "inventory": ["inventory_balance", "clinker_transfer_in_plan", "clinker_transfer_out_plan"],
        }
        metric_list = domain_metric_map.get(domain)
        if not metric_list:
            raise TemplateParseError("domain 仅支持 overview/sales/production/inventory。")
        merged_filters = dict(filters)
        merged_filters["metric_name"] = metric_list
        df = self._load_records(merged_filters)
        if df.empty:
            return {
                "domain": domain,
                "grain": grain,
                "period": "",
                "l1": {},
                "l2_rows": [],
                "l3_fields": self.get_schema()["detail_fields"],
            }
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["price"] = pd.to_numeric(df["price"], errors="coerce")
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce")
        df["period"] = df["record_date"].apply(lambda value: self._period_label(value, grain))
        latest_period = sorted([period for period in df["period"].unique() if period])[-1]
        frame = df[df["period"] == latest_period].copy()
        if frame.empty:
            return {
                "domain": domain,
                "grain": grain,
                "period": latest_period,
                "l1": {},
                "l2_rows": [],
                "l3_fields": self.get_schema()["detail_fields"],
            }
        if domain == "overview":
            return self._build_overview_domain_view(frame, grain, latest_period)
        if domain == "sales":
            return self._build_sales_domain_view(frame, grain, latest_period)
        if domain == "production":
            return self._build_production_domain_view(frame, grain, latest_period)
        return self._build_inventory_domain_view(frame, grain, latest_period)

    def build_ai_context_payload(
        self,
        tab: str,
        time_grain: str,
        drill_level: str,
        filters: Dict[str, Any],
        detail_limit: int = 5,
    ) -> Dict[str, Any]:
        tab_map = {"overview": "overview", "sales": "sales", "production": "production", "inventory": "inventory"}
        domain = tab_map.get(tab, tab)
        domain_payload = self.query_domain_view(domain, time_grain, filters)
        detail_payload = self.query_details(filters, limit=detail_limit, offset=0)
        return {
            "tab": domain,
            "time_grain": time_grain,
            "drill_level": drill_level,
            "period": domain_payload.get("period", ""),
            "summary": domain_payload.get("l1", {}),
            "metrics": domain_payload.get("l2_rows", [])[:8],
            "detail_sample": detail_payload.get("rows", []),
        }

    def query_gis_mapping(self, grain: str, filters: Dict[str, Any]) -> Dict[str, Any]:
        if grain not in {"day", "month", "year"}:
            raise TemplateParseError("grain 仅支持 day/month/year。")
        merged_filters = dict(filters)
        merged_filters["metric_name"] = ["sales_delivery", "sales_order_actual", "inventory_balance"]
        df = self._load_records(merged_filters)
        if df.empty:
            return {"grain": grain, "period": "", "regions": []}
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["price"] = pd.to_numeric(df["price"], errors="coerce")
        df["period"] = df["record_date"].apply(lambda value: self._period_label(value, grain))
        latest_period = sorted([period for period in df["period"].unique() if period])[-1]
        frame = df[df["period"] == latest_period].copy()
        if frame.empty:
            return {"grain": grain, "period": latest_period, "regions": []}
        sales_df = frame[frame["metric_name"].isin(["sales_delivery", "sales_order_actual"])].copy()
        inventory_df = frame[frame["metric_name"] == "inventory_balance"].copy()
        sales_group = (
            sales_df.groupby("region_name", dropna=False)
            .agg(avg_price=("price", "mean"), sales_volume=("quantity", "sum"))
            .reset_index()
        )
        inventory_group = (
            inventory_df.groupby("region_name", dropna=False)["quantity"]
            .sum()
            .reset_index(name="inventory_total")
        )
        merged = pd.merge(sales_group, inventory_group, on="region_name", how="outer").fillna(0)
        max_inventory = float(merged["inventory_total"].max()) if not merged.empty else 0.0
        merged["stock_ratio"] = merged["inventory_total"].apply(
            lambda value: round(float(value) / max_inventory, 4) if max_inventory > 0 else 0.0
        )
        rows = []
        for _, row in merged.iterrows():
            region_name = self._clean_text(row.get("region_name"))
            if not region_name:
                continue
            city_name = self._region_to_city(region_name)
            city_code = self._city_code(city_name)
            warning_status = self._warning_status(float(row.get("stock_ratio", 0)))
            rows.append(
                {
                    "city_name_std": city_name,
                    "city_code": city_code,
                    "region_key": city_code or city_name,
                    "avg_price": round(float(row.get("avg_price", 0)), 2) if pd.notna(row.get("avg_price")) else 0,
                    "sales_volume": round(float(row.get("sales_volume", 0)), 2),
                    "inventory_total": round(float(row.get("inventory_total", 0)), 2),
                    "warning_status": warning_status,
                    "warning_level": self._warning_level(warning_status),
                }
            )
        return {"grain": grain, "period": latest_period, "regions": rows}

    def get_dashboard_stats(self, grain: str = "day", filters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        merged_filters = dict(filters or {})
        merged_filters["metric_name"] = ["sales_delivery", "sales_order_actual"]
        sales_df = self._load_records(merged_filters)
        if sales_df.empty:
            return {"price_heatmap": []}
        sales_df["record_date"] = pd.to_datetime(sales_df["record_date"], errors="coerce")
        sales_df["quantity"] = pd.to_numeric(sales_df["quantity"], errors="coerce")
        sales_df["price"] = pd.to_numeric(sales_df["price"], errors="coerce")
        latest_period = self._period_label(sales_df["record_date"].max(), grain)
        sales_df = sales_df[sales_df["record_date"].apply(lambda value: self._period_label(value, grain) == latest_period)]
        if sales_df.empty:
            return {"price_heatmap": []}
        sales_group = (
            sales_df.groupby("region_name", dropna=False)
            .agg(price=("price", "mean"), quantity=("quantity", "sum"))
            .reset_index()
        )
        inventory_filters = dict(filters or {})
        inventory_filters["metric_name"] = "inventory_balance"
        inventory_df = self._load_records(inventory_filters)
        inventory_ratio: Dict[str, float] = {}
        if not inventory_df.empty:
            inventory_df["record_date"] = pd.to_datetime(inventory_df["record_date"], errors="coerce")
            inventory_df["quantity"] = pd.to_numeric(inventory_df["quantity"], errors="coerce")
            latest_inventory_period = self._period_label(inventory_df["record_date"].max(), grain)
            inventory_df = inventory_df[inventory_df["record_date"].apply(lambda value: self._period_label(value, grain) == latest_inventory_period)]
            inventory_group = inventory_df.groupby("region_name", dropna=False)["quantity"].sum().reset_index()
            max_quantity = inventory_group["quantity"].max() or 0
            for _, row in inventory_group.iterrows():
                if pd.isna(row["region_name"]) or max_quantity <= 0:
                    continue
                inventory_ratio[str(row["region_name"])] = round(float(row["quantity"]) / float(max_quantity), 2)
        rows = []
        for _, row in sales_group.iterrows():
            region_name = self._clean_text(row["region_name"])
            if not region_name:
                continue
            city = self._region_to_city(region_name)
            rows.append(
                {
                    "city": city,
                    "price": round(float(row["price"]), 2) if pd.notna(row["price"]) else 0,
                    "stock_ratio": inventory_ratio.get(region_name, 0),
                }
            )
        return {"grain": grain, "period": latest_period, "price_heatmap": rows}

    def _parse_template(self, template_type: str, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        if template_type == "sales_data":
            return self._parse_sales_data(file_path, source_filename)
        if template_type == "sales_order":
            return self._parse_sales_order(file_path, source_filename)
        if template_type == "production_daily":
            return self._parse_production_daily(file_path, source_filename)
        if template_type == "operations_plan":
            return self._parse_operations_plan(file_path, source_filename)
        if template_type == "market_price":
            return self._parse_market_price(file_path, source_filename)
        if template_type == "competitor_price":
            return self._parse_competitor_price(file_path, source_filename)
        raise TemplateParseError(f"暂不支持的模板类型：{template_type}")

    def _parse_market_price(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path))
        required = ["日期", "区域名称", "产品名称", "市场价格", "数据来源"]
        self._ensure_required_columns(df, required, "市场价格模板")
        working = pd.DataFrame(
            {
                "source_index": df.index,
                "record_date": pd.to_datetime(df["日期"], errors="coerce").dt.date,
                "raw_region": df["区域名称"],
                "raw_product": df["产品名称"],
                "price": pd.to_numeric(df["市场价格"], errors="coerce"),
                "price_caliber": self._series_or_blank(df, "价格口径").replace("", pd.NA).fillna("区域市场主流成交参考价"),
                "data_source": self._series_or_blank(df, "数据来源"),
                "remark": self._series_or_blank(df, "备注"),
                "customer_type": self._series_or_blank(df, "客户类型"),
                "channel_type": self._series_or_blank(df, "渠道类型"),
                "destination": self._series_or_blank(df, "运输方式"),
            }
        )
        working = working[working["record_date"].notna() & working["price"].notna()].reset_index(drop=True)
        working["record_id"] = ""
        working["template_type"] = "market_price"
        working["metric_name"] = "market_price_reference"
        working["org_name"] = "市场参考"
        working["region_name"] = working["raw_region"].map(self._match_region)
        working["product_name"] = working["raw_product"].map(self._match_product)
        working["quantity"] = None
        working["amount"] = None
        working["inventory_category"] = "水泥库存"
        working["customer_name"] = working["customer_type"].fillna("")
        working["source_file_name"] = source_filename
        working["source_sheet_name"] = "Sheet1"
        working["source_row_no"] = working["source_index"] + 2
        working["price_type"] = "market_price"
        working["competitor_name"] = ""
        working["raw_org_name"] = "市场参考"
        working["raw_region_name"] = working["raw_region"].fillna("").map(self._clean_text)
        working["raw_product_name"] = working["raw_product"].fillna("").map(self._clean_text)
        working["raw_payload"] = [
            json.dumps(
                self._serialize_payload(
                    {
                        "客户类型": customer_type,
                        "渠道类型": channel_type,
                    }
                ),
                ensure_ascii=False,
            )
            for customer_type, channel_type in zip(working["customer_type"], working["channel_type"])
        ]
        records = working[
            [
                "record_id",
                "template_type",
                "metric_name",
                "record_date",
                "org_name",
                "region_name",
                "product_name",
                "quantity",
                "price",
                "amount",
                "inventory_category",
                "customer_name",
                "destination",
                "source_file_name",
                "source_sheet_name",
                "source_row_no",
                "price_type",
                "competitor_name",
                "price_caliber",
                "data_source",
                "remark",
                "raw_org_name",
                "raw_region_name",
                "raw_product_name",
                "raw_payload",
            ]
        ].to_dict(orient="records")
        return records, {
            "recognized_by": self.template_registry["market_price"]["recognized_by"],
            "sheet_summary": {"Sheet1": len(records)},
            "issues": [],
        }

    def _parse_competitor_price(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path))
        required = ["日期", "区域名称", "产品名称", "竞对名称", "竞对价格", "数据来源"]
        self._ensure_required_columns(df, required, "竞对价格模板")
        working = pd.DataFrame(
            {
                "source_index": df.index,
                "record_date": pd.to_datetime(df["日期"], errors="coerce").dt.date,
                "raw_region": df["区域名称"],
                "raw_product": df["产品名称"],
                "competitor_name": self._series_or_blank(df, "竞对名称"),
                "price": pd.to_numeric(df["竞对价格"], errors="coerce"),
                "price_caliber": self._series_or_blank(df, "价格口径").replace("", pd.NA).fillna("竞对成交参考价"),
                "data_source": self._series_or_blank(df, "数据来源"),
                "remark": self._series_or_blank(df, "备注"),
                "customer_type": self._series_or_blank(df, "客户类型"),
                "channel_type": self._series_or_blank(df, "渠道类型"),
                "destination": self._series_or_blank(df, "运输方式"),
            }
        )
        working = working[
            working["record_date"].notna() & working["price"].notna() & working["competitor_name"].replace("", pd.NA).notna()
        ].reset_index(drop=True)
        working["record_id"] = ""
        working["template_type"] = "competitor_price"
        working["metric_name"] = "competitor_price_reference"
        working["org_name"] = "竞对参考"
        working["region_name"] = working["raw_region"].map(self._match_region)
        working["product_name"] = working["raw_product"].map(self._match_product)
        working["quantity"] = None
        working["amount"] = None
        working["inventory_category"] = "水泥库存"
        working["customer_name"] = working["customer_type"].fillna("")
        working["source_file_name"] = source_filename
        working["source_sheet_name"] = "Sheet1"
        working["source_row_no"] = working["source_index"] + 2
        working["price_type"] = "competitor_price"
        working["raw_org_name"] = "竞对参考"
        working["raw_region_name"] = working["raw_region"].fillna("").map(self._clean_text)
        working["raw_product_name"] = working["raw_product"].fillna("").map(self._clean_text)
        working["raw_payload"] = [
            json.dumps(
                self._serialize_payload(
                    {
                        "客户类型": customer_type,
                        "渠道类型": channel_type,
                    }
                ),
                ensure_ascii=False,
            )
            for customer_type, channel_type in zip(working["customer_type"], working["channel_type"])
        ]
        records = working[
            [
                "record_id",
                "template_type",
                "metric_name",
                "record_date",
                "org_name",
                "region_name",
                "product_name",
                "quantity",
                "price",
                "amount",
                "inventory_category",
                "customer_name",
                "destination",
                "source_file_name",
                "source_sheet_name",
                "source_row_no",
                "price_type",
                "competitor_name",
                "price_caliber",
                "data_source",
                "remark",
                "raw_org_name",
                "raw_region_name",
                "raw_product_name",
                "raw_payload",
            ]
        ].to_dict(orient="records")
        return records, {
            "recognized_by": self.template_registry["competitor_price"]["recognized_by"],
            "sheet_summary": {"Sheet1": len(records)},
            "issues": [],
        }

    def _parse_sales_data(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path))
        required = ["出库日期", "库存组织", "型号", "数量"]
        self._ensure_required_columns(df, required, "销售数据")
        working = pd.DataFrame(
            {
                "source_index": df.index,
                "record_date": pd.to_datetime(df["出库日期"], errors="coerce").dt.date,
                "raw_org": df["库存组织"],
                "raw_region": self._series_or_blank(df, "部门").replace("", pd.NA).fillna(self._series_or_blank(df, "地区分类")),
                "raw_product": self._series_or_blank(df, "型号").replace("", pd.NA).fillna(self._series_or_blank(df, "物料名称")),
                "model_name": self._series_or_blank(df, "型号"),
                "spec_name": self._series_or_blank(df, "规格"),
                "quantity": pd.to_numeric(df["数量"], errors="coerce"),
                "price": pd.to_numeric(self._series_or_blank(df, "含税净价"), errors="coerce"),
                "amount": pd.to_numeric(self._series_or_blank(df, "价税合计"), errors="coerce"),
                "customer_name": self._series_or_blank(df, "订单客户").replace("", pd.NA).fillna(self._series_or_blank(df, "开票客户")),
                "customer_type": self._series_or_blank(df, "客户类型"),
                "destination": self._series_or_blank(df, "到达地"),
            }
        )
        working = working[working["record_date"].notna() & working["quantity"].notna()].reset_index(drop=True)
        working["record_id"] = ""
        working["template_type"] = "sales_data"
        working["metric_name"] = "sales_delivery"
        working["org_name"] = working["raw_org"].map(self._match_org)
        working["region_name"] = [
            self._match_region(raw_region or destination or raw_org)
            for raw_region, destination, raw_org in zip(working["raw_region"], working["destination"], working["raw_org"])
        ]
        working["product_name"] = working["raw_product"].map(self._match_product)
        working["model_name"] = working["model_name"].fillna("").map(self._clean_text)
        working["spec_name"] = working["spec_name"].fillna("").map(self._clean_text)
        working["model_spec_name"] = working.apply(self._compose_model_spec, axis=1)
        working["inventory_category"] = "水泥库存"
        working["source_file_name"] = source_filename
        working["source_sheet_name"] = "Sheet1"
        working["source_row_no"] = working["source_index"] + 2
        working["price"] = working["price"].where(working["price"].notna(), None)
        working["amount"] = working["amount"].where(working["amount"].notna(), None)
        working["customer_name"] = working["customer_name"].fillna("")
        working["customer_type"] = working["customer_type"].fillna("").map(self._clean_text)
        working["destination"] = working["destination"].fillna("")
        working["raw_org_name"] = working["raw_org"].fillna("").map(self._clean_text)
        working["raw_region_name"] = working["raw_region"].fillna("").map(self._clean_text)
        working["raw_product_name"] = working["raw_product"].fillna("").map(self._clean_text)
        working["raw_payload"] = ""
        records = working[
            [
                "record_id",
                "template_type",
                "metric_name",
                "record_date",
                "org_name",
                "region_name",
                "product_name",
                "quantity",
                "price",
                "amount",
                "inventory_category",
                "customer_name",
                "destination",
                "source_file_name",
                "source_sheet_name",
                "source_row_no",
                "model_name",
                "spec_name",
                "model_spec_name",
                "customer_type",
                "raw_org_name",
                "raw_region_name",
                "raw_product_name",
                "raw_payload",
            ]
        ].to_dict(orient="records")
        return records, {
            "recognized_by": self.template_registry["sales_data"]["recognized_by"],
            "sheet_summary": {"Sheet1": len(records)},
            "issues": [],
        }

    def _parse_sales_order(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path))
        required = ["单据日期", "库存组织", "型号"]
        self._ensure_required_columns(df, required, "销售订单")
        shipped_qty = pd.to_numeric(self._series_or_blank(df, "出库主数量"), errors="coerce")
        base_qty = pd.to_numeric(self._series_or_blank(df, "主数量"), errors="coerce")
        amount_series = pd.to_numeric(self._series_or_blank(df, "应收金额"), errors="coerce")
        fallback_amount_series = pd.to_numeric(self._series_or_blank(df, "暂估应收金额"), errors="coerce")
        working = pd.DataFrame(
            {
                "source_index": df.index,
                "record_date": pd.to_datetime(self._series_or_blank(df, "单据日期").replace("", pd.NA).fillna(self._series_or_blank(df, "建创时间")), errors="coerce").dt.date,
                "raw_org": df["库存组织"],
                "raw_region": self._series_or_blank(df, "部门"),
                "raw_product": self._series_or_blank(df, "型号").replace("", pd.NA).fillna(self._series_or_blank(df, "物料名称")),
                "model_name": self._series_or_blank(df, "型号"),
                "spec_name": self._series_or_blank(df, "规格"),
                "quantity": shipped_qty.fillna(base_qty),
                "amount": amount_series.fillna(fallback_amount_series),
                "customer_name": self._series_or_blank(df, "客户"),
                "customer_type": self._series_or_blank(df, "客户销售细分"),
                "destination": self._series_or_blank(df, "到达地"),
            }
        )
        working = working[working["record_date"].notna() & working["quantity"].notna()].reset_index(drop=True)
        working["record_id"] = ""
        working["template_type"] = "sales_order"
        working["metric_name"] = "sales_order_actual"
        working["org_name"] = working["raw_org"].map(self._match_org)
        working["region_name"] = [
            self._match_region(raw_region or destination or raw_org)
            for raw_region, destination, raw_org in zip(working["raw_region"], working["destination"], working["raw_org"])
        ]
        working["product_name"] = working["raw_product"].map(self._match_product)
        working["model_name"] = working["model_name"].fillna("").map(self._clean_text)
        working["spec_name"] = working["spec_name"].fillna("").map(self._clean_text)
        working["model_spec_name"] = working.apply(self._compose_model_spec, axis=1)
        working["price"] = [
            round(float(amount) / float(quantity), 2) if pd.notna(amount) and pd.notna(quantity) and float(quantity) != 0 else None
            for amount, quantity in zip(working["amount"], working["quantity"])
        ]
        working["inventory_category"] = "水泥库存"
        working["source_file_name"] = source_filename
        working["source_sheet_name"] = "Sheet1"
        working["source_row_no"] = working["source_index"] + 2
        working["customer_name"] = working["customer_name"].fillna("")
        working["customer_type"] = working["customer_type"].fillna("").map(self._clean_text)
        working["destination"] = working["destination"].fillna("")
        working["raw_org_name"] = working["raw_org"].fillna("").map(self._clean_text)
        working["raw_region_name"] = working["raw_region"].fillna("").map(self._clean_text)
        working["raw_product_name"] = working["raw_product"].fillna("").map(self._clean_text)
        working["raw_payload"] = ""
        records = working[
            [
                "record_id",
                "template_type",
                "metric_name",
                "record_date",
                "org_name",
                "region_name",
                "product_name",
                "quantity",
                "price",
                "amount",
                "inventory_category",
                "customer_name",
                "destination",
                "source_file_name",
                "source_sheet_name",
                "source_row_no",
                "model_name",
                "spec_name",
                "model_spec_name",
                "customer_type",
                "raw_org_name",
                "raw_region_name",
                "raw_product_name",
                "raw_payload",
            ]
        ].to_dict(orient="records")
        return records, {
            "recognized_by": self.template_registry["sales_order"]["recognized_by"],
            "sheet_summary": {"Sheet1": len(records)},
            "issues": [],
        }

    def _parse_production_daily(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        year, month = self._parse_year_month_from_text(source_filename)
        xls = pd.ExcelFile(file_path)
        issues: List[str] = []
        records: List[Dict[str, Any]] = []
        sheet_summary: Dict[str, int] = {}
        if "日销售量" in xls.sheet_names:
            daily_df = self._standardize_columns(pd.read_excel(file_path, sheet_name="日销售量", header=1))
            day_columns = [column for column in daily_df.columns if self._is_day_column(column)]
            daily_count = 0
            for index, row in daily_df.iterrows():
                raw_org = row.get("库存组织")
                if not self._clean_text(raw_org) or self._is_aggregate_text(raw_org):
                    continue
                for column in day_columns:
                    quantity = self._to_number(row.get(column))
                    if quantity is None:
                        continue
                    record_date = self._safe_date(year, month, int(column))
                    if record_date is None:
                        continue
                    records.append(
                        self._build_record(
                            template_type="production_daily",
                            metric_name="daily_sales_quantity",
                            record_date=record_date,
                            org_name=self._match_org(raw_org),
                            region_name=self._match_region(raw_org),
                            product_name="P.O 42.5",
                            quantity=quantity,
                            price=None,
                            amount=None,
                            inventory_category="水泥库存",
                            customer_name=None,
                            destination=None,
                            source_file_name=source_filename,
                            source_sheet_name="日销售量",
                            source_row_no=index + 3,
                            raw_org_name=raw_org,
                            raw_region_name=raw_org,
                            raw_product_name="日销售量",
                            raw_payload={
                                "库存组织": raw_org,
                                "日": column,
                                "数量": quantity,
                            },
                        )
                    )
                    daily_count += 1
            sheet_summary["日销售量"] = daily_count
        else:
            issues.append("缺少日销售量 sheet，无法输出生产日报销量明细。")
        if "库存" in xls.sheet_names:
            inventory_df = self._standardize_columns(pd.read_excel(file_path, sheet_name="库存", header=1))
            day_columns = [column for column in inventory_df.columns if self._is_day_column(column)]
            current_category = ""
            inventory_count = 0
            for index, row in inventory_df.iterrows():
                category_candidate = self._clean_text(row.iloc[0] if len(row) > 0 else None)
                subtype = row.iloc[1] if len(row) > 1 else None
                raw_org = row.iloc[2] if len(row) > 2 else None
                if category_candidate:
                    current_category = self._match_inventory_category(category_candidate)
                if current_category not in self.standard_inventory_categories:
                    continue
                if not self._clean_text(raw_org) or self._is_aggregate_text(raw_org):
                    continue
                raw_product = subtype if pd.notna(subtype) else None
                product_name = "熟料" if current_category == "熟料库存" else self._match_product(raw_product)
                for column in day_columns:
                    quantity = self._to_number(row.get(column))
                    if quantity is None:
                        continue
                    record_date = self._safe_date(year, month, int(column))
                    if record_date is None:
                        continue
                    records.append(
                        self._build_record(
                            template_type="production_daily",
                            metric_name="inventory_balance",
                            record_date=record_date,
                            org_name=self._match_org(raw_org),
                            region_name=self._match_region(raw_org),
                            product_name=product_name,
                            quantity=quantity,
                            price=None,
                            amount=None,
                            inventory_category=current_category,
                            customer_name=None,
                            destination=None,
                            source_file_name=source_filename,
                            source_sheet_name="库存",
                            source_row_no=index + 3,
                            raw_org_name=raw_org,
                            raw_region_name=raw_org,
                            raw_product_name=raw_product,
                            raw_payload={
                                "库存分类": current_category,
                                "库存组织": raw_org,
                                "品类": raw_product,
                                "日": column,
                                "数量": quantity,
                            },
                        )
                    )
                    inventory_count += 1
            sheet_summary["库存"] = inventory_count
        else:
            issues.append("缺少库存 sheet，无法输出库存日明细。")
        return records, {
            "recognized_by": self.template_registry["production_daily"]["recognized_by"],
            "sheet_summary": sheet_summary,
            "issues": issues,
        }

    def _parse_operations_plan(self, file_path: str, source_filename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        year = self._parse_year_from_text(source_filename)
        xls = pd.ExcelFile(file_path)
        records: List[Dict[str, Any]] = []
        issues: List[str] = []
        sheet_summary: Dict[str, int] = {}
        mill_rate_records = self._parse_run_rate_sheet(
            file_path=file_path,
            sheet_name="2025年水泥生产能力（55天）",
            year=year,
            source_file_name=source_filename,
            metric_name="mill_run_rate_plan",
        ) if "2025年水泥生产能力（55天）" in xls.sheet_names else []
        if mill_rate_records:
            sheet_summary["2025年水泥生产能力（55天）"] = len(mill_rate_records)
            records.extend(mill_rate_records)
        kiln_rate_records = self._parse_run_rate_sheet(
            file_path=file_path,
            sheet_name="2025年熟料生产能力（29+7天）",
            year=year,
            source_file_name=source_filename,
            metric_name="kiln_run_rate_plan",
        ) if "2025年熟料生产能力（29+7天）" in xls.sheet_names else []
        if kiln_rate_records:
            sheet_summary["2025年熟料生产能力（29+7天）"] = len(kiln_rate_records)
            records.extend(kiln_rate_records)
        plan_records = self._parse_month_plan_sheet(
            file_path=file_path,
            sheet_name="2025年水泥生产计划",
            year=year,
            template_type="operations_plan",
            metric_name="cement_production_plan",
            inventory_category="水泥库存",
            source_file_name=source_filename,
        ) if "2025年水泥生产计划" in xls.sheet_names else []
        if plan_records:
            sheet_summary["2025年水泥生产计划"] = len(plan_records)
            records.extend(plan_records)
        else:
            issues.append("水泥生产计划 sheet 未产出有效记录。")
        clinker_records = self._parse_month_plan_sheet(
            file_path=file_path,
            sheet_name="2025年熟料消耗计划",
            year=year,
            template_type="operations_plan",
            metric_name="clinker_consumption_plan",
            inventory_category="熟料库存",
            source_file_name=source_filename,
        ) if "2025年熟料消耗计划" in xls.sheet_names else []
        if clinker_records:
            sheet_summary["2025年熟料消耗计划"] = len(clinker_records)
            records.extend(clinker_records)
        else:
            issues.append("熟料消耗计划 sheet 未产出有效记录。")
        transfer_records = self._parse_transfer_plan_sheet(
            file_path=file_path,
            sheet_name="2025年熟料调拨计划",
            year=year,
            source_file_name=source_filename,
        ) if "2025年熟料调拨计划" in xls.sheet_names else []
        if transfer_records:
            sheet_summary["2025年熟料调拨计划"] = len(transfer_records)
            records.extend(transfer_records)
        else:
            issues.append("熟料调拨计划 sheet 未产出有效记录。")
        return records, {
            "recognized_by": self.template_registry["operations_plan"]["recognized_by"],
            "sheet_summary": sheet_summary,
            "issues": issues,
        }

    def _parse_run_rate_sheet(
        self,
        file_path: str,
        sheet_name: str,
        year: int,
        source_file_name: str,
        metric_name: str,
    ) -> List[Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path, sheet_name=sheet_name, header=1))
        if len(df.columns) < 3:
            return []
        entity_column = df.columns[0]
        item_column = df.columns[1]
        df[entity_column] = df[entity_column].ffill()
        month_day_map: Dict[int, float] = {}
        for _, row in df.iterrows():
            item_text = self._clean_text(row.get(item_column))
            if "天数" in item_text:
                for month in range(1, 13):
                    month_column = self._find_month_column(df.columns, month)
                    if month_column is None:
                        continue
                    day_value = self._to_number(row.get(month_column))
                    if day_value is not None and day_value > 0:
                        month_day_map[month] = day_value
                break
        if not month_day_map:
            return []
        records: List[Dict[str, Any]] = []
        for index, row in df.iterrows():
            item_text = self._clean_text(row.get(item_column))
            if "运行天数" not in item_text:
                continue
            raw_org = row.get(entity_column)
            if not self._clean_text(raw_org):
                continue
            for month in range(1, 13):
                month_column = self._find_month_column(df.columns, month)
                if month_column is None or month not in month_day_map:
                    continue
                run_days = self._to_number(row.get(month_column))
                if run_days is None:
                    continue
                run_rate = round((run_days / month_day_map[month]) * 100, 2) if month_day_map[month] else None
                if run_rate is None:
                    continue
                records.append(
                    self._build_record(
                        template_type="operations_plan",
                        metric_name=metric_name,
                        record_date=date(year, month, 1),
                        org_name=self._match_org(raw_org),
                        region_name=self._match_region(raw_org),
                        product_name="熟料" if metric_name == "kiln_run_rate_plan" else "P.O 42.5",
                        quantity=run_rate,
                        price=None,
                        amount=None,
                        inventory_category="熟料库存" if metric_name == "kiln_run_rate_plan" else "水泥库存",
                        customer_name=None,
                        destination=None,
                        source_file_name=source_file_name,
                        source_sheet_name=sheet_name,
                        source_row_no=index + 3,
                        raw_org_name=raw_org,
                        raw_region_name=raw_org,
                        raw_product_name=item_text,
                        raw_payload={
                            "项目": item_text,
                            "月份": f"{month}月",
                            "运行天数": run_days,
                            "天数": month_day_map[month],
                            "运转率": run_rate,
                        },
                    )
                )
        return records

    def _parse_month_plan_sheet(
        self,
        file_path: str,
        sheet_name: str,
        year: int,
        template_type: str,
        metric_name: str,
        inventory_category: str,
        source_file_name: str,
    ) -> List[Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path, sheet_name=sheet_name, header=3))
        if "基地" not in df.columns or "品种" not in df.columns:
            raise TemplateParseError(f"{sheet_name} 缺少基地或品种字段。")
        df["基地"] = df["基地"].ffill()
        records: List[Dict[str, Any]] = []
        for index, row in df.iterrows():
            raw_org = row.get("基地")
            raw_product = row.get("品种")
            if not self._clean_text(raw_org) or not self._clean_text(raw_product):
                continue
            for month in range(1, 13):
                quantity = self._to_number(row.get(f"{month}月"))
                if quantity is None:
                    continue
                records.append(
                    self._build_record(
                        template_type=template_type,
                        metric_name=metric_name,
                        record_date=date(year, month, 1),
                        org_name=self._match_org(raw_org),
                        region_name=self._match_region(raw_org),
                        product_name="熟料" if inventory_category == "熟料库存" and "熟料" in metric_name else self._match_product(raw_product),
                        quantity=quantity,
                        price=None,
                        amount=None,
                        inventory_category=inventory_category,
                        customer_name=None,
                        destination=None,
                        source_file_name=source_file_name,
                        source_sheet_name=sheet_name,
                        source_row_no=index + 5,
                        raw_org_name=raw_org,
                        raw_region_name=raw_org,
                        raw_product_name=raw_product,
                        raw_payload={
                            "基地": raw_org,
                            "品种": raw_product,
                            "月份": f"{month}月",
                            "数量": quantity,
                        },
                    )
                )
        return records

    def _parse_transfer_plan_sheet(self, file_path: str, sheet_name: str, year: int, source_file_name: str) -> List[Dict[str, Any]]:
        df = self._standardize_columns(pd.read_excel(file_path, sheet_name=sheet_name, header=3))
        if "项目" not in df.columns or "基地" not in df.columns:
            raise TemplateParseError(f"{sheet_name} 缺少项目或基地字段。")
        df["项目"] = df["项目"].ffill()
        df["基地"] = df["基地"].ffill()
        records: List[Dict[str, Any]] = []
        for index, row in df.iterrows():
            raw_metric = row.get("项目")
            raw_org = row.get("基地")
            if not self._clean_text(raw_metric) or not self._clean_text(raw_org):
                continue
            metric_name = self._map_transfer_metric(raw_metric)
            for month in range(1, 13):
                quantity = self._to_number(row.get(f"{month}月"))
                if quantity is None:
                    continue
                records.append(
                    self._build_record(
                        template_type="operations_plan",
                        metric_name=metric_name,
                        record_date=date(year, month, 1),
                        org_name=self._match_org(raw_org),
                        region_name=self._match_region(raw_org),
                        product_name="熟料",
                        quantity=quantity,
                        price=None,
                        amount=None,
                        inventory_category="熟料库存",
                        customer_name=None,
                        destination=None,
                        source_file_name=source_file_name,
                        source_sheet_name=sheet_name,
                        source_row_no=index + 5,
                        raw_org_name=raw_org,
                        raw_region_name=raw_org,
                        raw_product_name="熟料",
                        raw_payload={
                            "项目": raw_metric,
                            "基地": raw_org,
                            "月份": f"{month}月",
                            "数量": quantity,
                        },
                    )
                )
        return records

    def _build_record(
        self,
        template_type: str,
        metric_name: str,
        record_date: date,
        org_name: Optional[str],
        region_name: Optional[str],
        product_name: Optional[str],
        quantity: Optional[float],
        price: Optional[float],
        amount: Optional[float],
        inventory_category: Optional[str],
        customer_name: Optional[str],
        destination: Optional[str],
        source_file_name: str,
        source_sheet_name: str,
        source_row_no: int,
        raw_org_name: Optional[str],
        raw_region_name: Optional[str],
        raw_product_name: Optional[str],
        raw_payload: Dict[str, Any],
        model_name: Optional[str] = None,
        spec_name: Optional[str] = None,
        model_spec_name: Optional[str] = None,
        customer_type: Optional[str] = None,
        price_type: Optional[str] = None,
        competitor_name: Optional[str] = None,
        price_caliber: Optional[str] = None,
        data_source: Optional[str] = None,
        remark: Optional[str] = None,
    ) -> Dict[str, Any]:
        return {
            "record_id": "",
            "template_type": template_type,
            "metric_name": metric_name,
            "record_date": record_date.isoformat(),
            "org_name": org_name,
            "region_name": region_name,
            "product_name": product_name,
            "quantity": quantity,
            "price": price,
            "amount": amount,
            "inventory_category": inventory_category,
            "customer_name": self._clean_text(customer_name),
            "destination": self._clean_text(destination),
            "source_file_name": source_file_name,
            "source_sheet_name": source_sheet_name,
            "source_row_no": source_row_no,
            "model_name": self._clean_text(model_name),
            "spec_name": self._clean_text(spec_name),
            "model_spec_name": self._clean_text(model_spec_name),
            "customer_type": self._clean_text(customer_type),
            "price_type": self._clean_text(price_type),
            "competitor_name": self._clean_text(competitor_name),
            "price_caliber": self._clean_text(price_caliber),
            "data_source": self._clean_text(data_source),
            "remark": self._clean_text(remark),
            "raw_org_name": self._clean_text(raw_org_name),
            "raw_region_name": self._clean_text(raw_region_name),
            "raw_product_name": self._clean_text(raw_product_name),
            "raw_payload": json.dumps(self._serialize_payload(raw_payload), ensure_ascii=False),
        }

    def _build_summary_frame(self, grain: str, filters: Dict[str, Any]) -> pd.DataFrame:
        if grain not in {"day", "week", "month", "year"}:
            raise TemplateParseError("grain 仅支持 day/week/month/year。")
        df = self._load_records(filters)
        if df.empty:
            return pd.DataFrame()
        df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        df["price"] = pd.to_numeric(df["price"], errors="coerce")
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce")
        df["period"] = df["record_date"].apply(lambda value: self._period_label(value, grain))
        grouped = (
            df.groupby(
                ["period", "template_type", "metric_name", "org_name", "region_name", "product_name", "inventory_category"],
                dropna=False,
            )
            .agg(
                quantity_total=("quantity", "sum"),
                amount_total=("amount", "sum"),
                price_mean=("price", "mean"),
                record_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["quantity_total"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["quantity_total"]) and float(row["quantity_total"]) != 0
            else (round(float(row["price_mean"]), 2) if pd.notna(row["price_mean"]) else None),
            axis=1,
        )
        grouped["quantity_total"] = grouped["quantity_total"].apply(lambda value: round(float(value), 2) if pd.notna(value) else None)
        grouped["amount_total"] = grouped["amount_total"].apply(lambda value: round(float(value), 2) if pd.notna(value) else None)
        grouped = grouped.drop(columns=["price_mean"])
        grouped = grouped.sort_values(["period", "region_name", "org_name", "product_name"]).reset_index(drop=True)
        return grouped

    def _build_sales_domain_view(self, frame: pd.DataFrame, grain: str, period: str) -> Dict[str, Any]:
        delivery_df = frame[frame["metric_name"] == "sales_delivery"].copy()
        order_df = frame[frame["metric_name"] == "sales_order_actual"].copy()
        delivery_qty = float(delivery_df["quantity"].sum()) if not delivery_df.empty else 0.0
        order_qty = float(order_df["quantity"].sum()) if not order_df.empty else 0.0
        delivery_amt = float(delivery_df["amount"].sum()) if not delivery_df.empty else 0.0
        avg_price = round((delivery_amt / delivery_qty), 2) if delivery_qty > 0 and delivery_amt > 0 else (
            round(float(delivery_df["price"].mean()), 2) if not delivery_df.empty and pd.notna(delivery_df["price"].mean()) else 0.0
        )
        plan_completion = round((delivery_qty / order_qty), 4) if order_qty > 0 else 0.0
        delivery_group = (
            delivery_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(
                delivery_quantity_total=("quantity", "sum"),
                delivery_amount_total=("amount", "sum"),
                delivery_avg_price=("price", "mean"),
                delivery_record_count=("record_id", "count"),
            )
            .reset_index()
        )
        order_group = (
            order_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(order_quantity_total=("quantity", "sum"))
            .reset_index()
        )
        l2_frame = pd.merge(delivery_group, order_group, on=["region_name", "org_name"], how="outer").fillna(0)
        l2_frame["avg_price"] = l2_frame.apply(
            lambda row: round(float(row["delivery_amount_total"]) / float(row["delivery_quantity_total"]), 2)
            if pd.notna(row["delivery_amount_total"]) and pd.notna(row["delivery_quantity_total"]) and float(row["delivery_quantity_total"]) != 0
            else (round(float(row["delivery_avg_price"]), 2) if pd.notna(row["delivery_avg_price"]) else 0.0),
            axis=1,
        )
        l2_frame["plan_completion_rate"] = l2_frame.apply(
            lambda row: round(float(row["delivery_quantity_total"]) / float(row["order_quantity_total"]), 4)
            if float(row["order_quantity_total"]) > 0
            else 0.0,
            axis=1,
        )
        l2_frame = l2_frame.rename(
            columns={
                "delivery_quantity_total": "quantity_total",
                "delivery_amount_total": "amount_total",
                "delivery_record_count": "record_count",
            }
        )
        l2_rows = l2_frame.fillna("").to_dict(orient="records")
        l1 = {
            "sales_volume": round(delivery_qty, 2),
            "order_volume": round(order_qty, 2),
            "avg_price": avg_price,
            "tax_inclusive_price": avg_price,
            "region_count": int(delivery_df["region_name"].replace("", pd.NA).dropna().nunique()),
            "product_count": int(delivery_df["product_name"].replace("", pd.NA).dropna().nunique()),
            "plan_completion_rate": plan_completion,
            "detail_count": int(len(delivery_df) + len(order_df)),
        }
        return {"domain": "sales", "grain": grain, "period": period, "l1": l1, "l2_rows": l2_rows, "l3_fields": self.get_schema()["detail_fields"]}

    def _build_overview_domain_view(self, frame: pd.DataFrame, grain: str, period: str) -> Dict[str, Any]:
        sales_payload = self._build_sales_domain_view(frame.copy(), grain, period)
        production_payload = self._build_production_domain_view(frame.copy(), grain, period)
        inventory_payload = self._build_inventory_domain_view(frame.copy(), grain, period)
        warning_summary = {
            "high_risk_org_count": sum(1 for row in inventory_payload.get("l2_rows", []) if row.get("warning_status") == "红色预警"),
            "medium_risk_org_count": sum(1 for row in inventory_payload.get("l2_rows", []) if row.get("warning_status") == "黄色预警"),
        }
        l1 = {
            "kpi_cards": {
                "sales_volume": sales_payload.get("l1", {}).get("sales_volume", 0),
                "avg_price": sales_payload.get("l1", {}).get("avg_price", 0),
                "production_output": production_payload.get("l1", {}).get("production_output", 0),
                "total_inventory": inventory_payload.get("l1", {}).get("total_inventory", 0),
            },
            "sales_summary": sales_payload.get("l1", {}),
            "production_summary": production_payload.get("l1", {}),
            "inventory_summary": inventory_payload.get("l1", {}),
            "warning_summary": warning_summary,
        }
        l2_rows = []
        for domain_name, payload in [("sales", sales_payload), ("production", production_payload), ("inventory", inventory_payload)]:
            for row in payload.get("l2_rows", []):
                merged = dict(row)
                merged["domain"] = domain_name
                l2_rows.append(merged)
        return {"domain": "overview", "grain": grain, "period": period, "l1": l1, "l2_rows": l2_rows, "l3_fields": self.get_schema()["detail_fields"]}

    def _build_production_domain_view(self, frame: pd.DataFrame, grain: str, period: str) -> Dict[str, Any]:
        actual_df = frame[frame["metric_name"] == "daily_sales_quantity"].copy()
        plan_df = frame[frame["metric_name"] == "cement_production_plan"].copy()
        mill_df = frame[frame["metric_name"] == "mill_run_rate_plan"].copy()
        kiln_df = frame[frame["metric_name"] == "kiln_run_rate_plan"].copy()
        actual_qty = float(actual_df["quantity"].sum()) if not actual_df.empty else 0.0
        plan_qty = float(plan_df["quantity"].sum()) if not plan_df.empty else 0.0
        mill_rate = round(float(mill_df["quantity"].mean()), 2) if not mill_df.empty and pd.notna(mill_df["quantity"].mean()) else 0.0
        kiln_rate = round(float(kiln_df["quantity"].mean()), 2) if not kiln_df.empty and pd.notna(kiln_df["quantity"].mean()) else 0.0
        capacity_utilization = round((mill_rate + kiln_rate) / 2, 2) if mill_rate or kiln_rate else 0.0
        plan_completion = round((actual_qty / plan_qty), 4) if plan_qty > 0 else 0.0
        actual_group = (
            actual_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(production_output=("quantity", "sum"), actual_record_count=("record_id", "count"))
            .reset_index()
        )
        plan_group = (
            plan_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(production_plan=("quantity", "sum"), plan_record_count=("record_id", "count"))
            .reset_index()
        )
        mill_group = (
            mill_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(mill_run_rate=("quantity", "mean"))
            .reset_index()
        )
        kiln_group = (
            kiln_df.groupby(["region_name", "org_name"], dropna=False)
            .agg(kiln_run_rate=("quantity", "mean"))
            .reset_index()
        )
        l2_frame = actual_group.merge(plan_group, on=["region_name", "org_name"], how="outer")
        l2_frame = l2_frame.merge(mill_group, on=["region_name", "org_name"], how="outer")
        l2_frame = l2_frame.merge(kiln_group, on=["region_name", "org_name"], how="outer").fillna(0)
        l2_frame = l2_frame[
            l2_frame["region_name"].astype(str).str.strip().ne("") & l2_frame["org_name"].astype(str).str.strip().ne("")
        ].copy()
        l2_frame["production_plan_completion_rate"] = l2_frame.apply(
            lambda row: round(float(row["production_output"]) / float(row["production_plan"]), 4)
            if float(row["production_plan"]) > 0
            else 0.0,
            axis=1,
        )
        l2_frame["capacity_utilization_rate"] = l2_frame.apply(
            lambda row: round((float(row["mill_run_rate"]) + float(row["kiln_run_rate"])) / 2, 2)
            if (float(row["mill_run_rate"]) or float(row["kiln_run_rate"]))
            else 0.0,
            axis=1,
        )
        l2_frame["record_count"] = l2_frame.apply(
            lambda row: int(float(row.get("actual_record_count", 0)) + float(row.get("plan_record_count", 0))),
            axis=1,
        )
        l2_rows = l2_frame.fillna("").to_dict(orient="records")
        l1 = {
            "production_output": round(actual_qty, 2),
            "production_plan": round(plan_qty, 2),
            "production_plan_completion_rate": plan_completion,
            "mill_run_rate": mill_rate,
            "kiln_run_rate": kiln_rate,
            "capacity_utilization_rate": capacity_utilization,
            "detail_count": int(len(actual_df) + len(plan_df) + len(mill_df) + len(kiln_df)),
        }
        return {"domain": "production", "grain": grain, "period": period, "l1": l1, "l2_rows": l2_rows, "l3_fields": self.get_schema()["detail_fields"]}

    def _build_inventory_domain_view(self, frame: pd.DataFrame, grain: str, period: str) -> Dict[str, Any]:
        inventory_df = frame[frame["metric_name"] == "inventory_balance"].copy()
        cement_df = inventory_df[inventory_df["inventory_category"] == "水泥库存"].copy()
        clinker_df = inventory_df[inventory_df["inventory_category"] == "熟料库存"].copy()
        cement_total = float(cement_df["quantity"].sum()) if not cement_df.empty else 0.0
        clinker_total = float(clinker_df["quantity"].sum()) if not clinker_df.empty else 0.0
        cement_org = (
            cement_df.groupby(["region_name", "org_name"], dropna=False)["quantity"]
            .sum()
            .reset_index(name="cement_inventory")
        )
        clinker_org = (
            clinker_df.groupby(["region_name", "org_name"], dropna=False)["quantity"]
            .sum()
            .reset_index(name="clinker_inventory")
        )
        org_totals = (
            inventory_df.groupby(["region_name", "org_name"], dropna=False)["quantity"]
            .sum()
            .reset_index(name="total_inventory")
        )
        org_totals = org_totals.merge(cement_org, on=["region_name", "org_name"], how="left")
        org_totals = org_totals.merge(clinker_org, on=["region_name", "org_name"], how="left")
        org_totals[["cement_inventory", "clinker_inventory"]] = org_totals[["cement_inventory", "clinker_inventory"]].fillna(0)
        max_inventory = float(org_totals["total_inventory"].max()) if not org_totals.empty else 0.0
        org_totals["stock_ratio"] = org_totals["total_inventory"].apply(
            lambda value: round(float(value) / max_inventory, 4) if max_inventory > 0 else 0.0
        )
        org_totals["warning_status"] = org_totals["stock_ratio"].apply(self._warning_status)
        l2_rows = org_totals.fillna("").to_dict(orient="records")
        total_inventory = cement_total + clinker_total
        l1_ratio = round(float(org_totals["stock_ratio"].mean()), 4) if not org_totals.empty else 0.0
        l1 = {
            "cement_inventory": round(cement_total, 2),
            "clinker_inventory": round(clinker_total, 2),
            "total_inventory": round(total_inventory, 2),
            "stock_ratio": l1_ratio,
            "warning_status": self._warning_status(l1_ratio),
            "detail_count": int(len(inventory_df)),
        }
        return {"domain": "inventory", "grain": grain, "period": period, "l1": l1, "l2_rows": l2_rows, "l3_fields": self.get_schema()["detail_fields"]}

    def _ensure_sales_dashboard_cache(self) -> None:
        count_df = pd.read_sql_query("SELECT COUNT(*) AS total FROM sales_dashboard_cache", self.engine)
        total = int(count_df.iloc[0]["total"]) if not count_df.empty else 0
        if total == 0:
            self._refresh_sales_dashboard_cache()

    def _refresh_sales_dashboard_cache(self) -> None:
        df = self._get_cached_records_frame().copy()
        if df.empty:
            with self.engine.begin() as connection:
                connection.exec_driver_sql("DELETE FROM sales_dashboard_cache")
            return
        sales_df = df[
            df["template_type"].isin(["sales_data", "sales_order"])
            & df["metric_name"].isin(["sales_delivery", "sales_order_actual"])
        ].copy()
        if sales_df.empty:
            with self.engine.begin() as connection:
                connection.exec_driver_sql("DELETE FROM sales_dashboard_cache")
            return
        sales_df["period"] = sales_df["record_date"].dt.strftime("%Y-%m")
        periods = sorted([period for period in sales_df["period"].dropna().unique() if period])
        rows = []
        for period in periods:
            period_frame = sales_df[sales_df["period"] == period].copy()
            payload = self._build_sales_dashboard_cache_payload(period_frame, period)
            year_text, month_text = period.split("-")
            rows.append(
                {
                    "period": period,
                    "global_year": int(year_text),
                    "global_month": int(month_text),
                    "payload_json": json.dumps(payload, ensure_ascii=False),
                    "updated_at": datetime.now().isoformat(timespec="seconds"),
                }
            )
        cache_df = pd.DataFrame(rows)
        with self.engine.begin() as connection:
            connection.exec_driver_sql("DELETE FROM sales_dashboard_cache")
        if not cache_df.empty:
            cache_df.to_sql("sales_dashboard_cache", self.engine, if_exists="append", index=False, method="multi", chunksize=200)

    def _build_sales_dashboard_cache_payload(self, frame: pd.DataFrame, period: str) -> Dict[str, Any]:
        delivery_df = frame[frame["metric_name"] == "sales_delivery"].copy()
        order_df = frame[frame["metric_name"] == "sales_order_actual"].copy()
        order_rows = self._build_sales_order_summary_rows(order_df, period)
        l2_rows = self._build_sales_l2_rows(delivery_df)
        l3_rows = self._build_sales_l3_rows(delivery_df)
        flow_rows = self._build_sales_flow_rows(delivery_df)
        return {
            "contract_version": "v1",
            "period": period,
            "order_rows": order_rows,
            "l2_rows": l2_rows,
            "l3_rows": l3_rows,
            "flow_rows": flow_rows,
        }

    def _build_sales_order_summary_rows(self, order_df: pd.DataFrame, period: str) -> List[Dict[str, Any]]:
        if order_df.empty:
            return []
        grouped = (
            order_df.groupby(["org_name", "region_name", "product_name"], dropna=False)
            .agg(
                quantity_total=("quantity", "sum"),
                amount_total=("amount", "sum"),
                price_mean=("price", "mean"),
                record_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["quantity_total"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["quantity_total"]) and float(row["quantity_total"]) != 0
            else (round(float(row["price_mean"]), 2) if pd.notna(row["price_mean"]) else None),
            axis=1,
        )
        grouped = grouped.fillna("")
        grouped = grouped.sort_values(["region_name", "org_name", "product_name"]).reset_index(drop=True)
        return [
            {
                "period": period,
                "template_type": "sales_order",
                "metric_name": "sales_order_actual",
                "org_name": row["org_name"],
                "region_name": row["region_name"],
                "product_name": row["product_name"],
                "inventory_category": "",
                "quantity_total": round(float(row["quantity_total"]), 2) if row["quantity_total"] != "" else 0,
                "amount_total": round(float(row["amount_total"]), 2) if row["amount_total"] != "" else 0,
                "avg_price": row["avg_price"],
                "record_count": int(row["record_count"]),
            }
            for _, row in grouped.iterrows()
        ]

    def _build_sales_l2_rows(self, delivery_df: pd.DataFrame) -> List[Dict[str, Any]]:
        if delivery_df.empty:
            return []
        grouped = (
            delivery_df.groupby(["region_name", "raw_region_name", "model_name", "spec_name", "model_spec_name"], dropna=False)
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped = grouped[grouped["model_spec_name"] != ""]
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped["can_drill"] = grouped["detail_count"].apply(lambda value: bool(int(value or 0) > 0))
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).reset_index(drop=True)
        return [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "model_name": row["model_name"],
                "spec_name": row["spec_name"],
                "model_spec_name": row["model_spec_name"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
                "can_drill": bool(row["can_drill"]),
            }
            for _, row in grouped.iterrows()
        ]

    def _build_sales_l3_rows(self, delivery_df: pd.DataFrame) -> List[Dict[str, Any]]:
        if delivery_df.empty:
            return []
        grouped = (
            delivery_df.groupby(["region_name", "raw_region_name", "model_spec_name", "customer_type"], dropna=False)
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped = grouped[(grouped["model_spec_name"] != "") & (grouped["customer_type"] != "")]
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).reset_index(drop=True)
        return [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "model_spec_name": row["model_spec_name"],
                "customer_type": row["customer_type"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
            }
            for _, row in grouped.iterrows()
        ]

    def _build_sales_flow_rows(self, delivery_df: pd.DataFrame) -> List[Dict[str, Any]]:
        if delivery_df.empty:
            return []
        grouped = (
            delivery_df.groupby(
                [
                    "region_name",
                    "raw_region_name",
                    "org_name",
                    "raw_org_name",
                    "customer_type",
                    "destination",
                    "model_name",
                    "spec_name",
                    "product_name",
                    "model_spec_name",
                ],
                dropna=False,
            )
            .agg(
                sales_volume=("quantity", "sum"),
                amount_total=("amount", "sum"),
                detail_count=("record_id", "count"),
            )
            .reset_index()
        )
        grouped = grouped.fillna("")
        grouped["final_flow"] = grouped["customer_type"].apply(
            lambda value: self._clean_text(value) or "未识别最终流向"
        )
        grouped["avg_price"] = grouped.apply(
            lambda row: round(float(row["amount_total"]) / float(row["sales_volume"]), 2)
            if pd.notna(row["amount_total"]) and pd.notna(row["sales_volume"]) and float(row["sales_volume"]) != 0
            else 0.0,
            axis=1,
        )
        grouped = grouped.sort_values(["sales_volume", "amount_total"], ascending=[False, False]).reset_index(drop=True)
        return [
            {
                "region_name": row["region_name"],
                "raw_region_name": row["raw_region_name"],
                "org_name": row["org_name"],
                "raw_org_name": row["raw_org_name"],
                "model_name": row["model_name"],
                "spec_name": row["spec_name"],
                "product_name": row["product_name"],
                "model_spec_name": row["model_spec_name"],
                "customer_type": row["customer_type"],
                "final_flow": row["final_flow"],
                "destination": row["destination"],
                "sales_volume": round(float(row["sales_volume"]), 2),
                "amount_total": round(float(row["amount_total"]), 2),
                "avg_price": round(float(row["avg_price"]), 2),
                "detail_count": int(row["detail_count"]),
            }
            for _, row in grouped.iterrows()
        ]

    def _ensure_dashboard_caches(self) -> None:
        self._ensure_sales_dashboard_cache()
        self._ensure_inventory_dashboard_cache()
        self._ensure_production_dashboard_cache()
        self._ensure_pricing_dashboard_cache()

    def _refresh_dashboard_caches(self) -> None:
        self._refresh_sales_dashboard_cache()
        self._refresh_inventory_dashboard_cache()
        self._refresh_production_dashboard_cache()
        self._refresh_pricing_dashboard_cache()

    def _ensure_inventory_dashboard_cache(self) -> None:
        if self._cached_table_count("inventory_dashboard_cache") == 0:
            self._refresh_inventory_dashboard_cache()

    def _ensure_production_dashboard_cache(self) -> None:
        if self._cached_table_count("production_dashboard_cache") == 0:
            self._refresh_production_dashboard_cache()

    def _ensure_pricing_dashboard_cache(self) -> None:
        if self._cached_table_count("pricing_dashboard_cache") == 0:
            self._refresh_pricing_dashboard_cache()

    def _cached_table_count(self, table_name: str) -> int:
        count_df = pd.read_sql_query(f"SELECT COUNT(*) AS total FROM {table_name}", self.engine)
        return int(count_df.iloc[0]["total"]) if not count_df.empty else 0

    def _resolve_cached_period(self, table_name: str, filters: Dict[str, Any]) -> str:
        global_year = filters.get("global_year")
        global_month = filters.get("global_month")
        if global_year and global_month:
            return f"{int(global_year):04d}-{int(global_month):02d}"
        latest_df = pd.read_sql_query(
            f"SELECT period FROM {table_name} ORDER BY period DESC LIMIT 1",
            self.engine,
        )
        if latest_df.empty:
            return ""
        return self._clean_text(latest_df.iloc[0].get("period"))

    def _get_cached_payload(self, table_name: str, period: str) -> Optional[Dict[str, Any]]:
        cache_df = pd.read_sql_query(
            f"SELECT payload_json FROM {table_name} WHERE period = :period LIMIT 1",
            self.engine,
            params={"period": period},
        )
        if cache_df.empty:
            return None
        payload_json = cache_df.iloc[0].get("payload_json")
        if not payload_json:
            return None
        try:
            payload = json.loads(payload_json)
        except Exception:
            return None
        return payload if isinstance(payload, dict) else None

    def _write_cache_rows(self, table_name: str, rows: List[Dict[str, Any]]) -> None:
        cache_df = pd.DataFrame(rows)
        with self.engine.begin() as connection:
            connection.exec_driver_sql(f"DELETE FROM {table_name}")
        if not cache_df.empty:
            cache_df.to_sql(table_name, self.engine, if_exists="append", index=False, method="multi", chunksize=200)

    def _refresh_inventory_dashboard_cache(self) -> None:
        df = self._get_cached_records_frame().copy()
        inventory_df = df[
            df["metric_name"] == "inventory_balance"
        ].copy()
        if inventory_df.empty:
            self._write_cache_rows("inventory_dashboard_cache", [])
            return
        inventory_df["period"] = inventory_df["record_date"].dt.strftime("%Y-%m")
        periods = sorted([period for period in inventory_df["period"].dropna().unique() if period])
        rows = []
        for period in periods:
            period_frame = inventory_df[inventory_df["period"] == period].copy()
            payload = self._build_inventory_dashboard_cache_payload(inventory_df, period_frame, period)
            year_text, month_text = period.split("-")
            rows.append({
                "period": period,
                "global_year": int(year_text),
                "global_month": int(month_text),
                "payload_json": json.dumps(payload, ensure_ascii=False),
                "updated_at": datetime.now().isoformat(timespec="seconds"),
            })
        self._write_cache_rows("inventory_dashboard_cache", rows)

    def _build_inventory_dashboard_cache_payload(self, full_inventory_df: pd.DataFrame, period_frame: pd.DataFrame, period: str) -> Dict[str, Any]:
        domain_payload = self._build_inventory_domain_view(period_frame, "month", period)
        year_text = period.split("-")[0]
        year_frame = full_inventory_df[full_inventory_df["record_date"].dt.strftime("%Y") == year_text].copy()
        day_rows = self._build_inventory_day_trend_rows(period_frame)
        month_rows = self._build_inventory_month_trend_rows(year_frame)
        return {
            "contract_version": "v1",
            "period": period,
            "l1": domain_payload.get("l1", {}),
            "base_rows": domain_payload.get("l2_rows", []),
            "day_trend_rows": day_rows,
            "month_trend_rows": month_rows,
            "warning_base_count": len([row for row in domain_payload.get("l2_rows", []) if row.get("warning_status") != "正常"]),
        }

    def _build_inventory_day_trend_rows(self, period_frame: pd.DataFrame) -> List[Dict[str, Any]]:
        if period_frame.empty:
            return []
        grouped = (
            period_frame.groupby(["record_date", "region_name", "org_name", "inventory_category"], dropna=False)["quantity"]
            .sum()
            .reset_index()
        )
        date_keys = (
            grouped[["record_date", "region_name", "org_name"]]
            .drop_duplicates()
            .sort_values(["record_date", "region_name", "org_name"])
        )
        rows = []
        for _, key_row in date_keys.iterrows():
            record_date = key_row["record_date"]
            region_name = key_row["region_name"]
            org_name = key_row["org_name"]
            current = grouped[
                (grouped["record_date"] == record_date)
                & (grouped["region_name"] == region_name)
                & (grouped["org_name"] == org_name)
            ]
            cement = float(current[current["inventory_category"] == "水泥库存"]["quantity"].sum())
            clinker = float(current[current["inventory_category"] == "熟料库存"]["quantity"].sum())
            rows.append({
                "period": pd.to_datetime(record_date).strftime("%Y-%m-%d"),
                "region_name": region_name,
                "org_name": org_name,
                "cement_inventory": round(cement, 2),
                "clinker_inventory": round(clinker, 2),
                "safe_line": round((cement + clinker) * 0.82, 2),
            })
        return rows

    def _build_inventory_month_trend_rows(self, year_frame: pd.DataFrame) -> List[Dict[str, Any]]:
        if year_frame.empty:
            return []
        temp = year_frame.copy()
        temp["month_period"] = temp["record_date"].dt.strftime("%Y-%m")
        grouped = (
            temp.groupby(["month_period", "region_name", "org_name", "inventory_category"], dropna=False)["quantity"]
            .sum()
            .reset_index()
        )
        month_keys = (
            grouped[["month_period", "region_name", "org_name"]]
            .drop_duplicates()
            .sort_values(["month_period", "region_name", "org_name"])
        )
        rows = []
        for _, key_row in month_keys.iterrows():
            period = key_row["month_period"]
            region_name = key_row["region_name"]
            org_name = key_row["org_name"]
            current = grouped[
                (grouped["month_period"] == period)
                & (grouped["region_name"] == region_name)
                & (grouped["org_name"] == org_name)
            ]
            cement = float(current[current["inventory_category"] == "水泥库存"]["quantity"].sum())
            clinker = float(current[current["inventory_category"] == "熟料库存"]["quantity"].sum())
            rows.append({
                "period": period,
                "region_name": region_name,
                "org_name": org_name,
                "cement_inventory": round(cement, 2),
                "clinker_inventory": round(clinker, 2),
                "safe_line": round((cement + clinker) * 0.82, 2),
            })
        return rows

    def _refresh_production_dashboard_cache(self) -> None:
        df = self._get_cached_records_frame().copy()
        production_df = df[
            df["template_type"].isin(["production_daily", "operations_plan", "sales_order"])
            & df["metric_name"].isin(["daily_sales_quantity", "cement_production_plan", "mill_run_rate_plan", "kiln_run_rate_plan", "sales_order_actual"])
        ].copy()
        if production_df.empty:
            self._write_cache_rows("production_dashboard_cache", [])
            return
        production_df["period"] = production_df["record_date"].dt.strftime("%Y-%m")
        periods = sorted([period for period in production_df["period"].dropna().unique() if period])
        rows = []
        for period in periods:
            period_frame = production_df[production_df["period"] == period].copy()
            payload = self._build_production_dashboard_cache_payload(period_frame, period)
            year_text, month_text = period.split("-")
            rows.append({
                "period": period,
                "global_year": int(year_text),
                "global_month": int(month_text),
                "payload_json": json.dumps(payload, ensure_ascii=False),
                "updated_at": datetime.now().isoformat(timespec="seconds"),
            })
        self._write_cache_rows("production_dashboard_cache", rows)

    def _build_production_dashboard_cache_payload(self, period_frame: pd.DataFrame, period: str) -> Dict[str, Any]:
        domain_payload = self._build_production_domain_view(period_frame, "month", period)
        order_df = period_frame[period_frame["metric_name"] == "sales_order_actual"].copy()
        order_group = order_df.groupby(["region_name", "org_name"], dropna=False)["quantity"].sum().reset_index(name="order_volume")
        base_rows = []
        for row in domain_payload.get("l2_rows", []):
            matched = order_group[
                (order_group["region_name"] == row.get("region_name"))
                & (order_group["org_name"] == row.get("org_name"))
            ]
            order_volume = float(matched.iloc[0]["order_volume"]) if not matched.empty else 0.0
            actual_output = float(row.get("production_output") or 0)
            production_plan = float(row.get("production_plan") or 0)
            mill_rate = float(row.get("mill_run_rate") or 0)
            kiln_rate = float(row.get("kiln_run_rate") or 0)
            base_rows.append({
                **row,
                "order_volume": round(order_volume, 2),
                "stop_impact": None,
                "has_plan_data": bool(production_plan > 0),
                "has_equipment_data": bool(mill_rate > 0 or kiln_rate > 0),
                "has_stop_impact_data": False,
            })
        total_order = round(float(order_group["order_volume"].sum()), 2) if not order_group.empty else 0.0
        l1 = {
            **domain_payload.get("l1", {}),
            "order_volume": total_order,
        }
        return {
            "contract_version": "v1",
            "period": period,
            "l1": l1,
            "base_rows": base_rows,
        }

    def _refresh_pricing_dashboard_cache(self) -> None:
        df = self._get_cached_records_frame().copy()
        pricing_df = df[
            df["metric_name"].isin(["sales_delivery", "market_price_reference", "competitor_price_reference"])
        ].copy()
        if pricing_df.empty:
            self._write_cache_rows("pricing_dashboard_cache", [])
            return
        pricing_df["period"] = pricing_df["record_date"].dt.strftime("%Y-%m")
        periods = sorted([period for period in pricing_df["period"].dropna().unique() if period])
        rows = []
        for period in periods:
            period_frame = pricing_df[pricing_df["period"] == period].copy()
            payload = self._build_pricing_dashboard_cache_payload(period_frame, period)
            year_text, month_text = period.split("-")
            rows.append({
                "period": period,
                "global_year": int(year_text),
                "global_month": int(month_text),
                "payload_json": json.dumps(payload, ensure_ascii=False),
                "updated_at": datetime.now().isoformat(timespec="seconds"),
            })
        self._write_cache_rows("pricing_dashboard_cache", rows)

    def _build_pricing_dashboard_cache_payload(self, period_frame: pd.DataFrame, period: str) -> Dict[str, Any]:
        internal_df = period_frame[period_frame["metric_name"] == "sales_delivery"].copy()
        market_df = period_frame[period_frame["metric_name"] == "market_price_reference"].copy()
        competitor_df = period_frame[period_frame["metric_name"] == "competitor_price_reference"].copy()
        region_rows = self._build_pricing_region_rows(internal_df, market_df, competitor_df)
        product_rows = self._build_pricing_product_rows(internal_df, market_df, competitor_df)
        overview = {
            "internal_avg_price": round(float(internal_df["price"].mean()), 2) if not internal_df.empty else 0.0,
            "market_avg_price": round(float(market_df["price"].mean()), 2) if not market_df.empty else 0.0,
            "competitor_avg_price": round(float(competitor_df["price"].mean()), 2) if not competitor_df.empty else 0.0,
            "region_count": len(region_rows),
            "product_count": len(product_rows),
        }
        return {
            "contract_version": "v1",
            "period": period,
            "overview": overview,
            "region_rows": region_rows,
            "product_rows": product_rows,
        }

    def _build_pricing_region_rows(self, internal_df: pd.DataFrame, market_df: pd.DataFrame, competitor_df: pd.DataFrame) -> List[Dict[str, Any]]:
        internal_group = internal_df.groupby("region_name", dropna=False).agg(internal_price=("price", "mean"), sales_volume=("quantity", "sum")).reset_index()
        market_group = market_df.groupby("region_name", dropna=False)["price"].mean().reset_index(name="market_price")
        competitor_group = competitor_df.groupby("region_name", dropna=False)["price"].mean().reset_index(name="competitor_price")
        merged = internal_group.merge(market_group, on="region_name", how="left").merge(competitor_group, on="region_name", how="left").fillna(0)
        merged = merged[merged["region_name"] != ""].sort_values("sales_volume", ascending=False).reset_index(drop=True)
        return [
            {
                "region_name": row["region_name"],
                "internal_price": round(float(row["internal_price"]), 2),
                "market_price": round(float(row["market_price"]), 2),
                "competitor_price": round(float(row["competitor_price"]), 2),
                "sales_volume": round(float(row["sales_volume"]), 2),
                "strategy_tag": self._pricing_strategy_tag(float(row["internal_price"]), float(row["market_price"]), float(row["competitor_price"])),
            }
            for _, row in merged.iterrows()
        ]

    def _build_pricing_product_rows(self, internal_df: pd.DataFrame, market_df: pd.DataFrame, competitor_df: pd.DataFrame) -> List[Dict[str, Any]]:
        internal_group = internal_df.groupby("product_name", dropna=False).agg(internal_price=("price", "mean"), sales_volume=("quantity", "sum")).reset_index()
        market_group = market_df.groupby("product_name", dropna=False)["price"].mean().reset_index(name="market_price")
        competitor_group = competitor_df.groupby("product_name", dropna=False)["price"].mean().reset_index(name="competitor_price")
        merged = internal_group.merge(market_group, on="product_name", how="left").merge(competitor_group, on="product_name", how="left").fillna(0)
        merged = merged[merged["product_name"] != ""].sort_values("sales_volume", ascending=False).reset_index(drop=True)
        return [
            {
                "product_name": row["product_name"],
                "internal_price": round(float(row["internal_price"]), 2),
                "market_price": round(float(row["market_price"]), 2),
                "competitor_price": round(float(row["competitor_price"]), 2),
                "sales_volume": round(float(row["sales_volume"]), 2),
                "strategy_tag": self._pricing_strategy_tag(float(row["internal_price"]), float(row["market_price"]), float(row["competitor_price"])),
            }
            for _, row in merged.iterrows()
        ]

    def _pricing_strategy_tag(self, internal_price: float, market_price: float, competitor_price: float) -> str:
        benchmark = max(market_price, competitor_price)
        floor = min(value for value in [market_price, competitor_price] if value > 0) if (market_price > 0 or competitor_price > 0) else 0
        if benchmark > 0 and internal_price <= benchmark - 8:
            return "提价空间"
        if floor > 0 and internal_price >= floor + 8:
            return "重点防守"
        return "稳价保量"

    def _resolve_sales_period(self, filters: Dict[str, Any]) -> str:
        return self._resolve_cached_period("sales_dashboard_cache", filters)

    def _get_sales_dashboard_cache(self, period: str) -> Optional[Dict[str, Any]]:
        return self._get_cached_payload("sales_dashboard_cache", period)

    def _load_records(self, filters: Dict[str, Any]) -> pd.DataFrame:
        cache_key = self._filters_cache_key(filters)
        cached = self._filtered_records_cache.get(cache_key)
        if cached is not None:
            self._filtered_records_cache.move_to_end(cache_key)
            return cached.copy()

        df = self._get_cached_records_frame()
        if df.empty:
            return df
        df = df.copy()
        filter_map = {
            "batch_id": "batch_id",
            "template_type": "template_type",
            "metric_name": "metric_name",
            "org_name": "org_name",
            "region_name": "region_name",
            "raw_org_name": "raw_org_name",
            "raw_region_name": "raw_region_name",
            "product_name": "product_name",
            "model_name": "model_name",
            "spec_name": "spec_name",
            "model_spec_name": "model_spec_name",
            "customer_type": "customer_type",
            "customer_name": "customer_name",
            "inventory_category": "inventory_category",
            "price_type": "price_type",
            "competitor_name": "competitor_name",
            "data_source": "data_source",
        }
        for filter_key, column_name in filter_map.items():
            value = filters.get(filter_key)
            if value is None or value == "":
                continue
            if isinstance(value, list):
                df = df[df[column_name].isin(value)]
            else:
                df = df[df[column_name] == value]
        start_date = filters.get("start_date")
        end_date = filters.get("end_date")
        if start_date:
            df = df[pd.to_datetime(df["record_date"], errors="coerce") >= pd.to_datetime(start_date)]
        if end_date:
            df = df[pd.to_datetime(df["record_date"], errors="coerce") <= pd.to_datetime(end_date)]
        global_year = filters.get("global_year")
        global_month = filters.get("global_month")
        if global_year or global_month:
            date_series = pd.to_datetime(df["record_date"], errors="coerce")
            scoped_df = df
            if global_year:
                scoped_df = scoped_df[date_series.dt.year == int(global_year)]
                date_series = pd.to_datetime(scoped_df["record_date"], errors="coerce")
            if global_month:
                scoped_df = scoped_df[date_series.dt.month == int(global_month)]
            if not scoped_df.empty:
                df = scoped_df
            else:
                # Runtime fallback for demo stability: roll back to the latest month with available data.
                fallback_dates = pd.to_datetime(df["record_date"], errors="coerce").dropna()
                if not fallback_dates.empty:
                    latest = fallback_dates.max()
                    all_dates = pd.to_datetime(df["record_date"], errors="coerce")
                    df = df[(all_dates.dt.year == latest.year) & (all_dates.dt.month == latest.month)]
        result = df.reset_index(drop=True)
        self._filtered_records_cache[cache_key] = result
        self._filtered_records_cache.move_to_end(cache_key)
        if len(self._filtered_records_cache) > self._filtered_records_cache_limit:
            self._filtered_records_cache.popitem(last=False)
        return result.copy()

    def _get_cached_records_frame(self) -> pd.DataFrame:
        if self._records_cache is not None:
            return self._records_cache
        df = pd.read_sql_table("fact_unified_records", self.engine)
        if df.empty:
            self._records_cache = df
            return self._records_cache
        aggregate_mask = pd.Series(False, index=df.index)
        for column_name in ["org_name", "region_name", "raw_org_name", "raw_region_name"]:
            if column_name not in df.columns:
                continue
            aggregate_mask = aggregate_mask | df[column_name].apply(self._is_aggregate_text)
        df = df[~aggregate_mask].copy()
        if "record_date" in df.columns:
            df["record_date"] = pd.to_datetime(df["record_date"], errors="coerce")
        for numeric_column in ["quantity", "price", "amount"]:
            if numeric_column in df.columns:
                df[numeric_column] = pd.to_numeric(df[numeric_column], errors="coerce")
        self._records_cache = df.reset_index(drop=True)
        return self._records_cache

    def _filters_cache_key(self, filters: Dict[str, Any]) -> str:
        normalized_items = []
        for key in sorted(filters.keys()):
            value = filters.get(key)
            if value is None or value == "":
                continue
            if isinstance(value, list):
                normalized_value: Any = tuple(value)
            else:
                normalized_value = value
            normalized_items.append((key, normalized_value))
        return json.dumps(normalized_items, ensure_ascii=False, default=str)

    def _invalidate_record_caches(self) -> None:
        self._records_cache = None
        self._filtered_records_cache.clear()

    def _count_upload_batches(self) -> int:
        result = pd.read_sql_query("SELECT COUNT(*) AS total FROM upload_batches", self.engine)
        return int(result.iloc[0]["total"]) if not result.empty else 0

    def _split_recognized_by(self, value: Any) -> List[str]:
        if value is None:
            return []
        text = self._clean_text(value)
        if not text:
            return []
        return [item.strip() for item in str(text).split(",") if item.strip()]

    def _safe_json_loads(self, value: Any, default: Any) -> Any:
        if value is None or value == "":
            return default
        if isinstance(value, (dict, list)):
            return value
        try:
            parsed = json.loads(value)
            return parsed if parsed is not None else default
        except Exception:
            return default

    def _top_counts(self, df: pd.DataFrame, column_name: str, limit: int = 5) -> List[Dict[str, Any]]:
        counts = (
            df[column_name]
            .fillna("")
            .astype(str)
            .replace("", pd.NA)
            .dropna()
            .value_counts()
            .head(limit)
            .reset_index()
        )
        counts.columns = [column_name, "count"]
        return counts.to_dict(orient="records")

    def _ensure_tables(self) -> None:
        with self.engine.begin() as connection:
            try:
                connection.exec_driver_sql("PRAGMA journal_mode=WAL")
                connection.exec_driver_sql("PRAGMA busy_timeout=60000")
            except Exception:
                pass
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS upload_batches (
                    batch_id TEXT PRIMARY KEY,
                    source_filename TEXT,
                    template_type TEXT,
                    template_name TEXT,
                    stability TEXT,
                    risk_level TEXT,
                    recognized_by TEXT,
                    status TEXT,
                    record_count INTEGER,
                    sheet_summary TEXT,
                    issues TEXT,
                    created_at TEXT
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS fact_unified_records (
                    record_id TEXT PRIMARY KEY,
                    batch_id TEXT,
                    template_type TEXT,
                    metric_name TEXT,
                    record_date TEXT,
                    org_name TEXT,
                    region_name TEXT,
                    product_name TEXT,
                    quantity REAL,
                    price REAL,
                    amount REAL,
                    inventory_category TEXT,
                    customer_name TEXT,
                    destination TEXT,
                    source_file_name TEXT,
                    source_sheet_name TEXT,
                    source_row_no INTEGER,
                    model_name TEXT,
                    spec_name TEXT,
                    model_spec_name TEXT,
                    customer_type TEXT,
                    price_type TEXT,
                    competitor_name TEXT,
                    price_caliber TEXT,
                    data_source TEXT,
                    remark TEXT,
                    raw_org_name TEXT,
                    raw_region_name TEXT,
                    raw_product_name TEXT,
                    raw_payload TEXT
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS sales_dashboard_cache (
                    period TEXT PRIMARY KEY,
                    global_year INTEGER,
                    global_month INTEGER,
                    payload_json TEXT,
                    updated_at TEXT
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS inventory_dashboard_cache (
                    period TEXT PRIMARY KEY,
                    global_year INTEGER,
                    global_month INTEGER,
                    payload_json TEXT,
                    updated_at TEXT
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS production_dashboard_cache (
                    period TEXT PRIMARY KEY,
                    global_year INTEGER,
                    global_month INTEGER,
                    payload_json TEXT,
                    updated_at TEXT
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE IF NOT EXISTS pricing_dashboard_cache (
                    period TEXT PRIMARY KEY,
                    global_year INTEGER,
                    global_month INTEGER,
                    payload_json TEXT,
                    updated_at TEXT
                )
                """
            )
            fact_columns = {column["name"] for column in inspect(self.engine).get_columns("fact_unified_records")}
            extend_columns = {
                "model_name": "TEXT",
                "spec_name": "TEXT",
                "model_spec_name": "TEXT",
                "customer_type": "TEXT",
                "price_type": "TEXT",
                "competitor_name": "TEXT",
                "price_caliber": "TEXT",
                "data_source": "TEXT",
                "remark": "TEXT",
            }
            for column_name, column_type in extend_columns.items():
                if column_name not in fact_columns:
                    connection.exec_driver_sql(f"ALTER TABLE fact_unified_records ADD COLUMN {column_name} {column_type}")
        self._backfill_sales_dimension_fields()
        self._ensure_dashboard_caches()

    def _ensure_required_columns(self, df: pd.DataFrame, required: List[str], template_name: str) -> None:
        missing = [column for column in required if column not in df.columns]
        if missing:
            raise TemplateParseError(f"{template_name} 缺少必要列：{', '.join(missing)}")

    def _series_or_blank(self, df: pd.DataFrame, column_name: str) -> pd.Series:
        if column_name in df.columns:
            return df[column_name]
        return pd.Series([None] * len(df), index=df.index)

    def _backfill_sales_dimension_fields(self) -> None:
        existing_df = pd.read_sql_query(
            """
            SELECT record_id, template_type, source_file_name, source_row_no, model_name, spec_name, model_spec_name, customer_type
            FROM fact_unified_records
            WHERE template_type IN ('sales_data', 'sales_order')
            """,
            self.engine,
        )
        if existing_df.empty:
            return
        missing_mask = (
            existing_df["model_name"].fillna("").eq("")
            | existing_df["spec_name"].fillna("").eq("")
            | existing_df["model_spec_name"].fillna("").eq("")
            | existing_df["customer_type"].fillna("").eq("")
        )
        existing_df = existing_df[missing_mask].copy()
        if existing_df.empty:
            return
        source_dir = Path(__file__).resolve().parent.parent / "数据模板文件夹"
        source_map = {
            "12月销售数据.xls": {
                "template_type": "sales_data",
                "path": source_dir / "12月销售数据.xls",
                "customer_type_column": "客户类型",
            },
            "12月销售订单数据.xls": {
                "template_type": "sales_order",
                "path": source_dir / "12月销售订单数据.xls",
                "customer_type_column": "客户销售细分",
            },
        }
        backfill_frames: List[pd.DataFrame] = []
        for source_name, config in source_map.items():
            source_path = config["path"]
            if not source_path.exists():
                continue
            try:
                df = self._standardize_columns(pd.read_excel(source_path))
            except Exception:
                continue
            working = pd.DataFrame(
                {
                    "template_type": config["template_type"],
                    "source_file_name": source_name,
                    "source_row_no": df.index + 2,
                    "model_name": self._series_or_blank(df, "型号").fillna("").map(self._clean_text),
                    "spec_name": self._series_or_blank(df, "规格").fillna("").map(self._clean_text),
                    "customer_type": self._series_or_blank(df, config["customer_type_column"]).fillna("").map(self._clean_text),
                }
            )
            working["model_spec_name"] = working.apply(self._compose_model_spec, axis=1)
            backfill_frames.append(working)
        if not backfill_frames:
            return
        backfill_df = pd.concat(backfill_frames, ignore_index=True)
        if backfill_df.empty:
            return
        merged = existing_df.merge(
            backfill_df,
            on=["template_type", "source_file_name", "source_row_no"],
            how="left",
            suffixes=("_old", ""),
        )
        merged["model_name_final"] = merged["model_name_old"].fillna("").where(merged["model_name_old"].fillna("").ne(""), merged["model_name"].fillna(""))
        merged["spec_name_final"] = merged["spec_name_old"].fillna("").where(merged["spec_name_old"].fillna("").ne(""), merged["spec_name"].fillna(""))
        merged["model_spec_name_final"] = merged["model_spec_name_old"].fillna("").where(merged["model_spec_name_old"].fillna("").ne(""), merged["model_spec_name"].fillna(""))
        merged["customer_type_final"] = merged["customer_type_old"].fillna("").where(merged["customer_type_old"].fillna("").ne(""), merged["customer_type"].fillna(""))
        update_rows = [
            (
                row["model_name_final"],
                row["spec_name_final"],
                row["model_spec_name_final"],
                row["customer_type_final"],
                row["record_id"],
            )
            for _, row in merged.iterrows()
            if row["record_id"]
        ]
        if not update_rows:
            return
        raw_connection = self.engine.raw_connection()
        try:
            cursor = raw_connection.cursor()
            cursor.execute("PRAGMA busy_timeout=60000")
            cursor.executemany(
                """
                UPDATE fact_unified_records
                SET model_name = ?, spec_name = ?, model_spec_name = ?, customer_type = ?
                WHERE record_id = ?
                """,
                update_rows,
            )
            raw_connection.commit()
        finally:
            raw_connection.close()

    def _match_org(self, org_name: Any) -> Optional[str]:
        raw_text = self._clean_text(org_name)
        if not raw_text:
            return None
        if self._is_aggregate_text(raw_text):
            return None
        compact_text = self._compact_text(raw_text)
        for alias, standard in self.org_aliases:
            if self._compact_text(alias) in compact_text:
                return standard
        return raw_text

    def _match_region(self, region_name: Any) -> Optional[str]:
        raw_text = self._clean_text(region_name)
        if not raw_text:
            return None
        if self._is_aggregate_text(raw_text):
            return None
        compact_text = self._compact_text(raw_text)
        for alias, standard in self.region_aliases:
            if self._compact_text(alias) in compact_text:
                return standard
        matched_org = self._match_org(raw_text)
        if matched_org == "福州炼石":
            return "福州"
        if matched_org == "福建永安建福" or matched_org == "安砂建福":
            return "三明"
        if matched_org == "宁德建福":
            return "宁德"
        if matched_org == "泉州建福":
            return "泉州"
        return raw_text

    def _match_product(self, product_name: Any) -> Optional[str]:
        raw_text = self._clean_text(product_name)
        if not raw_text:
            return None
        if self._is_aggregate_text(raw_text):
            return None
        compact_text = self._compact_text(raw_text).lower()
        for alias, standard in self.product_aliases:
            if alias in compact_text:
                return standard
        return raw_text

    def _is_aggregate_text(self, value: Any) -> bool:
        raw_text = self._clean_text(value)
        if not raw_text:
            return False
        compact_text = self._compact_text(raw_text)
        aggregate_tokens = [
            "合计",
            "总计",
            "累计",
            "小计",
            "库存合计",
            "销售合计",
            "总库存",
        ]
        return any(token in compact_text for token in aggregate_tokens)

    def _match_inventory_category(self, category_name: Any) -> Optional[str]:
        raw_text = self._clean_text(category_name)
        if "熟料" in raw_text:
            return "熟料库存"
        if "水泥" in raw_text:
            return "水泥库存"
        return raw_text or None

    def _map_transfer_metric(self, metric_name: Any) -> str:
        raw_text = self._clean_text(metric_name)
        if "生产量" in raw_text:
            return "clinker_production_plan"
        if "调入" in raw_text:
            return "clinker_transfer_in_plan"
        if "调出" in raw_text:
            return "clinker_transfer_out_plan"
        if "销量" in raw_text:
            return "clinker_sales_plan"
        return f"operations_{self._compact_text(raw_text).lower()}"

    def _serialize_payload(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        serialized: Dict[str, Any] = {}
        for key, value in payload.items():
            clean_key = self._clean_text(key) or str(key)
            if pd.isna(value):
                serialized[clean_key] = None
            elif hasattr(value, "isoformat"):
                serialized[clean_key] = value.isoformat()
            else:
                serialized[clean_key] = value
        return serialized

    def _standardize_columns(self, df: pd.DataFrame) -> pd.DataFrame:
        renamed = {}
        for column in df.columns:
            text = self._clean_text(column)
            compact = self._compact_text(text)
            canonical = self.column_aliases.get(text) or self.column_aliases.get(compact) or text
            renamed[column] = canonical
        return df.rename(columns=renamed)

    def _parse_date(self, value: Any) -> Optional[date]:
        if value is None or (isinstance(value, float) and pd.isna(value)):
            return None
        if isinstance(value, datetime):
            return value.date()
        if isinstance(value, date):
            return value
        parsed = pd.to_datetime(value, errors="coerce")
        if pd.isna(parsed):
            return None
        return parsed.date()

    def _parse_year_month_from_text(self, text: str) -> Tuple[int, int]:
        match = re.search(r"(\d{4})年(\d{1,2})月", text)
        if match:
            return int(match.group(1)), int(match.group(2))
        today = datetime.now()
        return today.year, today.month

    def _parse_year_from_text(self, text: str) -> int:
        match = re.search(r"(\d{4})年", text)
        if match:
            return int(match.group(1))
        return datetime.now().year

    def _safe_date(self, year: int, month: int, day_number: int) -> Optional[date]:
        try:
            return date(year, month, day_number)
        except ValueError:
            return None

    def _period_label(self, value: Any, grain: str) -> str:
        timestamp = pd.to_datetime(value, errors="coerce")
        if pd.isna(timestamp):
            return ""
        if grain == "day":
            return timestamp.strftime("%Y-%m-%d")
        if grain == "week":
            iso_year, iso_week, _ = timestamp.isocalendar()
            return f"{iso_year}-W{iso_week:02d}"
        if grain == "month":
            return timestamp.strftime("%Y-%m")
        return timestamp.strftime("%Y")

    def _compose_model_spec(self, row: Any) -> str:
        model_name = self._clean_text(row.get("model_name") if hasattr(row, "get") else None)
        spec_name = self._clean_text(row.get("spec_name") if hasattr(row, "get") else None)
        if model_name and spec_name:
            return f"{model_name} / {spec_name}"
        return model_name or spec_name

    def _region_to_city(self, region_name: str) -> str:
        mapping = {
            "福州": "福州市",
            "南平": "南平市",
            "宁德": "宁德市",
            "三明": "三明市",
            "莆田": "莆田市",
            "泉州": "泉州市",
            "厦漳": "厦门/漳州",
        }
        return mapping.get(region_name, region_name)

    def _city_code(self, city_name: str) -> str:
        mapping = {
            "福州市": "350100",
            "南平市": "350700",
            "宁德市": "350900",
            "三明市": "350400",
            "莆田市": "350300",
            "泉州市": "350500",
            "厦门市": "350200",
            "漳州市": "350600",
            "龙岩市": "350800",
            "厦门/漳州": "3502_3506",
        }
        return mapping.get(city_name, "")

    def _is_day_column(self, value: Any) -> bool:
        text = self._clean_text(value)
        return text.isdigit() and 1 <= int(text) <= 31

    def _to_number(self, value: Any) -> Optional[float]:
        if value is None or (isinstance(value, float) and pd.isna(value)):
            return None
        if isinstance(value, str):
            compact = value.replace(",", "").strip()
            if compact == "":
                return None
            try:
                return float(compact)
            except ValueError:
                return None
        try:
            if pd.isna(value):
                return None
        except TypeError:
            pass
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    def _first_number(self, *values: Any) -> Optional[float]:
        for value in values:
            parsed = self._to_number(value)
            if parsed is not None:
                return parsed
        return None

    def _clean_text(self, value: Any) -> str:
        if value is None:
            return ""
        try:
            if pd.isna(value):
                return ""
        except TypeError:
            pass
        text = str(value).replace("\r", " ").replace("\n", " ").replace("\u3000", " ")
        text = re.sub(r"\s+", " ", text).strip()
        return text

    def _compact_text(self, value: Any) -> str:
        return re.sub(r"\s+", "", self._clean_text(value))

    def _deduplicate(self, values: List[str]) -> List[str]:
        seen = set()
        result = []
        for value in values:
            text = self._clean_text(value)
            if not text or text in seen:
                continue
            seen.add(text)
            result.append(text)
        return result

    def _warning_status(self, ratio: float) -> str:
        if ratio >= 0.85:
            return "红色预警"
        if ratio >= 0.75:
            return "黄色预警"
        return "正常"

    def _warning_level(self, warning_status: str) -> int:
        if warning_status == "红色预警":
            return 3
        if warning_status == "黄色预警":
            return 2
        return 1

    def _find_month_column(self, columns: Any, month: int) -> Optional[str]:
        month_tokens = [f"{month}", f"{month}.0", f"{month}月"]
        for column in columns:
            text = self._clean_text(column)
            compact = self._compact_text(text)
            if compact in month_tokens:
                return column
            if any(compact.startswith(token + ".") for token in month_tokens):
                return column
        return None
