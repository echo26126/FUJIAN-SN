import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Skeleton, Space, Statistic, Table, Tag } from 'antd';
import ReactECharts from 'echarts-for-react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import AnalysisAssistantEntry from '../../components/AnalysisAssistantEntry';
import InsightCards from '../../components/InsightCards';
import type { DrillContext } from '../../components/FujianMap';
import type { LayoutOutletContext } from '../../layouts/layoutContext';
import { cachedGet, toNumber, toWanTon } from '../../lib/dashboard';

const getStatusTone = (warningStatus: string, millRate: number, kilnRate: number) => {
    if (warningStatus === '待补数据') return 'blue';
    if (warningStatus === '红色预警' || millRate < 80 || kilnRate < 80) return 'red';
    if (warningStatus === '黄色预警' || millRate < 90 || kilnRate < 90) return 'orange';
    return 'green';
};

type ProductionBaseRow = {
    org_name?: string;
    region_name?: string;
    order_volume?: number | string;
    production_plan?: number | string;
    production_output?: number | string;
    production_plan_completion_rate?: number | string;
    mill_run_rate?: number | string;
    kiln_run_rate?: number | string;
    warning_status?: string;
    has_plan_data?: boolean;
    has_equipment_data?: boolean;
    has_stop_impact_data?: boolean;
};

type ProductionDashboardContractResponse = {
    period?: string;
    l1?: {
        order_volume?: number | string;
        production_plan?: number | string;
        production_output?: number | string;
        production_plan_completion_rate?: number | string;
        mill_run_rate?: number | string;
        kiln_run_rate?: number | string;
    };
    base_rows?: ProductionBaseRow[];
};

const Production: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const [searchParams] = useSearchParams();
    const [loading, setLoading] = useState(true);
    const [contractData, setContractData] = useState<ProductionDashboardContractResponse | null>(null);
    const [activeBase, setActiveBase] = useState<string>('all');
    const focusBaseParam = searchParams.get('base')?.trim() || '';
    const focusSourceParam = searchParams.get('source')?.trim() || '';

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const contract = await cachedGet<ProductionDashboardContractResponse>('/api/data/production-dashboard-contract', {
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

    const baseRows = useMemo(() => {
        const rows = (contractData?.base_rows || []).filter((row) => String(row.org_name || '').trim() && String(row.org_name || '') !== '合计');
        return rows.map((row, index) => {
            const base = String(row.org_name || '未识别基地');
            const plan = toNumber(row.production_plan);
            const actual = toNumber(row.production_output);
            const millRate = toNumber(row.mill_run_rate);
            const kilnRate = toNumber(row.kiln_run_rate);
            const hasEquipmentValue = Boolean(row.has_equipment_data) || millRate > 0 || kilnRate > 0;
            const warningStatus = String(row.warning_status || (hasEquipmentValue ? '正常' : '待补数据'));
            const completionRate = toNumber(row.production_plan_completion_rate) * 100 || (plan > 0 ? (actual / plan) * 100 : 0);
            return {
                key: `${base}-${index}`,
                base,
                region: String(row.region_name || '未识别区域'),
                order: toNumber(row.order_volume),
                plan,
                actual,
                completionRate,
                millRate,
                kilnRate,
                warningStatus,
            };
        }).sort((a, b) => b.actual - a.actual);
    }, [contractData?.base_rows]);

    const hasPlanData = useMemo(
        () => baseRows.some((row) => row.plan > 0),
        [baseRows],
    );
    const hasEquipmentData = useMemo(
        () => baseRows.some((row) => row.millRate > 0 || row.kilnRate > 0),
        [baseRows],
    );
    const hasStopImpactData = useMemo(
        () => Boolean((contractData?.base_rows || []).some((row) => Boolean(row.has_stop_impact_data))),
        [contractData?.base_rows],
    );

    useEffect(() => {
        if (!focusBaseParam) {
            setActiveBase('all');
            return;
        }
        const baseSet = new Set(baseRows.map((row) => row.base));
        setActiveBase(baseSet.has(focusBaseParam) ? focusBaseParam : 'all');
    }, [baseRows, focusBaseParam]);

    const filteredRows = useMemo(
        () => baseRows.filter((row) => activeBase === 'all' || row.base === activeBase),
        [activeBase, baseRows],
    );

    const summaryScope = useMemo(() => {
        const rows = activeBase === 'all' ? baseRows : filteredRows;
        const order = rows.reduce((sum, row) => sum + row.order, 0);
        const plan = rows.reduce((sum, row) => sum + row.plan, 0);
        const actual = rows.reduce((sum, row) => sum + row.actual, 0);
        const millRate = rows.length ? rows.reduce((sum, row) => sum + row.millRate, 0) / rows.length : 0;
        const kilnRate = rows.length ? rows.reduce((sum, row) => sum + row.kilnRate, 0) / rows.length : 0;
        return {
            order: toWanTon(order),
            plan: toWanTon(plan),
            actual: toWanTon(actual),
            completionRate: plan > 0 ? Number(((actual / plan) * 100).toFixed(1)) : 0,
            millRate: Number(millRate.toFixed(1)),
            kilnRate: Number(kilnRate.toFixed(1)),
        };
    }, [activeBase, baseRows, filteredRows]);

    const abnormalBaseCount = useMemo(
        () => baseRows.filter((row) => {
            if (row.warningStatus === '待补数据') return false;
            return row.warningStatus !== '正常' || row.millRate < 90 || row.kilnRate < 90;
        }).length,
        [baseRows],
    );

    const productionOption = useMemo(() => ({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 10 },
        grid: { left: 66, right: 18, top: 44, bottom: 28 },
        xAxis: { type: 'value', name: '吨' },
        yAxis: { type: 'category', data: [...filteredRows].reverse().map((item) => item.base), axisLabel: { color: '#5f728c' } },
        series: [
            { name: '订单量', type: 'bar', data: [...filteredRows].reverse().map((item) => item.order), itemStyle: { color: '#2b6cb0', borderRadius: [0, 10, 10, 0] } },
            { name: '计划量', type: 'bar', data: [...filteredRows].reverse().map((item) => item.plan), itemStyle: { color: '#16a3b7', borderRadius: [0, 10, 10, 0] } },
            { name: '实际产量', type: 'bar', data: [...filteredRows].reverse().map((item) => item.actual), itemStyle: { color: '#2e9b57', borderRadius: [0, 10, 10, 0] } },
        ],
    }), [filteredRows]);

    const equipmentOption = useMemo(() => ({
        tooltip: { trigger: 'axis' },
        legend: { data: ['磨机运转率', '窑线运转率'], top: 10 },
        grid: { left: 56, right: 20, top: 44, bottom: 28 },
        xAxis: { type: 'category', data: filteredRows.map((item) => item.base), axisLabel: { interval: 0, rotate: 16, color: '#5f728c' } },
        yAxis: [{ type: 'value', name: '%', max: 120 }],
        series: [
            { name: '磨机运转率', type: 'line', smooth: true, data: filteredRows.map((item) => item.millRate), itemStyle: { color: '#16a3b7' }, lineStyle: { color: '#16a3b7' } },
            { name: '窑线运转率', type: 'line', smooth: true, data: filteredRows.map((item) => item.kilnRate), itemStyle: { color: '#2e9b57' }, lineStyle: { color: '#2e9b57' } },
        ],
    }), [filteredRows]);

    const insightItems = useMemo(() => {
        const leadBase = filteredRows[0];
        return [
            {
                title: '发现的问题',
                description: !hasPlanData || !hasEquipmentData
                    ? '当前生产页已可联调订单量、计划量与实际产量；设备与停机口径需继续补齐。'
                    : leadBase
                    ? `${leadBase.base} 当前订单 ${toWanTon(leadBase.order)} 万吨、计划 ${toWanTon(leadBase.plan)} 万吨、实际 ${toWanTon(leadBase.actual)} 万吨。`
                    : '当前暂无可用的基地生产数据。',
                tone: 'warning' as const,
            },
            {
                title: 'AI 判断',
                description: activeBase === 'all'
                    ? '生产页当前已对齐生产日报表中的实际产量，页面围绕订单、计划、实际产量与设备运行展开，不再保留地图表达。'
                    : `${activeBase} 已切换为当前分析口径，主图与明细都跟随基地联动。`,
                tone: 'info' as const,
            },
            {
                title: '建议动作',
                description: !hasPlanData || !hasEquipmentData || !hasStopImpactData
                    ? '继续保留订单、计划、实际产量正式联调，同时单独补齐停机影响字段，不再用代理值硬推。'
                    : abnormalBaseCount > 0
                    ? '优先排查低运转率基地，确认计划达成率偏差是否与设备运行状态相关。'
                    : '继续按基地核对订单、计划与实际产量差值，为联调保留稳定结构。',
                tone: 'success' as const,
            },
        ];
    }, [abnormalBaseCount, activeBase, filteredRows, hasEquipmentData, hasPlanData, hasStopImpactData]);

    const drillContext = useMemo<DrillContext>(() => ({
        level: 'L1',
        summary: `当前位于生产监控页，聚焦 ${globalYear}年${globalMonth}月 订单量、计划量、实际产量与设备运行状态。`,
        metrics: [
            `订单量 ${summaryScope.order.toFixed(2)} 万吨`,
            `计划量 ${summaryScope.plan.toFixed(2)} 万吨`,
            `实际产量 ${summaryScope.actual.toFixed(2)} 万吨`,
            `计划达成率 ${summaryScope.completionRate.toFixed(1)}%`,
        ],
        detailCount: filteredRows.length,
        org: activeBase === 'all' ? undefined : activeBase,
        tab: 'production',
        grain: 'month',
        globalYear,
        globalMonth,
        topMenu: 'AI价策智联',
        subMenu: '生产监控',
    }), [activeBase, filteredRows.length, globalMonth, globalYear, summaryScope.actual, summaryScope.completionRate, summaryScope.order, summaryScope.plan]);

    if (loading) {
        return <Skeleton active paragraph={{ rows: 10 }} />;
    }

    const focusNotice = focusBaseParam || focusSourceParam
        ? `已从其他页面${focusSourceParam ? `（来源 ${focusSourceParam}）` : ''}跳转到生产监控，当前已联动到对应基地口径。`
        : '';

    const columns = [
        { title: '基地', dataIndex: 'base', key: 'base' },
        { title: '区域', dataIndex: 'region', key: 'region' },
        { title: '订单量(万吨)', dataIndex: 'order', key: 'order', render: (value: number) => toWanTon(value) },
        { title: '计划量(万吨)', dataIndex: 'plan', key: 'plan', render: (value: number) => (value > 0 ? toWanTon(value) : '--') },
        { title: '实际产量(万吨)', dataIndex: 'actual', key: 'actual', render: (value: number) => toWanTon(value) },
        { title: '计划达成率', dataIndex: 'completionRate', key: 'completionRate', render: (value: number, record: { plan: number }) => (record.plan > 0 ? `${value.toFixed(1)}%` : '--') },
        { title: '磨机运转率', dataIndex: 'millRate', key: 'millRate', render: (value: number) => (value > 0 ? `${value.toFixed(1)}%` : '--') },
        { title: '窑线运转率', dataIndex: 'kilnRate', key: 'kilnRate', render: (value: number) => (value > 0 ? `${value.toFixed(1)}%` : '--') },
        {
            title: '状态',
            dataIndex: 'warningStatus',
            key: 'warningStatus',
            render: (value: string, record: { millRate: number; kilnRate: number }) => (
                <Tag color={getStatusTone(value, record.millRate, record.kilnRate)}>{value || '正常'}</Tag>
            ),
        },
    ];

    return (
        <Space direction="vertical" size={18} style={{ width: '100%', padding: 16 }}>
            {focusNotice ? (
                <Alert style={{ borderRadius: 18 }} type="info" showIcon message={focusNotice} />
            ) : null}

            <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="订单量" value={summaryScope.order} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="计划量" value={summaryScope.plan} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="实际产量" value={summaryScope.actual} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="计划达成率" value={summaryScope.completionRate} precision={1} suffix="%" /></Card></Col>
            </Row>

            <InsightCards
                items={insightItems}
                extra={<AnalysisAssistantEntry drillContext={drillContext} tooltipTitle="生产助手" drawerTitle="生产助手" />}
            />

            <Row gutter={[16, 16]}>
                <Col xs={24} xl={14}>
                    <Card className="cement-glass-card" title="订单量 / 计划量 / 实际产量">
                        {filteredRows.length ? <ReactECharts option={productionOption} style={{ height: 360 }} /> : <Empty description="暂无生产数据。" />}
                    </Card>
                </Col>
                <Col xs={24} xl={10}>
                    <Card className="cement-glass-card" title="设备运行">
                        {filteredRows.length && hasEquipmentData ? <ReactECharts option={equipmentOption} style={{ height: 360 }} /> : <Empty description="当前缺少磨机/窑线运行数据，设备图暂不进入正式对数。" />}
                    </Card>
                </Col>
            </Row>

            <Card
                className="cement-glass-card"
                title="基地生产明细"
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
                    dataSource={baseRows}
                    locale={{ emptyText: <Empty description="暂无基地生产明细，先上传生产日报或生产运营计划。" /> }}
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

export default Production;
