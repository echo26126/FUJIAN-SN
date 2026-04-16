# overview contract v1

## 1. 接口定义
- **接口**：`GET /api/data/overview-contract`
- **用途**：总览页唯一 contract，承接 6 KPI、地图联动区、生产基地排行、预警基地
- **建议默认参数**：
  - `grain=month`
  - `global_year`
  - `global_month`

## 2. 返回结构
- **顶层字段**：
  - `contract_version`
  - `grain`
  - `period`
  - `kpis`
  - `sales_summary`
  - `production_summary`
  - `inventory_summary`
  - `warning_summary`
  - `map_rows`
  - `production_rank_rows`
  - `warning_base_rows`
  - `contracts`

## 3. 使用规则
### 3.1 总览 KPI
- 直接使用 `kpis` 下 6 项：
  - `sales_volume`
  - `sales_avg_price`
  - `inventory_total`
  - `inventory_risk`
  - `production_output`
  - `production_plan_completion_rate`

### 3.2 地图联动区
- 使用 `map_rows`
- **时间口径**：与 `grain` 一致，默认月
- **区域维度**：`region_name` 对应的行政区域聚合结果
- **数据来源**：`/api/data/gis-mapping`

### 3.3 生产基地排行
- 使用 `production_rank_rows`
- **时间口径**：与 `grain` 一致，默认月
- **维度**：`org_name + region_name`
- **数据来源**：`/api/data/overview-contract`
- **说明**：已过滤空基地和非标准空维记录

### 3.4 预警基地
- 使用 `warning_base_rows`
- **时间口径**：与 `grain` 一致，默认月
- **维度**：`org_name + region_name`
- **数据来源**：`/api/data/overview-contract`

## 4. region_name 与 raw_region_name 的使用边界
- **`region_name`**：
  - 含义：地理区域/行政区域标准值
  - 用途：总览地图、总览区域聚合、总览生产/库存排行
- **`raw_region_name`**：
  - 含义：销售原始区域名称，如 `福州北销售区域`、`泉州销售区域`
  - 用途：只用于销售 L2/L3 穿透，不用于总览地图
- **冻结条款**：总览页不得混用 `raw_region_name`

## 5. 当前 sample
- [overview_contract_v1_sample.json](/Users/echo/AI 项目/能化水泥第二版/backend/samples/overview_contract_v1_sample.json)
