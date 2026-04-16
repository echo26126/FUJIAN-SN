from backend.main import excel_engine
import json

filters = {'global_year': 2025, 'global_month': 12}
res = excel_engine.query_overview_contract(grain="month", filters=filters)
print(json.dumps(res, indent=2, ensure_ascii=False))
