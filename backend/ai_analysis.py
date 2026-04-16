from __future__ import annotations

import json
import os
import re
from typing import Any, Dict, List, Literal, Optional
from uuid import uuid4

from pydantic import BaseModel, Field

try:
    from openai import OpenAI
except Exception:
    OpenAI = None


STANDARD_QUESTIONS = [
    "分析福州上周利润下滑原因",
    "我司当前价格相对市场价处于什么位置",
    "我司当前价格相对竞对价处于什么位置",
    "泉州区域 P.O 42.5 是否具备小幅提价空间",
    "哪些区域或产品具备提价空间",
    "哪些区域应稳价、保量、促销或重点防守",
    "当前哪个基地产量偏离计划最明显",
    "哪些组织运转率偏低，需要重点关注",
    "当前哪些基地存在库容预警，优先处理谁",
    "哪个区域熟料库存压力最大，应如何疏解",
    "库存预警触发后，市场、销售、物流应如何协同促销去化",
    "客户信用风险升高后，销售、财务、物流如何联动控制发货",
]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class AnalysisContext(BaseModel):
    scene: Optional[str] = None
    top_menu: Optional[str] = None
    sub_menu: Optional[str] = None
    business_tab: Optional[str] = None
    grain: Optional[str] = None
    level: Optional[str] = None
    time_range_label: Optional[str] = None
    global_year: Optional[int] = None
    global_month: Optional[int] = None
    region: Optional[str] = None
    city: Optional[str] = None
    organization: Optional[str] = None
    product: Optional[str] = None
    period: Optional[str] = None
    indicator: Optional[str] = None
    summary: Optional[str] = None
    detail_count: Optional[int] = None
    trigger_source: Optional[str] = None
    agent_b_entry: Optional[str] = None
    data_source: Optional[str] = None
    metrics: Dict[str, Any] = Field(default_factory=dict)
    evidence: List[str] = Field(default_factory=list)
    agent_a_fields: List[str] = Field(default_factory=list)
    agent_roles: List[str] = Field(default_factory=list)
    detail_sample: List[Dict[str, Any]] = Field(default_factory=list)
    raw_context: Optional[str] = None


class AIAnalysisRequest(BaseModel):
    prompt: str
    context: Any = ""
    conversation_id: Optional[str] = None
    history: List[ChatMessage] = Field(default_factory=list)


class StructuredAnalysis(BaseModel):
    conclusion_summary: str
    possible_reasons: List[str]
    key_evidence: List[str]
    recommended_actions: List[str]
    price_position_judgment: List[str] = Field(default_factory=list)
    risk_alerts: List[str] = Field(default_factory=list)
    next_topic_recommendation: List[str] = Field(default_factory=list)
    follow_up_questions: List[str] = Field(default_factory=list)


class AIAnalysisResponse(BaseModel):
    conversation_id: str
    mode: Literal["deepseek", "poc_fallback"]
    resolved_prompt: str
    analysis: str
    result: StructuredAnalysis
    history: List[ChatMessage]
    standard_questions: List[str]
    dependencies: Dict[str, Any]


class DeepSeekAnalyzer:
    def __init__(self) -> None:
        self.api_key = os.getenv("DEEPSEEK_API_KEY") or os.getenv("OPENAI_API_KEY")
        self.base_url = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
        self.model = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key and OpenAI is not None)

    def analyze(
        self,
        prompt: str,
        resolved_prompt: str,
        context: AnalysisContext,
        history: List[ChatMessage],
    ) -> Optional[StructuredAnalysis]:
        if not self.enabled:
            return None

        context_payload = {
            "question": prompt,
            "resolved_question": resolved_prompt,
            "context": context.model_dump(),
            "history": [item.model_dump() for item in history[-6:]],
            "required_output": {
                "conclusion_summary": "string",
                "possible_reasons": ["string", "string", "string"],
                "key_evidence": ["string", "string", "string"],
                "recommended_actions": ["string", "string", "string"],
                "price_position_judgment": ["string", "string"],
                "risk_alerts": ["string", "string"],
                "next_topic_recommendation": ["string", "string"],
                "follow_up_questions": ["string", "string"],
            },
        }

        system_prompt = (
            "你是福建水泥AI价策智联项目中的归因分析助手。"
            "你必须严格围绕福建水泥业务语境输出，优先使用输入中给出的一级菜单、二级页签、时间范围、时间粒度、穿透层级、组织、区域、产品、库存、价格、销量、应收、到达地等事实。"
            "不要输出空泛话术，不要编造未给出的关键数据。"
            "经营分析默认输出结论摘要、可能原因、关键证据、建议动作、追问建议。"
            "价策分析除上述字段外，必须额外输出price_position_judgment和risk_alerts。"
            "首页场景需额外输出next_topic_recommendation。"
            "必须输出JSON对象，字段仅限：conclusion_summary、possible_reasons、key_evidence、recommended_actions、price_position_judgment、risk_alerts、next_topic_recommendation、follow_up_questions。"
            "其中可能原因、关键证据、建议动作、价格位置判断、风险提示、下一专题建议均为数组。"
        )

        client = OpenAI(api_key=self.api_key, base_url=self.base_url)
        response = client.chat.completions.create(
            model=self.model,
            temperature=0.2,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(context_payload, ensure_ascii=False)},
            ],
        )
        content = response.choices[0].message.content if response.choices else ""
        parsed = _parse_json_block(content)
        if not parsed:
            return None
        try:
            return StructuredAnalysis.model_validate(parsed)
        except Exception:
            return None


analyzer = DeepSeekAnalyzer()
SESSION_STORE: Dict[str, List[ChatMessage]] = {}


def analyze_request(request: AIAnalysisRequest) -> AIAnalysisResponse:
    conversation_id = request.conversation_id or str(uuid4())
    session_history = SESSION_STORE.get(conversation_id, [])
    incoming_history = [item for item in request.history if item.role in {"user", "assistant"}]
    history = incoming_history or session_history
    resolved_prompt = _resolve_prompt(request.prompt, history)
    context = _build_context(request.context, resolved_prompt)

    llm_result = None
    try:
        llm_result = analyzer.analyze(request.prompt, resolved_prompt, context, history)
    except Exception:
        llm_result = None

    result = llm_result or _fallback_analysis(resolved_prompt, context, history)
    assistant_message = ChatMessage(role="assistant", content=_format_analysis(result))
    updated_history = [*history[-7:], ChatMessage(role="user", content=request.prompt), assistant_message]
    SESSION_STORE[conversation_id] = updated_history[-8:]

    dependencies = {
        "agent_a_fields": context.agent_a_fields or [
            "日期",
            "组织",
            "区域",
            "产品",
            "数量",
            "价格",
            "库存分类",
            "到达地",
            "应收余额",
        ],
        "agent_b_entry": context.agent_b_entry or "AI助手面板 / L2组织卡片AI分析按钮 / L3明细表异常分析入口",
        "trigger_source": context.trigger_source or "assistant_panel",
    }

    return AIAnalysisResponse(
        conversation_id=conversation_id,
        mode="deepseek" if llm_result else "poc_fallback",
        resolved_prompt=resolved_prompt,
        analysis=assistant_message.content,
        result=result,
        history=SESSION_STORE[conversation_id],
        standard_questions=STANDARD_QUESTIONS,
        dependencies=dependencies,
    )


def _build_context(raw_context: Any, prompt: str) -> AnalysisContext:
    if isinstance(raw_context, dict):
        normalized_raw = _normalize_context_dict(raw_context)
        base = _default_context(prompt, normalized_raw.get("business_tab"), normalized_raw.get("scene"))
        merged = {**base, **normalized_raw}
        metrics = {**base.get("metrics", {}), **normalized_raw.get("metrics", {})}
        evidence = [*base.get("evidence", []), *normalized_raw.get("evidence", [])]
        agent_a_fields = normalized_raw.get("agent_a_fields") or base.get("agent_a_fields", [])
        agent_roles = normalized_raw.get("agent_roles") or base.get("agent_roles", [])
        detail_sample = normalized_raw.get("detail_sample") or base.get("detail_sample", [])
        merged["metrics"] = metrics
        merged["evidence"] = _dedupe_list(evidence)
        merged["agent_a_fields"] = agent_a_fields
        merged["agent_roles"] = agent_roles
        merged["detail_sample"] = detail_sample
        return AnalysisContext.model_validate(merged)
    base = _default_context(prompt, None, None)
    if isinstance(raw_context, str) and raw_context.strip():
        base["raw_context"] = raw_context.strip()
    return AnalysisContext.model_validate(base)


def _default_context(prompt: str, business_tab: Optional[str], scene: Optional[str] = None) -> Dict[str, Any]:
    normalized_tab = _normalize_business_tab(business_tab)
    normalized_scene = _normalize_scene(scene)
    if normalized_scene == "ai_office" and _contains_any(prompt, ["库存预警", "促销联动", "去化", "协同促销"]):
        return {
            "scene": "ai_office",
            "top_menu": "AI办公室",
            "sub_menu": "协同场景",
            "business_tab": "inventory",
            "grain": "day",
            "level": "L2",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "三明",
            "city": "三明市",
            "organization": "福建永安建福",
            "product": "熟料",
            "period": "今日",
            "indicator": "库存预警协同",
            "summary": "当前位于 AI 办公室协同场景，重点关注库存预警触发后的跨部门联动去化。",
            "trigger_source": "ai_office_scene",
            "agent_b_entry": "AI办公室-库存预警联动场景",
            "data_source": "POC样例上下文 + 库存口径 + 协同场景规则",
            "metrics": {
                "库容比": "86%",
                "预警阈值": "85%",
                "近7日发运完成率": "91%",
                "库存压力等级": "红色预警",
            },
            "evidence": [
                "永安建福已越过库容预警线，单靠自然去化难以快速回落。",
                "若不联动市场、销售、物流共同执行，容易演变为被动降价去库存。",
            ],
            "agent_roles": ["市场Agent", "销售Agent", "物流Agent", "生产/库管Agent"],
            "agent_a_fields": [
                "日期",
                "组织",
                "区域",
                "产品",
                "库存分类",
                "数量",
                "库容比",
                "计划达成率",
            ],
        }
    if normalized_scene == "ai_office" and _contains_any(prompt, ["信用风险", "发货控制", "应收", "信用"]):
        return {
            "scene": "ai_office",
            "top_menu": "AI办公室",
            "sub_menu": "协同场景",
            "business_tab": "sales",
            "grain": "month",
            "level": "L3",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "泉州",
            "city": "泉州市",
            "organization": "泉州建福",
            "product": "P.O 42.5",
            "period": "本月",
            "indicator": "信用风险协同",
            "summary": "当前位于 AI 办公室协同场景，重点关注信用风险升高后的发货控制与回款联动。",
            "trigger_source": "ai_office_scene",
            "agent_b_entry": "AI办公室-信用风险联动场景",
            "data_source": "POC样例上下文 + 销售/应收口径 + 协同场景规则",
            "metrics": {
                "应收余额": "高位",
                "逾期账龄": "偏长",
                "当月接单": "正常",
                "发货风险等级": "黄色预警",
            },
            "evidence": [
                "客户接单保持正常，但账龄拉长会放大后续坏账与资金占压风险。",
                "若不联动财务、销售、物流同步控制节奏，易出现先发货后催收被动局面。",
            ],
            "agent_roles": ["销售Agent", "财务Agent", "物流Agent"],
            "agent_a_fields": [
                "日期",
                "组织",
                "区域",
                "产品",
                "数量",
                "含税净价",
                "应收余额",
                "客户类型",
            ],
        }
    if normalized_tab == "production" or _contains_any(prompt, ["产量", "运转率", "产能利用率", "生产", "停窑", "偏离计划"]):
        return {
            "scene": normalized_scene,
            "top_menu": _default_top_menu(normalized_scene),
            "sub_menu": "生产",
            "business_tab": "production",
            "grain": "month",
            "level": "L1",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "福建全省",
            "city": "福建全省",
            "organization": "福建永安建福",
            "product": "熟料",
            "period": "本月",
            "indicator": "生产计划",
            "summary": "当前位于生产页签，重点关注产量、运转率、产能利用率与计划完成情况。",
            "trigger_source": "assistant_panel",
            "agent_b_entry": "AI助手面板",
            "data_source": "POC样例上下文 + 生产运营模板字段",
            "metrics": {
                "产量完成率": "91%",
                "运转率": "84%",
                "产能利用率": "79%",
                "计划偏差": "-9%",
                "关注组织": "福建永安建福、安砂建福",
            },
            "evidence": [
                "当前生产页签更关注产量偏离、运转率偏低与计划执行差异。",
                "若同一组织产量完成率与运转率同时偏低，通常优先排查停窑、检修或排产错配。",
                "生产问题会向库存和销售侧传导，因此建议结合库存页签同步看熟料压力。",
            ],
            "agent_a_fields": [
                "日期",
                "组织",
                "区域",
                "产品",
                "数量",
                "计划达成率",
                "生产计划",
                "运转率",
                "产能利用率",
            ],
        }
    if normalized_tab == "inventory" or _contains_any(prompt, ["库容", "库存", "预警", "熟料库存", "去库存"]):
        return {
            "scene": normalized_scene,
            "top_menu": _default_top_menu(normalized_scene),
            "sub_menu": "库存",
            "business_tab": "inventory",
            "grain": "day",
            "level": "L2",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "三明",
            "city": "三明市",
            "organization": "福建永安建福",
            "product": "熟料",
            "period": "今日",
            "indicator": "库容比",
            "summary": "当前位于库存页签，重点关注水泥库存、熟料库存、库容比、预警状态与去库存动作。",
            "trigger_source": "org_card",
            "agent_b_entry": "L2组织卡片AI分析按钮",
            "data_source": "POC样例上下文 + 生产/库存口径",
            "metrics": {
                "库容比": "86%",
                "预警阈值": "85%",
                "近7日发运完成率": "91%",
                "近7日销量环比": "-8.5%",
                "熟料库存天数": "11天",
            },
            "evidence": [
                "库容比已越过PRD设定的85%预警线，属于先处理对象。",
                "近7日去化偏弱，说明单靠自然消化难以快速回落库位。",
                "若继续高位运行，会压缩后续生产和调拨灵活度。",
            ],
            "agent_a_fields": [
                "日期",
                "组织",
                "区域",
                "库存分类",
                "数量",
                "产品",
                "计划达成率",
                "库容比",
            ],
        }
    if _is_pricing_prompt(prompt, normalized_tab):
        return {
            "scene": normalized_scene,
            "top_menu": _default_top_menu(normalized_scene),
            "sub_menu": "价策分析" if normalized_scene == "analysis" else "销售（含价格）",
            "business_tab": "sales",
            "grain": "week",
            "level": "L3",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "泉州",
            "city": "泉州市",
            "organization": "泉州建福",
            "product": "P.O 42.5",
            "period": "近7日",
            "indicator": "价策分析",
            "summary": "当前位于价策分析语境，重点判断我司成交价相对市场价和竞对价的位置，并输出区域/产品策略建议。",
            "trigger_source": "pricing_topic",
            "agent_b_entry": "价策分析专题AI入口",
            "data_source": "POC样例上下文 + 销售模板 + 市场价模板 + 竞对价模板",
            "metrics": {
                "我司价格": "205元/吨",
                "市场价格": "210元/吨",
                "竞对价格": "208元/吨",
                "价差(对市场)": "-5元/吨",
                "价差(对竞对)": "-3元/吨",
                "区域销量": "9.24万吨",
                "库存压力": "中位",
            },
            "evidence": [
                "泉州是当前样例数据中出货量较高区域，价格动作会直接影响销量与份额。",
                "我司现价低于市场价和竞对价，具备一定修复空间，但非核心市场订单敏感度更高。",
                "价策判断不能只看单价，还需结合销量、库存、客户结构和区域防守压力。",
            ],
            "agent_a_fields": [
                "日期",
                "区域",
                "组织",
                "产品",
                "我司价格",
                "市场价格",
                "竞对名称",
                "竞对价格",
                "数量",
                "库存分类",
                "数据来源",
                "备注",
            ],
        }
    if _contains_any(prompt, ["利润", "下滑", "福州"]) or normalized_tab == "sales":
        return {
            "scene": normalized_scene,
            "top_menu": _default_top_menu(normalized_scene),
            "sub_menu": "销售（含价格）",
            "business_tab": "sales",
            "grain": "week",
            "level": "L2",
            "time_range_label": "2025年12月",
            "global_year": 2025,
            "global_month": 12,
            "region": "福州",
            "city": "福州市",
            "organization": "福州炼石",
            "product": "P.O 42.5",
            "period": "上周",
            "indicator": "利润",
            "summary": "当前位于销售（含价格）页签，重点关注销量、价格、区域差异、产品结构与计划达成率。",
            "trigger_source": "assistant_panel",
            "agent_b_entry": "AI助手面板",
            "data_source": "POC样例上下文 + 销售/订单模板字段",
            "metrics": {
                "销量环比": "-14.8%",
                "含税净价": "277元/吨",
                "运费单耗环比": "+11.7%",
                "熟料成本环比": "+16元/吨",
                "库容比": "82%",
                "主去化去向": "闽侯、长乐、福州市区",
            },
            "evidence": [
                "福州相关销量合计约12.61万吨，其中福州炼石销量约9.19万吨。",
                "闽侯工程与长乐工程是福州出货主去向，需求波动会直接影响福州炼石发运。",
                "价格未明显上抬时，成本和运费上行更容易压缩吨毛利。",
            ],
            "agent_a_fields": [
                "日期",
                "组织",
                "区域",
                "产品",
                "数量",
                "含税净价",
                "到达地",
                "运输方式",
                "应收余额",
            ],
        }
    return {
        "scene": normalized_scene,
        "top_menu": _default_top_menu(normalized_scene),
        "sub_menu": "总览" if normalized_tab == "overview" else "销售（含价格）",
        "business_tab": normalized_tab or "sales",
        "grain": "month",
        "level": "L1",
        "time_range_label": "2025年12月",
        "global_year": 2025,
        "global_month": 12,
        "region": "福建全省",
        "city": "福建全省",
        "organization": "股份公司",
        "product": "P.O 42.5",
        "period": "当前",
        "indicator": "经营分析",
        "summary": "当前POC优先围绕销售、生产、库存三类业务页签做结构化归因分析。",
        "trigger_source": "assistant_panel",
        "agent_b_entry": "AI助手面板",
        "data_source": "POC样例上下文",
        "metrics": {
            "关注主题": "销量、价格、库存、应收",
        },
        "evidence": [
            "当前POC优先围绕组织、区域、产品三个维度做归因分析。",
            "上传后的销售、订单、库存字段可作为对话式BI的事实输入。",
        ],
        "agent_a_fields": [
            "日期",
            "组织",
            "区域",
            "产品",
            "数量",
            "价格",
            "库存分类",
        ],
    }


def _fallback_analysis(
    prompt: str,
    context: AnalysisContext,
    history: List[ChatMessage],
) -> StructuredAnalysis:
    business_tab = _normalize_business_tab(context.business_tab)
    scene = _normalize_scene(context.scene)
    topic = f"{context.region or '福建全省'}{context.organization or ''}{context.product or ''}{context.indicator or ''}"
    page_prefix = f"{_scene_label(scene)}｜{_top_menu_label(context.top_menu)}｜{_sub_menu_label(context.sub_menu, business_tab)}｜{_time_range_label(context)}｜{_grain_label(context.grain)}｜{_level_label(context.level)}"
    if scene == "home":
        focus, evidence, next_topic = _home_focus_summary(context)
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，当前首页最值得关注的问题是{focus}，"
                "需要基于首页 KPI 与本期发现继续下钻分析。"
            ),
            possible_reasons=[
                "首页将问题置于优先级，通常是因为 KPI 指标与本期发现同步指向同一异常或机会。",
                "若预警基地数量上升或库存压力抬升，应优先验证库存去化与产销匹配。",
                "若销售与价格出现结构性变化，应优先验证区域价差与客户结构。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    *evidence,
                    "首页场景需继承当前周期、KPI 摘要与本期发现，不应退化为通用问答。",
                ],
            ),
            recommended_actions=[
                "先对首页 KPI 中波动最大的指标做原因拆解，再验证是否需要进入专题页。",
                "结合本期发现卡，锁定重点区域或组织，避免泛化分析。",
                "若首页 AI 判断强调库存或价格问题，优先准备对应专题的关键证据。",
            ],
            next_topic_recommendation=[
                f"建议进入{next_topic}专题继续下钻，并带上当前周期 KPI 与首页发现卡。",
            ],
            follow_up_questions=[
                "为什么首页把这个问题放在当前周期的优先位置",
                "建议下一步先进入哪个专题，为什么",
            ],
        )
    if scene == "ai_office" and _contains_any(topic + prompt, ["库存预警", "促销联动", "去化"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，当前库存预警不应只由单一岗位处理，"
                "更适合由市场、销售、物流、生产库管共同发起促销去化联动。"
            ),
            possible_reasons=[
                "高库容比说明组织已进入被动区，单靠销售自然去化速度不够。",
                "若市场端不先识别区域需求与竞品价差，促销容易变成无差别让价。",
                "物流与生产库管不参与联动时，容易出现促销量能释放但装运和调拨跟不上的问题。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    "AI办公室场景更关注多 Agent 协同，而不是单一异常解释。",
                    "库存预警联动应由市场给出目标区域，销售给出促销口径，物流给出发运能力，生产库管给出可调拨库存。",
                    "若追问“谁先动作”，优先级通常是库存确认 → 市场定向 → 销售报价 → 物流发运。",
                ],
            ),
            recommended_actions=[
                "市场 Agent 先筛出可快速承接的地市和价格带，锁定促销目标区域。",
                "销售 Agent 输出客户分层促销名单，避免全面降价破坏价盘。",
                "物流 Agent 与生产/库管 Agent 联合确认调拨、装车和到货节奏，保证促销方案能落地。",
            ],
            follow_up_questions=[
                "继续拆分库存预警场景下各 Agent 的先后动作",
                "给出库存预警触发促销联动的执行清单",
            ],
        )
    if scene == "ai_office" and _contains_any(topic + prompt, ["信用风险", "发货控制", "应收"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，当前更适合执行信用风险联动控制，"
                "由销售、财务、物流共同决定接单节奏、授信边界与发货放行规则。"
            ),
            possible_reasons=[
                "客户账龄拉长时，继续按原节奏发货会放大资金占压和坏账风险。",
                "若销售单独处理，容易在保份额与控风险之间失衡。",
                "物流未接入风控规则时，现场仍可能按旧指令继续放货。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    "信用风险联动的核心不是停货本身，而是分层控制和回款优先。",
                    "财务 Agent 应先给授信等级与风险边界，销售 Agent 再决定订单策略，物流 Agent 执行放行规则。",
                    "若追问“是否立刻停发”，应先判断客户回款能力、项目重要度和在手订单结构。",
                ],
            ),
            recommended_actions=[
                "财务 Agent 先输出客户风险等级、授信边界与可承受发货上限。",
                "销售 Agent 把客户分为正常维护、限额接单、暂停接单三类，并同步客户沟通口径。",
                "物流 Agent 将高风险客户加入发货校验名单，未完成审批不得自动放货。",
            ],
            follow_up_questions=[
                "继续拆分高风险客户的发货控制规则",
                "给出销售、财务、物流三方的协同流程",
            ],
        )
    if business_tab == "production" or _contains_any(topic + prompt, ["产量", "运转率", "产能利用率", "生产", "偏离计划"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，{context.organization or '重点基地'}生产执行弱于计划，"
                "当前更像计划偏离与运转率偏低叠加，不是单一产量波动。"
            ),
            possible_reasons=[
                "排产节奏与实际检修、停窑安排不一致，导致产量完成率偏低。",
                "运转率偏低会直接拖累产能利用率，进而放大月度计划缺口。",
                "若熟料去化偏慢，生产侧可能主动收缩节奏，形成生产与库存联动异常。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前页签为{_tab_label(business_tab)}，分析粒度为{_grain_label(context.grain)}，层级为{_level_label(context.level)}。",
                    "生产分析优先看产量完成率、运转率、产能利用率与计划偏差是否同步恶化。",
                    "若上一轮已聚焦生产异常，本轮追问默认沿用同一组织和时间范围。",
                ],
            ),
            recommended_actions=[
                "先对偏离最大的基地复核排产、停机、检修与原燃料保障，确认偏差来源。",
                "把运转率偏低组织列入重点清单，优先核查是否存在连续低负荷运行。",
                "同步联动库存页签，判断是否因熟料压力过高而主动压缩生产节奏。",
            ],
            follow_up_questions=[
                "继续拆分永安建福与安砂建福的生产偏差来源",
                "列出运转率偏低组织的优先关注顺序",
            ],
        )
    if business_tab == "inventory" or _contains_any(topic + prompt, ["库容", "库存", "预警", "熟料库存", "去库存"]):
        inventory_target = "熟料" if _contains_any(topic + prompt, ["熟料"]) else "库存"
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，{context.organization or '当前基地'}{inventory_target}压力偏高，"
                "若未来3天发运没有改善，应优先处理高库位组织的去化动作。"
            ),
            possible_reasons=[
                "近7日发运偏弱，库存消化速度慢于生产或调入节奏。",
                "主销区域需求回落，组织间调拨和价格动作未及时跟上。",
                "高库位占用仓容后，会反向限制后续排产和装运灵活度。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前触发入口为{context.agent_b_entry or 'AI分析入口'}，适合从{_level_label(context.level)}直接查看库存异常。",
                    "PRD中85%是库存消纳流的关键触发阈值，超过后应联动销售与财务动作。",
                    "若追问“先处理谁”，优先级应按库容比、去化速度、利润影响综合排序。",
                ],
            ),
            recommended_actions=[
                "先锁定超过85%且近7日销量下滑的组织，作为第一优先处理对象。",
                "针对高库位组织安排跨区域分流和短期促销，避免继续挤压仓容。",
                "同步向销售、物流、财务输出联动建议单，明确底价、流向和回款约束。",
            ],
            follow_up_questions=[
                "继续比较永安建福与安砂建福的库容风险",
                "给出熟料库存压力最大的区域与疏解路径",
            ],
        )
    if _is_pricing_prompt(prompt, business_tab):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，{context.region or '目标区域'} {context.product or '核心产品'}当前价格处于可修复但需分层执行的区间，"
                "建议先做小步试价，再按区域与客户敏感度决定提价、稳价或防守。"
            ),
            price_position_judgment=[
                "我司当前成交价低于市场价，处于偏低位，可尝试向市场中枢修复。",
                "我司当前成交价略低于竞对价，说明份额压力可控，但不宜一次性全面追涨。",
                "若核心区域价差持续为负，优先判断为提价空间；若防守区域价差已缩小，优先稳价保量。",
            ],
            possible_reasons=[
                "当前区域销量基础较大，价格动作既能修复吨利，也会直接影响份额稳定。",
                "市场价和竞对价均高于我司现价，说明当前更多是主动让价而非被动失守。",
                "非核心客户和长半径流向价格敏感度更高，若不分层执行，容易出现提价后掉量。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前页签为{_tab_label(business_tab)}，分析粒度为{_grain_label(context.grain)}，层级为{_level_label(context.level)}。",
                    "价策分析至少同时对比我司价格、市场价、竞对价，再结合销量和库存判断动作。",
                    "若提问来自价策专题入口，应优先回答价格位置、策略分层和风险提示，而不只回答异常归因。",
                ],
            ),
            recommended_actions=[
                "对核心客户和短半径到达地先试探上调3-5元/吨，观察3日接单与回款反馈。",
                "对份额敏感区域维持稳价保量，对长半径或低毛利流向减少低价抢量。",
                "把区域划分为提价、稳价、防守三类清单，并同步给销售团队统一口径执行。",
            ],
            risk_alerts=[
                "若竞对同步降价或市场需求突然走弱，试价窗口可能快速关闭。",
                "若库存压力高位未缓解，单纯提价可能导致掉量和去库节奏放慢。",
                "若客户结构以代理经销和工程单为主，统一提价容易先冲击非核心客户续签。",
            ],
            follow_up_questions=[
                "继续判断哪些区域或产品具备提价空间",
                "继续区分哪些区域应稳价、保量、促销或重点防守",
            ],
        )
    if _contains_any(topic + prompt, ["利润", "下滑"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，{context.period or '当前'}{context.region or '该区域'} {context.product or '核心产品'}利润承压，"
                "主因不是单点掉价，而是销量回落叠加熟料成本、运费上行，导致吨毛利被压缩。"
            ),
            possible_reasons=[
                "福州北和长乐方向项目节奏放缓，出货量下滑后固定费用摊薄不足。",
                "含税净价没有同步跟涨，但熟料和运输成本继续上行，利润被两头挤压。",
                "库容比抬升后，销售端更偏向保发运而非保价，价格韧性减弱。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前页签为{_tab_label(business_tab)}，分析粒度为{_grain_label(context.grain)}，层级为{_level_label(context.level)}。",
                    f"当前识别范围为{context.region or '福建全省'} / {context.organization or '股份公司'} / {context.product or '核心产品'}。",
                    "福州主去向集中在闽侯、长乐、福州市区，重点工程波动会直接传导到出货。",
                    "若利润下滑提问来自追问，说明上一轮结论已锁定在利润主题，可继续向区域和客户结构拆分。",
                ],
            ),
            recommended_actions=[
                "先拆分福州北、长乐、闽侯三个去向的客户结构，优先确认下滑是否集中在工程单。",
                "对高运费到达地采用分客户报价和装运批次优化，先稳住吨毛利底线。",
                "对库容比超过80%的组织同步安排促销和跨区域分流，避免被动降价去库存。",
            ],
            follow_up_questions=[
                "继续拆分福州北与福州南的利润差异",
                "列出福州炼石高运费到达地TOP5",
            ],
        )
    if _contains_any(topic + prompt, ["库容", "库存", "预警"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{context.organization or '当前基地'}库容已进入预警区间，"
                "若未来3天发运没有改善，应优先处理该组织的熟料或水泥去化。"
            ),
            possible_reasons=[
                "近7日发运偏弱，库存消化速度慢于生产或调入节奏。",
                "主销区域需求回落，组织间调拨和价格动作未及时跟上。",
                "高库位占用仓容后，会反向限制后续排产和装运灵活度。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前触发入口为{context.agent_b_entry or 'AI分析入口'}，适合从L2组织层直接查看库位异常。",
                    "PRD中85%是库存消纳流的关键触发阈值，超过后应联动销售与财务动作。",
                    "若追问“先处理谁”，优先级应按库容比、去化速度、利润影响综合排序。",
                ],
            ),
            recommended_actions=[
                "先锁定超过85%且近7日销量下滑的组织，作为第一优先处理对象。",
                "针对高库位组织安排跨区域分流和短期促销，避免继续挤压仓容。",
                "同步向销售、物流、财务输出联动建议单，明确底价、流向和回款约束。",
            ],
            follow_up_questions=[
                "继续比较永安建福与安砂建福的库容风险",
                "给出库容预警组织的优先处理顺序",
            ],
        )
    if _contains_any(topic + prompt, ["调价", "提价", "价格"]):
        return StructuredAnalysis(
            conclusion_summary=(
                f"{page_prefix}下，{context.region or '目标区域'} {context.product or '核心产品'}具备小幅试探性提价空间，"
                "但应先从低敏感客户和短半径到达地试价，不宜一次性全面上调。"
            ),
            possible_reasons=[
                "当前价格与周边参考价仍有小幅差距，存在修复空间。",
                "泉州出货规模大，贸然全面提价会先影响代理经销和工程单续签。",
                "若高运费流向占比高，提价收益可能被物流成本部分抵消。",
            ],
            key_evidence=_compose_evidence(
                context,
                [
                    f"当前页签为{_tab_label(business_tab)}，分析粒度为{_grain_label(context.grain)}，层级为{_level_label(context.level)}。",
                    "泉州在样例数据中属于高销量区域，价格动作影响面大。",
                    "非核心市场占比较高时，价格弹性通常弱于核心市场。",
                    "若追问“提多少”，建议结合客户类型和到达地分层，而不是统一口径。",
                ],
            ),
            recommended_actions=[
                "优先对核心客户、短半径到达地试探上调5元/吨，观察3日接单反馈。",
                "对安溪、南安等重点流向分客户看毛利，不满足底线的不跟价抢量。",
                "同步监控厦漳报价变化，避免区域联动导致价格修复失败。",
            ],
            follow_up_questions=[
                "继续拆分泉州核心客户与非核心客户的提价空间",
                "列出泉州高销量到达地的价格敏感度判断",
            ],
        )
    prior_user_question = _latest_user_question(history)
    return StructuredAnalysis(
        conclusion_summary=(
            f"{page_prefix}下，已围绕{context.region or '福建全省'}、{context.organization or '重点组织'}、"
            f"{context.product or '重点产品'}生成经营分析结论，当前更适合继续追问具体异常指标。"
        ),
        possible_reasons=[
            "当前问题范围偏大，建议先锁定组织、区域或产品口径。",
            "若要形成可执行建议，需要补充销量、价格、库存或应收中的至少一类证据。",
            f"上一轮用户问题为“{prior_user_question}”，可在此基础上继续下钻。" if prior_user_question else "多轮对话已支持，可直接基于上一轮继续追问。",
        ],
        key_evidence=_compose_evidence(
            context,
            [
                f"当前页签为{_tab_label(business_tab)}，分析粒度为{_grain_label(context.grain)}，层级为{_level_label(context.level)}。",
                "接口已兼容自然语言提问、结构化上下文、多轮历史消息。",
                "标准输出会固定返回结论摘要、可能原因、关键证据、建议动作四段结构。",
            ],
        ),
        recommended_actions=[
            "明确提问对象，例如“分析福州上周利润下滑原因”。",
            "补充组织、产品、周期和异常指标，便于系统快速给出归因。",
            "从L2组织卡片或L3明细表触发时，附带当前筛选条件一起提交。",
        ],
        follow_up_questions=[
            "分析福州上周利润下滑原因",
            "当前哪些基地存在库容预警，优先处理谁",
        ],
    )


def _compose_evidence(context: AnalysisContext, defaults: List[str]) -> List[str]:
    context_lines = [
        f"一级菜单：{_top_menu_label(context.top_menu)}" if context.top_menu else "",
        f"二级页签：{_sub_menu_label(context.sub_menu, context.business_tab)}" if context.sub_menu or context.business_tab else "",
        f"场景：{_scene_label(context.scene)}" if context.scene else "",
        f"业务页签：{_tab_label(context.business_tab)}" if context.business_tab else "",
        f"全局时间范围：{_time_range_label(context)}" if context.time_range_label or context.global_year else "",
        f"时间粒度：{_grain_label(context.grain)}" if context.grain else "",
        f"穿透层级：{_level_label(context.level)}" if context.level else "",
        f"页面摘要：{context.summary}" if context.summary else "",
        f"当前明细条数：{context.detail_count} 条" if context.detail_count else "",
        f"协同Agent：{'、'.join(context.agent_roles)}" if context.agent_roles else "",
    ]
    metric_lines = [f"{key}：{value}" for key, value in context.metrics.items() if value not in [None, ""]]
    evidence = [*context_lines, *metric_lines[:4], *context.evidence[:3], *defaults]
    if context.detail_sample:
        evidence.append(f"明细样本条数：{len(context.detail_sample)}")
    return _dedupe_list(evidence)[:9]


def _resolve_prompt(prompt: str, history: List[ChatMessage]) -> str:
    normalized = prompt.strip()
    if not history:
        return normalized
    if len(normalized) > 12 and not normalized.startswith("那"):
        return normalized
    if _contains_any(normalized, ["继续", "那", "还有", "为什么", "怎么做", "详细", "展开"]):
        previous_question = _latest_user_question(history)
        if previous_question:
            return f"基于上一轮问题“{previous_question}”继续追问：{normalized}"
    return normalized


def _latest_user_question(history: List[ChatMessage]) -> str:
    for item in reversed(history):
        if item.role == "user" and item.content.strip():
            return item.content.strip()
    return ""


def _format_analysis(result: StructuredAnalysis) -> str:
    sections = [
        ("结论摘要", [result.conclusion_summary]),
        ("价格位置判断", result.price_position_judgment),
        ("可能原因", result.possible_reasons),
        ("关键证据", result.key_evidence),
        ("建议动作", result.recommended_actions),
        ("风险提示", result.risk_alerts),
        ("建议进入的下一专题", result.next_topic_recommendation),
    ]
    blocks = []
    for title, lines in sections:
        if not lines:
            continue
        formatted = "\n".join([f"- {line}" if index > 0 or title != "结论摘要" else line for index, line in enumerate(lines)])
        blocks.append(f"{title}\n{formatted}")
    return "\n\n".join(blocks)


def _parse_json_block(content: str) -> Optional[Dict[str, Any]]:
    if not content:
        return None
    try:
        return json.loads(content)
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", content)
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except Exception:
        return None


def _contains_any(text: str, keywords: List[str]) -> bool:
    return any(keyword in text for keyword in keywords)


def _is_pricing_prompt(text: str, business_tab: Optional[str] = None) -> bool:
    normalized_tab = _normalize_business_tab(business_tab)
    pricing_keywords = [
        "价策",
        "市场价",
        "竞对价",
        "竞品价",
        "价格位置",
        "价格相对",
        "提价空间",
        "稳价",
        "保量",
        "促销",
        "防守",
        "调价",
        "提价",
        "价格策略",
    ]
    return _contains_any(text, pricing_keywords) or (normalized_tab == "sales" and _contains_any(text, ["价格", "价差"]))


def _home_focus_summary(context: AnalysisContext) -> tuple[str, List[str], str]:
    joined = " ".join(
        [
            context.summary or "",
            " ".join(context.evidence or []),
            " ".join([f"{key}{value}" for key, value in (context.metrics or {}).items()]),
        ]
    )
    if _contains_any(joined, ["库存", "预警", "库容", "去化"]):
        return "库存压力与预警基地", ["首页发现提示库存压力较高", "预警基地数量提升"], "库存经营分析"
    if _contains_any(joined, ["产量", "运转率", "产能"]):
        return "生产计划偏差与产量波动", ["首页 KPI 产量或达成率波动"], "生产经营分析"
    if _contains_any(joined, ["价格", "价差", "价策"]):
        return "价格位置与结构机会", ["首页 AI 判断提示关注价格位置"], "价策分析"
    if _contains_any(joined, ["销售", "订单", "销量"]):
        return "销售结构与区域差异", ["首页 KPI 指向销量或结构变化"], "销售经营分析"
    return "综合经营结构变化", ["首页 KPI 与本期发现存在结构性变化信号"], "销售经营分析"


def _normalize_context_dict(raw_context: Dict[str, Any]) -> Dict[str, Any]:
    normalized = dict(raw_context)
    if "scene" not in normalized and "top_menu" in normalized:
        normalized["scene"] = normalized["top_menu"]
    if "menu" in normalized and "top_menu" not in normalized:
        normalized["top_menu"] = normalized["menu"]
    if "topMenu" in normalized and "top_menu" not in normalized:
        normalized["top_menu"] = normalized["topMenu"]
    if "subMenu" in normalized and "sub_menu" not in normalized:
        normalized["sub_menu"] = normalized["subMenu"]
    if "timeRangeLabel" in normalized and "time_range_label" not in normalized:
        normalized["time_range_label"] = normalized["timeRangeLabel"]
    if "globalYear" in normalized and "global_year" not in normalized:
        normalized["global_year"] = normalized["globalYear"]
    if "globalMonth" in normalized and "global_month" not in normalized:
        normalized["global_month"] = normalized["globalMonth"]
    if "tab" in normalized and "business_tab" not in normalized:
        normalized["business_tab"] = normalized["tab"]
    if "org" in normalized and "organization" not in normalized:
        normalized["organization"] = normalized["org"]
    if "city" in normalized and "region" not in normalized:
        normalized["region"] = str(normalized["city"]).replace("市", "")
    if "detail_count" in normalized:
        normalized["detail_count"] = normalized["detail_count"]
    if "detailCount" in normalized and "detail_count" not in normalized:
        normalized["detail_count"] = normalized["detailCount"]
    if "agentRoles" in normalized and "agent_roles" not in normalized:
        normalized["agent_roles"] = normalized["agentRoles"]
    if "detailSample" in normalized and "detail_sample" not in normalized:
        normalized["detail_sample"] = normalized["detailSample"]
    normalized["scene"] = _normalize_scene(normalized.get("scene"))
    normalized["top_menu"] = normalized.get("top_menu") or _default_top_menu(normalized.get("scene"))
    normalized["business_tab"] = _normalize_business_tab(normalized.get("business_tab"))
    normalized["grain"] = _normalize_grain(normalized.get("grain"))
    normalized["level"] = _normalize_level(normalized.get("level"))
    return normalized


def _normalize_business_tab(value: Optional[str]) -> str:
    mapping = {
        "overview": "overview",
        "总览": "overview",
        "sales": "sales",
        "销售": "sales",
        "销售（含价格）": "sales",
        "production": "production",
        "生产": "production",
        "inventory": "inventory",
        "库存": "inventory",
    }
    return mapping.get(str(value or "").strip(), "sales")


def _normalize_scene(value: Optional[str]) -> str:
    mapping = {
        "dashboard": "dashboard",
        "经营驾驶舱": "dashboard",
        "home": "home",
        "首页": "home",
        "business_analysis": "analysis",
        "analysis": "analysis",
        "经营分析": "analysis",
        "ai_office": "ai_office",
        "AI办公室": "ai_office",
    }
    return mapping.get(str(value or "").strip(), "dashboard")


def _normalize_grain(value: Optional[str]) -> str:
    mapping = {
        "day": "day",
        "日": "day",
        "month": "month",
        "月": "month",
        "year": "year",
        "年": "year",
        "week": "week",
        "周": "week",
    }
    return mapping.get(str(value or "").strip(), "month")


def _normalize_level(value: Optional[str]) -> str:
    text = str(value or "").strip().upper()
    return text if text in {"L1", "L2", "L3"} else "L1"


def _tab_label(value: Optional[str]) -> str:
    mapping = {
        "overview": "总览",
        "sales": "销售（含价格）",
        "production": "生产",
        "inventory": "库存",
    }
    return mapping.get(_normalize_business_tab(value), "销售（含价格）")


def _grain_label(value: Optional[str]) -> str:
    mapping = {
        "day": "日",
        "week": "周",
        "month": "月",
        "year": "年",
    }
    return mapping.get(_normalize_grain(value), "月")


def _level_label(value: Optional[str]) -> str:
    return _normalize_level(value)


def _scene_label(value: Optional[str]) -> str:
    mapping = {
        "dashboard": "经营驾驶舱场景",
        "home": "首页场景",
        "analysis": "经营分析场景",
        "ai_office": "AI办公室场景",
    }
    return mapping.get(_normalize_scene(value), "经营驾驶舱场景")


def _default_top_menu(scene: Optional[str]) -> str:
    mapping = {
        "dashboard": "经营驾驶舱",
        "home": "经营驾驶舱",
        "analysis": "经营分析",
        "ai_office": "AI办公室",
    }
    return mapping.get(_normalize_scene(scene), "经营驾驶舱")


def _top_menu_label(value: Optional[str]) -> str:
    return str(value or "经营驾驶舱")


def _sub_menu_label(value: Optional[str], business_tab: Optional[str]) -> str:
    if value:
        return str(value)
    return _tab_label(business_tab)


def _time_range_label(context: AnalysisContext) -> str:
    if context.time_range_label:
        return context.time_range_label
    if context.global_year and context.global_month:
        return f"{context.global_year}年{context.global_month}月"
    if context.global_year:
        return f"{context.global_year}年"
    return "当前周期"


def _dedupe_list(items: List[str]) -> List[str]:
    result: List[str] = []
    seen = set()
    for item in items:
        normalized = item.strip()
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        result.append(normalized)
    return result
