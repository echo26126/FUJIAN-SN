# Agent A 分域口径补充说明

## 1. 数据来源复核结论
- 已复核 4 份模板文件，并抽查关键 sheet 结构：
  - 生产日报含 `日销售量`、`库存`、`指标监控`、`月报` 等页
  - 生产运营含 `水泥生产能力`、`熟料生产能力`、`水泥生产计划`、`熟料消耗计划`、`熟料调拨计划`
- 其中可直接稳定结构化的主数据来源：
  - 销售域：销售数据、销售订单
  - 生产域：日销售量、生产计划、熟料消耗计划、熟料调拨计划、运行天数
  - 库存域：库存（日）

## 2. 分域指标口径

### 2.1 总览域
- `kpi_cards`：总览指标卡集合（销量、均价、产量、总库存）
- `sales_summary`：销售域 L1 摘要快照
- `inventory_summary`：库存域 L1 摘要快照
- `production_summary`：生产域 L1 摘要快照
- `warning_summary`：红色/黄色风险组织计数
- 明细层（L3）：复用统一明细结构，按筛选条件可下钻

### 2.2 销售域
- `sales_volume`：销售出库量汇总（metric=`sales_delivery`）
- `order_volume`：订单实出量汇总（metric=`sales_order_actual`）
- `avg_price`：优先 `amount/quantity`，否则 `price` 均值
- `tax_inclusive_price`：与 `avg_price` 同口径
- `region_count`：参与统计区域数
- `product_count`：参与统计产品数
- `plan_completion_rate`：`sales_volume / order_volume`
- 明细层（L3）：销售/订单原子记录

### 2.3 生产域
- `production_output`：日销售量口径汇总（metric=`daily_sales_quantity`）
- `production_plan`：生产计划汇总（metric=`cement_production_plan`）
- `production_plan_completion_rate`：`production_output / production_plan`
- `mill_run_rate`：水泥生产能力表运行天数折算运转率（metric=`mill_run_rate_plan`）
- `kiln_run_rate`：熟料生产能力表运行天数折算运转率（metric=`kiln_run_rate_plan`）
- `capacity_utilization_rate`：`(mill_run_rate + kiln_run_rate) / 2`
- 明细层（L3）：生产日报 + 运营计划明细

### 2.4 库存域
- `cement_inventory`：水泥库存汇总（metric=`inventory_balance` + category=`水泥库存`）
- `clinker_inventory`：熟料库存汇总（metric=`inventory_balance` + category=`熟料库存`）
- `total_inventory`：水泥+熟料库存总量
- `stock_ratio`：按组织总库存相对当期最大组织库存归一化
- `warning_status`：
  - `>=0.85`：红色预警
  - `>=0.75`：黄色预警
  - `<0.75`：正常
- 明细层（L3）：库存日明细

## 3. 时间粒度口径
- `day`：按自然日
- `month`：按自然月（`YYYY-MM`）
- `year`：按自然年（`YYYY`）
- 本轮正式对齐粒度：日 / 月 / 年

## 4. 全局时间筛选口径
- 全局筛选字段：
  - `global_year`：全局年份筛选（例：2025）
  - `global_month`：全局月份筛选（例：12）
- 作用方式：
  - 先按 `global_year/global_month` 裁剪数据范围
  - 再按页内 `grain=day/month/year` 聚合展示
- 输出接口：
  - `/api/data/time-options`：返回 `years` 和 `months_by_year`

## 5. GIS 高精底图映射口径
- 映射字段：
  - `city_name_std`：地市标准名
  - `city_code`：行政区代码（或演示映射键）
  - `region_key`：GIS Join Key
  - `avg_price`：区域均价
  - `sales_volume`：区域销量
  - `inventory_total`：区域总库存
  - `warning_status`：预警状态
  - `warning_level`：预警等级（1/2/3）
- 输出接口：
  - `/api/data/gis-mapping`

## 6. L1/L2/L3 对应关系
- `L1`：分域总览（域级关键指标）
- `L2`：区域/组织汇总
- `L3`：订单/销售/生产/库存原子明细（可下钻、可抽样给 AI）

## 7. 字段稳定性分级
- 稳定字段：
  - 日期、组织、区域、产品、数量、价格、金额、库存分类、批次号、模板类型、指标类型
- 有风险字段：
  - 生产日报 `指标监控` 和 `月报` 中的复杂多级标题字段
  - 依赖合并单元格/隐藏行列的库存扩展字段

## 8. 指标稳定性分级
- 稳定指标：
  - 总览摘要、销量、订单量、均价、含税净价、水泥库存、熟料库存、计划量
- POC 演示口径指标：
  - 磨机运转率、窑线运转率、产能利用率、库容比、预警状态、GIS 行政编码映射
- 原因：
  - 运转率及库容比由当前模板结构折算，后续模板变动需同步修正规则

## 9. 对 Agent B / Agent C / QA 的可交付结论
- Agent B：可直接使用总览 + 三页签样例 + L1/L2/L3 字段清单渲染页面
- Agent C：可直接使用 AI 上下文字段（页签、时间粒度、层级、指标摘要、明细样本）
- QA：可基于字段字典与抽检样例核验上传、聚合、下钻链路
