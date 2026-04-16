import React, { useEffect, useMemo, useState } from 'react';
import { Card, Col, Row, Space, Tag, Typography } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import InsightCards from './InsightCards';
import AnalysisAssistantEntry from './AnalysisAssistantEntry';
import type { DrillContext } from './FujianMap';
import { cachedGet } from '../lib/dashboard';

const { Text, Title } = Typography;

type PricingDecisionPanelProps = {
    timeRangeLabel: string;
    globalYear: number;
    globalMonth?: number;
};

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

// 预置默认数据作为兜底
const defaultRegionRows = [
    { region_name: '泉州市', internal_price: 205, market_price: 210, competitor_price: 208, strategy_tag: '提价空间' },
    { region_name: '福州市', internal_price: 212, market_price: 213, competitor_price: 211, strategy_tag: '稳价保量' },
    { region_name: '漳州市', internal_price: 198, market_price: 206, competitor_price: 204, strategy_tag: '重点防守' },
];

const defaultProductRows = [
    { product_name: 'P.O 42.5', internal_price: 205, market_price: 210, competitor_price: 208, strategy_tag: '区域提价' },
    { product_name: 'P.O 42.5R', internal_price: 214, market_price: 216, competitor_price: 215, strategy_tag: '稳价观察' },
    { product_name: '熟料', internal_price: 176, market_price: 181, competitor_price: 179, strategy_tag: '促销去化' },
];

const PricingDecisionPanel: React.FC<PricingDecisionPanelProps> = ({ timeRangeLabel, globalYear, globalMonth }) => {
    const [pricingData, setPricingData] = useState<PricingDashboardContractResponse | null>(null);

    useEffect(() => {
        cachedGet<PricingDashboardContractResponse>('/api/data/pricing-dashboard-contract', {
            global_year: globalYear,
            global_month: globalMonth,
        }).then((res) => {
            setPricingData(res);
        });
    }, [globalMonth, globalYear]);

    const activeRegions = pricingData?.region_rows?.length ? pricingData.region_rows : defaultRegionRows;
    const activeProducts = pricingData?.product_rows?.length ? pricingData.product_rows : defaultProductRows;

    // 提取第一屏主策略标签
    const mainStrategy = '稳价保量'; // 业务化：当前整体稳价
    let riskLevel = '中'; // 风险等级
    const topRegions = activeRegions.slice(0, 3).map(r => r.region_name);
    const topProducts = activeProducts.slice(0, 2).map(p => p.product_name);

    // AI 结构化结论
    const insights = useMemo(() => [
        {
            title: '综合判断',
            description: '当前全省价格体系呈现“部分区域具备提价空间，整体稳价保量”的分化态势，竞对均价在泉州等区域明显低于市场中枢，存在阶段性竞争压力。',
            tone: 'info' as const,
        },
        {
            title: '重点动作',
            description: '建议对泉州区域的 P.O 42.5 试探性上调 3-5 元，漳州区域保持现状并重点防守客户流失。',
            tone: 'success' as const,
        },
        {
            title: '风险提示',
            description: '提价动作可能导致部分对价格敏感的二批商出现短期流失，需提前匹配客户安抚政策。',
            tone: 'warning' as const,
        },
    ], []);

    const drillContext = useMemo<DrillContext>(() => ({
        scene: 'analysis',
        topMenu: '经营分析',
        subMenu: '价策分析',
        level: 'L2',
        summary: '围绕我司价、市场价、竞对价三线对标，给出当前策略判断、先动区域产品与风险边界。',
        metrics: [
            `当前策略 ${mainStrategy}`,
            `风险等级 ${riskLevel}`,
            `重点区域 ${topRegions.join('、') || '待识别'}`,
            `重点产品 ${topProducts.join('、') || '待识别'}`,
            '因素/动作/风险：以当前价策卡片口径为准',
        ],
        detailCount: 6,
        tab: 'sales',
        grain: 'week',
        timeRangeLabel,
        globalYear,
        globalMonth,
        city: '泉州市',
        org: '泉州建福',
        product: 'P.O 42.5',
        agentRoles: ['销售助手', '市场助手', '财务助手'],
    }), [globalMonth, globalYear, mainStrategy, riskLevel, timeRangeLabel, topProducts, topRegions]);

    return (
        <Space direction="vertical" size={18} style={{ width: '100%' }}>
            {/* 第一屏：主策略卡 */}
            <Card className="cement-glass-card" style={{ borderTop: '4px solid #2b6cb0' }}>
                <Row gutter={[24, 24]} align="middle">
                    <Col xs={24} md={6}>
                        <Space direction="vertical" size={2}>
                            <Text type="secondary">本期策略判断</Text>
                            <Title level={1} style={{ margin: 0, color: '#2b6cb0' }}>{mainStrategy}</Title>
                        </Space>
                    </Col>
                    <Col xs={24} md={14}>
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                            <Row gutter={[16, 16]}>
                                <Col span={12}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>重点销售区域</Text>
                                    <Space wrap>
                                        {topRegions.map(r => <Tag key={r} color="blue">{r}</Tag>)}
                                    </Space>
                                </Col>
                                <Col span={12}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>重点动作产品</Text>
                                    <Space wrap>
                                        {topProducts.map(p => <Tag key={p} color="cyan">{p}</Tag>)}
                                    </Space>
                                </Col>
                            </Row>
                        </Space>
                    </Col>
                    <Col xs={24} md={4}>
                        <Space direction="vertical" size={2} align="end" style={{ width: '100%' }}>
                            <Text type="secondary">执行风险等级</Text>
                            <Tag color={riskLevel === '高' ? 'error' : riskLevel === '中' ? 'warning' : 'success'} style={{ fontSize: 16, padding: '4px 12px' }}>
                                {riskLevel}风险
                            </Tag>
                        </Space>
                    </Col>
                </Row>
                <div style={{ marginTop: 24, padding: 16, background: '#f7fafc', borderRadius: 8 }}>
                    <Text strong style={{ fontSize: 16 }}>综合判断：</Text>
                    <Text style={{ fontSize: 16, marginLeft: 8 }}>
                        {insights[0].description}
                    </Text>
                </div>
            </Card>

            {/* 第二/三屏：核心因素 */}
            <Row gutter={[16, 16]}>
                {/* 外部因素 */}
                <Col xs={24} xl={12}>
                    <Card className="cement-glass-card" title="外部核心因素">
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>市场价格位置</Text>
                                    <Tag color="error">偏低</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">支撑提价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>我司均价低于市场中枢，具备向上修复空间。</Text>
                                </div>
                            </div>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>竞对价格动作</Text>
                                    <Tag color="warning">平稳</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">支撑稳价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>核心竞对近期未出现大幅降价抢量动作。</Text>
                                </div>
                            </div>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>区域需求热度</Text>
                                    <Tag color="success">偏强</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">支撑提价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>泉州等核心区域重点工程开工率回升，需求释放正常。</Text>
                                </div>
                            </div>
                        </Space>
                    </Card>
                </Col>

                {/* 内部因素 */}
                <Col xs={24} xl={12}>
                    <Card className="cement-glass-card" title="内部核心因素">
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>库存压力</Text>
                                    <Tag color="success">适中</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">支撑稳价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>全省绝大多数基地未触及库存红黄预警线。</Text>
                                </div>
                            </div>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>订单承接</Text>
                                    <Tag color="warning">平稳</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">支撑稳价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>当前订单承接量符合月度计划预期进度。</Text>
                                </div>
                            </div>
                            <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
                                <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                                    <Text strong>供给 / 生产约束</Text>
                                    <Tag color="success">偏强</Tag>
                                </Space>
                                <div style={{ marginTop: 8 }}>
                                    <Tag className="cement-soft-tag">压制提价</Tag>
                                    <Text type="secondary" style={{ marginLeft: 8 }}>熟料自给率充足，部分窑线存在停机检修情况但不构成紧缺。</Text>
                                </div>
                            </div>
                        </Space>
                    </Card>
                </Col>
            </Row>

            {/* 第四屏：扩展判断 */}
            <Card className="cement-glass-card" title="扩展判断">
                <Row gutter={[24, 24]}>
                    <Col xs={24} md={12}>
                        <Text strong style={{ display: 'block', marginBottom: 12 }}>外部环境</Text>
                        <Space direction="vertical" size={8} style={{ width: '100%' }}>
                            <Space><Tag>运费</Tag><Text type="secondary">本月物流成本平稳，无溢价干扰。</Text></Space>
                            <Space><Tag>政策</Tag><Text type="secondary">区域内错峰生产政策处于常态化执行期。</Text></Space>
                            <Space><Tag>天气</Tag><Text type="secondary">未来一周无大范围降雨，适宜施工。</Text></Space>
                        </Space>
                    </Col>
                    <Col xs={24} md={12}>
                        <Text strong style={{ display: 'block', marginBottom: 12 }}>内部渠道</Text>
                        <Space direction="vertical" size={8} style={{ width: '100%' }}>
                            <Space><Tag>渠道政策</Tag><Text type="secondary">本月暂无大规模渠道返利或搭赠促销安排。</Text></Space>
                        </Space>
                    </Col>
                </Row>
            </Card>

            {/* 第五屏：重点动作清单 */}
            <Card className="cement-glass-card" title="重点动作清单">
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    {activeRegions.slice(0, 3).map((row, index) => (
                        <div key={index} style={{ padding: 16, border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff' }}>
                            <Row gutter={[16, 16]} align="middle">
                                <Col xs={24} md={6}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>建议对象</Text>
                                    <Space>
                                        <Text strong>{row.region_name}</Text>
                                        <Text type="secondary">/ {activeProducts[index]?.product_name || '全品类'}</Text>
                                    </Space>
                                </Col>
                                <Col xs={24} md={4}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>当前判断</Text>
                                    <Tag color={row.strategy_tag?.includes('提价') ? 'blue' : row.strategy_tag?.includes('防守') ? 'error' : 'default'}>
                                        {row.strategy_tag}
                                    </Tag>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>建议动作</Text>
                                    <Text strong style={{ color: row.strategy_tag?.includes('提价') ? '#2b6cb0' : '#17344d' }}>
                                        {row.strategy_tag === '提价空间' ? '试探性上调 3-5 元/吨' : 
                                         row.strategy_tag === '重点防守' ? '稳价观察，防守核心客户订单' : '暂缓动作，维持现有价格体系'}
                                    </Text>
                                </Col>
                                <Col xs={24} md={6} style={{ textAlign: 'right' }}>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>优先级</Text>
                                    <Tag color={index === 0 ? 'error' : index === 1 ? 'warning' : 'default'}>
                                        {index === 0 ? '高' : index === 1 ? '中' : '低'}
                                    </Tag>
                                </Col>
                            </Row>
                            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed #e2e8f0' }}>
                                <Space align="start">
                                    <WarningOutlined style={{ color: '#f29f05', marginTop: 4 }} />
                                    <Text type="secondary">
                                        风险提示：{row.strategy_tag === '提价空间' ? '可能导致周边低价区竞对串货冲击。' : 
                                                 row.strategy_tag === '重点防守' ? '过度防守可能影响本月利润率目标。' : '需密切关注主要竞对的跟进动作。'}
                                    </Text>
                                </Space>
                            </div>
                        </div>
                    ))}
                </Space>
            </Card>

            {/* 第六屏：AI 决策助手 */}
            <InsightCards
                items={insights}
                extra={(
                    <AnalysisAssistantEntry
                        drillContext={drillContext}
                        drawerTitle="价策助手"
                        tooltipTitle="价策助手"
                        presetQuestion="我司当前价格相对市场价和竞对价处于什么位置"
                    />
                )}
            />
        </Space>
    );
};

export default PricingDecisionPanel;
