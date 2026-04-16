import sys
import os
sys.path.append('.')
from backend.main import excel_engine

data = excel_engine.query_overview_contract("month", {"global_year": 2026, "global_month": 4})
print("kpis:", data.get("kpis"))
print("agent_workspace:", data.get("agent_workspace"))
print("current_issues:", data.get("current_issues"))
print("lead_issue:", data.get("lead_issue"))
print("supporting_issues:", data.get("supporting_issues"))
