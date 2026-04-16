import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Drawer, Row, Space, Table, Tabs, Tag, Typography } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import ReactECharts from 'echarts-for-react';
import AIAssistant from './AIAssistant';
import InsightCards from './InsightCards';
import type { DrillContext } from './FujianMap';
import { cachedGet } from '../lib/dashboard';
import AnalysisAssistantEntry from './AnalysisAssistantEntry';

const { Paragraph, Text, Title } = Typography;

type AnalysisTopic = 'sales' | 'inventory' | 'production' | 'pricing';

type BusinessAnalysisPanelProps = {
    timeRangeLabel: string;
    globalYear: number;
    globalMonth?: number;
    initialTopic?: Exclude<AnalysisTopic, 'pricing'>;
    pricingMode?: boolean;
};

type TopicMeta = {
    label: string;
    badge: string;
    title: string;
    summary: string;
    narrative: string;
    problemConclusion: string;
    judgmentConclusion: string;
    actionConclusion: string;
    metrics: string[];
    tab: Exclude<AnalysisTopic, 'pricing'>;
    aiQuestion: string;
    level: DrillContext['level'];
    city: string;
    org?: string;
    product?: string;
    detailCount: number;
    aiEntry: string;
};

const topicOrder: Exclude<AnalysisTopic, 'pricing'>[] = ['sales', 'inventory', 'production'];

const topicMeta: Record<AnalysisTopic, TopicMeta> = {
    sales: {
        label: '销售（含价格）',
        badge: '大盘结果',
        title: '经营分析看“结果与大盘”：销售异常归因',
        summary: '负责大盘财务指标、经营质量、全域结构健康度的闭环。',
        narrative: '经营分析聚焦整体营收、利润、成本等全局性结果，把销量或结构问题落到具体区域和产品。',
        problemConclusion: '销量异动与结构变化并存，当前需要先锁定异常区域和主力规格。',
        judgmentConclusion: '销售专题应先完成“区域结构 + 产品结构 + 流向穿透”判断，再解释价格与达成率偏差。',
        actionConclusion: '先看区域-产品热力矩阵，再沿“区域 → 型号规格 → 客户类型”下钻并输出动作建议。',
        metrics: ['销量环比', '含税净价', '运费单耗', '熟料成本', '计划达成率'],
        tab: 'sales',
        aiQuestion: '分析福州上周利润下滑原因',
        level: 'L2',
        city: '福州市',
        org: '福州炼石',
        product: 'P.O 42.5',
        detailCount: 12,
        aiEntry: '经营分析（销售专题） AI 入口',
    },
    inventory: {
        label: '库存',
        badge: '大盘结果',
        title: '经营分析看“结果与大盘”：库存风险归因',
        summary: '负责讲清库位压力对大盘的影响及去化优先级。',
        narrative: '库存专题要把“有没有风险”变成“先处理谁、怎么处理”的全局协同行动。',
        problemConclusion: '高库存基地与库存结构压力并存，去化优先级需要重新排序。',
        judgmentConclusion: '库存专题应先看真实库存值，再用规则风险值做提示，避免把规则线当正式红线。',
        actionConclusion: '先处理高位基地和发运节奏，再结合趋势复核变化并输出跨页协同动作。',
        metrics: ['库存压力指数', '预警阈值', '近7日发运完成率', '熟料库存天数', '库存压力等级'],
        tab: 'inventory',
        aiQuestion: '当前哪些基地存在库容预警，优先处理谁',
        level: 'L2',
        city: '三明市',
        org: '福建永安建福',
        product: '熟料',
        detailCount: 8,
        aiEntry: '经营分析（库存专题） AI 入口',
    },
    production: {
        label: '生产',
        badge: '大盘结果',
        title: '经营分析看“结果与大盘”：生产效率归因',
        summary: '围绕产量偏差、运转率和停机影响讲清生产侧的核心约束。',
        narrative: '解释为什么产量和计划出现偏差，以及这对整体经营交付的影响。',
        problemConclusion: '订单、计划、实际之间存在偏差，部分基地设备运行状态偏弱。',
        judgmentConclusion: '生产专题以“订单-计划-实际差值 + 设备状态”为主，停机字段缺失时不做定量因果。',
        actionConclusion: '先对偏差与低运转率基地排查和排产优化，停机影响待补字段后再升级判断。',
        metrics: ['产量完成率', '运转率', '产能利用率', '计划偏差', '停机时长'],
        tab: 'production',
        aiQuestion: '当前哪个基地产量偏离计划最明显',
        level: 'L1',
        city: '福建全省',
        org: '福建永安建福',
        product: '熟料',
        detailCount: 10,
        aiEntry: '经营分析（生产专题） AI 入口',
    },
    pricing: {
        label: '价策分析',
        badge: '单点攻防',
        title: '价策分析看“单点攻防动作”',
        summary: '聚焦“价格”单点（我司价/市场价/竞对价），判断区域与产品价格倒挂。',
        narrative: '价策分析不是大盘概览，而是直击一线价格博弈，明确提价、降价或稳价的具体动作。',
        problemConclusion: '价格位置出现分化：部分区域与规格存在价差偏离，需要尽快明确本期主策略。',
        judgmentConclusion: '综合判断：当前以“分层稳价、局部试探”为主。风险提示：样本覆盖不足区域仅做方向判断，不直接形成全域定论。',
        actionConclusion: '建议动作：先动覆盖完整且具备空间的区域；对承压区域维持防守；对高库存规格执行去化节奏。',
        metrics: ['我司价格', '市场价格', '竞对价格', '对市场价差', '对竞对价差'],
        tab: 'sales',
        aiQuestion: '我司当前价格相对市场价和竞对价处于什么位置',
        level: 'L2',
        city: '泉州市',
        org: '泉州建福',
        product: 'P.O 42.5',
        detailCount: 6,
        aiEntry: '价策分析专题 AI 入口',
    },
};

const pricingRegionRows = [
    { region: '泉州', internal: 205, market: 210, competitor: 208, strategy: '提价空间' },
    { region: '福州', internal: 212, market: 213, competitor: 211, strategy: '稳价保量' },
    { region: '漳州', internal: 198, market: 206, competitor: 204, strategy: '重点防守' },
];

const pricingProductRows = [
    { product: 'P.O 42.5', internal: 205, market: 210, competitor: 208, strategy: '区域提价' },
    { product: 'P.O 42.5R', internal: 214, market: 216, competitor: 215, strategy: '稳价观察' },
    { product: '熟料', internal: 176, market: 181, competitor: 179, strategy: '促销去化' },
];

type PricingRegionRow = {
    region_name?: string;
    internal_price?: number;
    market_price?: number;
    competitor_price?: number;
    sales_volume?: number;
    strategy_tag?: string;
};

type PricingProductRow = {
    product_name?: string;
    internal_price?: number;
    market_price?: number;
    competitor_price?: number;
    sales_volume?: number;
    strategy_tag?: string;
};

type PricingDashboardContractResponse = {
    period?: string;
    overview?: {
        internal_avg_price?: number;
        market_avg_price?: number;
        competitor_avg_price?: number;
    };
    region_rows?: PricingRegionRow[];
    product_rows?: PricingProductRow[];
};

const structureByTopic: Record<Exclude<AnalysisTopic, 'pricing'>, { title: string; desc: string; tag: string }[]> = {
    sales: [
        { title: '问题对象', desc: '销量、均价、区域差异、产品结构', tag: '发现异常' },
        { title: '指标区域', desc: '销量、价格、计划达成率、订单量', tag: '解释原因' },
        { title: 'AI 触发', desc: '专题页右侧 AI 助手直接追因', tag: '输出建议' },
    ],
    inventory: [
        { title: '问题对象', desc: '库容比、预警等级、去化动作', tag: '发现风险' },
        { title: '指标区域', desc: '安全线、库存结构、库存天数', tag: '判断优先级' },
        { title: 'AI 触发', desc: '库位卡或专题卡直接追问协同动作', tag: '协同去化' },
    ],
    production: [
        { title: '问题对象', desc: '产量偏差、运转率、计划完成率', tag: '发现偏差' },
        { title: '指标区域', desc: '产量、计划、设备效率、停机影响', tag: '解释约束' },
        { title: 'AI 触发', desc: '组织卡或专题卡直达产能解释', tag: '输出动作' },
    ],
};

const demoPath = [
    '上传业务数据',
    '总览发现问题',
    '进入专题页下钻',
    '调用 AI 办公室或价策建议',
];

const pricingPath = [
    '上传市场价与竞对价',
    '进入价策分析专题',
    '查看价格对标与策略分层',
    '调用 AI 价策建议',
];

const BusinessAnalysisPanel: React.FC<BusinessAnalysisPanelProps> = ({
    timeRangeLabel,
    globalYear,
    globalMonth,
    initialTopic = 'sales',
    pricingMode = false,
}) => {
    const [analysisTab, setAnalysisTab] = useState<Exclude<AnalysisTopic, 'pricing'>>(initialTopic);
    const [grain, setGrain] = useState<'month' | 'week' | 'day'>('month');
    const [presetQuestion, setPresetQuestion] = useState<string>();
    const [presetToken, setPresetToken] = useState(0);
    const [aiOpen, setAiOpen] = useState(false);
    const [pricingData, setPricingData] = useState<PricingDashboardContractResponse | null>(null);
    const [pricingInsufficient, setPricingInsufficient] = useState(false);

    useEffect(() => {
        setAnalysisTab(initialTopic);
    }, [initialTopic]);

    const selectedMeta = useMemo(() => {
        if (pricingMode) {
            return {
                label: '价策分析',
                badge: '独立专题',
                title: '价策分析要独立讲“价格位置”和“策略动作”',
                summary: '围绕我司价、市场价、竞对价三线对标，完成价差判断、策略分层和 AI 建议闭环。',
                narrative: '价策分析单独表达“位置、空间、动作、建议”四件事。',
                problemConclusion: '价格位置出现分化：部分区域与规格存在价差偏离，需要尽快明确本期主策略。',
                judgmentConclusion: '综合判断：当前以“分层稳价、局部试探”为主。风险提示：样本覆盖不足区域仅做方向判断，不直接形成全域定论。',
                actionConclusion: '建议动作：先动覆盖完整且具备空间的区域；对承压区域维持防守；对高库存规格执行去化节奏。',
                metrics: ['我司价格', '市场价格', '竞对价格', '对市场价差', '对竞对价差'],
                tab: 'sales' as const,
                aiQuestion: '我司当前价格相对市场价和竞对价处于什么位置',
                level: 'L2' as const,
                city: '泉州市',
                org: '泉州建福',
                product: 'P.O 42.5',
                detailCount: 6,
                aiEntry: '价策分析专题 AI 入口',
            };
        }
        return topicMeta[analysisTab];
    }, [analysisTab, pricingMode]);

    useEffect(() => {
        if (!pricingMode) return;
        cachedGet<PricingDashboardContractResponse>('/api/data/pricing-dashboard-contract', {
            global_year: globalYear,
            global_month: globalMonth,
        }).then((res) => {
            setPricingData(res);
            setPricingInsufficient(!res?.region_rows?.length && !res?.product_rows?.length);
        }).catch(() => setPricingData(null));
    }, [globalMonth, globalYear, pricingMode]);

    const pricingCompareOption = useMemo(() => ({
        tooltip: { trigger: 'axis' },
        legend: { top: 10 },
        grid: { left: 48, right: 20, top: 44, bottom: 24 },
        xAxis: { type: 'category', data: ['我司均价', '市场均价', '竞对均价'] },
        yAxis: { type: 'value', name: '元/吨' },
        series: [
            {
                type: 'bar',
                data: [
                    pricingData?.overview?.internal_avg_price ?? 205,
                    pricingData?.overview?.market_avg_price ?? 210,
                    pricingData?.overview?.competitor_avg_price ?? 208,
                ],
                itemStyle: { color: '#2b6cb0', borderRadius: [10, 10, 0, 0] },
            },
        ],
    }), [pricingData?.overview?.competitor_avg_price, pricingData?.overview?.internal_avg_price, pricingData?.overview?.market_avg_price]);

    const pricingStrategyOption = useMemo(() => ({
        tooltip: { trigger: 'item' },
        color: ['#2b6cb0', '#2e9b57', '#f29f05', '#d64545'],
        series: [
            {
                type: 'pie',
                radius: ['40%', '70%'],
                itemStyle: { borderRadius: 8, borderColor: '#fff', borderWidth: 2 },
                label: { color: '#17344d' },
                data: ['提价空间', '稳价保量', '促销去化', '重点防守'].map((name) => ({
                    name,
                    value: (pricingData?.region_rows || []).filter((row) => row.strategy_tag === name).length || 1,
                })),
            },
        ],
    }), [pricingData?.region_rows]);

    const pricingRegionDataSource = useMemo(() => {
        if (pricingData?.region_rows?.length) {
            return pricingData.region_rows.map((row) => ({
                region: row.region_name || '未识别区域',
                internal: row.internal_price ?? 0,
                market: row.market_price ?? 0,
                competitor: row.competitor_price ?? 0,
                strategy: row.strategy_tag || '稳价保量',
            }));
        }
        return pricingRegionRows;
    }, [pricingData?.region_rows]);

    const pricingProductDataSource = useMemo(() => {
        if (pricingData?.product_rows?.length) {
            return pricingData.product_rows.map((row) => ({
                product: row.product_name || '未识别产品',
                internal: row.internal_price ?? 0,
                market: row.market_price ?? 0,
                competitor: row.competitor_price ?? 0,
                strategy: row.strategy_tag || '稳价保量',
            }));
        }
        return pricingProductRows;
    }, [pricingData?.product_rows]);

    const drillContext = useMemo<DrillContext>(() => ({
        scene: 'analysis',
        topMenu: '经营分析',
        subMenu: pricingMode ? '价策分析' : selectedMeta.label,
        level: selectedMeta.level,
        summary: selectedMeta.summary,
        metrics: selectedMeta.metrics,
        detailCount: selectedMeta.detailCount,
        tab: selectedMeta.tab,
        grain: pricingMode ? 'week' : grain,
        timeRangeLabel,
        globalYear,
        globalMonth,
        city: selectedMeta.city,
        org: selectedMeta.org,
        product: selectedMeta.product,
        agentRoles: pricingMode ? ['销售助手', '市场助手', '财务助手'] : undefined,
    }), [analysisTab, grain, globalMonth, globalYear, pricingMode, selectedMeta, timeRangeLabel]);

    const handleRunScenario = (question: string) => {
        setPresetQuestion(question);
        setPresetToken((value) => value + 1);
        setAiOpen(true);
    };

    const insights = useMemo(() => {
        const pricingBoundary = pricingInsufficient
            ? '市场价/竞对价样本不足，当前仅输出样本内策略判断。'
            : '当前策略动作基于已上传竞对/市场样本，需按覆盖范围执行。';
        return [
            {
                title: '发现的问题',
                description: selectedMeta.problemConclusion,
                tone: 'warning' as const,
            },
            {
                title: 'AI 判断',
                description: pricingMode ? `${selectedMeta.judgmentConclusion} ${pricingBoundary}` : selectedMeta.judgmentConclusion,
                tone: 'info' as const,
            },
            {
                title: '建议动作',
                description: selectedMeta.actionConclusion,
                tone: 'success' as const,
            },
        ];
    }, [pricingInsufficient, pricingMode, selectedMeta]);

    return (
        <Space direction="vertical" size={18} style={{ width: '100%' }}>
            <div className="cement-page-hero">
                <div className="cement-page-title-bar">
                    <Space align="center" size={10}>
                        <Title level={2} className="cement-page-title">{pricingMode ? '价策分析专题' : '经营分析专题'}</Title>
                        <Tag className="cement-home-period">{timeRangeLabel}</Tag>
                    </Space>
                </div>
            </div>

            {!pricingMode && (
                <Tabs
                    activeKey={analysisTab}
                    onChange={(value) => setAnalysisTab(value as Exclude<AnalysisTopic, 'pricing'>)}
                    items={topicOrder.map((topic) => ({
                        key: topic,
                        label: topicMeta[topic].label,
                    }))}
                />
            )}

            <InsightCards
                items={insights}
                extra={(
                    <AnalysisAssistantEntry
                        drillContext={drillContext}
                        drawerTitle={`${pricingMode ? '价策分析专题' : '经营分析专题'}助手`}
                        tooltipTitle={pricingMode ? '价策助手' : '分析助手'}
                    />
                )}
            />

            <Row gutter={[24, 24]}>
                <Col xs={24} xl={15}>
                    <Space direction="vertical" size={16} style={{ width: '100%' }}>
                        <Card className="cement-glass-card" title="主图 / 证据区">
                            {pricingMode ? (
                                <Row gutter={16}>
                                    <Col xs={24} md={14}>
                                        {pricingInsufficient ? (
                                            <Alert style={{ marginBottom: 16 }} type="warning" showIcon message="当前价策专题的正式数据样本不足，系统已降级使用演示数据占位。" />
                                        ) : null}
                                        <Card size="small" className="cement-muted-card" title="三价对比">
                                            <ReactECharts option={pricingCompareOption} style={{ height: 280 }} />
                                        </Card>
                                    </Col>
                                    <Col xs={24} md={10}>
                                        <Card size="small" className="cement-muted-card" title="策略分层">
                                            <ReactECharts option={pricingStrategyOption} style={{ height: 280 }} />
                                        </Card>
                                    </Col>
                                </Row>
                            ) : (
                                <Row gutter={[12, 12]}>
                                    {structureByTopic[analysisTab].map((item) => (
                                        <Col xs={24} md={8} key={item.title}>
                                            <Card size="small" className="cement-muted-card">
                                                <Text strong>{item.title}</Text>
                                                <Paragraph style={{ marginBottom: 0, color: '#5f728c' }}>{item.desc}</Paragraph>
                                            </Card>
                                        </Col>
                                    ))}
                                </Row>
                            )}
                        </Card>

                        <Card className="cement-glass-card" title="明细区">
                            {pricingMode ? (
                                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                                    <Card size="small" className="cement-muted-card" title="区域策略分层">
                                        <Table
                                            size="small"
                                            pagination={false}
                                            rowKey="region"
                                            columns={[
                                                { title: '区域', dataIndex: 'region' },
                                                { title: '我司价', dataIndex: 'internal' },
                                                { title: '市场价', dataIndex: 'market' },
                                                { title: '竞对价', dataIndex: 'competitor' },
                                                { title: '策略', dataIndex: 'strategy' },
                                            ]}
                                            dataSource={pricingRegionDataSource}
                                        />
                                    </Card>
                                    <Card size="small" className="cement-muted-card" title="产品策略分层">
                                        <Table
                                            size="small"
                                            pagination={false}
                                            rowKey="product"
                                            columns={[
                                                { title: '产品', dataIndex: 'product' },
                                                { title: '我司价', dataIndex: 'internal' },
                                                { title: '市场价', dataIndex: 'market' },
                                                { title: '竞对价', dataIndex: 'competitor' },
                                                { title: '策略', dataIndex: 'strategy' },
                                            ]}
                                            dataSource={pricingProductDataSource}
                                        />
                                    </Card>
                                </Space>
                            ) : (
                                <Space direction="vertical" size={8}>
                                    <Text type="secondary">当前专题明细以区域/组织/产品为主，支持进一步下钻。</Text>
                                </Space>
                            )}
                        </Card>
                    </Space>
                </Col>
                <Col xs={24} xl={9}>
                    <Card className="cement-glass-card" title="演示路径与操作">
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            <Space direction="vertical" size={8}>
                                {demoPath.map((step, index) => (
                                    <Text key={step}>{index + 1}. {step}</Text>
                                ))}
                            </Space>
                            <Button
                                type="primary"
                                icon={<RobotOutlined />}
                                className="cement-quick-action"
                                onClick={() => handleRunScenario(selectedMeta.aiQuestion)}
                            >
                                {pricingMode ? '生成价策专题建议' : '生成经营专题建议'}
                            </Button>
                        </Space>
                    </Card>
                </Col>
            </Row>

            <Drawer
                title={`${pricingMode ? '价策分析专题' : '经营分析专题'} AI 助手`}
                placement="right"
                width={520}
                open={aiOpen}
                onClose={() => setAiOpen(false)}
                styles={{ body: { padding: 16, height: '100%', overflow: 'hidden' } }}
            >
                <AIAssistant drillContext={drillContext} presetRequest={presetQuestion ? { question: presetQuestion, token: presetToken } : null} embedded onClose={() => setAiOpen(false)} />
            </Drawer>
        </Space>
    );
};

export default BusinessAnalysisPanel;
