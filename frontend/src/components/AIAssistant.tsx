import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Card, Collapse, Divider, Input, List, Space, Tag, Typography, Grid } from 'antd';
import axios from 'axios';
import type { DrillContext } from './FujianMap';

const { Text, Title } = Typography;
const { useBreakpoint } = Grid;

type AIAssistantProps = {
    drillContext: DrillContext;
    presetRequest?: {
        question: string;
        token: number;
    } | null;
    compact?: boolean;
    onClose?: () => void;
    embedded?: boolean;
};

type StructuredResult = {
    conclusion_summary: string;
    price_position_judgment?: string[];
    possible_reasons: string[];
    key_evidence: string[];
    recommended_actions: string[];
    risk_alerts?: string[];
    next_topic_recommendation?: string[];
    follow_up_questions: string[];
};

type AnalysisContextSnapshot = {
    scene?: string;
    top_menu?: string;
    sub_menu?: string;
    business_tab?: string;
    grain?: string;
    level?: string;
    time_range_label?: string;
    global_year?: number;
    global_month?: number;
    region?: string;
    city?: string;
    organization?: string;
    product?: string;
    period?: string;
    indicator?: string;
    summary?: string;
    detail_count?: number;
    trigger_source?: string;
    agent_b_entry?: string;
    data_source?: string;
    metrics?: Record<string, string>;
    evidence?: string[];
    agent_a_fields?: string[];
    agent_roles?: string[];
    detail_sample?: Array<Record<string, any>>;
    raw_context?: string;
    issue?: string;
    source?: string;
    context?: string;
    risk?: string;
};

type ChatMessage = {
    role: 'user' | 'ai';
    content: string;
    result?: StructuredResult;
    mode?: 'deepseek' | 'poc_fallback';
    context?: AnalysisContextSnapshot;
};

const standardScenarios = [
    {
        question: '分析福州上周利润下滑原因',
        context: {
            business_tab: 'sales',
            grain: 'month',
            level: 'L2',
            region: '福州',
            organization: '福州炼石',
            product: 'P.O 42.5',
            period: '上周',
            indicator: '利润',
            trigger_source: 'assistant_panel',
            agent_b_entry: 'AI助手面板',
            agent_a_fields: ['日期', '组织', '区域', '产品', '数量', '含税净价', '到达地', '运输方式', '应收余额'],
            metrics: {
                销量环比: '-14.8%',
                含税净价: '277元/吨',
                运费单耗环比: '+11.7%',
                熟料成本环比: '+16元/吨',
                库容比: '82%',
            },
            evidence: [
                '福州主去向集中在闽侯、长乐、福州市区。',
                '福州炼石在福州相关销量中占比最高。',
                '价格未明显上抬时，成本与运费上行会直接压缩吨毛利。',
            ],
        },
    },
    {
        question: '当前哪些基地存在库容预警，优先处理谁',
        context: {
            business_tab: 'inventory',
            grain: 'day',
            level: 'L2',
            region: '三明',
            organization: '福建永安建福',
            product: '熟料',
            period: '今日',
            indicator: '库容比',
            trigger_source: 'org_card',
            agent_b_entry: 'L2组织卡片助手按钮',
            agent_a_fields: ['日期', '组织', '区域', '库存分类', '数量', '产品', '计划达成率'],
            metrics: {
                库容比: '86%',
                预警阈值: '85%',
                近7日发运完成率: '91%',
                近7日销量环比: '-8.5%',
                熟料库存天数: '11天',
            },
            evidence: [
                '库容比已越过85%预警线。',
                '近7日去化偏弱，库存消化速度慢于生产与调入节奏。',
                '高库位会压缩后续排产和跨区域调拨灵活度。',
            ],
        },
    },
    {
        question: '我司当前价格相对市场价处于什么位置',
        context: {
            business_tab: 'sales',
            grain: 'week',
            level: 'L2',
            region: '泉州',
            organization: '泉州建福',
            product: 'P.O 42.5',
            period: '近7日',
            indicator: '价策分析',
            trigger_source: 'pricing_topic',
            agent_b_entry: '价策分析专题AI入口',
            agent_a_fields: ['日期', '区域', '组织', '产品', '我司价格', '市场价格', '竞对名称', '竞对价格', '数量', '库存分类', '数据来源'],
            metrics: {
                我司价格: '205元/吨',
                市场价格: '210元/吨',
                竞对价格: '208元/吨',
                对市场价差: '-5元/吨',
                对竞对价差: '-3元/吨',
            },
            evidence: [
                '我司价格低于市场价，存在向市场中枢修复的空间。',
                '我司价格略低于竞对价，当前份额压力并未完全失控。',
                '价策判断需同时参考销量、库存和客户敏感度。',
            ],
        },
    },
    {
        question: '泉州区域 P.O 42.5 是否具备小幅提价空间',
        context: {
            business_tab: 'sales',
            grain: 'month',
            level: 'L3',
            region: '泉州',
            organization: '泉州建福',
            product: 'P.O 42.5',
            period: '近7日',
            indicator: '含税净价',
            trigger_source: 'detail_table',
            agent_b_entry: 'L3明细表异常分析入口',
            agent_a_fields: ['日期', '组织', '区域', '产品', '数量', '含税净价', '到达地', '客户类型'],
            metrics: {
                泉州均价: '205元/吨',
                区域销量: '9.24万吨',
                非核心市场占比: '偏高',
                厦漳参考价: '210-215元/吨',
            },
            evidence: [
                '泉州是样例数据中出货量最高区域之一。',
                '现价与周边参考价仍有一定价差。',
                '非核心市场占比偏高时，全面提价风险高于核心市场。',
            ],
        },
    },
    {
        question: '当前哪个基地产量偏离计划最明显',
        context: {
            business_tab: 'production',
            grain: 'month',
            level: 'L1',
            region: '福建全省',
            organization: '福建永安建福',
            product: '熟料',
            period: '本月',
            indicator: '生产计划',
            trigger_source: 'assistant_panel',
            agent_b_entry: 'AI助手面板',
            agent_a_fields: ['日期', '组织', '区域', '产品', '数量', '生产计划', '计划达成率', '运转率', '产能利用率'],
            metrics: {
                产量完成率: '91%',
                运转率: '84%',
                产能利用率: '79%',
                计划偏差: '-9%',
            },
            evidence: [
                '永安建福与安砂建福是当前生产页签重点关注组织。',
                '计划偏差与运转率同步走弱时，更应优先排查停机与排产问题。',
            ],
        },
    },
    {
        question: '哪些组织运转率偏低，需要重点关注',
        context: {
            business_tab: 'production',
            grain: 'month',
            level: 'L2',
            region: '三明',
            organization: '安砂建福',
            product: '熟料',
            period: '本月',
            indicator: '运转率',
            trigger_source: 'org_card',
            agent_b_entry: 'L2组织卡片助手按钮',
            agent_a_fields: ['日期', '组织', '区域', '产品', '运转率', '产能利用率', '计划达成率'],
            metrics: {
                运转率: '82%',
                产能利用率: '77%',
                计划完成率: '89%',
            },
            evidence: [
                '安砂建福运转率偏低会直接拖累产量完成。',
                '若连续多个周期偏低，应尽快核查设备与排产节奏。',
            ],
        },
    },
    {
        question: '哪个区域熟料库存压力最大，应如何疏解',
        context: {
            business_tab: 'inventory',
            grain: 'day',
            level: 'L1',
            region: '三明',
            organization: '福建永安建福',
            product: '熟料',
            period: '今日',
            indicator: '熟料库存',
            trigger_source: 'assistant_panel',
            agent_b_entry: 'AI助手面板',
            agent_a_fields: ['日期', '组织', '区域', '产品', '库存分类', '数量', '库容比', '计划达成率'],
            metrics: {
                熟料库存: '高位',
                库容比: '86%',
                近7日发运完成率: '91%',
            },
            evidence: [
                '三明相关组织当前熟料库存压力更高。',
                '去化偏弱叠加库容比抬升时，应优先考虑跨区域疏解。',
            ],
        },
    },
    {
        question: '库存预警触发后，市场、销售、库存、生产、价策、财务应如何协同去化',
        context: {
            scene: 'ai_office',
            top_menu: 'AI办公室',
            sub_menu: '库存预警触发促销联动',
            business_tab: 'inventory',
            grain: 'day',
            level: 'L2',
            time_range_label: '2025年12月',
            region: '三明',
            organization: '福建永安建福',
            product: '熟料',
            period: '今日',
            indicator: '库存预警协同',
            trigger_source: 'ai_office_scene',
            agent_b_entry: 'AI办公室-库存预警联动场景',
            agent_roles: ['市场', '销售', '库存', '生产', '价策', '财务'],
            metrics: {
                库容比: '86%',
                库存压力等级: '红色预警',
                近7日发运完成率: '91%',
            },
            evidence: [
                '库存压力已进入红色预警，需要多助手联动处理。',
                '单靠自然去化难以在短期内把库位拉回安全区间。',
            ],
        },
    },
    {
        question: '客户信用风险升高后，销售、财务、库存、生产如何联动控制执行节奏',
        context: {
            scene: 'ai_office',
            top_menu: 'AI办公室',
            sub_menu: '信用风险触发发货控制',
            business_tab: 'sales',
            grain: 'month',
            level: 'L3',
            time_range_label: '2025年12月',
            region: '泉州',
            organization: '泉州建福',
            product: 'P.O 42.5',
            period: '本月',
            indicator: '信用风险协同',
            trigger_source: 'ai_office_scene',
            agent_b_entry: 'AI办公室-信用风险联动场景',
            agent_roles: ['销售', '财务', '库存', '生产'],
            metrics: {
                应收余额: '高位',
                发货风险等级: '黄色预警',
                账龄: '偏长',
            },
            evidence: [
                '客户接单正常但回款节奏偏慢，需提前控制发货风险。',
                '若物流不接入放货规则，现场仍可能继续按旧节奏发货。',
            ],
        },
    },
];

const getTabLabel = (tab?: string) => {
    if (tab === 'overview') return '总览';
    if (tab === 'production') return '生产';
    if (tab === 'inventory') return '库存';
    if (tab === 'pricing') return '价策分析';
    return '销售（含价格）';
};

const getSceneLabel = (scene?: string) => {
    if (scene === 'home') return '首页';
    if (scene === 'analysis') return '经营分析';
    if (scene === 'ai_office') return 'AI办公室';
    return '经营驾驶舱';
};

const getGrainLabel = (grain?: string) => {
    if (grain === 'day') return '日';
    if (grain === 'year') return '年';
    if (grain === 'week') return '周';
    return '月';
};

const getTimeRangeLabel = (context: DrillContext) => {
    if (context.timeRangeLabel) return context.timeRangeLabel;
    if (context.globalYear && context.globalMonth) return `${context.globalYear}年${context.globalMonth}月`;
    if (context.globalYear) return `${context.globalYear}年`;
    return '当前周期';
};

const BORING_EVIDENCE_PATTERNS = [
    '一级菜单',
    '二级页签',
    '业务页签',
    '场景',
    '全局时间范围',
    '时间范围',
    '时间粒度',
    '穿透层级',
    '页面摘要',
    '联动层级',
];

const sanitizeEvidenceItems = (items: string[]) => {
    const filtered = items.filter((item) => {
        const text = item.trim();
        if (!text) {
            return false;
        }
        return !BORING_EVIDENCE_PATTERNS.some((pattern) => text.includes(pattern));
    });
    return filtered.length > 0 ? filtered : items.filter(Boolean);
};

const isPricingPrompt = (text: string, context?: DrillContext) => {
    const keywords = ['价策', '市场价', '竞对价', '竞品价', '价格位置', '提价空间', '稳价', '保量', '促销', '防守', '调价', '提价', '价格策略'];
    return keywords.some((keyword) => text.includes(keyword))
        || ((context?.tab === 'sales' || context?.subMenu === '价策分析') && (text.includes('价格') || text.includes('价差')));
};

const renderSection = (title: string, items: string[]) => (
    <div style={{ marginTop: 10 }}>
        <Text strong>{title}</Text>
        <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
            {items.map((item) => (
                <Text key={`${title}-${item}`}>- {item}</Text>
            ))}
        </div>
    </div>
);

const renderContextBlock = (context?: AnalysisContextSnapshot) => {
    if (!context) {
        return null;
    }

    const metricEntries = Object.entries(context.metrics || {});
    const evidenceList = (context.evidence || []).slice(0, 4);
    const detailSample = (context.detail_sample || []).slice(0, 2);

    return (
        <Collapse
            size="small"
            ghost
            style={{ marginTop: 10 }}
            items={[
                {
                    key: 'analysis-context',
                    label: <Text type="secondary">查看分析依据</Text>,
                    children: (
                        <Card size="small" style={{ background: '#fafafa', borderRadius: 18 }} styles={{ body: { padding: 12 } }}>
                            <Space direction="vertical" size={8} style={{ width: '100%' }}>
                                <Text type="secondary">
                                    {[
                                        context.scene ? `场景：${context.scene}` : null,
                                        context.source ? `来源：${context.source}` : null,
                                        context.risk ? `风险：${context.risk}` : null,
                                        context.top_menu ? `一级菜单：${context.top_menu}` : null,
                                        context.sub_menu ? `二级页签：${context.sub_menu}` : null,
                                        context.level ? `联动层级：${context.level}` : null,
                                        context.time_range_label ? `时间范围：${context.time_range_label}` : null,
                                    ].filter(Boolean).join('｜')}
                                </Text>
                                {context.issue ? <Text type="secondary">{`问题：${context.issue}`}</Text> : null}
                                {context.context ? <Text type="secondary">{`携带上下文：${context.context}`}</Text> : null}
                                <Text type="secondary">
                                    {[
                                        context.region ? `区域：${context.region}` : null,
                                        context.city ? `地市：${context.city}` : null,
                                        context.organization ? `组织：${context.organization}` : null,
                                        context.product ? `产品：${context.product}` : null,
                                        context.period ? `周期：${context.period}` : null,
                                    ].filter(Boolean).join('｜')}
                                </Text>
                                {context.summary ? <Alert type="info" showIcon message={context.summary} /> : null}
                                {metricEntries.length > 0 ? (
                                    <Space wrap>
                                        {metricEntries.map(([key, value]) => (
                                            <Tag key={`${key}-${value}`} color="blue" className="cement-soft-tag">{`${key}: ${value}`}</Tag>
                                        ))}
                                    </Space>
                                ) : null}
                                {evidenceList.length > 0 ? (
                                    <div>
                                        <Text strong>证据摘要</Text>
                                        <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                                            {evidenceList.map((item) => (
                                                <Text key={item}>- {item}</Text>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                                {detailSample.length > 0 ? (
                                    <div>
                                        <Text strong>明细样本</Text>
                                        <div style={{ marginTop: 6, display: 'grid', gap: 6 }}>
                                            {detailSample.map((row, index) => (
                                                <Card key={`${row.order_id || row.record_id || index}`} size="small" bordered={false} style={{ background: '#fff', borderRadius: 14 }}>
                                                    <Text>
                                                        {[
                                                            row.biz_date || row.record_date || '日期未知',
                                                            row.org || row.org_name || '组织未知',
                                                            row.product || row.product_name || '产品未知',
                                                            row.customer || row.customer_name || '客户未知',
                                                        ].join('｜')}
                                                    </Text>
                                                    <div style={{ marginTop: 4 }}>
                                                        <Text type="secondary">
                                                            {[
                                                                row.quantity ? `数量 ${row.quantity}` : null,
                                                                row.price ? `单价 ${row.price}` : null,
                                                                row.arrival || row.destination ? `到达地 ${row.arrival || row.destination}` : null,
                                                            ].filter(Boolean).join('｜')}
                                                        </Text>
                                                    </div>
                                                </Card>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                            </Space>
                        </Card>
                    ),
                },
            ]}
        />
    );
};

const AIAssistant: React.FC<AIAssistantProps> = ({ drillContext, presetRequest, compact = false, onClose, embedded = false }) => {
    const screens = useBreakpoint();
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [conversationId, setConversationId] = useState<string>();
    const lastPresetTokenRef = useRef<number | null>(null);

    const quickQuestions = useMemo(() => {
        if (drillContext.scene === 'home') {
            return [
                '当前最关键问题是什么',
                '为什么建议先进入这个专题',
                '还有哪些关联风险需要同时关注',
                '是否需要进入 AI 办公室查看完整过程',
            ];
        }
        if (drillContext.scene === 'ai_office') {
            return [
                '基于当前来源与风险，先给可执行动作顺序',
                '哪些角色先动，哪些角色后动，为什么',
                '如果先手动作失败，下一套协同预案是什么',
            ];
        }

        const pricingQuestions = [
            '当前为什么是这条策略',
            '哪些区域和产品应该先动',
            '风险点主要来自哪里',
            '如果市场价下行或竞对降价，当前策略应如何调整',
        ];
        const salesQuestions = [
            '当前主销区域和主力品种是什么',
            '哪些流向值得重点看',
            '当前筛选下下一步该看哪里',
            `判断 ${drillContext.city || '当前区域'} 的销量、均价与达成率是否匹配`,
        ];
        const productionQuestions = [
            '当前产销协同偏差在哪里',
            '哪些基地需要重点关注',
            '是否存在设备运行对执行的影响',
            `分析 ${drillContext.org || drillContext.city || '当前组织'} 的订单、计划、实际差值`,
        ];
        const inventoryQuestions = [
            '哪些基地库存压力最大',
            '当前趋势是否高于安全线',
            '需要联动销售还是生产继续看',
            `给出 ${drillContext.org || drillContext.city || '当前区域'} 的去库存建议`,
        ];
        const topicLabel = drillContext.subMenu === '价策分析' ? '价策分析' : getTabLabel(drillContext.tab);
        const tabQuestions = drillContext.tab === 'production'
            ? productionQuestions
            : drillContext.tab === 'inventory'
                ? inventoryQuestions
                : drillContext.subMenu === '价策分析'
                    ? pricingQuestions
                : salesQuestions;
        if (drillContext.scene === 'analysis') {
            if (drillContext.subMenu === '价策分析') {
                return [
                    '先给出当前策略判断，再解释依据与边界',
                    `结合 ${getTimeRangeLabel(drillContext)}，明确先动区域和先动产品`,
                    ...tabQuestions,
                ];
            }
            return [
                `围绕当前 ${topicLabel}，先给结论再给动作`,
                `结合 ${getTimeRangeLabel(drillContext)}，明确下一步下钻方向`,
                ...tabQuestions,
            ];
        }
        if (drillContext.level === 'L3') {
            return [
                `分析 ${drillContext.city || '当前区域'} ${drillContext.org || '当前组织'} 当前异常原因`,
                `结合当前 ${getTabLabel(drillContext.tab)} 明细，判断 ${drillContext.org || '该组织'} 最需要优先处理的问题`,
                `基于当前 ${getGrainLabel(drillContext.grain)} 粒度，给出 ${drillContext.org || '该组织'} 后续动作建议`,
                ...tabQuestions,
            ];
        }

        if (drillContext.level === 'L2') {
            return [
                `分析 ${drillContext.city || '当前区域'} 各组织 ${getTabLabel(drillContext.tab)} 差异原因`,
                `结合当前 ${getGrainLabel(drillContext.grain)} 粒度，判断 ${drillContext.city || '当前区域'} 的关键异常`,
                `给出 ${drillContext.city || '当前区域'} 的重点动作建议`,
                ...tabQuestions,
            ];
        }

        return [
            ...tabQuestions,
            `分析当前 ${getTabLabel(drillContext.tab)} 页签下最值得关注的异常`,
            `识别当前 ${getGrainLabel(drillContext.grain)} 粒度下的重点区域`,
        ];
    }, [drillContext]);

    const followUpQuestions = useMemo(() => {
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const current = messages[index].result?.follow_up_questions;
            if (current?.length) {
                return current;
            }
        }
        return [];
    }, [messages]);

    const fetchServerContext = async () => {
        if (drillContext.scene === 'ai_office' || drillContext.scene === 'home') {
            return {};
        }
        const tab = drillContext.subMenu === '价策分析' ? 'sales' : (drillContext.tab || 'sales');
        const response = await axios.get('/api/data/ai-context', {
            params: {
                tab,
                time_grain: drillContext.grain || 'month',
                drill_level: drillContext.level,
                org_name: drillContext.org,
                region_name: drillContext.city?.replace('市', ''),
                product_name: drillContext.product,
                global_year: drillContext.globalYear,
                global_month: drillContext.globalMonth,
                detail_limit: drillContext.level === 'L3' ? 8 : 5,
            },
        });
        return response.data || {};
    };

    const buildContext = (prompt: string, serverContext?: any) => {
        const scenario = standardScenarios.find((item) => item.question === prompt);
        if (scenario) {
            return {
                ...scenario.context,
                time_range_label: scenario.context.time_range_label || getTimeRangeLabel(drillContext),
            };
        }

        if (drillContext.scene === 'home') {
            const homeKpis = drillContext.homeKpis || {};
            const homeFindings = drillContext.homeDiscoveries || [];
            const metrics = Object.keys(homeKpis).length > 0
                ? homeKpis
                : {
                    周期: getTimeRangeLabel(drillContext),
                    经营平衡: '暂无',
                };
            const evidence = [
                drillContext.summary,
                ...(drillContext.homeJudgment ? [`AI 判断：${drillContext.homeJudgment}`] : []),
                ...homeFindings.map((item) => `${item.title}：${item.summary}`),
            ];

            return {
                scene: 'home',
                top_menu: drillContext.topMenu || '经营驾驶舱',
                sub_menu: drillContext.subMenu || '首页',
                level: 'L1',
                tab: 'overview',
                grain: drillContext.grain,
                time_range_label: getTimeRangeLabel(drillContext),
                global_year: drillContext.globalYear,
                global_month: drillContext.globalMonth,
                summary: drillContext.summary,
                issue: drillContext.issue || homeFindings[0]?.title || '当前主问题待识别',
                source: drillContext.source || '首页-协同助手入口',
                context: drillContext.context || `首页判断：${homeFindings[0]?.summary || '待补充'}。`,
                risk: drillContext.risk || '中风险：跨专题口径需持续对齐。',
                metrics,
                detail_count: homeFindings.length,
                trigger_source: 'home_ai_entry',
                agent_b_entry: '协同助手入口',
                agent_a_fields: [],
                assistant_context: {
                    assistant_name: '协同助手',
                    current_issue: homeFindings[0]?.title || '当前主问题待识别',
                    comprehensive_judgment: drillContext.homeJudgment || '当前先按问题优先级推进',
                    next_topic: homeFindings[0]?.title?.includes('库存') ? '库存监控' : '销售监控',
                    recommend_ai_office: true,
                },
                default_questions: [
                    '当前最关键问题是什么',
                    '为什么建议先进入这个专题',
                    '还有哪些关联风险需要同时关注',
                ],
                evidence,
            };
        }

        const pricingPrompt = isPricingPrompt(prompt, drillContext);
        const pricingTopic = drillContext.subMenu === '价策分析' || pricingPrompt;
        const metricMap = Object.fromEntries(
            drillContext.metrics.map((item, index) => [`指标${index + 1}`, item]),
        );
        const evidence = [
            drillContext.summary,
            ...(drillContext.detailCount > 0 ? [`当前 L3 明细 ${drillContext.detailCount} 条`] : []),
            ...drillContext.metrics,
        ];
        const serverSummary = serverContext?.summary || {};
        const serverMetrics = Array.isArray(serverContext?.metrics) ? serverContext.metrics : [];
        const serverMetricMap = Object.fromEntries(
            serverMetrics.slice(0, 4).map((item: any, index: number) => {
                const name = item?.label || item?.org_name || item?.region_name || item?.metric_name || `服务器指标${index + 1}`;
                const value = item?.value ?? item?.quantity ?? item?.avg_price ?? item?.inventory ?? item?.sales ?? '';
                return [String(name), String(value)];
            }),
        );
        const summaryEvidence = Object.entries(serverSummary)
            .slice(0, 4)
            .map(([key, value]) => `${key}：${value}`);

        const assistantName = pricingTopic
            ? '价策助手'
            : drillContext.tab === 'sales'
                ? '销售助手'
                : drillContext.tab === 'inventory'
                    ? '库存助手'
                    : drillContext.tab === 'production'
                        ? '生产助手'
                        : '协同助手';

        const salesContext = {
            region: drillContext.city || '当前区域',
            category: drillContext.product || '当前品类',
            model: drillContext.product || '当前型号',
            flow: '当前流向以页面筛选口径为准',
            sales_volume: drillContext.metrics.find((m) => m.includes('销售总量')) || '销售总量待补',
            avg_price: drillContext.metrics.find((m) => m.includes('销售均价')) || '销售均价待补',
            completion_rate: drillContext.metrics.find((m) => m.includes('达成率')) || '达成率待补',
        };
        const inventoryContext = {
            base: drillContext.org || '全部基地',
            total_inventory: drillContext.metrics.find((m) => m.includes('总库存')) || '总库存待补',
            structure: `${drillContext.metrics.find((m) => m.includes('水泥库存')) || '水泥库存待补'} / ${drillContext.metrics.find((m) => m.includes('熟料库存')) || '熟料库存待补'}`,
            trend: '趋势以当前页图表口径为准',
            warning_status: drillContext.metrics.find((m) => m.includes('预警')) || '预警状态待补',
        };
        const productionContext = {
            order_volume: drillContext.metrics.find((m) => m.includes('订单量')) || '订单量待补',
            plan_volume: drillContext.metrics.find((m) => m.includes('计划量')) || '计划量待补',
            actual_output: drillContext.metrics.find((m) => m.includes('实际产量')) || '实际产量待补',
            completion_rate: drillContext.metrics.find((m) => m.includes('达成率')) || '达成率待补',
            run_rate: '磨机/窑线运转率以当前页图表口径为准',
        };
        const pricingContext = {
            strategy_judgment: drillContext.summary,
            risk_level: '以当前页面风险标签为准',
            focus_region: drillContext.city || '重点区域待识别',
            focus_product: drillContext.product || '重点产品待识别',
            factors_actions_risks: '因素、动作、风险按当前价策页面卡片口径',
        };

        return {
            scene: drillContext.scene || 'dashboard',
            top_menu: drillContext.topMenu || getSceneLabel(drillContext.scene),
            sub_menu: pricingTopic ? '价策分析' : (drillContext.subMenu || getTabLabel(drillContext.tab)),
            level: drillContext.level,
            tab: drillContext.tab,
            grain: drillContext.grain,
            time_range_label: getTimeRangeLabel(drillContext),
            global_year: drillContext.globalYear,
            global_month: drillContext.globalMonth,
            city: drillContext.city,
            org: drillContext.org,
            region: drillContext.city?.replace('市', ''),
            product: drillContext.product,
            period: serverContext?.period || getGrainLabel(drillContext.grain),
            summary: drillContext.summary,
            issue: drillContext.issue || drillContext.summary,
            source: drillContext.source || `${assistantName}入口`,
            context: drillContext.context || `当前页面结论：${drillContext.summary}`,
            risk: drillContext.risk || '中风险：关键字段缺失时需保留判断边界。',
            metrics: Object.keys(serverMetricMap).length > 0 ? serverMetricMap : metricMap,
            detail_count: drillContext.detailCount || (serverContext?.detail_sample?.length || 0),
            trigger_source: pricingTopic ? 'pricing_topic' : (drillContext.level === 'L3' ? 'detail_table' : drillContext.level === 'L2' ? 'org_card' : 'assistant_panel'),
            agent_b_entry:
                pricingTopic
                    ? '价策助手入口'
                    : drillContext.scene === 'ai_office'
                    ? `AI办公室-${drillContext.subMenu || '协同场景'}`
                    : drillContext.scene === 'analysis'
                        ? '经营分析助手入口'
                        : drillContext.level === 'L3'
                            ? 'L3明细分析入口'
                            : drillContext.level === 'L2'
                                ? 'L2组织卡片助手入口'
                                : `${assistantName}入口`,
            agent_a_fields: pricingTopic
                ? ['日期', '区域', '组织', '产品', '我司价格', '市场价格', '竞对名称', '竞对价格', '数量', '库存分类', '数据来源', '备注']
                : ['日期', '组织', '区域', '产品', '数量', '含税净价', '库存分类', '到达地'],
            assistant_context: pricingTopic
                ? { assistant_name: assistantName, ...pricingContext }
                : drillContext.tab === 'sales'
                    ? { assistant_name: assistantName, ...salesContext }
                    : drillContext.tab === 'inventory'
                        ? { assistant_name: assistantName, ...inventoryContext }
                        : drillContext.tab === 'production'
                            ? { assistant_name: assistantName, ...productionContext }
                            : { assistant_name: assistantName },
            default_questions: pricingTopic
                ? ['当前为什么是这条策略', '哪些区域和产品应该先动', '风险点主要来自哪里']
                : drillContext.tab === 'sales'
                    ? ['当前主销区域和主力品种是什么', '哪些流向值得重点看', '当前筛选下下一步该看哪里']
                    : drillContext.tab === 'inventory'
                        ? ['哪些基地库存压力最大', '当前趋势是否高于安全线', '需要联动销售还是生产继续看']
                        : drillContext.tab === 'production'
                            ? ['当前产销协同偏差在哪里', '哪些基地需要重点关注', '是否存在设备运行对执行的影响']
                            : ['当前最关键问题是什么', '下一步应进入哪个专题', '还有哪些关联风险'],
            agent_roles: drillContext.agentRoles,
            detail_sample: serverContext?.detail_sample || [],
            evidence: [...evidence, ...summaryEvidence],
        };
    };

    const handleSend = async (presetPrompt?: string) => {
        const currentPrompt = (presetPrompt || input).trim();
        if (!currentPrompt) return;

        const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: currentPrompt }];
        setMessages(nextMessages);
        setInput('');
        setLoading(true);

        try {
            const serverContext = await fetchServerContext();
            const analysisContext = buildContext(currentPrompt, serverContext);
            const response = await axios.post('/api/ai/analyze', {
                prompt: currentPrompt,
                conversation_id: conversationId,
                history: nextMessages.map((item) => ({
                    role: item.role === 'ai' ? 'assistant' : 'user',
                    content: item.content,
                })),
                context: analysisContext,
            });

            setConversationId(response.data.conversation_id);
            setMessages([
                ...nextMessages,
                {
                    role: 'ai',
                    content: response.data.analysis,
                    result: response.data.result,
                    mode: response.data.mode,
                    context: analysisContext,
                },
            ]);
        } catch (error) {
            setMessages([
                ...nextMessages,
                { role: 'ai', content: '抱歉，助手暂时无法响应，请稍后再试。' },
            ]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!presetRequest) {
            return;
        }

        if (lastPresetTokenRef.current === presetRequest.token) {
            return;
        }

        lastPresetTokenRef.current = presetRequest.token;
        void handleSend(presetRequest.question);
    }, [handleSend, presetRequest]);

    const visibleQuickQuestions = compact ? quickQuestions.slice(0, 3) : quickQuestions;
    const hasConversation = messages.length > 0;
    const clearConversation = () => {
        setMessages([]);
        setConversationId(undefined);
        setInput('');
    };

    return (
        <Card
            title={embedded ? undefined : '助手'}
            extra={(
                <Space size={8}>
                    {hasConversation ? <Button size="small" onClick={clearConversation}>清屏</Button> : null}
                    {!embedded && onClose ? <Button size="small" type="primary" ghost onClick={onClose}>收起</Button> : null}
                </Space>
            )}
            className="cement-ai-card"
            styles={{ body: { display: 'flex', flexDirection: 'column', height: '100%', padding: embedded ? 0 : 20 } }}
            style={{ minHeight: screens.xl && !compact ? 'calc(100vh - 180px)' : 'auto', height: embedded ? '100%' : 'auto', display: 'flex', flexDirection: 'column', borderRadius: 24, boxShadow: embedded ? 'none' : undefined, border: embedded ? 'none' : undefined, background: embedded ? 'transparent' : undefined }}
        >
            <Space wrap style={{ marginBottom: 12 }}>
                <Tag className="cement-soft-tag">
                    {drillContext.city || drillContext.org ? `${drillContext.city || ''}${drillContext.org ? ` / ${drillContext.org}` : ''}` : '当前全省视角'}
                </Tag>
                {!compact ? <Tag className="cement-soft-tag">{getTimeRangeLabel(drillContext)}</Tag> : null}
                {drillContext.detailCount > 0 ? <Tag color="blue" className="cement-soft-tag">明细 {drillContext.detailCount} 条</Tag> : null}
            </Space>
            {!hasConversation ? (
                <Collapse
                    size="small"
                    ghost
                    defaultActiveKey={[]}
                    style={{ marginBottom: 8 }}
                    items={[
                        {
                            key: 'quick-start',
                            label: <Text strong>推荐问题</Text>,
                            children: (
                                <Space wrap>
                                    {visibleQuickQuestions.map((question) => (
                                        <Button key={question} className="cement-quick-action" onClick={() => handleSend(question)}>
                                            {question}
                                        </Button>
                                    ))}
                                </Space>
                            ),
                        },
                    ]}
                />
            ) : null}
            <List
                locale={{
                    emptyText: (
                        <div style={{ padding: hasConversation ? '36px 0 12px' : '12px 0 4px', textAlign: 'center' }}>
                            <Text type="secondary">先输入一个问题，或者展开上方推荐问题开始。</Text>
                        </div>
                    ),
                }}
                style={{ flex: hasConversation ? 1 : '0 0 auto', minHeight: hasConversation ? (compact ? 240 : 320) : 64, maxHeight: compact ? undefined : 'calc(100vh - 300px)', overflowY: 'auto', paddingRight: 4 }}
                dataSource={messages}
                renderItem={(item) => (
                    <List.Item style={{ justifyContent: item.role === 'user' ? 'flex-end' : 'flex-start', border: 'none', padding: '8px 0' }}>
                        <div
                            className={`cement-ai-message ${item.role === 'user' ? 'cement-ai-message--user' : 'cement-ai-message--assistant'}`}
                            style={{
                                padding: '10px 12px',
                                borderRadius: '18px',
                                maxWidth: '100%',
                                width: item.role === 'user' ? (screens.md ? '80%' : '92%') : '100%',
                            }}
                        >
                            {item.role === 'ai' && item.mode ? (
                                <Tag color={item.mode === 'deepseek' ? 'blue' : 'gold'} className="cement-soft-tag">
                                    {item.mode === 'deepseek' ? 'DeepSeek' : 'POC引擎'}
                                </Tag>
                            ) : null}
                            {!item.result ? (
                                <Text>{item.content}</Text>
                            ) : (
                                <div>
                                    <Title level={5} style={{ margin: 0 }}>
                                        结论摘要
                                    </Title>
                                    <div style={{ marginTop: 6 }}>
                                        <Text>{item.result.conclusion_summary}</Text>
                                    </div>
                                    {!compact ? renderContextBlock(item.context) : null}
                                    {item.context?.raw_context ? (
                                        <Alert style={{ marginTop: 10 }} type="warning" showIcon message="原始上下文" description={item.context.raw_context} />
                                    ) : null}
                                    {item.result.price_position_judgment?.length ? renderSection('价格位置判断', item.result.price_position_judgment) : null}
                                    {renderSection('可能原因', item.result.possible_reasons)}
                                    {renderSection('关键证据', sanitizeEvidenceItems(item.result.key_evidence))}
                                    {renderSection('建议动作', item.result.recommended_actions)}
                                    {item.result.risk_alerts?.length ? renderSection('风险提示', item.result.risk_alerts) : null}
                                    {item.result.next_topic_recommendation?.length ? renderSection('建议进入的下一专题', item.result.next_topic_recommendation) : null}
                                </div>
                            )}
                        </div>
                    </List.Item>
                )}
            />
            {followUpQuestions.length > 0 ? (
                <>
                    <Divider style={{ margin: '10px 0' }} />
                    <Space wrap>
                        {followUpQuestions.slice(0, compact ? 3 : followUpQuestions.length).map((question) => (
                            <Button key={question} size="small" className="cement-quick-action" onClick={() => handleSend(question)}>
                                {question}
                            </Button>
                        ))}
                    </Space>
                </>
            ) : null}
            {hasConversation ? (
                <Collapse
                    size="small"
                    ghost
                    style={{ marginBottom: 8 }}
                    items={[
                        {
                            key: 'more-prompts',
                            label: <Text type="secondary">换一个角度继续问</Text>,
                            children: (
                                <Space wrap>
                                    {visibleQuickQuestions.map((question) => (
                                        <Button key={question} className="cement-quick-action" onClick={() => handleSend(question)}>
                                            {question}
                                        </Button>
                                    ))}
                                </Space>
                            ),
                        },
                    ]}
                />
            ) : null}
            <Divider style={{ margin: '10px 0 12px' }} />
            <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', position: 'sticky', bottom: 0, background: embedded ? 'rgba(247,249,251,0.96)' : 'transparent', paddingTop: 8 }}>
                <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onPressEnter={() => handleSend()}
                    placeholder="直接输入问题，例如：为什么泉州达成偏低"
                />
                <Button type="primary" onClick={() => handleSend()} loading={loading}>发送</Button>
            </div>
        </Card>
    );
};

export default AIAssistant;
