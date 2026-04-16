import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Segmented, Select, Skeleton, Space, Statistic, Table, Tag, Typography } from 'antd';
import ReactECharts from 'echarts-for-react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import AnalysisAssistantEntry from '../../components/AnalysisAssistantEntry';
import InsightCards from '../../components/InsightCards';
import type { DrillContext } from '../../components/FujianMap';
import type { LayoutOutletContext } from '../../layouts/layoutContext';
import { cachedGet, toNumber, toWanTon, type SummaryRow } from '../../lib/dashboard';

const { Text } = Typography;

type SalesL2ContractRow = {
    region_name: string;
    raw_region_name: string;
    model_name: string;
    spec_name: string;
    model_spec_name: string;
    sales_volume: number;
    amount_total: number;
    avg_price: number;
    can_drill: boolean;
};

type SalesL3ContractRow = {
    region_name: string;
    raw_region_name: string;
    model_spec_name: string;
    customer_type: string;
    sales_volume: number;
    amount_total: number;
    avg_price: number;
};

type SalesDetailRow = {
    raw_region_name?: string;
    region_name?: string;
    org_name?: string;
    raw_org_name?: string;
    model_name?: string;
    spec_name?: string;
    product_name?: string;
    category_name?: string;
    model_spec_name?: string;
    customer_type?: string;
    final_flow?: string;
    destination?: string;
    quantity?: number | string;
    amount?: number | string;
    sales_volume?: number | string;
    amount_total?: number | string;
    avg_price?: number | string;
};

type HeatMetric = 'price' | 'volume' | 'amount';
type SalesDashboardContractResponse = {
    contract_version?: string;
    period?: string;
    order_rows?: SummaryRow[];
    l2_rows?: SalesL2ContractRow[];
    l3_rows?: SalesL3ContractRow[];
    flow_rows?: SalesDetailRow[];
};

const formatFlowLabel = (value?: string) => {
    const text = String(value || '').trim();
    if (!text) return '未识别最终流向';
    return text.length > 10 ? `${text.slice(0, 10)}…` : text;
};

const deriveModelName = (...values: Array<string | undefined>) => {
    for (const value of values) {
        const text = String(value || '').trim();
        if (!text) continue;
        if (text.includes(' / ')) {
            return text.split(' / ')[0].trim();
        }
        return text;
    }
    return '未识别型号';
};

const deriveCategory = (...values: Array<string | undefined>) => {
    const texts = values.map((value) => String(value || '').trim()).filter(Boolean);
    if (texts.some((text) => text.includes('熟料'))) return '熟料';
    if (texts.some((text) => text.includes('袋'))) return '袋';
    if (texts.some((text) => text.includes('散'))) return '散';
    return '其他';
};

const Sales: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const [searchParams, setSearchParams] = useSearchParams();
    const [loading, setLoading] = useState(true);
    const [salesOrderSummaryRows, setSalesOrderSummaryRows] = useState<SummaryRow[]>([]);
    const [salesL2ContractRows, setSalesL2ContractRows] = useState<SalesL2ContractRow[]>([]);
    const [salesL3ContractRows, setSalesL3ContractRows] = useState<SalesL3ContractRow[]>([]);
    const [salesDetailRows, setSalesDetailRows] = useState<SalesDetailRow[]>([]);
    const [heatMetric, setHeatMetric] = useState<HeatMetric>('volume');
    const focusCategory = searchParams.get('category') || 'all';
    const focusModel = searchParams.get('model') || 'all';
    const focusRegion = searchParams.get('region') || 'all';

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const contract = await cachedGet<SalesDashboardContractResponse>('/api/data/sales-dashboard-contract', {
                    global_year: globalYear,
                    global_month: globalMonth,
                });
                setSalesOrderSummaryRows(contract.order_rows || []);
                setSalesL2ContractRows(contract.l2_rows || []);
                setSalesL3ContractRows(contract.l3_rows || []);
                setSalesDetailRows(contract.flow_rows || []);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [globalMonth, globalYear]);

    const uniqueRegions = useMemo(() => {
        const set = new Set<string>();
        salesL2ContractRows.forEach((r) => set.add(r.raw_region_name || r.region_name || '未识别销售区域'));
        salesDetailRows.forEach((r) => set.add(r.raw_region_name || r.region_name || '未识别销售区域'));
        return Array.from(set).filter(Boolean);
    }, [salesL2ContractRows, salesDetailRows]);

    const uniqueModels = useMemo(() => {
        const set = new Set<string>();
        salesL2ContractRows.forEach((r) => set.add(deriveModelName(r.model_name, r.model_spec_name)));
        salesL3ContractRows.forEach((r) => set.add(deriveModelName(r.model_spec_name)));
        salesDetailRows.forEach((r) => set.add(deriveModelName(r.model_name, r.model_spec_name, r.product_name)));
        return Array.from(set).filter(Boolean);
    }, [salesL2ContractRows, salesL3ContractRows, salesDetailRows]);

    const filteredModels = useMemo(() => {
        return uniqueModels.filter((name) => {
            if (focusCategory === 'all') return true;
            const matchedL2Row = salesL2ContractRows.find((row) => deriveModelName(row.model_name, row.model_spec_name) === name);
            if (matchedL2Row) {
                return deriveCategory(matchedL2Row.spec_name, matchedL2Row.model_spec_name, matchedL2Row.model_name) === focusCategory;
            }
            return deriveCategory(name) === focusCategory;
        });
    }, [focusCategory, salesL2ContractRows, uniqueModels]);

    const isRowMatch = ({
        regionStr,
        modelName,
        categorySources,
    }: {
        regionStr?: string;
        modelName?: string;
        categorySources: Array<string | undefined>;
    }) => {
        const r = String(regionStr || '').trim();
        const normalizedModelName = String(modelName || '').trim();
        const normalizedSources = categorySources.map((value) => String(value || '').trim()).filter(Boolean);

        if (focusRegion !== 'all' && !r.includes(focusRegion) && r !== focusRegion) return false;

        if (focusCategory !== 'all' && deriveCategory(...normalizedSources) !== focusCategory) return false;

        if (focusModel !== 'all' && normalizedModelName !== focusModel && !normalizedSources.includes(focusModel)) return false;

        return true;
    };

    const globalFilteredL2 = useMemo(() => salesL2ContractRows.filter((row) => isRowMatch({
        regionStr: row.raw_region_name || row.region_name,
        modelName: deriveModelName(row.model_name, row.model_spec_name),
        categorySources: [row.spec_name, row.model_spec_name, row.model_name],
    })), [salesL2ContractRows, focusRegion, focusCategory, focusModel]);
    const globalFilteredL3 = useMemo(() => salesL3ContractRows.filter((row) => isRowMatch({
        regionStr: row.raw_region_name || row.region_name,
        modelName: deriveModelName(row.model_spec_name),
        categorySources: [row.model_spec_name],
    })), [salesL3ContractRows, focusRegion, focusCategory, focusModel]);
    const globalFilteredDetails = useMemo(() => salesDetailRows.filter((row) => isRowMatch({
        regionStr: row.raw_region_name || row.region_name,
        modelName: deriveModelName(row.model_name, row.model_spec_name, row.product_name),
        categorySources: [row.category_name, row.spec_name, row.model_spec_name, row.model_name, row.product_name],
    })), [salesDetailRows, focusRegion, focusCategory, focusModel]);
    const globalFilteredSummaryOrder = useMemo(() => salesOrderSummaryRows.filter((row) => row.metric_name === 'sales_order_actual' && isRowMatch({
        regionStr: row.region_name,
        modelName: deriveModelName(row.product_name),
        categorySources: [row.product_name],
    })), [salesOrderSummaryRows, focusRegion, focusCategory, focusModel]);

    const salesRows = useMemo(() => {
        if (globalFilteredL2.length) {
            return globalFilteredL2
                .filter((row) => String(row.raw_region_name || row.region_name || '').trim() && String(row.model_spec_name || '').trim())
                .map((row, index) => ({
                key: `${row.raw_region_name || row.region_name || 'region'}-${row.model_spec_name || 'product'}-${index}`,
                region: String(row.raw_region_name || row.region_name || '未识别销售区域'),
                org: '',
                product: String(row.model_spec_name || '未识别品种'),
                sales: toNumber(row.sales_volume),
                amount: toNumber(row.amount_total),
                avgPrice: toNumber(row.avg_price),
                planCompletion: 0,
                }));
        }

        const detailMap = new Map<string, { region: string; product: string; sales: number; amount: number }>();
        globalFilteredDetails.forEach((row) => {
            const region = String(row.raw_region_name || row.region_name || '未识别销售区域');
            const product = String(row.model_spec_name || row.product_name || '未识别品种');
            const key = `${region}::${product}`;
            const current = detailMap.get(key) || { region, product, sales: 0, amount: 0 };
            current.sales += toNumber(row.sales_volume ?? row.quantity);
            current.amount += toNumber(row.amount_total ?? row.amount);
            detailMap.set(key, current);
        });
        return [...detailMap.values()].map((row, index) => ({
                key: `${row.region}-${row.product}-${index}`,
                region: row.region,
                org: '',
                product: row.product,
                sales: row.sales,
                amount: row.amount,
                avgPrice: row.sales > 0 ? row.amount / row.sales : 0,
                planCompletion: 0,
            }));
    }, [globalFilteredDetails, globalFilteredL2]);

    const filteredSalesOrderRows = globalFilteredSummaryOrder;

    const salesVolume = useMemo(
        () => salesRows.reduce((sum, row) => sum + toNumber(row.sales), 0),
        [salesRows],
    );
    const salesRevenue = useMemo(
        () => salesRows.reduce((sum, row) => sum + toNumber(row.amount), 0),
        [salesRows],
    );
    const avgPrice = salesVolume > 0 ? salesRevenue / salesVolume : 0;
    const orderVolume = useMemo(
        () => filteredSalesOrderRows.reduce((sum, row) => sum + toNumber(row.quantity_total), 0),
        [filteredSalesOrderRows],
    );
    const planCompletion = orderVolume > 0 ? (salesVolume / orderVolume) * 100 : 0;

    const heatMeta = {
        volume: {
            title: '量',
            formatter: (value: number) => `${toWanTon(value)} 万吨`,
            label: (value: number) => `${toWanTon(value)}`,
        },
        price: {
            title: '价',
            formatter: (value: number) => `${Number(value).toFixed(2)} 元/吨`,
            label: (value: number) => `${Number(value).toFixed(0)}`,
        },
        amount: {
            title: '金额',
            formatter: (value: number) => `${(value / 10000).toFixed(2)} 万元`,
            label: (value: number) => `${(value / 10000).toFixed(1)}`,
        },
    } as const;

    const heatmapRegions = useMemo(() => [...new Set(salesRows.map((row) => row.region))], [salesRows]);
    const heatmapProducts = useMemo(() => [...new Set(salesRows.map((row) => row.product))], [salesRows]);

    const syncProductFocus = (product: string, region?: string) => {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('category', deriveCategory(product));
        nextParams.set('model', deriveModelName(product));
        if (region) {
            nextParams.set('region', region);
        }
        setSearchParams(nextParams, { replace: true });
    };

    const syncRegionFocus = (region: string) => {
        if (!region) return;
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('region', region);
        setSearchParams(nextParams, { replace: true });
    };

    const regionHeatMapOption = useMemo(() => {
        const matrix = new Map<string, { sales: number; amount: number }>();
        salesRows.forEach((row) => {
            const key = `${row.region}::${row.product}`;
            const current = matrix.get(key) || { sales: 0, amount: 0 };
            current.sales += row.sales;
            current.amount += row.amount;
            matrix.set(key, current);
        });
        const data = heatmapRegions.flatMap((region, regionIndex) =>
            heatmapProducts.map((product, productIndex) => {
                const current = matrix.get(`${region}::${product}`) || { sales: 0, amount: 0 };
                const price = current.sales > 0 ? current.amount / current.sales : 0;
                const metricValue = heatMetric === 'volume'
                    ? current.sales
                    : heatMetric === 'amount'
                        ? current.amount
                        : price;
                return [productIndex, regionIndex, Number(metricValue.toFixed(2)), current.sales, current.amount, price];
            }),
        );
        const maxValue = data.reduce((max, item) => Math.max(max, Number(item[2]) || 0), 0);

        return {
            tooltip: {
                formatter: (params: any) => {
                    const [productIndex, regionIndex, metricValue, sales, amount, price] = params.value;
                    return [
                        `${heatmapRegions[regionIndex]} / ${heatmapProducts[productIndex]}`,
                        `${heatMeta[heatMetric].title} ${heatMeta[heatMetric].formatter(metricValue)}`,
                        `量 ${toWanTon(sales)} 万吨`,
                        `金额 ${(amount / 10000).toFixed(2)} 万元`,
                        `价 ${Number(price).toFixed(2)} 元/吨`,
                    ].join('<br/>');
                },
            },
            grid: { left: 98, right: 18, top: 20, bottom: 70 },
            xAxis: {
                type: 'category',
                data: heatmapProducts,
                name: '品种（规格 + 型号）',
                nameLocation: 'middle',
                nameGap: 54,
                axisLabel: { interval: 0, rotate: 28, color: '#5f728c' },
                splitArea: { show: true },
            },
            yAxis: {
                type: 'category',
                data: heatmapRegions,
                name: '销售区域',
                nameLocation: 'middle',
                nameGap: 72,
                axisLabel: { color: '#5f728c' },
                splitArea: { show: true },
            },
            visualMap: {
                min: 0,
                max: maxValue || 1,
                calculable: true,
                orient: 'horizontal',
                left: 'center',
                bottom: 10,
                inRange: { color: ['#edf5fb', '#d3e5f6', '#a9cbed', '#6fa1d6', '#2b6cb0'] },
            },
            series: [
                {
                    type: 'heatmap',
                    data,
                    label: {
                        show: true,
                        formatter: (params: any) => (params.value?.[2] ? heatMeta[heatMetric].label(Number(params.value[2])) : ''),
                        color: '#17344d',
                        fontSize: 11,
                    },
                    emphasis: { itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.18)' } },
                },
            ],
        };
    }, [heatMetric, heatmapProducts, heatmapRegions, salesRows]);

    const sankeySourceRows = useMemo(() => {
        const grouped = new Map<string, { customer: string; region: string; base: string; standardBase: string; quantity: number; amount: number }>();
        globalFilteredDetails.forEach((row) => {
            const customer = formatFlowLabel(row.final_flow || row.customer_type || row.destination);
            const region = String(row.raw_region_name || row.region_name || '未识别销售区域').trim() || '未识别销售区域';
            const base = String(row.raw_org_name || row.org_name || '未识别生产基地').trim() || '未识别生产基地';
            const standardBase = String(row.org_name || row.raw_org_name || base).trim() || base;
            const key = `${customer}::${region}::${base}`;
            const current = grouped.get(key) || { customer, region, base, standardBase, quantity: 0, amount: 0 };
            current.quantity += toNumber(row.sales_volume ?? row.quantity);
            current.amount += toNumber(row.amount_total ?? row.amount);
            grouped.set(key, current);
        });
        return [...grouped.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 36);
    }, [globalFilteredDetails]);

    const sankeyBaseSummary = useMemo(() => {
        const rawBaseSet = new Set<string>();
        const standardBaseSet = new Set<string>();
        globalFilteredDetails.forEach((row) => {
            const rawBase = String(row.raw_org_name || row.org_name || '').trim();
            const standardBase = String(row.org_name || row.raw_org_name || '').trim();
            if (rawBase) rawBaseSet.add(rawBase);
            if (standardBase) standardBaseSet.add(standardBase);
        });
        return {
            rawBaseCount: rawBaseSet.size,
            standardBaseCount: standardBaseSet.size,
        };
    }, [globalFilteredDetails]);

    const sankeyOption = useMemo(() => {
        const nodesMap = new Map<string, { name: string; depth: number; itemStyle: { color: string }; standardBase?: string }>();
        const firstLinks = new Map<string, number>();
        const secondLinks = new Map<string, number>();
        sankeySourceRows.forEach((row) => {
            const customerKey = `customer:${row.customer}`;
            const regionKey = `region:${row.region}`;
            const baseKey = `base:${row.base}`;
            if (!nodesMap.has(customerKey)) {
                nodesMap.set(customerKey, { name: row.customer, depth: 0, itemStyle: { color: '#f29f05' } });
            }
            if (!nodesMap.has(baseKey)) {
                nodesMap.set(baseKey, { name: row.base, depth: 2, itemStyle: { color: '#16a3b7' }, standardBase: row.standardBase });
            }
            if (!nodesMap.has(regionKey)) {
                nodesMap.set(regionKey, { name: row.region, depth: 1, itemStyle: { color: '#2b6cb0' } });
            }
            const firstKey = `${row.customer}>>>${row.region}`;
            const secondKey = `${row.region}>>>${row.base}`;
            firstLinks.set(firstKey, (firstLinks.get(firstKey) || 0) + row.quantity);
            secondLinks.set(secondKey, (secondLinks.get(secondKey) || 0) + row.quantity);
        });

        const links = [
            ...[...firstLinks.entries()].map(([key, value]) => {
                const [source, target] = key.split('>>>');
                return { source, target, value: Number(value.toFixed(2)) };
            }),
            ...[...secondLinks.entries()].map(([key, value]) => {
                const [source, target] = key.split('>>>');
                return { source, target, value: Number(value.toFixed(2)) };
            }),
        ];

        return {
            tooltip: {
                formatter: (params: any) => {
                    if (params.dataType === 'edge') {
                        return `${params.data.source} → ${params.data.target}<br/>销量 ${toWanTon(params.data.value)} 万吨`;
                    }
                    if (params.data?.depth === 2 && params.data?.standardBase && params.data.standardBase !== params.name) {
                        return `${params.name}<br/>标准基地 ${params.data.standardBase}`;
                    }
                    return `${params.name}`;
                },
            },
            series: [
                {
                    type: 'sankey',
                    data: [...nodesMap.values()],
                    links,
                    emphasis: { focus: 'adjacency' },
                    lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.38 },
                    nodeWidth: 14,
                    nodeGap: 12,
                    layoutIterations: 24,
                    label: { color: '#17344d' },
                },
            ],
        };
    }, [sankeySourceRows]);

    const regionRankRows = useMemo(() => {
        const map = new Map<string, { sales: number; revenue: number; count: number }>();
        salesRows.forEach((row) => {
            const current = map.get(row.region) || { sales: 0, revenue: 0, count: 0 };
            current.sales += row.sales;
            current.revenue += row.amount;
            current.count += 1;
            map.set(row.region, current);
        });
        return [...map.entries()]
            .map(([region, item], index) => ({
                key: `${region}-${index}`,
                rank: index + 1,
                region,
                sales: item.sales,
                revenue: item.revenue,
                avgPrice: item.sales > 0 ? item.revenue / item.sales : 0,
                count: item.count,
            }))
            .sort((a, b) => b.sales - a.sales)
            .slice(0, 8)
            .map((item, index) => ({ ...item, rank: index + 1 }));
    }, [salesRows]);

    const salesInsight = useMemo(() => {
        const topRegion = regionRankRows[0];
        const topL2 = [...globalFilteredL2].sort((a, b) => b.sales_volume - a.sales_volume)[0];
        const topL3 = [...globalFilteredL3].sort((a, b) => b.sales_volume - a.sales_volume)[0];
        return [
            {
                title: '发现的问题',
                description: topRegion ? `当前销量最高的是 ${topRegion.region}，需要继续确认主力品种与最终流向分布。` : '当前未形成足够的销售区域结构数据。',
                tone: 'warning' as const,
            },
            {
                title: 'AI 判断',
                description: (focusCategory === 'all' && focusModel === 'all' && focusRegion === 'all')
                    ? '流向图按销售区域→生产基地→最终流向三层讲述，先看整体，再通过顶部筛选切单品或单一区域。'
                    : `当前已应用全局筛选：${focusCategory !== 'all' ? `品类[${focusCategory}] ` : ''}${focusModel !== 'all' ? `型号[${focusModel}] ` : ''}${focusRegion !== 'all' ? `区域[${focusRegion}]` : ''}，全页同口径联动。`,
                tone: 'info' as const,
            },
            {
                title: '建议动作',
                description: topL2
                    ? `先看整体结构，再点击热力矩阵中的 ${topL2.model_spec_name} 切到单品筛选，最后下钻到 ${topL3 ? `${topL3.customer_type} 对应流向` : '最终流向'}。`
                    : '先补齐品种与最终流向字段，再联调热力矩阵和三层流向图。',
                tone: 'success' as const,
            },
        ];
    }, [focusCategory, focusModel, focusRegion, globalFilteredL2, globalFilteredL3, regionRankRows]);

    const productStructureOption = useMemo(() => {
        const map = new Map<string, number>();
        salesRows.forEach((row) => {
            map.set(row.product, (map.get(row.product) || 0) + row.sales);
        });
        const data = [...map.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([name, value], index) => ({
                name,
                value: Number(value.toFixed(0)),
                itemStyle: { color: ['#2b6cb0', '#4a8dcc', '#7fb0e3', '#9ec1e5', '#cfe0f3', '#e7f0fa'][index % 6] },
            }));
        return {
            tooltip: { trigger: 'item' },
            series: [
                {
                    type: 'pie',
                    radius: ['40%', '70%'],
                    itemStyle: { borderRadius: 8, borderColor: '#fff', borderWidth: 2 },
                    data,
                },
            ],
        };
    }, [salesRows]);

    const drillContext = useMemo<DrillContext>(() => ({
        level: 'L1',
        summary: `当前位于销售监控页，聚焦 ${globalYear}年${globalMonth}月 销量、收入、均价、计划达成率与三层流向结构。`,
        metrics: [
            `销售总量 ${toWanTon(salesVolume)} 万吨`,
            `销售金额 ${(salesRevenue / 10000).toFixed(2)} 万元`,
            `销售均价 ${avgPrice.toFixed(2)} 元/吨`,
            `计划达成率 ${planCompletion.toFixed(1)}%`,
        ],
        detailCount: globalFilteredL2.length + globalFilteredL3.length,
        city: focusRegion === 'all' ? undefined : focusRegion,
        product: focusModel !== 'all' ? focusModel : (focusCategory === 'all' ? undefined : focusCategory),
        tab: 'sales',
        grain: 'month',
        globalYear,
        globalMonth,
        topMenu: 'AI价策智联',
        subMenu: '销售监控',
    }), [avgPrice, focusCategory, focusModel, focusRegion, globalFilteredL2.length, globalFilteredL3.length, globalMonth, globalYear, planCompletion, salesRevenue, salesVolume]);

    if (loading) {
        return <Skeleton active paragraph={{ rows: 10 }} />;
    }

    return (
        <Space direction="vertical" size={18} style={{ width: '100%', padding: 16 }}>
            {(focusRegion !== 'all' || focusCategory !== 'all' || focusModel !== 'all') ? (
                <Alert
                    type="info"
                    showIcon
                    style={{ borderRadius: 18 }}
                    message={`当前已应用全局筛选：${focusCategory !== 'all' ? `品类[${focusCategory}] ` : ''}${focusModel !== 'all' ? `型号[${focusModel}] ` : ''}${focusRegion !== 'all' ? `区域[${focusRegion}]` : ''}。图表与表格同口径变化。`}
                />
            ) : null}

            <div className="cement-filter-bar" style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center', padding: '0 8px' }}>
                <Space>
                    <Text type="secondary">品类筛选</Text>
                    <Select
                        value={focusCategory}
                        style={{ width: 120 }}
                        options={[
                            { label: '全部', value: 'all' },
                            { label: '袋', value: '袋' },
                            { label: '散', value: '散' },
                            { label: '熟料', value: '熟料' },
                        ]}
                        onChange={(val) => {
                            const next = new URLSearchParams(searchParams);
                            next.set('category', val);
                            next.set('model', 'all'); // reset model
                            setSearchParams(next, { replace: true });
                        }}
                    />
                </Space>
                <Space>
                    <Text type="secondary">型号筛选</Text>
                    <Select
                        value={focusModel}
                        style={{ width: 180 }}
                        options={[
                            { label: '默认全部', value: 'all' },
                            ...filteredModels.map((m) => ({ label: m, value: m }))
                        ]}
                        onChange={(val) => {
                            const next = new URLSearchParams(searchParams);
                            next.set('model', val);
                            setSearchParams(next, { replace: true });
                        }}
                    />
                </Space>
                <Space>
                    <Text type="secondary">区域筛选</Text>
                    <Select
                        value={focusRegion}
                        style={{ width: 160 }}
                        showSearch
                        options={[
                            { label: '全部区域', value: 'all' },
                            ...uniqueRegions.map((r) => ({ label: r, value: r }))
                        ]}
                        onChange={(val) => {
                            const next = new URLSearchParams(searchParams);
                            next.set('region', val);
                            setSearchParams(next, { replace: true });
                        }}
                    />
                </Space>
                {(focusRegion !== 'all' || focusCategory !== 'all' || focusModel !== 'all') && (
                    <Button 
                        type="link" 
                        onClick={() => {
                            const next = new URLSearchParams(searchParams);
                            next.delete('category');
                            next.delete('model');
                            next.delete('region');
                            setSearchParams(next, { replace: true });
                        }}
                    >
                        重置筛选
                    </Button>
                )}
            </div>

            <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="销售总量" value={toWanTon(salesVolume)} precision={2} suffix="万吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="销售金额" value={salesRevenue / 10000} precision={2} suffix="万元" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="销售均价" value={avgPrice} precision={2} suffix="元/吨" /></Card></Col>
                <Col xs={24} sm={12} xl={6}><Card className="cement-glass-card cement-kpi-card"><Statistic title="计划达成率" value={planCompletion} precision={1} suffix="%" /></Card></Col>
            </Row>

            <InsightCards
                items={salesInsight}
                extra={<AnalysisAssistantEntry drillContext={drillContext} tooltipTitle="销售助手" drawerTitle="销售助手" />}
            />

            <Row gutter={[16, 16]}>
                <Col xs={24} xl={16}>
                    <Card
                        className="cement-glass-card"
                        title="区域-品种热力矩阵"
                        extra={(
                            <Segmented
                                size="small"
                                value={heatMetric}
                                onChange={(value) => setHeatMetric(value as HeatMetric)}
                                options={[
                                    { label: '价', value: 'price' },
                                    { label: '量', value: 'volume' },
                                    { label: '金额', value: 'amount' },
                                ]}
                            />
                        )}
                    >
                        {salesRows.length ? (
                            <ReactECharts
                                option={regionHeatMapOption}
                                style={{ height: 400 }}
                                onEvents={{
                                    click: (params: any) => {
                                        const productIndex = Number(params.value?.[0]);
                                        const regionIndex = Number(params.value?.[1]);
                                        const product = heatmapProducts[productIndex];
                                        const region = heatmapRegions[regionIndex];
                                        if (!product) return;
                                        syncProductFocus(product, region);
                                    },
                                }}
                            />
                        ) : (
                            <Empty description="暂无区域-品种结构数据，上传销售明细后即可展示热力矩阵。" />
                        )}
                    </Card>
                </Col>
                <Col xs={24} xl={8}>
                    <Card className="cement-glass-card" title="区域销量排名">
                        {regionRankRows.length ? (
                            <ReactECharts
                                option={{
                                    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                                    grid: { left: 90, right: 18, top: 16, bottom: 18 },
                                    xAxis: { type: 'value' },
                                    yAxis: { type: 'category', data: [...regionRankRows].reverse().map((item) => item.region), axisLabel: { color: '#5f728c' } },
                                    series: [{
                                        type: 'bar',
                                        data: [...regionRankRows].reverse().map((item) => item.sales),
                                        itemStyle: { color: '#2b6cb0', borderRadius: [0, 10, 10, 0] },
                                        label: { show: true, position: 'right', formatter: ({ value }: any) => `${toWanTon(value)} 万吨` },
                                    }],
                                }}
                                style={{ height: 400 }}
                            />
                        ) : (
                            <Empty description="暂无区域排名数据" />
                        )}
                    </Card>
                </Col>
            </Row>

            <Row gutter={[16, 16]}>
                <Col xs={24} xl={14}>
                    <Card
                        className="cement-glass-card"
                        title="流向图"
                        extra={(
                            <Tag className="cement-soft-tag">
                                出货组织 {sankeyBaseSummary.rawBaseCount} 个 / 标准基地映射 {sankeyBaseSummary.standardBaseCount} 个
                            </Tag>
                        )}
                    >
                        {sankeySourceRows.length ? (
                            <>
                                <Space size={8} wrap style={{ marginBottom: 12 }}>
                                    <Tag className="cement-soft-tag">客户</Tag>
                                    <Tag className="cement-soft-tag">销售区域</Tag>
                                    <Tag className="cement-soft-tag">生产基地（出货组织）</Tag>
                                </Space>
                                <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                                    当前流向图按客户 → 销售区域 → 生产基地展示；点击销售区域节点可直接聚焦该区域下的客户与基地流向。
                                </Text>
                                <ReactECharts
                                    option={sankeyOption}
                                    style={{ height: 400 }}
                                    onEvents={{
                                        click: (params: any) => {
                                            if (params.dataType === 'node' && params.data?.depth === 1 && params.name) {
                                                syncRegionFocus(String(params.name));
                                            }
                                        },
                                    }}
                                />
                            </>
                        ) : (
                            <Empty description="暂无三层流向数据，待 A 侧补齐正式流向 contract 后即可对数。" />
                        )}
                    </Card>
                </Col>
                <Col xs={24} xl={10}>
                    <Card className="cement-glass-card" title="主力品种结构">
                        {salesRows.length ? <ReactECharts option={productStructureOption} style={{ height: 400 }} /> : <Empty description="暂无品种结构数据" />}
                    </Card>
                </Col>
            </Row>

            <Row gutter={[16, 16]}>
                <Col xs={24} xl={12}>
                    <Card className="cement-glass-card" title="L2 品种汇总">
                        <Table
                            className="cement-data-table"
                            pagination={{ pageSize: 8 }}
                            size="middle"
                            rowKey={(record) => `${record.raw_region_name}-${record.model_spec_name}`}
                            dataSource={globalFilteredL2}
                            locale={{
                                emptyText: (
                                    <Empty
                                        description={
                                            (focusRegion !== 'all' || focusCategory !== 'all' || focusModel !== 'all')
                                                ? '当前筛选条件下暂无品种汇总数据。'
                                                : '暂无品种汇总数据，请先上传销售数据。'
                                        }
                                    />
                                ),
                            }}
                            columns={[
                                { title: '销售区域', dataIndex: 'raw_region_name', key: 'raw_region_name', render: (value: string) => value || '未识别区域' },
                                { title: '品种（规格 + 型号）', dataIndex: 'model_spec_name', key: 'model_spec_name' },
                                { title: '销量(万吨)', dataIndex: 'sales_volume', key: 'sales_volume', render: (value: number) => toWanTon(value) },
                                { title: '金额(万元)', dataIndex: 'amount_total', key: 'amount_total', render: (value: number) => Number((value / 10000).toFixed(2)) },
                                { title: '均价(元/吨)', dataIndex: 'avg_price', key: 'avg_price', render: (value: number) => value.toFixed(2) },
                                {
                                    title: '穿透',
                                    key: 'action',
                                    render: (_: unknown, record: SalesL2ContractRow) => (
                                        <Button
                                            type="link"
                                            onClick={() => {
                                                syncProductFocus(record.model_spec_name, record.raw_region_name);
                                            }}
                                        >
                                            查看流向
                                        </Button>
                                    ),
                                },
                            ]}
                        />
                    </Card>
                </Col>
                <Col xs={24} xl={12}>
                    <Card className="cement-glass-card" title="L3 最终流向汇总">
                        <Table
                            className="cement-data-table"
                            pagination={{ pageSize: 8 }}
                            size="middle"
                            rowKey={(record) => `${record.raw_region_name}-${record.model_spec_name}-${record.customer_type}`}
                            dataSource={globalFilteredL3}
                            locale={{
                                emptyText: (
                                    <Empty
                                        description={
                                            (focusRegion !== 'all' || focusCategory !== 'all' || focusModel !== 'all')
                                                ? '当前筛选条件下暂无最终流向汇总数据。'
                                                : '暂无最终流向汇总数据，请先上传销售数据。'
                                        }
                                    />
                                ),
                            }}
                            columns={[
                                { title: '销售区域', dataIndex: 'raw_region_name', key: 'raw_region_name', render: (value: string) => value || '未识别区域' },
                                { title: '品种（规格 + 型号）', dataIndex: 'model_spec_name', key: 'model_spec_name' },
                                { title: '最终流向', dataIndex: 'customer_type', key: 'customer_type' },
                                { title: '销量(万吨)', dataIndex: 'sales_volume', key: 'sales_volume', render: (value: number) => toWanTon(value) },
                                { title: '金额(万元)', dataIndex: 'amount_total', key: 'amount_total', render: (value: number) => Number((value / 10000).toFixed(2)) },
                                { title: '均价(元/吨)', dataIndex: 'avg_price', key: 'avg_price', render: (value: number) => value.toFixed(2) },
                            ]}
                        />
                    </Card>
                </Col>
            </Row>
        </Space>
    );
};

export default Sales;
