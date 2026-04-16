import sys
import json
sys.path.append('.')
sys.path.append('./backend')
from backend.main import excel_engine

data = excel_engine.query_overview_contract("month", {"global_year": 2026, "global_month": 4})
print(json.dumps(data, indent=2, ensure_ascii=False))
