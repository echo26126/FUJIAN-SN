import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card, Col, Empty, Row, Space, Tag, Typography } from 'antd';
import { BuildOutlined, DashboardOutlined, FundOutlined, InboxOutlined } from '@ant-design/icons';
import { useNavigate, useOutletContext } from 'react-router-dom';
import AnalysisAssistantEntry from '../../components/AnalysisAssistantEntry';
import FujianMap, { type DrillContext } from '../../components/FujianMap';
import type { LayoutOutletContext } from '../../layouts/layoutContext';
import { fetchOverviewContract, toNumber, toWanTon, type OverviewContractResponse } from '../../lib/dashboard';

const { Paragraph, Title, Text } = Typography;

const Overview: React.FC = () => {
    const { globalGrain, globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [overviewData, setOverviewData] = useState<OverviewContractResponse | null>(null);
    const [drillContext, setDrillContext] = useState<DrillContext>({
        level: 'L1',
        summary: '当前位于全省经营总览，支持从地图穿透到地市、组织与明细。',
        metrics: [],
        detailCount: 0,
        scene: 'sales',
        tab: 'overview',
        grain: globalGrain,
        globalYear,
        globalMonth,
        topMenu: 'AI价策智联',
        subMenu: '总览',
    });
    const currentCycleLabel = globalGrain === 'year' ? `${globalYear}年${globalMonth}月累计` : `${globalYear}年${globalMonth}月累计`;

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const monthValue = String(globalMonth).padStart(2, '0');
                const yearRangeStart = `${globalYear}-01-01`;
                const yearRangeEnd = `${globalYear}-${monthValue}-31`;
                const overviewResponse = await fetchOverviewContract(
                    globalGrain,
                    globalYear,
                    globalGrain === 'month' ? globalMonth : undefined,
                    globalGrain === 'year' ? yearRangeStart : undefined,
                    globalGrain === 'year' ? yearRangeEnd : undefined,
                );
                setOverviewData(overviewResponse);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [globalGrain, globalMonth, globalYear]);

    useEffect(() => {
        setDrillContext((prev) => ({
            ...prev,
            grain: globalGrain,
            globalYear,
            globalMonth,
            timeRangeLabel: currentCycleLabel,
        }));
    }, [currentCycleLabel, globalGrain, globalMonth, globalYear]);

    const kpis = useMemo(() => {
        const salesSummary = overviewData?.sales_summary || {};
        const warningSummary = overviewData?.warning_summary || {};
        const inventorySummary = overviewData?.inventory_summary || {};
        const productionSummary = overviewData?.production_summary || {};
        const contractKpis = overviewData?.kpis || {};
        const inventoryRisk = toNumber(contractKpis.inventory_risk?.value ?? inventorySummary.stock_ratio ?? 0) * 100;
        const inventoryValue = toWanTon(contractKpis.inventory_total?.value ?? inventorySummary.total_inventory ?? inventorySummary.inventory_total ?? 0);
        const productionOutput = toWanTon(contractKpis.production_output?.value ?? productionSummary.production_output ?? 0);
        const completionRate = toNumber(contractKpis.production_plan_completion_rate?.value ?? productionSummary.production_plan_completion_rate ?? productionSummary.plan_completion_rate ?? 0) * 100;
        const salesPlanCompletion = toNumber(salesSummary.plan_completion_rate ?? salesSummary.plan_completion ?? 0) * 100;
        const balanceScore = Number(Math.max(0, Math.min(100,
            100 - (inventoryRisk * 0.45) - (warningSummary.high_risk_org_count || 0) * 12 + completionRate * 0.08,
        )).toFixed(1));

        return {
            salesVolume: toWanTon(contractKpis.sales_volume?.value ?? salesSummary.sales_volume ?? 0),
            avgPrice: toNumber(contractKpis.sales_avg_price?.value ?? salesSummary.avg_price ?? 0),
            inventoryRisk,
            inventoryValue,
            warningCount: warningSummary.high_risk_org_count || 0,
            productionOutput,
            completionRate,
            salesPlanCompletion,
            balanceScore,
            inventoryStatus: String(inventorySummary.warning_status || '正常'),
            productionPlan: toWanTon(contractKpis.production_output?.value ?? productionSummary.production_plan ?? 0),
        };
    }, [overviewData]);

    const mapScene = drillContext.scene === 'production' ? 'production' : 'sales';
    const formatSceneValue = (value: number) => `${toWanTon(value).toFixed(2)} 万吨`;
    const sceneMetricSubLabel = mapScene === 'production' ? '基地生产' : '区域经营';

    const regionResultRows = useMemo(() => {
        if (mapScene !== 'sales') return [];
        return (overviewData?.map_rows || [])
            .map((row) => ({
                name: String(row.city_name_std || '').replace('市', ''),
                value: toNumber(row.sales_volume),
                avgPrice: toNumber(row.avg_price),
                records: 0,
            }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5);
    }, [mapScene, overviewData?.map_rows]);

    const orgResultRows = useMemo(() => {
        if (mapScene !== 'production') return [];
        return (overviewData?.production_rank_rows || [])
            .map((row) => ({
                name: String(row.org_name || '未知基地'),
                value: toNumber(row.production_output),
                warningStatus: toNumber(row.production_plan_completion_rate) < 0.4 ? '异常' : toNumber(row.production_plan_completion_rate) < 0.75 ? '关注' : '正常',
                records: toNumber(row.record_count),
            }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5);
    }, [mapScene, overviewData?.production_rank_rows]);

    const warningResultRows = useMemo(() => {
        return (overviewData?.warning_base_rows || [])
            .map((row) => ({
                name: String(row.org_name || row.region_name || '未知基地'),
                region: String(row.region_name || ''),
                value: toNumber(row.total_inventory),
                warningStatus: String(row.warning_status || '关注'),
                stockRatio: toNumber(row.stock_ratio),
            }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5);
    }, [overviewData?.warning_base_rows]);

    const hasOverviewData = useMemo(() => {
        if (!overviewData) return false;
        if (overviewData.period) return true;
        const coreValues = [
            overviewData.kpis?.sales_volume?.value,
            overviewData.kpis?.sales_avg_price?.value,
            overviewData.kpis?.inventory_total?.value,
            overviewData.kpis?.inventory_risk?.value,
            overviewData.kpis?.production_output?.value,
            overviewData.kpis?.production_plan_completion_rate?.value,
            overviewData.sales_summary?.sales_volume,
            overviewData.production_summary?.production_output,
            overviewData.inventory_summary?.total_inventory,
        ];
        return coreValues.some((value) => Number(value) > 0)
            || (overviewData.map_rows?.length || 0) > 0
            || (overviewData.production_rank_rows?.length || 0) > 0
            || (overviewData.warning_base_rows?.length || 0) > 0;
    }, [overviewData]);

    const priorityInsight = useMemo(() => {
        if (!hasOverviewData) {
            return {
                title: '当前周期样本偏少',
                detail: '建议切换到有数据月份后再查看本期异常与机会。',
                action: '切换到有数据月份',
                link: '/dashboard/overview',
            };
        }
        const warningCount = kpis.warningCount;
        if (warningCount > 0) {
            return {
                title: `本期重点：${warningCount} 个基地触发预警`,
                detail: '优先处理预警基地，必要时联动库存与生产专题确认库容与产能约束。',
                action: '进入库存分析',
                link: '/dashboard/inventory',
            };
        }
        return {
            title: '本期暂无高风险预警',
            detail: '优先关注销售均价与区域结构变化，判断是否存在提价机会。',
            action: '进入价策分析',
            link: '/pricing-analysis',
        };
    }, [hasOverviewData, kpis.warningCount]);
    const topCards = [
        {
            title: '产量',
            icon: <BuildOutlined />,
            accent: '#2e9b57',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.productionOutput.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '同比',
            auxValue: loading || !hasOverviewData ? '暂无同比' : '暂无同比',
            rightLabel: '达成率',
            rightValue: loading || !hasOverviewData ? '--' : `${kpis.completionRate.toFixed(1)}%`,
            progress: loading || !hasOverviewData ? 0 : Math.max(0, Math.min(100, kpis.completionRate)),
        },
        {
            title: '销售',
            icon: <FundOutlined />,
            accent: '#f29f05',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.salesVolume.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '同比',
            auxValue: loading || !hasOverviewData ? '暂无同比' : '暂无同比',
            rightLabel: '达成率',
            rightValue: loading || !hasOverviewData ? '--' : `${kpis.salesPlanCompletion.toFixed(1)}%`,
            progress: loading || !hasOverviewData ? 0 : Math.max(0, Math.min(100, kpis.salesPlanCompletion)),
        },
        {
            title: '库存',
            icon: <InboxOutlined />,
            accent: '#2b6cb0',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.inventoryValue.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '环比',
            auxValue: loading || !hasOverviewData ? '暂无环比' : '暂无环比',
            rightLabel: '预警',
            rightValue: loading || !hasOverviewData ? '--' : `${kpis.warningCount} 个`,
            progress: loading || !hasOverviewData ? 0 : Math.max(0, Math.min(100, kpis.inventoryRisk)),
        },
        {
            title: '经营平衡',
            icon: <DashboardOutlined />,
            accent: '#16a3b7',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.balanceScore.toFixed(1)}`,
            mainSuffix: '分',
            auxLabel: '状态',
            auxValue: loading || !hasOverviewData ? '暂无数据' : kpis.inventoryStatus,
            rightLabel: '评分',
            rightValue: loading || !hasOverviewData ? '--' : `${kpis.balanceScore.toFixed(1)}分`,
            progress: loading || !hasOverviewData ? 0 : kpis.balanceScore,
        },
    ];

    return (
        <Space direction="vertical" size={18} style={{ width: '100%' }}>
            <div className="cement-page-hero" style={{ position: 'relative', paddingRight: 96 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div>
                        <Space direction="vertical" size={8}>
                            <Title level={2} style={{ margin: 0, color: '#10233d' }}>福建全省经营总览</Title>
                        </Space>
                    </div>
                </div>
                <div style={{ position: 'absolute', top: 18, right: 18 }}>
                    <AnalysisAssistantEntry drillContext={drillContext} tooltipTitle="打开总览分析助手" drawerTitle="总览 AI 分析助手" actionMode="drawer" />
                </div>
            </div>

            <Card className="cement-glass-card">
                <div className="cement-conclusion-card">
                    <Text className="cement-section-title">本期优先级</Text>
                    <strong>{priorityInsight.title}</strong>
                    <Text type="secondary">{priorityInsight.detail}</Text>
                    <Text strong style={{ color: '#1677ff' }}>{priorityInsight.action}</Text>
                </div>
            </Card>

            <Row gutter={16}>
                {topCards.map((item) => (
                    <Col xs={24} sm={12} xl={6} key={item.title}>
                        <Card
                            className="cement-glass-card cement-kpi-card"
                            style={{
                                background: '#fff',
                                boxShadow: '0 12px 28px rgba(24,39,75,0.08)',
                                border: '1px solid rgba(21,43,79,0.06)',
                                borderRadius: 20,
                            }}
                        >
                            <Space align="start" size={14} style={{ width: '100%' }}>
                                <div
                                    style={{
                                        width: 44,
                                        height: 44,
                                        borderRadius: 14,
                                        display: 'grid',
                                        placeItems: 'center',
                                        color: item.accent,
                                        background: `${item.accent}14`,
                                        flex: '0 0 auto',
                                        fontSize: 20,
                                    }}
                                >
                                    {item.icon}
                                </div>
                                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                                    <Text type="secondary">{item.title}</Text>
                                    <Space align="baseline" size={6} wrap>
                                        <Title level={3} style={{ margin: 0, color: '#10233d' }}>
                                            {item.mainValue}
                                        </Title>
                                        <Text type="secondary">{item.mainSuffix}</Text>
                                    </Space>
                                    <Space direction="vertical" size={2} style={{ width: '100%' }}>
                                        <Space size={6} wrap>
                                            <Text type="secondary">{item.auxLabel}</Text>
                                            <Text strong>{item.auxValue}</Text>
                                        </Space>
                                    </Space>
                                </Space>
                            </Space>
                            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                                    <Text type="secondary" style={{ fontSize: 12 }}>{item.rightLabel}</Text>
                                    <Text strong style={{ color: item.accent }}>{item.rightValue}</Text>
                                </div>
                                <div style={{ height: 6, borderRadius: 999, background: 'rgba(15,23,42,0.06)', overflow: 'hidden' }}>
                                    <div style={{ width: `${item.progress}%`, height: '100%', borderRadius: 999, background: item.accent }} />
                                </div>
                            </div>
                        </Card>
                    </Col>
                ))}
            </Row>

            <FujianMap
                refreshKey={0}
                grain={globalGrain}
                tab="overview"
                compactOverview
                onContextChange={(nextContext) => {
                    setDrillContext({
                        ...nextContext,
                        tab: 'overview',
                        grain: globalGrain,
                        globalYear,
                        globalMonth,
                        timeRangeLabel: currentCycleLabel,
                        topMenu: 'AI价策智联',
                        subMenu: '总览',
                    });
                }}
                globalYear={globalYear}
                globalMonth={globalMonth}
            />

            <Card className="cement-glass-card" title="快速发现异常">
                <Row gutter={12}>
                    <Col xs={24} md={8}>
                        <Card size="small" className="cement-muted-card" title="区域排行">
                            {regionResultRows.length > 0 ? (
                                <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                    {regionResultRows.map((item, index) => (
                                        <div key={item.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                                            <Space direction="vertical" size={0}>
                                                <Text strong>{index + 1}. {item.name.replace('市', '')}</Text>
                                                <Text type="secondary">{sceneMetricSubLabel}结果</Text>
                                            </Space>
                                            <Space direction="vertical" size={0} style={{ textAlign: 'right' }}>
                                                <Text strong>{formatSceneValue(item.value)}</Text>
                                                <Text type="secondary">均价 {item.avgPrice.toFixed(2)} 元/吨</Text>
                                            </Space>
                                        </div>
                                    ))}
                                </Space>
                            ) : (
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="结果空态：当前视角暂无区域结果" />
                            )}
                        </Card>
                    </Col>
                    <Col xs={24} md={8}>
                        <Card size="small" className="cement-muted-card" title="生产基地排行">
                            {orgResultRows.length > 0 ? (
                                <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                    {orgResultRows.map((item, index) => (
                                        <div key={item.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                                            <Space direction="vertical" size={0}>
                                                <Text strong>{index + 1}. {item.name}</Text>
                                                <Text type="secondary">{sceneMetricSubLabel}结果</Text>
                                            </Space>
                                            <Space direction="vertical" size={0} style={{ textAlign: 'right' }}>
                                                <Text strong>{formatSceneValue(item.value)}</Text>
                                                <Text type="secondary">{item.records > 0 ? `${item.records} 条记录` : '可继续下钻'}</Text>
                                            </Space>
                                        </div>
                                    ))}
                                </Space>
                            ) : (
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="结果空态：当前视角暂无基地结果" />
                            )}
                        </Card>
                    </Col>
                    <Col xs={24} md={8}>
                        <Card size="small" className="cement-muted-card" title="预警基地">
                            {warningResultRows.length > 0 ? (
                                <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                    {warningResultRows.map((item, index) => (
                                        <div key={item.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                                            <Space direction="vertical" size={0}>
                                                <Text strong>{index + 1}. {item.name}</Text>
                                                <Text type="secondary">{item.region ? item.region.replace('市', '') : '库存结果'}</Text>
                                            </Space>
                                            <Space direction="vertical" size={0} style={{ textAlign: 'right' }}>
                                                <Tag color={item.warningStatus === '红色预警' ? 'red' : 'orange'} className="cement-soft-tag">
                                                    {item.warningStatus === '红色预警' ? '异常' : '关注'}
                                                </Tag>
                                                <Text type="secondary">库存 {formatSceneValue(item.value)}</Text>
                                            </Space>
                                        </div>
                                    ))}
                                </Space>
                            ) : (
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="结果空态：当前视角暂无预警基地" />
                            )}
                        </Card>
                    </Col>
                </Row>
            </Card>

            <Card className="cement-glass-card" title="AI 收口">
                <Row gutter={12}>
                    <Col xs={24} md={12}>
                        <Card size="small" className="cement-muted-card" title="发现的问题">
                            <Paragraph style={{ marginBottom: 0 }}>
                                {(overviewData?.warning_summary?.high_risk_org_count || 0) > 0
                                    ? `当前有 ${overviewData?.warning_summary?.high_risk_org_count || 0} 个基地需要优先关注。`
                                    : '当前总览未发现明显高风险基地。'}
                    </Paragraph>
                        </Card>
                    </Col>
                    <Col xs={24} md={12}>
                        <Card size="small" className="cement-muted-card" title="建议下一步">
                            <Paragraph style={{ marginBottom: 0 }}>
                                先看地图和结果区，再进专题页。
                            </Paragraph>
                        </Card>
                    </Col>
                </Row>
            </Card>
        </Space>
    );
};

export default Overview;
