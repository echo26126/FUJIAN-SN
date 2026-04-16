# 20260412｜工单A｜价策分析页数据与contract收口｜完成回执

负责人：Agent A / 数据管理轨道  
优先级：P0

## 一、接单回执

- **是否接单**：是
- **当前最大数据阻塞点**：
  - 市场价/竞对价样本覆盖不足，当前不支持全区域、全产品正式结论
  - 价策独立接口已可读，但缺 `sample_status/is_official` 等可解释字段

## 二、方案回执

### 1）页面级 contract 设计（v1）

- **建议接口**：`GET /api/data/pricing-page-contract`
- **接口目标**：前端按页面结构直接渲染，不做复杂再归并
- **建议返回结构**：
  - `contract_version`
  - `period`
  - `sample_status`
  - `strategy_summary`
  - `external_core_factors`
  - `internal_core_factors`
  - `extended_factors`
  - `actions`
  - `ai_fixed`
  - `meta`

### 2）字段口径说明（按页面结构）

- 第一屏策略总判断：
  - 本期策略判断：`提价/稳价/防守/去化`
  - 重点销售区域：销售区域数组
  - 重点动作产品：产品数组
  - 执行风险等级：`低/中/高`
  - 综合判断：一句话业务判断
- 外部核心因素：
  - 市场价格位置
  - 竞对价格动作
  - 区域需求热度
- 内部核心因素：
  - 库存压力
  - 订单承接
  - 供给/生产约束
- 扩展判断：
  - 外部扩展：运费/区域政策/天气
  - 内部扩展：渠道政策
- 重点动作清单：
  - 建议对象
  - 当前判断
  - 建议动作
  - 风险提示
  - 优先级
- 页面内固定AI：
  - 综合判断
  - 建议动作
  - 风险提示

### 3）仍待补数项

- 市场价、竞对价的区域/产品覆盖
- 区域需求热度与区域政策、天气、渠道政策的稳定事实源
- 供给/生产约束在价策页的可复用专题字段

## 三、完成回执

### 1）contract 完成情况

- 已完成页面级 contract 结构与字段收口方案
- 已完成正式字段/演示字段边界冻结
- 已给出必须新增字段清单（用于前端直渲染与样本可解释）

### 2）各模块字段清单

#### 2.1 第一屏策略总判断（`strategy_summary`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `strategy_judgment` | 规则归并 | 四类策略枚举 | 派生 | 是 |
| `focus_regions` | `region_rows` | 销量+价差优先级筛选 TopN | 半真实 | 是 |
| `focus_products` | `product_rows` | 销量+价差优先级筛选 TopN | 半真实 | 是 |
| `execution_risk_level` | 规则归并 | 风险阈值映射 | 派生 | 是 |
| `conclusion_text` | AI/模板 | 一句业务结论 | 派生 | 是 |

#### 2.2 外部核心因素（`external_core_factors`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `market_price_position` | `market_price_reference` 对比我司价 | 样本聚合位置判断 | 演示/样本 | 是（需样本提示） |
| `competitor_price_action` | `competitor_price_reference` | 与我司价差方向 | 演示/样本 | 是（需样本提示） |
| `regional_demand_heat` | 现阶段无稳定事实源 | 先用销量结构代理 | 代理 | 是（需标注代理） |

#### 2.3 内部核心因素（`internal_core_factors`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `inventory_pressure` | `stock_ratio` | 库存压力指数（派生） | 派生 | 是（需标注派生） |
| `order_acceptance` | `order_volume` 与完成率 | 订单承接能力代理 | 半真实 | 是（需口径提示） |
| `supply_production_constraint` | 生产专题字段 | 运转率/计划完成代理 | 代理 | 是（需标注代理） |

#### 2.4 扩展判断（`extended_factors`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `freight` | 当前无稳定事实源 | 待补样本 | 缺失 | 是（空态） |
| `regional_policy` | 当前无稳定事实源 | 待补样本 | 缺失 | 是（空态） |
| `weather` | 当前无稳定事实源 | 待补样本 | 缺失 | 是（空态） |
| `channel_policy` | 当前无稳定事实源 | 待补样本 | 缺失 | 是（空态） |

#### 2.5 重点动作清单（`actions`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `target` | 区域+产品组合 | 建议对象 | 半真实 | 是 |
| `current_judgment` | 因素归并 | 当前判断 | 派生 | 是 |
| `recommended_action` | 规则词典 | 动作枚举 | 派生 | 是 |
| `risk_note` | 风险映射 | 风险提示 | 派生 | 是 |
| `priority` | 规则映射 | 高/中/低 | 派生 | 是 |

#### 2.6 页面内固定AI（`ai_fixed`）

| 字段名 | 来源 | 口径 | 是否真实 | 是否可直接前端消费 |
|---|---|---|---|---|
| `conclusion` | AI输出 | 综合判断 | 派生 | 是 |
| `actions` | AI输出 | 建议动作 | 派生 | 是 |
| `risks` | AI输出 | 风险提示 | 派生 | 是 |

### 3）正式/演示边界（冻结）

- **正式可用于主结论**：
  - `internal_avg_price`
  - `region_rows.internal_price`
  - `product_rows.internal_price`
  - `region_rows.sales_volume`
  - `product_rows.sales_volume`
- **演示或样本不足**：
  - `market_price`、`competitor_price` 全链路字段
  - `strategy_tag`（规则派生）
  - 区域/产品超出“福州、泉州、P.O 42.5”的部分

### 4）仍待联调字段

- `sample_status`（`ready/partial/demo_only`）
- `is_official`（区域/产品级）
- `official_regions`
- `official_products`
- `field_confidence`
- `caliber_type`（`real/derived/proxy/demo`）
- `required_disclaimer`

## 四、新增 contract 字段清单（本轮建议必须补齐）

- `sample_status`
- `official_regions`
- `official_products`
- `strategy_summary`
- `external_core_factors`
- `internal_core_factors`
- `extended_factors`
- `actions`
- `ai_fixed`
- `region_rows[].is_official`
- `product_rows[].is_official`
- `region_rows[].sample_status`
- `product_rows[].sample_status`

## 五、结论

- 价策分析页页面级 contract 已完成收口方案
- 前端可按页面结构直接消费，不必再做重归并
- 本轮可实施路径明确：
  - 正式字段直接渲染
  - 样本字段前置“样本不足”提示
  - 缺失字段走空态占位，不输出伪结论
