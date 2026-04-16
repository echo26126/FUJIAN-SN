import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Segmented, Skeleton, Space, Statistic, Table, Tag } from 'antd';
import ReactECharts from 'echarts-for-react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import AnalysisAssistantEntry from '../../components/AnalysisAssistantEntry';
import InsightCards from '../../components/InsightCards';
import type { DrillContext } from '../../components/FujianMap';
import type { LayoutOutletContext } from '../../layouts/layoutContext';
import { cachedGet, toNumber, toWanTon } from '../../lib/dashboard';

type InventoryBaseRow = {
    org_name?: string;
    region_name?: string;
    stock_ratio?: number | string;
    warning_status?: string;
    cement_inventory?: number | string;
    clinker_inventory?: number | string;
    total_inventory?: number | string;
};

type InventoryTrendRow = {
    period?: string;
    region_name?: string;
    org_name?: string;
    cement_inventory?: number | string;
    clinker_inventory?: number | string;
    safe_line?: number | string;
};

type InventoryDashboardContractResponse = {
    period?: string;
    l1?: {
        cement_inventory?: number | string;
        clinker_inventory?: number | string;
        total_inventory?: number | string;
        stock_ratio?: number | string;
        warning_status?: string;
    };
    base_rows?: InventoryBaseRow[];
    day_trend_rows?: InventoryTrendRow[];
    month_trend_rows?: InventoryTrendRow[];
    warning_base_count?: number;
};

const Inventory: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const [searchParams] = useSearchParams();
    const [loading, setLoading] = useState(true);
    const [contractData, setContractData] = useState<InventoryDashboardContractResponse | null>(null);
    const [activeBase, setActiveBase] = useState<string>('all');
    const [trendMode, setTrendMode] = useState<'day' | 'month'>('day');
    const focusBaseParam = searchParams.get('base') || searchParams.get('org') || '';
    const focusSource = searchParams.get('source') || '';

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const contract = await cachedGet<InventoryDashboardContractResponse>('/api/data/inventory-dashboard-contract', {
                    global_year: globalYear,
                    global_month: globalMonth,
                });
                setContractData(contract);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [globalMonth, globalYear]);

    useEffect(() => {
        setActiveBase('all');
        setTrendMode('day');
    }, [globalMonth, globalYear]);

    const inventoryRows = useMemo(() => (contractData?.base_rows || [])
        .filter((row) => String(row.org_name || '').trim() && String(row.org_name || '') !== '合计')
        .map((row, index) => ({
            key: `${row.org_name || 'base'}-${index}`,
            base: String(row.org_name || '未识别组织'),
            region: String(row.region_name || '未识别区域'),
            stockRatio: toNumber(row.stock_ratio),
            warningStatus: String(row.warning_status || '正常'),
            cementInventory: toWanTon(row.cement_inventory),
            clinkerInventory: toWanTon(row.clinker_inventory || 0),
            total: toWanTon(row.total_inventory ?? row.cement_inventory ?? 0),
        }))
        .sort((a, b) => b.total - a.total), [contractData?.base_rows]);

    useEffect(() => {
        if (!focusBaseParam) return;
        const availableBases = new Set(inventoryRows.map((row) => row.base));
        if (availableBases.has(focusBaseParam)) {
            setActiveBase(focusBaseParam);
        }
    }, [focusBaseParam, inventoryRows]);

    const focusNotice = useMemo(() => {
        if (!focusBaseParam && !focusSource) return '';
        const parts = [focusSource ? `来源 ${focusSource}` : '', focusBaseParam ? `关注基地：${focusBaseParam}` : ''].filter(Boolean);
        return `已从其他页面${parts.length ? `（${parts.join('，')}）` : ''}跳转到库存监控，当前已按基地联动。`;
    }, [focusBaseParam, focusSource]);

    const warningBaseCount = useMemo(
        () => Number(contractData?.warning_base_count ?? inventoryRows.filter((row) => row.warningStatus !== '正常' && row.stockRatio > 0).length),
        [contractData?.warning_base_count, inventoryRows],
    );

    const summaryScope = useMemo(() => {
        if (activeBase === 'all') {
            return {
                total: Number((inventoryRows.reduce((sum, row) => sum + row.total, 0)).toFixed(2)),
                cement: Number((inventoryRows.reduce((sum, row) => sum + row.cementInventory, 0)).toFixed(2)),
                clinker: Number((inventoryRows.reduce((sum, row) => sum + row.clinkerInventory, 0)).toFixed(2)),
                ratio: Number(((inventoryRows.reduce((sum, row) => sum + row.stockRatio, 0) / Math.max(inventoryRows.length, 1)) * 100).toFixed(1)),
            };
        }
        const target = inventoryRows.find((row) => row.base === activeBase);
        return {
            total: target?.total || 0,
            cement: target?.cementInventory || 0,
            clinker: target?.clinkerInventory || 0,
            ratio: Number((((target?.stockRatio || 0) * 100)).toFixed(1)),
        };
    }, [activeBase, inventoryRows]);

    const inventoryTrend = useMemo(() => {
        const sourceRows = trendMode === 'day' ? (contractData?.day_trend_rows || []) : (contractData?.month_trend_rows || []);
        return sourceRows
            .filter((row) => activeBase === 'all' || String(row.org_name || '') === activeBase)
            .map((row) => ({
            period: String(row.period || ''),
            cement: toWanTon(row.cement_inventory),
            clinker: toWanTon(row.clinker_inventory),
            safeLine: toWanTon(row.safe_line),
        }));
    }, [activeBase, contractData?.day_trend_rows, contractData?.month_trend_rows, trendMode]);

    const trendModeOptions = useMemo(() => [
        { label: '日', value: 'day', disabled: false },
        {
            label: '月',
            value: 'month',
            disabled: (contractData?.month_trend_rows || []).length <= 1,
        },
    ], [contractData?.month_trend_rows]);

    const trendOption = useMemo(() => ({
        tooltip: { trigger: 'axis' },
        legend: { top: 10 },
        grid: { left: 56, right: 20, top: 44, bottom: 28 },
        xAxis: { type: 'category', data: inventoryTrend.map((item) => item.period) },
        yAxis: [{ type: 'value', name: '万吨' }],
        series: [
            { name: '熟料', type: 'line', smooth: true, itemStyle: { color: '#2b6cb0' }, data: inventoryTrend.map((item) => item.clinker) },
            { name: '水泥', type: 'line', smooth: true, itemStyle: { color: '#16a3b7' }, data: inventoryTrend.map((item) => item.cement) },
            { name: '安全线(参考)', type: 'line', smooth: true, itemStyle: { color: '#d64545' }, lineStyle: { type: 'dashed' }, data: inventoryTrend.map((item) => item.safeLine) },
        ],
    }), [inventoryTrend]);

    const ratioOption = useMemo(() => ({
        tooltip: { trigger: 'item' },
        legend: { bottom: 4 },
        series: [
            {
                type: 'pie',
                radius: ['42%', '72%'],
                center: ['50%', '46%'],
                itemStyle: { borderRadius: 10, borderColor: '#fff', borderWidth: 2 },
                label: { formatter: '{b}\n{d}%' },
                data: [
                    { name: '熟料', value: Number(summaryScope.clinker.toFixed(2)), itemStyle: { color: '#2b6cb0' } },
                    { name: '水泥', value: Number(summaryScope.cement.toFixed(2)), itemStyle: { color: '#16a3b7' } },
                ],
            },
        ],
    }), [summaryScope.cement, summaryScope.clinker]);

    const filteredRows = useMemo(
        () => inventoryRows.filter((row) => activeBase === 'all' || row.base === activeBase),
        [activeBase, inventoryRows],
    );

    const insightItems = useMemo(() => {
        const highlightedBase = inventoryRows[0];
        return [
            {
                title: '发现的问题',
                description: activeBase === 'all'
                    ? (warningBaseCount > 0
                        ? `当前有 ${warningBaseCount} 个基地进入预警，高位库存需要优先去化。`
                        : '当前未发现明显预警基地，但仍需持续盯日趋势。')
                    : `${activeBase} 当前库存 ${summaryScope.total.toFixed(2)} 万吨，需结合安全线继续观察。`,
                tone: 'warning' as const,
            },
            {
                title: 'AI 判断',
                description: activeBase === 'all'
                    ? `库存页先讲趋势、再讲结构、最后落到基地明细；当前高位基地为 ${highlightedBase?.base || '待补数'}。`
                    : `${activeBase} 已进入全页联动，趋势、占比与明细都切换到同一基地口径。`,
                tone: 'info' as const,
            },
            {
                title: '建议动作',
                description: activeBase === 'all'
                    ? '先点击基地明细联动全页，再确认熟料/水泥占比与日趋势是否同步；安全线仅作参考线。'
                    : `继续核对 ${activeBase} 的发运节奏和库存变化，必要时回到销售与生产页联调。`,
                tone: 'success' as const,
            },
        ];
    }, [activeBase, inventoryRows, summaryScope.total, warningBaseCount]);

    const drillContext = useMemo<DrillContext>(() => ({
        level: 'L1',
        summary: `当前位于库存监控页，聚焦 ${globalYear}年${globalMonth}月 库存趋势、结构占比与基地明细联动。`,
        metrics: [
            `总库存 ${summaryScope.total.toFixed(2)} 万吨`,
            `水泥库存 ${summaryScope.cement.toFixed(2)} 万吨`,
            `熟料库存 ${summaryScope.clinker.toFixed(2)} 万吨`,
            `预警基地 ${warningBaseCount} 个`,
        ],
        detailCount: filteredRows.length,
        org: activeBase === 'all' ? undefined : activeBase,
        tab: 'inventory',
        grain: 'month',
        globalYear,
        globalMonth,
        topMenu: 'AI价策智联',
        subMenu: '库存监控',
    }), [activeBase, filteredRows.length, globalMonth, globalYear, summaryScope.cement, summaryScope.clinker, summaryScope.total, warningBaseCount]);

    if (loading) {
        return <Skeleton active paragraph={{ rows: 10 }} />;
    }

    const columns = [
        { title: '基地', dataIndex: 'base', key: 'base' },
        { title: '区域', dataIndex: 'region', key: 'region' },
        { title: '总库存(万吨)', dataIndex: 'total', key: 'total', render: (value: number) => Number(value).toFixed(2) },
        { title: '水泥库存(万吨)', dataIndex: 'cementInventory', key: 'cementInventory', render: (value: number) => Number(value).toFixed(2) },
        { title: '熟料库存(万吨)', dataIndex: 'clinkerInventory', key: 'clinkerInventory', render: (value: number) => Number(value).toFixed(2) },
        { title: '库存压力指数', dataIndex: 'stockRatio', key: 'stockRatio', render: (value: number) => `${(value * 100).toFixed(1)}%` },
        {
            title: '预警',
            dataIndex: 'warningStatus',
            key: 'warningStatus',
            render: (value: string) => <Tag color={value === '红色预警' ? 'red' : value === '黄色预警' ? 'orange' : 'green'}>{value || '正常'}</Tag>,
        },
    ];

    return (
        <Space direction="vertical" size={18} style={{ width: '100%', padding: 16 }}>
            {focusNotice ? (
                <Alert style={{ borderRadius: 18 }} type="info" showIcon message={focusNotice} />
            ) : null}

            <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="总库存" value={summaryScope.total} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="水泥库存" value={summaryScope.cement} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="熟料库存" value={summaryScope.clinker} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="预警基地数" value={warningBaseCount} /></Card></Col>
            </Row>

            <InsightCards
                items={insightItems}
                extra={<AnalysisAssistantEntry drillContext={drillContext} tooltipTitle="库存助手" drawerTitle="库存助手" />}
            />

            <Row gutter={[16, 16]}>
                <Col xs={24} xl={15}>
                    <Card
                        className="cement-glass-card"
                        title="库存趋势"
                        extra={(
                            <Space wrap>
                                <Segmented
                                    size="small"
                                    value={trendMode}
                                    onChange={(value) => setTrendMode(value as 'day' | 'month')}
                                    options={trendModeOptions}
                                />
                                <Tag color="orange" className="cement-soft-tag">安全线为演示参考线</Tag>
                            </Space>
                        )}
                    >
                        {inventoryTrend.length ? (
                            <ReactECharts option={trendOption} style={{ height: 360 }} />
                        ) : (
                            <Empty description={trendMode === 'day' ? '暂无库存日趋势数据。' : '当前月趋势样本不足。'} />
                        )}
                    </Card>
                </Col>
                <Col xs={24} xl={9}>
                    <Card className="cement-glass-card" title="熟料与水泥占比">
                        {(summaryScope.cement > 0 || summaryScope.clinker > 0) ? (
                            <ReactECharts option={ratioOption} style={{ height: 360 }} />
                        ) : (
                            <Empty description="暂无占比数据。" />
                        )}
                    </Card>
                </Col>
            </Row>

            <Card
                className="cement-glass-card"
                title="基地库存明细"
                extra={(
                    <Space wrap>
                        <Tag className="cement-soft-tag">{activeBase === 'all' ? '当前联动：全部基地' : `当前联动：${activeBase}`}</Tag>
                        {activeBase !== 'all' ? (
                            <Button size="small" onClick={() => setActiveBase('all')}>重置联动</Button>
                        ) : null}
                    </Space>
                )}
            >
                <Table
                    className="cement-data-table"
                    size="middle"
                    pagination={{ pageSize: 8 }}
                    rowKey="key"
                    dataSource={inventoryRows}
                    locale={{ emptyText: <Empty description="暂无库存明细，先上传库存模板即可展示。" /> }}
                    columns={columns}
                    onRow={(record) => ({
                        onClick: () => setActiveBase(record.base === activeBase ? 'all' : record.base),
                        className: record.base === activeBase ? 'cement-table-row--active' : '',
                        style: { cursor: 'pointer' },
                    })}
                />
            </Card>
        </Space>
    );
};

export default Inventory;
