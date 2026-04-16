# Agent A 数据底座交付说明

## 1. 上传接口说明
- 接口：`POST /api/data/upload`
- 入参：单文件 `file`，支持 `.xls` 与 `.xlsx`
- 返回：`filename`、`batch_id`、`template_type`、`template_name`、`stability`、`risk_level`、`recognized_by`、`record_count`、`sheet_summary`、`issues`、`output_fields`
- 失败口径：
  - 文件后缀不合法：返回 400
  - 模板未识别：返回 400
  - 模板字段或 sheet 不满足解析条件：返回 400
  - 其他运行时异常：返回 500

## 2. 识别与查询接口
- `GET /api/data/schema`：返回统一字段口径、标准组织、标准产品、库存分类、区域口径
- `GET /api/data/templates`：返回 4 类模板识别说明、稳定性、风险等级
- `GET /api/data/summary`：支持 `grain=day|week|month|year`，可按 `batch_id`、`template_type`、`metric_name`、`org_name`、`region_name`、`product_name`、`inventory_category`、`start_date`、`end_date` 过滤
- `GET /api/data/details`：返回标准明细，支持同样过滤条件和 `limit`、`offset`
- `GET /api/dashboard/stats`：返回 GIS 看板可直接消费的价格热力数据，支持 `grain=day|week|month|year`
- `GET /api/data/domain-view`：按销售/生产/库存域返回 L1/L2 视图与 L3 字段清单，支持 `grain=day|month|year`
- `GET /api/data/domain-view`：按总览/销售/生产/库存域返回 L1/L2 视图与 L3 字段清单，支持 `grain=day|month|year`
- `GET /api/data/time-options`：返回全局时间筛选可用年份与月份集合
- `GET /api/data/gis-mapping`：返回高精 GIS 映射字段（地市标准值、映射键、价量库存与预警）
- `GET /api/data/ai-context`：返回 Agent C 可直接使用的页签、粒度、层级、指标摘要与明细样本上下文

## 3. 模板识别说明
| 模板 | 识别方式 | 解析结果 | 稳定性 |
| --- | --- | --- | --- |
| 12月销售数据.xls | 文件名 + 列头签名 | 解析为销售出库明细 | 稳定 |
| 12月销售订单数据.xls | 文件名 + 列头签名 | 解析为销售订单/实出明细 | 稳定 |
| 福建水泥2025年12月生产日报表.xlsx | 文件名 + `日销售量`/`库存` sheet 签名 | 解析为日销量与日库存明细 | 有风险 |
| 福建水泥2025年生产运营.xlsx | 文件名 + `2025年水泥生产计划`/`2025年熟料消耗计划`/`2025年熟料调拨计划` sheet 签名 | 解析为月度计划明细 | 稳定 |

## 4. 模板稳定性与风险说明
- 稳定模板：
  - 销售数据
  - 销售订单
  - 生产运营
- 有风险模板：
  - 生产日报
- 风险原因：
  - 生产日报存在隐藏 sheet、合并单元格、库存结构依赖行位置
  - 若后续模板调整了 `库存` sheet 的行顺序或分类层级，库存解析需同步校正

## 5. 统一字段口径
### 5.1 核心字段
| 字段 | 含义 | 说明 |
| --- | --- | --- |
| record_date | 业务日期 | 日模板保留到天，运营计划按月落到每月 1 日 |
| org_name | 标准组织 | 统一到福州炼石、福建永安建福、安砂建福、宁德建福、泉州建福 |
| region_name | 标准区域 | 统一到福州、南平、宁德、三明、莆田、泉州、厦漳 |
| product_name | 标准产品 | 统一到 P.O 52.5、P.C 42.5、P.O 42.5R、M32.5、P.O 42.5、熟料 |
| quantity | 数量 | 吨 |
| price | 单价 | 有价模板返回，库存与计划类为空 |
| inventory_category | 库存分类 | 水泥库存 / 熟料库存 |

### 5.2 扩展字段
| 字段 | 含义 |
| --- | --- |
| record_id | 明细主键 |
| batch_id | 上传批次号 |
| template_type | 模板类型 |
| metric_name | 指标类型 |
| amount | 金额 |
| customer_name | 客户 |
| destination | 到达地 |
| source_file_name | 源文件名 |
| source_sheet_name | 源 sheet |
| source_row_no | 源行号 |
| raw_org_name | 原始组织 |
| raw_region_name | 原始区域 |
| raw_product_name | 原始产品 |
| raw_payload | 原始补充载荷 |

## 6. 标准映射关系
### 6.1 组织映射
| 原始别名 | 标准组织 |
| --- | --- |
| 福州炼石水泥有限公司 / 福州炼石 / 顺昌炼石 / 炼石 | 福州炼石 |
| 福建永安建福水泥有限公司 / 福建永安建福 / 永安建福 / 永安 | 福建永安建福 |
| 安砂建福 / 安砂 | 安砂建福 |
| 宁德建福 / 宁德 | 宁德建福 |
| 金银湖水泥 / 金银湖 / 德化分公司 / 德化 / 泉州建福 | 泉州建福 |

### 6.2 产品映射
| 原始别名 | 标准产品 |
| --- | --- |
| 含 `52.5` | P.O 52.5 |
| 含 `42.5R` | P.O 42.5R |
| 含 `P.C42.5` / `P.C42.6` | P.C 42.5 |
| 含 `P.P32.5` / `M32.5` | M32.5 |
| 含 `P.O42.5` / `42.5` | P.O 42.5 |
| 含 `熟料` | 熟料 |

### 6.3 区域映射
| 原始区域或线索 | 标准区域 |
| --- | --- |
| 福州北销售区域 / 福州南销售区域 / 福州市 / 福州 | 福州 |
| 顺昌 / 南平 | 南平 |
| 宁德 | 宁德 |
| 三明销售区域 / 安砂销售部 / 三明市 / 三明 | 三明 |
| 莆田 | 莆田 |
| 泉州销售区域 / 泉州市 / 泉州 / 德化 | 泉州 |
| 厦门 / 漳州 / 厦漳 | 厦漳 |

## 7. 标准明细结构说明
- 明细落表：`fact_unified_records`
- 批次落表：`upload_batches`
- 明细用途：
  - `fact_unified_records` 支撑 Agent B 的 L3 穿透
  - `GET /api/data/summary` 对明细做日、周、月、年聚合，支撑 Agent B 的 L1/L2
  - `GET /api/data/details` 直接供 Agent C 做归因上下文抽样
- 指标口径：
  - `sales_delivery`：销售出库
  - `sales_order_actual`：订单/实出
  - `daily_sales_quantity`：生产日报日销售量
  - `inventory_balance`：生产日报日库存
  - `cement_production_plan`：水泥生产计划
  - `clinker_consumption_plan`：熟料消耗计划
  - `clinker_production_plan` / `clinker_transfer_in_plan` / `clinker_transfer_out_plan`：熟料调拨计划类指标

## 8. 验证结果
- 已完成 4 类模板全量导入验证
- 验证数据库：`backend/full_verify.db`
- 验证批次统计：
  - 销售数据：20709 条
  - 销售订单：21622 条
  - 生产日报：706 条
  - 生产运营：3336 条
- 汇总与明细验证：
  - 月汇总接口可返回结果
  - 明细接口总量为 46373 条
  - GIS 热力接口返回 7 个区域点位
  - 分域接口覆盖总览/销售/生产/库存，支持日/月/年三粒度

## 9. 联调样例
- Agent B 样例：`backend/samples/agent_b_gis_summary_sample.json`
- Agent B（三页签）样例：`backend/samples/agent_b_sales_tab_sample.json`、`backend/samples/agent_b_production_tab_sample.json`、`backend/samples/agent_b_inventory_tab_sample.json`
- Agent B（总览）样例：`backend/samples/agent_b_overview_tab_sample.json`
- GIS 映射样例：`backend/samples/agent_b_gis_mapping_sample.json`
- Agent B 字段清单样例：`backend/samples/agent_b_l1_l2_l3_fields.json`
- Agent C 样例：`backend/samples/agent_c_detail_sample.json`
- Agent C 上下文样例：`backend/samples/agent_c_ai_context_sample.json`
- QA / 批次核验样例：`backend/samples/upload_batch_sample.json`
- QA 抽检样例：`backend/samples/qa_spot_check_sample.json`
