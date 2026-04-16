import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Card, Col, Empty, Row, Segmented, Space, Spin, Statistic, Table, Tag, Typography, Drawer, Grid, message } from 'antd';
import fujianGeoJson from '../assets/fujian.json';
import { toWanTon } from '../lib/dashboard';
import { useNavigate, useSearchParams } from 'react-router-dom';

const { Paragraph, Text } = Typography;
const { useBreakpoint } = Grid;

export type DrillContext = {
    level: 'L1' | 'L2' | 'L3';
    city?: string;
    org?: string;
    product?: string;
    summary: string;
    metrics: string[];
    detailCount: number;
    scene?: string;
    topMenu?: string;
    subMenu?: string;
    tab?: string;
    grain?: string;
    timeRangeLabel?: string;
    globalYear?: number;
    globalMonth?: number;
    agentRoles?: string[];
    homeKpis?: Record<string, string>;
    homeDiscoveries?: Array<{ title: string; summary: string }>;
    homeJudgment?: string;
    issue?: string;
    source?: string;
    context?: string;
    risk?: string;
};

type CityRow = {
    city: string;
    avg_price: number;
    sales: number;
    inventory: number;
    plan_completion: number;
    production_output: number;
    org_count: number;
};

type OrgRow = {
    key: string;
    city: string;
    org: string;
    product: string;
    sales: number;
    avg_price: number;
    inventory: number;
    plan_completion: number;
    production_output: number;
};

type DetailRow = {
    key: string;
    city: string;
    org: string;
    order_id: string;
    biz_date: string;
    customer: string;
    arrival: string;
    product: string;
    quantity: number;
    price: number;
    amount: number;
    source: string;
};

type DashboardPayload = {
    source: string;
    province_summary: {
        avg_price: number;
        sales: number;
        inventory: number;
        plan_completion: number;
        production_output: number;
        city_count: number;
    };
    cities: CityRow[];
    orgs_by_city: Record<string, OrgRow[]>;
    details_by_scope: Record<string, DetailRow[]>;
    sales_region_products: Array<{
        key: string;
        region: string;
        city: string;
        product: string;
        sales: number;
        amount: number;
        avg_price: number;
        order_volume: number;
        plan_completion: number;
    }>;
    sales_details_by_region: Record<string, DetailRow[]>;
    sales_regions: Array<{
        name: string;
        displayName: string;
        cities: string[];
        value: number;
        avg_price: number;
        color: string;
    }>;
    production_bases: Array<{
        name: string;
        city: string;
        actual: number;
        inventory: number;
        sales: number;
        plan_completion: number;
        stock_ratio: number;
        warning_status: string;
        mill_run_rate: number;
        kiln_run_rate: number;
    }>;
    production_daily_by_base: Record<string, ProductionDailyRow[]>;
};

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

type LegacyDashboardResponse = {
    source?: string;
    grain?: string;
    period?: string;
    price_heatmap?: Array<{
        city?: string;
        price?: number;
        stock_ratio?: number;
    }>;
    province_summary?: DashboardPayload['province_summary'];
    cities?: CityRow[];
    orgs_by_city?: Record<string, OrgRow[]>;
    details_by_scope?: Record<string, DetailRow[]>;
};

type SummaryRow = {
    period?: string;
    metric_name?: string;
    org_name?: string;
    region_name?: string;
    product_name?: string;
    inventory_category?: string;
    quantity_total?: number | string;
    avg_price?: number | string;
};

type SummaryResponse = {
    rows?: SummaryRow[];
};

type DetailApiRow = {
    record_id?: string;
    record_date?: string;
    metric_name?: string;
    org_name?: string;
    region_name?: string;
    raw_region_name?: string;
    raw_org_name?: string;
    product_name?: string;
    quantity?: number | string;
    price?: number | string;
    amount?: number | string;
    customer_name?: string;
    destination?: string;
};

type DetailResponse = {
    rows?: DetailApiRow[];
};

type GeoFeature = {
    name: string;
    path: string;
    labelX: number;
    labelY: number;
};

type ProductionMarker = {
    org: string;
    city: string;
    coord: [number, number];
    production_output: number;
    inventory: number;
    sales: number;
    plan_completion: number;
    stock_ratio: number;
    warning_status: string;
    mill_run_rate: number;
    kiln_run_rate: number;
};

type ProductionDailyRow = {
    key: string;
    base: string;
    city: string;
    biz_date: string;
    quantity: number;
    source: string;
};

type QuickAlert = {
    title: string;
    content: string;
};

type RegionSelectorState = {
    visible: boolean;
    x: number;
    y: number;
    city: string;
    candidates: string[];
};

type FujianMapProps = {
    refreshKey: number;
    onContextChange: (context: DrillContext) => void;
    grain: string;
    tab: string;
    compactOverview?: boolean;
    globalYear?: number;
    globalMonth?: number;
};

const FALLBACK_ORG_ROWS: OrgRow[] = [
    { key: '福州市-福州炼石', city: '福州市', org: '福州炼石', product: 'P.O 42.5', sales: 1280, avg_price: 423, inventory: 86500, plan_completion: 0.93, production_output: 1360 },
    { key: '南平市-福建永安建福', city: '南平市', org: '福建永安建福', product: 'P.O 42.5R', sales: 980, avg_price: 413, inventory: 79200, plan_completion: 0.9, production_output: 1180 },
    { key: '宁德市-宁德建福', city: '宁德市', org: '宁德建福', product: 'P.C 42.5', sales: 1160, avg_price: 417, inventory: 75800, plan_completion: 0.95, production_output: 1090 },
    { key: '三明市-安砂建福', city: '三明市', org: '安砂建福', product: 'P.O 52.5', sales: 890, avg_price: 404, inventory: 82100, plan_completion: 0.88, production_output: 1240 },
    { key: '莆田市-泉州建福-1', city: '莆田市', org: '泉州建福', product: 'M32.5', sales: 910, avg_price: 409, inventory: 80100, plan_completion: 0.89, production_output: 980 },
    { key: '泉州市-泉州建福', city: '泉州市', org: '泉州建福', product: 'P.O 42.5', sales: 1340, avg_price: 418, inventory: 80100, plan_completion: 0.92, production_output: 1420 },
    { key: '厦门市-泉州建福', city: '厦门市', org: '泉州建福', product: 'P.O 42.5R', sales: 1040, avg_price: 428, inventory: 80100, plan_completion: 0.91, production_output: 970 },
    { key: '漳州市-泉州建福', city: '漳州市', org: '泉州建福', product: '熟料', sales: 860, avg_price: 406, inventory: 80100, plan_completion: 0.87, production_output: 1010 },
    { key: '龙岩市-福建永安建福', city: '龙岩市', org: '福建永安建福', product: 'P.C 42.5', sales: 930, avg_price: 401, inventory: 79200, plan_completion: 0.86, production_output: 1030 },
];

const FALLBACK_CITY_ORDER = ['南平市', '宁德市', '福州市', '三明市', '莆田市', '泉州市', '厦门市', '漳州市', '龙岩市'];
const MAP_WIDTH = 880;
const MAP_HEIGHT = 700;
const MAP_PADDING = 28;
const CITY_LAYOUT: Array<{ city: string; left: string; top: string }> = [
    { city: '南平市', left: '22%', top: '14%' },
    { city: '宁德市', left: '62%', top: '10%' },
    { city: '福州市', left: '62%', top: '28%' },
    { city: '三明市', left: '28%', top: '34%' },
    { city: '莆田市', left: '56%', top: '40%' },
    { city: '泉州市', left: '58%', top: '54%' },
    { city: '厦门市', left: '50%', top: '70%' },
    { city: '漳州市', left: '36%', top: '74%' },
    { city: '龙岩市', left: '18%', top: '68%' },
];
const REGION_COLOR_MAP: Record<string, string> = {
    安砂销售部: '#1f5d99',
    福州北销售区域: '#2b6cb0',
    福州南销售区域: '#4a8dcc',
    南平销售区域: '#597ef7',
    宁德销售区域: '#7fb0e3',
    泉州销售区域: '#2b6cb0',
    三明销售区域: '#1f5d99',
    厦漳销售区域: '#4c8dff',
    莆田销售区域: '#5b93d8',
};
const SALES_REGION_ORDER = ['福州北销售区域', '福州南销售区域', '南平销售区域', '宁德销售区域', '三明销售区域', '安砂销售部', '莆田销售区域', '泉州销售区域', '厦漳销售区域'];
const SALES_CITY_CANDIDATES: Record<string, string[]> = {
    '福州市': ['福州北销售区域', '福州南销售区域'],
    '三明市': ['三明销售区域', '安砂销售部'],
    '厦门市': ['厦漳销售区域'],
    '漳州市': ['厦漳销售区域'],
};
const BASE_COORDS: Record<string, [number, number]> = {
    '安砂建福': [117.47, 26.72],
    '福建永安建福': [117.37, 25.98],
    '永安建福': [117.37, 25.98],
    '顺昌炼石': [117.81, 26.8],
    '福州炼石': [119.31, 26.08],
    '宁德建福': [119.53, 26.66],
    '泉州建福': [118.67, 24.88],
};

const toNumber = (value: number | string | undefined) => {
    if (typeof value === 'string') {
        const normalized = value.replace(/,/g, '').trim();
        if (!normalized) return 0;
        const parsed = Number(normalized);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

const getMetricColor = (ratio: number) => {
    if (ratio < 0.2) return '#e7f0fa';
    if (ratio < 0.4) return '#cfe0f3';
    if (ratio < 0.6) return '#9ec1e5';
    if (ratio < 0.8) return '#6fa1d6';
    return '#2b6cb0';
};

const getProductionMetricColor = (ratio: number) => {
    if (ratio < 0.2) return '#edf4fb';
    if (ratio < 0.4) return '#dbe8f5';
    if (ratio < 0.6) return '#b9d3f0';
    if (ratio < 0.8) return '#7fb0e3';
    return '#2b6cb0';
};

const regionToCity = (regionName?: string) => {
    const raw = (regionName || '').replace(/市/g, '').trim();
    const mapping: Record<string, string> = {
        福州: '福州市',
        南平: '南平市',
        宁德: '宁德市',
        三明: '三明市',
        莆田: '莆田市',
        泉州: '泉州市',
        厦漳: '厦门市',
        厦门: '厦门市',
        漳州: '漳州市',
        龙岩: '龙岩市',
    };
    return mapping[raw] || mapping[`${raw}`] || '';
};

const parseSalesDepartmentCities = (regionName?: string) => {
    const raw = (regionName || '').trim();
    const cities: string[] = [];
    if (raw.includes('福州')) cities.push('福州市');
    if (raw.includes('南平')) cities.push('南平市');
    if (raw.includes('宁德')) cities.push('宁德市');
    if (raw.includes('莆田')) cities.push('莆田市');
    if (raw.includes('泉州')) cities.push('泉州市');
    if (raw.includes('三明') || raw.includes('安砂')) cities.push('三明市');
    if (raw.includes('厦漳')) {
        cities.push('厦门市');
        cities.push('漳州市');
    }
    return [...new Set(cities)];
};

const normalizeRawSalesRegionName = (regionName?: string) => {
    const raw = (regionName || '').trim();
    if (!raw) {
        return '';
    }
    if (raw.includes('福州北')) return '福州北销售区域';
    if (raw.includes('福州南')) return '福州南销售区域';
    if (raw.includes('南平')) return '南平销售区域';
    if (raw.includes('宁德')) return '宁德销售区域';
    if (raw.includes('莆田')) return '莆田销售区域';
    if (raw.includes('泉州')) return '泉州销售区域';
    if (raw.includes('三明')) return '三明销售区域';
    if (raw.includes('安砂')) return '安砂销售部';
    if (raw.includes('厦漳')) return '厦漳销售区域';
    if (SALES_REGION_ORDER.includes(raw)) {
        return raw;
    }
    return '';
};

const getSalesRegionDisplayName = (regionName?: string) => {
    const normalized = normalizeRawSalesRegionName(regionName);
    if (!normalized) {
        return '';
    }
    return normalized.replace('销售区域', '');
};

const getProductionBaseShortLabel = (base: string) => {
    if (base.includes('福州炼石')) return '福炼';
    if (base.includes('福建永安建福') || base.includes('永安建福')) return '永安';
    if (base.includes('安砂建福')) return '安砂';
    if (base.includes('宁德建福')) return '宁德';
    if (base.includes('泉州建福')) return '泉州';
    return base.replace('建福', '').replace('市', '').slice(0, 4);
};

const normalizeProductionBase = (orgName?: string) => {
    const raw = (orgName || '').trim();
    if (!raw || /总计/.test(raw)) {
        return '';
    }
    const aliasMap: Record<string, string> = {
        福炼: '福州炼石',
        永安建福: '福建永安建福',
        福建永安建福: '福建永安建福',
        安砂建福: '安砂建福',
        福州炼石: '福州炼石',
        宁德建福: '宁德建福',
        泉州建福: '泉州建福',
    };
    return aliasMap[raw] || raw;
};

const collectGeoBounds = (geoJson: any) => {
    const features = Array.isArray(geoJson?.features) ? geoJson.features : [];
    const points: Array<[number, number]> = [];

    const visitPoints = (coords: any) => {
        if (!Array.isArray(coords)) {
            return;
        }
        if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
            points.push([coords[0], coords[1]]);
            return;
        }
        coords.forEach(visitPoints);
    };

    features.forEach((feature: any) => visitPoints(feature?.geometry?.coordinates));
    if (!points.length) {
        return [];
    }

    const lngs = points.map((point) => point[0]);
    const lats = points.map((point) => point[1]);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const scale = Math.min(
        (MAP_WIDTH - MAP_PADDING * 2) / Math.max(maxLng - minLng, 1),
        (MAP_HEIGHT - MAP_PADDING * 2) / Math.max(maxLat - minLat, 1),
    );
    const offsetX = (MAP_WIDTH - (maxLng - minLng) * scale) / 2;
    const offsetY = (MAP_HEIGHT - (maxLat - minLat) * scale) / 2;

    return { features, minLng, maxLng, minLat, maxLat, scale, offsetX, offsetY };
};

const GEO_BOUNDS = collectGeoBounds(fujianGeoJson);

const projectGeoPoint = ([lng, lat]: [number, number]) => ({
    x: GEO_BOUNDS.offsetX + (lng - GEO_BOUNDS.minLng) * GEO_BOUNDS.scale,
    y: GEO_BOUNDS.offsetY + (GEO_BOUNDS.maxLat - lat) * GEO_BOUNDS.scale,
});

const extractGeoFeatures = (geoJson: any): GeoFeature[] => {
    const features = Array.isArray(geoJson?.features) ? geoJson.features : [];
    const polygonToPath = (polygon: Array<Array<[number, number]>>) => {
        return polygon
            .map((ring) => ring.map((point, index) => {
                const projected = projectGeoPoint(point);
                return `${index === 0 ? 'M' : 'L'}${projected.x.toFixed(2)},${projected.y.toFixed(2)}`;
            }).join(' ') + ' Z')
            .join(' ');
    };

    return features.map((feature: any) => {
        const geometry = feature?.geometry || {};
        const coordinates = geometry.coordinates || [];
        const polygons = geometry.type === 'Polygon' ? [coordinates] : coordinates;
        const path = polygons.map((polygon: Array<Array<[number, number]>>) => polygonToPath(polygon)).join(' ');
        const centroid = feature?.properties?.centroid || feature?.properties?.center || [GEO_BOUNDS.minLng, GEO_BOUNDS.minLat];
        const label = projectGeoPoint([centroid[0], centroid[1]]);
        return {
            name: feature?.properties?.name || '未命名区域',
            path,
            labelX: label.x,
            labelY: label.y,
        };
    });
};

const SVG_MAP_FEATURES = extractGeoFeatures(fujianGeoJson);

const buildFallbackDetails = (): DetailRow[] => {
    return FALLBACK_ORG_ROWS.flatMap((row, index) => (
        [0, 1].map((offset) => {
            const quantity = Number((row.sales * (0.36 + offset * 0.08)).toFixed(2));
            const price = Number((row.avg_price + offset * 3).toFixed(2));
            return {
                key: `${row.city}-${row.org}-${offset + 1}`,
                city: row.city,
                org: row.org,
                order_id: `DEMO-${String(index + 1).padStart(2, '0')}${offset + 1}`,
                biz_date: `2025-12-${String(10 + index + offset).padStart(2, '0')}`,
                customer: `${row.city.replace('市', '')}重点客户${offset + 1}`,
                arrival: `${row.city.replace('市', '')}核心工地${offset + 1}`,
                product: row.product,
                quantity,
                price,
                amount: Number((quantity * price).toFixed(2)),
                source: 'mock',
            };
        })
    ));
};

const buildProvinceSummary = (cities: CityRow[]) => {
    const cityCount = cities.length || 1;
    const avgPrice = cities.reduce((sum, row) => sum + row.avg_price, 0) / cityCount;
    const sales = cities.reduce((sum, row) => sum + row.sales, 0);
    const inventory = cities.reduce((sum, row) => sum + row.inventory, 0);
    const planCompletion = cities.reduce((sum, row) => sum + row.plan_completion, 0) / cityCount;
    const productionOutput = cities.reduce((sum, row) => sum + row.production_output, 0);
    return {
        avg_price: Number(avgPrice.toFixed(2)),
        sales: Number(sales.toFixed(2)),
        inventory: Number(inventory.toFixed(2)),
        plan_completion: Number(planCompletion.toFixed(4)),
        production_output: Number(productionOutput.toFixed(2)),
        city_count: cities.length,
    };
};

const buildFallbackDashboard = (): DashboardPayload => {
    const orgsByCity = FALLBACK_ORG_ROWS.reduce<Record<string, OrgRow[]>>((acc, row) => {
        acc[row.city] = [...(acc[row.city] || []), row];
        return acc;
    }, {});

    const cities = FALLBACK_CITY_ORDER.map((city) => {
        const rows = orgsByCity[city] || [];
        const orgCount = rows.length || 1;
        return {
            city,
            avg_price: Number((rows.reduce((sum, row) => sum + row.avg_price, 0) / orgCount).toFixed(2)),
            sales: Number(rows.reduce((sum, row) => sum + row.sales, 0).toFixed(2)),
            inventory: Number(rows.reduce((sum, row) => sum + row.inventory, 0).toFixed(2)),
            plan_completion: Number((rows.reduce((sum, row) => sum + row.plan_completion, 0) / orgCount).toFixed(4)),
            production_output: Number(rows.reduce((sum, row) => sum + row.production_output, 0).toFixed(2)),
            org_count: rows.length,
        };
    });

    const detailsByScope = buildFallbackDetails().reduce<Record<string, DetailRow[]>>((acc, row) => {
        const scope = `${row.city}::${row.org}`;
        acc[scope] = [...(acc[scope] || []), row];
        return acc;
    }, {});

    return {
        source: 'mock',
        province_summary: buildProvinceSummary(cities),
        cities,
        orgs_by_city: orgsByCity,
        details_by_scope: detailsByScope,
        sales_regions: [
            { name: '泉州销售区域', displayName: '泉州', cities: ['泉州市'], value: 162623.19, avg_price: 223.0, color: REGION_COLOR_MAP['泉州销售区域'] },
            { name: '福州北销售区域', displayName: '福州北', cities: ['福州市'], value: 125772.67, avg_price: 256.3, color: REGION_COLOR_MAP['福州北销售区域'] },
            { name: '南平销售区域', displayName: '南平', cities: ['南平市'], value: 86625.27, avg_price: 223.53, color: REGION_COLOR_MAP['南平销售区域'] },
            { name: '莆田销售区域', displayName: '莆田', cities: ['莆田市'], value: 74942.02, avg_price: 306.13, color: REGION_COLOR_MAP['莆田销售区域'] },
            { name: '福州南销售区域', displayName: '福州南', cities: ['福州市'], value: 62777.53, avg_price: 248.6, color: REGION_COLOR_MAP['福州南销售区域'] },
            { name: '宁德销售区域', displayName: '宁德', cities: ['宁德市'], value: 54010.58, avg_price: 219.93, color: REGION_COLOR_MAP['宁德销售区域'] },
            { name: '厦漳销售区域', displayName: '厦漳', cities: ['厦门市', '漳州市'], value: 52908.9, avg_price: 230.0, color: REGION_COLOR_MAP['厦漳销售区域'] },
            { name: '三明销售区域', displayName: '三明', cities: ['三明市'], value: 52183.87, avg_price: 234.04, color: REGION_COLOR_MAP['三明销售区域'] },
            { name: '安砂销售部', displayName: '安砂', cities: ['三明市'], value: 37721.58, avg_price: 198.51, color: REGION_COLOR_MAP['安砂销售部'] },
        ],
        sales_region_products: [
            { key: '泉州销售区域::P.O 42.5', region: '泉州销售区域', city: '泉州市', product: 'P.O 42.5', sales: 111768.17, amount: 23294385.17, avg_price: 208.42, order_volume: 120000, plan_completion: 0.9314 },
            { key: '福州北销售区域::P.O 42.5', region: '福州北销售区域', city: '福州市', product: 'P.O 42.5', sales: 94072.27, amount: 24244862.84, avg_price: 257.73, order_volume: 101000, plan_completion: 0.9314 },
            { key: '南平销售区域::P.O 42.5', region: '南平销售区域', city: '南平市', product: 'P.O 42.5', sales: 64890.51, amount: 13982712.07, avg_price: 215.48, order_volume: 70000, plan_completion: 0.9270 },
            { key: '莆田销售区域::P.O 42.5', region: '莆田销售区域', city: '莆田市', product: 'P.O 42.5', sales: 43831.98, amount: 13152943.05, avg_price: 300.08, order_volume: 47000, plan_completion: 0.9326 },
            { key: '福州南销售区域::P.O 42.5', region: '福州南销售区域', city: '福州市', product: 'P.O 42.5', sales: 46514.23, amount: 11306768.65, avg_price: 243.08, order_volume: 50000, plan_completion: 0.9303 },
            { key: '宁德销售区域::P.O 42.5', region: '宁德销售区域', city: '宁德市', product: 'P.O 42.5', sales: 46112.89, amount: 9911561.9, avg_price: 214.94, order_volume: 49000, plan_completion: 0.9411 },
            { key: '厦漳销售区域::P.O 42.5', region: '厦漳销售区域', city: '厦门市/漳州市', product: 'P.O 42.5', sales: 43417.81, amount: 9612414.37, avg_price: 221.39, order_volume: 46000, plan_completion: 0.9439 },
            { key: '三明销售区域::P.O 42.5', region: '三明销售区域', city: '三明市', product: 'P.O 42.5', sales: 34551.97, amount: 7699162.2, avg_price: 222.83, order_volume: 37000, plan_completion: 0.9338 },
            { key: '安砂销售部::P.O 42.5R', region: '安砂销售部', city: '三明市', product: 'P.O 42.5R', sales: 22832.32, amount: 4421264.6, avg_price: 193.64, order_volume: 24000, plan_completion: 0.9513 },
        ],
        sales_details_by_region: {},
        production_bases: [
            { name: '安砂建福', city: '三明市', actual: 1240, inventory: 82100, sales: 890, plan_completion: 0.88, stock_ratio: 0.82, warning_status: '黄色预警', mill_run_rate: 91.3, kiln_run_rate: 88.6 },
            { name: '福建永安建福', city: '龙岩市', actual: 1180, inventory: 79200, sales: 980, plan_completion: 0.9, stock_ratio: 0.79, warning_status: '正常', mill_run_rate: 93.8, kiln_run_rate: 90.4 },
            { name: '福州炼石', city: '福州市', actual: 1360, inventory: 86500, sales: 1280, plan_completion: 0.93, stock_ratio: 0.87, warning_status: '黄色预警', mill_run_rate: 95.1, kiln_run_rate: 92.7 },
            { name: '宁德建福', city: '宁德市', actual: 1090, inventory: 75800, sales: 1160, plan_completion: 0.95, stock_ratio: 0.76, warning_status: '正常', mill_run_rate: 96.4, kiln_run_rate: 94.8 },
            { name: '泉州建福', city: '泉州市', actual: 1420, inventory: 80100, sales: 1340, plan_completion: 0.92, stock_ratio: 0.8, warning_status: '正常', mill_run_rate: 94.2, kiln_run_rate: 91.9 },
        ],
        production_daily_by_base: {
            '安砂建福': [
                { key: '安砂建福-2025-12-10', base: '安砂建福', city: '三明市', biz_date: '2025-12-10', quantity: 408, source: 'mock' },
                { key: '安砂建福-2025-12-11', base: '安砂建福', city: '三明市', biz_date: '2025-12-11', quantity: 412, source: 'mock' },
                { key: '安砂建福-2025-12-12', base: '安砂建福', city: '三明市', biz_date: '2025-12-12', quantity: 420, source: 'mock' },
            ],
            '福建永安建福': [
                { key: '福建永安建福-2025-12-10', base: '福建永安建福', city: '龙岩市', biz_date: '2025-12-10', quantity: 390, source: 'mock' },
                { key: '福建永安建福-2025-12-11', base: '福建永安建福', city: '龙岩市', biz_date: '2025-12-11', quantity: 396, source: 'mock' },
                { key: '福建永安建福-2025-12-12', base: '福建永安建福', city: '龙岩市', biz_date: '2025-12-12', quantity: 394, source: 'mock' },
            ],
            '福州炼石': [
                { key: '福州炼石-2025-12-10', base: '福州炼石', city: '福州市', biz_date: '2025-12-10', quantity: 448, source: 'mock' },
                { key: '福州炼石-2025-12-11', base: '福州炼石', city: '福州市', biz_date: '2025-12-11', quantity: 455, source: 'mock' },
                { key: '福州炼石-2025-12-12', base: '福州炼石', city: '福州市', biz_date: '2025-12-12', quantity: 457, source: 'mock' },
            ],
            '宁德建福': [
                { key: '宁德建福-2025-12-10', base: '宁德建福', city: '宁德市', biz_date: '2025-12-10', quantity: 356, source: 'mock' },
                { key: '宁德建福-2025-12-11', base: '宁德建福', city: '宁德市', biz_date: '2025-12-11', quantity: 365, source: 'mock' },
                { key: '宁德建福-2025-12-12', base: '宁德建福', city: '宁德市', biz_date: '2025-12-12', quantity: 369, source: 'mock' },
            ],
            '泉州建福': [
                { key: '泉州建福-2025-12-10', base: '泉州建福', city: '泉州市', biz_date: '2025-12-10', quantity: 468, source: 'mock' },
                { key: '泉州建福-2025-12-11', base: '泉州建福', city: '泉州市', biz_date: '2025-12-11', quantity: 475, source: 'mock' },
                { key: '泉州建福-2025-12-12', base: '泉州建福', city: '泉州市', biz_date: '2025-12-12', quantity: 477, source: 'mock' },
            ],
        },
    };
};

const buildTrueProvinceSummary = (
    salesDeliveryRows: SummaryRow[],
    salesOrderRows: SummaryRow[],
    inventoryRows: SummaryRow[],
    productionRows: SummaryRow[],
    fallbackCities: CityRow[],
) => {
    const sales = salesDeliveryRows.reduce((sum, row) => sum + toNumber(row.quantity_total), 0);
    const salesAmount = salesDeliveryRows.reduce((sum, row) => sum + toNumber((row as any).amount_total ?? 0), 0);
    const avgPrice = sales > 0 ? salesAmount / sales : 0;
    const orderVolume = salesOrderRows.reduce((sum, row) => sum + toNumber(row.quantity_total), 0);
    const inventory = inventoryRows.reduce((sum, row) => sum + toNumber(row.quantity_total), 0);
    const productionOutput = productionRows.reduce((sum, row) => sum + toNumber(row.quantity_total), 0);
    const cityCount = fallbackCities.length;
    return {
        avg_price: Number(avgPrice.toFixed(2)),
        sales: Number(sales.toFixed(2)),
        inventory: Number(inventory.toFixed(2)),
        plan_completion: orderVolume > 0 ? Number((sales / orderVolume).toFixed(4)) : 0,
        production_output: Number(productionOutput.toFixed(2)),
        city_count: cityCount,
    };
};

const buildLegacyDashboard = (
    dashboardData?: LegacyDashboardResponse,
    summaryRows: SummaryRow[] = [],
    detailRows: DetailApiRow[] = [],
    inventoryDomainRows: Array<Record<string, any>> = [],
): DashboardPayload => {
    if (dashboardData?.cities && dashboardData?.province_summary && dashboardData.orgs_by_city && dashboardData.details_by_scope) {
        const fallback = buildFallbackDashboard();
        const provinceSummary = buildTrueProvinceSummary(
            latestSalesDeliveryRows,
            latestSalesOrderRows,
            latestInventoryRows,
            latestProductionRows,
            cities,
        );
        return {
            source: dashboardData.source || 'uploaded',
            province_summary: provinceSummary,
            cities: dashboardData.cities,
            orgs_by_city: dashboardData.orgs_by_city,
            details_by_scope: dashboardData.details_by_scope,
            sales_region_products: fallback.sales_region_products,
            sales_details_by_region: fallback.sales_details_by_region,
            sales_regions: fallback.sales_regions,
            production_bases: fallback.production_bases,
            production_daily_by_base: fallback.production_daily_by_base,
        };
    }

    const base = buildFallbackDashboard();
    const heatMap = new Map((dashboardData?.price_heatmap || []).map((row) => [row.city || '', row]));
    const latestSalesPeriod = [...new Set(summaryRows.filter((row) => ['sales_delivery', 'sales_order_actual'].includes(row.metric_name || '')).map((row) => row.period || ''))].sort().pop();
    const latestInventoryPeriod = [...new Set(summaryRows.filter((row) => row.metric_name === 'inventory_balance').map((row) => row.period || ''))].sort().pop();
    const latestProductionPeriod = [...new Set(summaryRows.filter((row) => row.metric_name === 'daily_sales_quantity').map((row) => row.period || '')).sort()].pop();
    const latestSalesRows = summaryRows.filter((row) => ['sales_delivery', 'sales_order_actual'].includes(row.metric_name || '') && (!latestSalesPeriod || row.period === latestSalesPeriod));
    const latestSalesDeliveryRows = latestSalesRows.filter((row) => row.metric_name === 'sales_delivery');
    const latestSalesOrderRows = latestSalesRows.filter((row) => row.metric_name === 'sales_order_actual');
    const salesDeliveryDetailRows = detailRows.filter((row) => row.metric_name === 'sales_delivery');
    const salesOrderDetailRows = detailRows.filter((row) => row.metric_name === 'sales_order_actual');
    const latestInventoryRows = summaryRows.filter((row) => row.metric_name === 'inventory_balance' && (!latestInventoryPeriod || row.period === latestInventoryPeriod));
    const latestProductionRows = summaryRows.filter((row) => row.metric_name === 'daily_sales_quantity' && (!latestProductionPeriod || row.period === latestProductionPeriod));
    const latestMillRatePeriod = [...new Set(summaryRows.filter((row) => row.metric_name === 'mill_run_rate_plan').map((row) => row.period || ''))].sort().pop();
    const latestKilnRatePeriod = [...new Set(summaryRows.filter((row) => row.metric_name === 'kiln_run_rate_plan').map((row) => row.period || ''))].sort().pop();
    const latestMillRateRows = summaryRows.filter((row) => row.metric_name === 'mill_run_rate_plan' && (!latestMillRatePeriod || row.period === latestMillRatePeriod));
    const latestKilnRateRows = summaryRows.filter((row) => row.metric_name === 'kiln_run_rate_plan' && (!latestKilnRatePeriod || row.period === latestKilnRatePeriod));

    const fallbackOrgMap = new Map(FALLBACK_ORG_ROWS.map((row) => [`${row.city}::${row.org}`, row]));
    const inventoryMap = new Map<string, number>();
    latestInventoryRows.forEach((row) => {
        const city = regionToCity(row.region_name);
        const org = row.org_name || '';
        if (!city || !org) {
            return;
        }
        const key = `${city}::${org}`;
        inventoryMap.set(key, (inventoryMap.get(key) || 0) + toNumber(row.quantity_total));
    });

    const productionMap = new Map<string, number>();
    latestProductionRows.forEach((row) => {
        const city = regionToCity(row.region_name);
        const org = row.org_name || '';
        if (!city || !org) {
            return;
        }
        const key = `${city}::${org}`;
        productionMap.set(key, (productionMap.get(key) || 0) + toNumber(row.quantity_total));
    });

    const salesCityMap = new Map<string, number>();
    salesDeliveryDetailRows.forEach((row) => {
        const normalizedRegion = normalizeRawSalesRegionName(row.raw_region_name || row.region_name);
        if (!normalizedRegion) {
            return;
        }
        const cities = parseSalesDepartmentCities(normalizedRegion);
        const sales = toNumber(row.quantity);
        cities.forEach((city) => {
            salesCityMap.set(city, (salesCityMap.get(city) || 0) + sales);
        });
    });
    const salesRegionMap = new Map<string, { value: number; weightedPrice: number; cities: string[] }>();
    const salesRegionProductMap = new Map<string, { region: string; city: string; product: string; sales: number; amount: number; weightedPrice: number; orderVolume: number }>();
    salesDeliveryDetailRows.forEach((row) => {
        const region = normalizeRawSalesRegionName(row.raw_region_name || row.region_name);
        if (!region) {
            return;
        }
        const current = salesRegionMap.get(region) || { value: 0, weightedPrice: 0, cities: parseSalesDepartmentCities(region) };
        const sales = toNumber(row.quantity);
        const amount = toNumber(row.amount);
        const price = amount > 0 && sales > 0 ? amount / sales : toNumber(row.price);
        current.value += sales;
        current.weightedPrice += sales * price;
        salesRegionMap.set(region, current);
        const product = String(row.product_name || '未识别型号');
        const productKey = `${region}::${product}`;
        const productCurrent = salesRegionProductMap.get(productKey) || {
            region,
            city: parseSalesDepartmentCities(region).join('/'),
            product,
            sales: 0,
            amount: 0,
            weightedPrice: 0,
            orderVolume: 0,
        };
        productCurrent.sales += sales;
        productCurrent.amount += amount;
        productCurrent.weightedPrice += sales * price;
        salesRegionProductMap.set(productKey, productCurrent);
    });
    salesOrderDetailRows.forEach((row) => {
        const region = normalizeRawSalesRegionName(row.raw_region_name || row.region_name);
        if (!region) {
            return;
        }
        const product = String(row.product_name || '未识别型号');
        const productKey = `${region}::${product}`;
        const productCurrent = salesRegionProductMap.get(productKey) || {
            region,
            city: parseSalesDepartmentCities(region).join('/'),
            product,
            sales: 0,
            amount: 0,
            weightedPrice: 0,
            orderVolume: 0,
        };
        productCurrent.orderVolume += toNumber(row.quantity);
        salesRegionProductMap.set(productKey, productCurrent);
    });
    const inventoryProfileMap = new Map<string, { stock_ratio: number; warning_status: string }>();
    inventoryDomainRows.forEach((row) => {
        const base = normalizeProductionBase(String(row.org_name || ''));
        if (!base) {
            return;
        }
        inventoryProfileMap.set(base, {
            stock_ratio: toNumber(row.stock_ratio),
            warning_status: String(row.warning_status || '正常'),
        });
    });
    const productionBaseMap = new Map<string, {
        actual: number;
        inventory: number;
        sales: number;
        city: string;
        stock_ratio: number;
        warning_status: string;
        mill_run_rate: number;
        kiln_run_rate: number;
    }>();
    const productionDailyByBase: Record<string, ProductionDailyRow[]> = {};
    latestProductionRows.forEach((row) => {
        const base = normalizeProductionBase(row.org_name);
        if (!base || !BASE_COORDS[base]) {
            return;
        }
        const inventoryProfile = inventoryProfileMap.get(base);
        const current = productionBaseMap.get(base) || {
            actual: 0,
            inventory: 0,
            sales: 0,
            city: regionToCity(row.region_name) || '福州市',
            stock_ratio: inventoryProfile?.stock_ratio || 0,
            warning_status: inventoryProfile?.warning_status || '正常',
            mill_run_rate: 0,
            kiln_run_rate: 0,
        };
        current.actual += toNumber(row.quantity_total);
        productionBaseMap.set(base, current);
    });
    latestInventoryRows.forEach((row) => {
        const base = normalizeProductionBase(row.org_name);
        if (!base || !productionBaseMap.has(base)) {
            return;
        }
        const current = productionBaseMap.get(base)!;
        current.inventory += toNumber(row.quantity_total);
        productionBaseMap.set(base, current);
    });
    latestSalesDeliveryRows.forEach((row) => {
        const base = normalizeProductionBase(row.org_name);
        if (!base || !productionBaseMap.has(base)) {
            return;
        }
        const current = productionBaseMap.get(base)!;
        current.sales += toNumber(row.quantity_total);
        productionBaseMap.set(base, current);
    });
    latestMillRateRows.forEach((row) => {
        const base = normalizeProductionBase(row.org_name);
        if (!base || !productionBaseMap.has(base)) {
            return;
        }
        const current = productionBaseMap.get(base)!;
        current.mill_run_rate = toNumber(row.quantity_total);
        productionBaseMap.set(base, current);
    });
    latestKilnRateRows.forEach((row) => {
        const base = normalizeProductionBase(row.org_name);
        if (!base || !productionBaseMap.has(base)) {
            return;
        }
        const current = productionBaseMap.get(base)!;
        current.kiln_run_rate = toNumber(row.quantity_total);
        productionBaseMap.set(base, current);
    });
    detailRows.forEach((row, index) => {
        if (row.metric_name !== 'daily_sales_quantity') {
            return;
        }
        const base = normalizeProductionBase(row.org_name);
        if (!base || !BASE_COORDS[base]) {
            return;
        }
        const city = regionToCity(row.region_name) || productionBaseMap.get(base)?.city || '福州市';
        const detail: ProductionDailyRow = {
            key: row.record_id || `${base}-${row.record_date || index}`,
            base,
            city,
            biz_date: row.record_date || '',
            quantity: Number((toNumber(row.quantity) || toNumber(row.amount) || 0).toFixed(2)),
            source: 'uploaded',
        };
        productionDailyByBase[base] = [...(productionDailyByBase[base] || []), detail]
            .sort((a, b) => a.biz_date.localeCompare(b.biz_date))
            .slice(-31);
    });

    const aggregateMap = new Map<string, { city: string; org: string; sales: number; weightedPrice: number; product: string; inventory: number; productionOutput: number; fallback: OrgRow }>();
    latestSalesDeliveryRows.forEach((row) => {
        const city = regionToCity(row.region_name);
        const org = row.org_name || '';
        if (!city || !org) {
            return;
        }
        const key = `${city}::${org}`;
        const fallback = fallbackOrgMap.get(key) || {
            key,
            city,
            org,
            product: row.product_name || '未识别产品',
            sales: 0,
            avg_price: 0,
            inventory: 75000,
            plan_completion: 0.88,
        };
        const current = aggregateMap.get(key) || {
            city,
            org,
            sales: 0,
            weightedPrice: 0,
            product: row.product_name || fallback.product,
            inventory: inventoryMap.get(key) || fallback.inventory,
            productionOutput: productionMap.get(key) || fallback.production_output,
            fallback,
        };
        const sales = toNumber(row.quantity_total);
        const price = toNumber(row.avg_price);
        current.sales += sales;
        current.weightedPrice += sales * price;
        if (sales >= current.sales || !current.product) {
            current.product = row.product_name || current.product;
        }
        current.inventory = inventoryMap.get(key) || current.inventory || fallback.inventory;
        current.productionOutput = productionMap.get(key) || current.productionOutput || fallback.production_output;
        aggregateMap.set(key, current);
    });

    const orgsByCity = { ...base.orgs_by_city };
    aggregateMap.forEach((value, key) => {
        const avgPrice = value.sales ? value.weightedPrice / value.sales : value.fallback.avg_price;
        const inventory = value.inventory || value.fallback.inventory;
        const planCompletion = Math.min(value.sales / Math.max(inventory / 80, 1), 1.18);
        const row: OrgRow = {
            key,
            city: value.city,
            org: value.org,
            product: value.product || value.fallback.product,
            sales: Number(value.sales.toFixed(2)),
            avg_price: Number(avgPrice.toFixed(2)),
            inventory: Number(inventory.toFixed(2)),
            plan_completion: Number(planCompletion.toFixed(4)),
            production_output: Number((value.productionOutput || value.fallback.production_output).toFixed(2)),
        };
        const rows = orgsByCity[value.city] || [];
        orgsByCity[value.city] = [...rows.filter((item) => item.org !== row.org), row].sort((a, b) => b.sales - a.sales);
    });

    const detailsByScope = { ...base.details_by_scope };
    const salesDetailsByRegion = { ...base.sales_details_by_region };
    const uploadedScopeMap = detailRows.reduce<Record<string, DetailRow[]>>((acc, row, index) => {
        const city = regionToCity(row.region_name);
        const org = row.org_name || '';
        if (!city || !org || row.metric_name !== 'sales_delivery') {
            return acc;
        }
        const scope = `${city}::${org}`;
        const detail: DetailRow = {
            key: row.record_id || `${scope}-${index}`,
            city,
            org,
            order_id: row.record_id || `${scope}-${index + 1}`,
            biz_date: row.record_date || '',
            customer: row.customer_name || '待识别客户',
            arrival: row.destination || city,
            product: row.product_name || '未识别产品',
            quantity: Number(toNumber(row.quantity).toFixed(2)),
            price: Number(toNumber(row.price).toFixed(2)),
            amount: Number((toNumber(row.amount) || toNumber(row.quantity) * toNumber(row.price)).toFixed(2)),
            source: 'uploaded',
        };
        acc[scope] = [...(acc[scope] || []), detail].slice(0, 12);
        return acc;
    }, {});
    const uploadedRegionDetailMap = detailRows.reduce<Record<string, DetailRow[]>>((acc, row, index) => {
        const region = normalizeRawSalesRegionName(row.raw_region_name || row.region_name);
        if (!region || row.metric_name !== 'sales_delivery') {
            return acc;
        }
        const detail: DetailRow = {
            key: row.record_id || `${region}-${index}`,
            city: parseSalesDepartmentCities(region).join('/') || '',
            org: region,
            order_id: row.record_id || `${region}-${index + 1}`,
            biz_date: row.record_date || '',
            customer: row.customer_name || '待识别客户',
            arrival: row.destination || '',
            product: row.product_name || '未识别型号',
            quantity: Number(toNumber(row.quantity).toFixed(2)),
            price: Number(toNumber(row.price).toFixed(2)),
            amount: Number((toNumber(row.amount) || toNumber(row.quantity) * toNumber(row.price)).toFixed(2)),
            source: 'uploaded',
        };
        acc[region] = [...(acc[region] || []), detail].slice(0, 60);
        return acc;
    }, {});

    Object.keys(uploadedScopeMap).forEach((scope) => {
        detailsByScope[scope] = uploadedScopeMap[scope];
    });
    Object.keys(uploadedRegionDetailMap).forEach((region) => {
        salesDetailsByRegion[region] = uploadedRegionDetailMap[region];
    });

    const cities = FALLBACK_CITY_ORDER.map((city) => {
        const rows = orgsByCity[city] || [];
        const orgCount = rows.length || 1;
        const fallbackCity = base.cities.find((item) => item.city === city)!;
        const heat = heatMap.get(city);
        const avgPrice = rows.length ? rows.reduce((sum, row) => sum + row.avg_price, 0) / orgCount : fallbackCity.avg_price;
        const salesValue = salesCityMap.size > 0
            ? (salesCityMap.get(city) || 0)
            : (rows.length ? rows.reduce((sum, row) => sum + row.sales, 0) : fallbackCity.sales);
        return {
            city,
            avg_price: Number((heat?.price || avgPrice).toFixed(2)),
            sales: Number(salesValue.toFixed(2)),
            inventory: Number((rows.length ? rows.reduce((sum, row) => sum + row.inventory, 0) : fallbackCity.inventory).toFixed(2)),
            plan_completion: Number((rows.length ? rows.reduce((sum, row) => sum + row.plan_completion, 0) / orgCount : fallbackCity.plan_completion).toFixed(4)),
            production_output: Number((rows.length ? rows.reduce((sum, row) => sum + row.production_output, 0) : fallbackCity.production_output).toFixed(2)),
            org_count: rows.length,
        };
    });

    const hasUploadedData = latestSalesRows.length > 0 || detailRows.length > 0 || (dashboardData?.price_heatmap || []).length > 0;
    const provinceSummary = buildTrueProvinceSummary(
        latestSalesDeliveryRows,
        latestSalesOrderRows,
        latestInventoryRows,
        latestProductionRows,
        cities,
    );
    return {
        source: hasUploadedData ? 'uploaded' : 'mock',
        province_summary: provinceSummary,
        cities,
        orgs_by_city: orgsByCity,
        details_by_scope: detailsByScope,
        sales_region_products: [...salesRegionProductMap.entries()].map(([key, item]) => ({
            key,
            region: item.region,
            city: item.city,
            product: item.product,
            sales: Number(item.sales.toFixed(2)),
            amount: Number(item.amount.toFixed(2)),
            avg_price: item.sales ? Number((item.weightedPrice / item.sales).toFixed(2)) : 0,
            order_volume: Number(item.orderVolume.toFixed(2)),
            plan_completion: item.orderVolume > 0 ? Number((item.sales / item.orderVolume).toFixed(4)) : 0,
        })),
        sales_details_by_region: salesDetailsByRegion,
        sales_regions: SALES_REGION_ORDER
            .filter((region) => salesRegionMap.has(region))
            .map((region) => {
                const item = salesRegionMap.get(region)!;
                return {
                    name: region,
                    displayName: getSalesRegionDisplayName(region),
                    cities: item.cities,
                    value: Number(item.value.toFixed(2)),
                    avg_price: item.value ? Number((item.weightedPrice / item.value).toFixed(2)) : 0,
                    color: REGION_COLOR_MAP[region] || '#3498DB',
                };
            }),
        production_bases: [...productionBaseMap.entries()].map(([base, item]) => ({
            name: base,
            city: item.city,
            actual: Number(item.actual.toFixed(2)),
            inventory: Number(item.inventory.toFixed(2)),
            sales: Number(item.sales.toFixed(2)),
            plan_completion: item.actual > 0 && item.sales > 0 ? Number(Math.min(item.sales / item.actual, 1.2).toFixed(4)) : 0,
            stock_ratio: Number(item.stock_ratio.toFixed(4)),
            warning_status: item.warning_status,
            mill_run_rate: Number(item.mill_run_rate.toFixed(2)),
            kiln_run_rate: Number(item.kiln_run_rate.toFixed(2)),
        })),
        production_daily_by_base: Object.keys(productionDailyByBase).length ? productionDailyByBase : base.production_daily_by_base,
    };
};

const FujianMap: React.FC<FujianMapProps> = ({ refreshKey, onContextChange, grain, tab, compactOverview, globalYear, globalMonth }) => {
    const screens = useBreakpoint();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedCity, setSelectedCity] = useState('');
    const [selectedOrg, setSelectedOrg] = useState('');
    const [selectedSalesRegion, setSelectedSalesRegion] = useState('');
    const [selectedSalesProduct, setSelectedSalesProduct] = useState('');
    const [selectedSalesCustomer, setSelectedSalesCustomer] = useState('');
    const [salesL2ContractRows, setSalesL2ContractRows] = useState<SalesL2ContractRow[]>([]);
    const [salesL3ContractRows, setSalesL3ContractRows] = useState<SalesL3ContractRow[]>([]);
    const [selectedProductionBase, setSelectedProductionBase] = useState('');
    const [drawerVisible, setDrawerVisible] = useState(false);
    const [mapMetric, setMapMetric] = useState<'sales' | 'production'>('sales');
    const [hoveredCity, setHoveredCity] = useState('');
    const [regionSelector, setRegionSelector] = useState<RegionSelectorState>({
        visible: false,
        x: 0,
        y: 0,
        city: '',
        candidates: [],
    });
    const [autoDrillApplied, setAutoDrillApplied] = useState(false);
    const salesContractHasData = salesL2ContractRows.length > 0 || salesL3ContractRows.length > 0;
    const focusRegionParam = searchParams.get('region')?.trim() || '';
    const focusProductParam = searchParams.get('product')?.trim() || '';
    const focusSceneParam = searchParams.get('scene')?.trim() || '';

    const resetSalesDrillState = () => {
        setSelectedSalesRegion('');
        setSelectedSalesProduct('');
        setSelectedSalesCustomer('');
        setDrawerVisible(false);
        setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] });
    };

    useEffect(() => {
        const loadDashboard = async () => {
            setLoading(true);
            try {
                const [dashboardResponse, summaryResponse, detailResponse, inventoryDomainResponse, salesL2ContractResponse, salesL3ContractResponse] = await Promise.allSettled([
                    axios.get<LegacyDashboardResponse>('/api/dashboard/stats', {
                        params: { grain, global_year: globalYear, global_month: globalMonth },
                        timeout: 3000,
                    }),
                    axios.get<SummaryResponse>('/api/data/summary', {
                        params: { grain, global_year: globalYear, global_month: globalMonth },
                        timeout: 3000,
                    }),
                    axios.get<DetailResponse>('/api/data/details', {
                        params: { limit: 50000, template_type: 'sales_data', global_year: globalYear, global_month: globalMonth },
                        timeout: 3000,
                    }),
                    axios.get('/api/data/domain-view', {
                        params: { domain: 'inventory', grain: 'month', global_year: globalYear, global_month: globalMonth },
                        timeout: 3000,
                    }),
                    axios.get('/api/data/sales-l2-contract', {
                        params: { global_year: globalYear, global_month: globalMonth, limit: 500 },
                        timeout: 5000,
                    }),
                    axios.get('/api/data/sales-l3-contract', {
                        params: { global_year: globalYear, global_month: globalMonth, limit: 500 },
                        timeout: 5000,
                    }),
                ]);
                const dashboardData = dashboardResponse.status === 'fulfilled' ? dashboardResponse.value.data : undefined;
                const summaryRows = summaryResponse.status === 'fulfilled' ? summaryResponse.value.data.rows || [] : [];
                const detailRows = detailResponse.status === 'fulfilled' ? detailResponse.value.data.rows || [] : [];
                const inventoryDomainRows = inventoryDomainResponse.status === 'fulfilled' ? inventoryDomainResponse.value.data?.l2_rows || [] : [];
                const salesL2Rows = salesL2ContractResponse.status === 'fulfilled' ? salesL2ContractResponse.value.data?.rows || [] : [];
                const salesL3Rows = salesL3ContractResponse.status === 'fulfilled' ? salesL3ContractResponse.value.data?.rows || [] : [];
                const hasAnyRemoteData =
                    dashboardResponse.status === 'fulfilled' ||
                    summaryResponse.status === 'fulfilled' ||
                    detailResponse.status === 'fulfilled' ||
                    inventoryDomainResponse.status === 'fulfilled' ||
                    salesL2ContractResponse.status === 'fulfilled' ||
                    salesL3ContractResponse.status === 'fulfilled';
                setDashboard(hasAnyRemoteData ? buildLegacyDashboard(dashboardData, summaryRows, detailRows, inventoryDomainRows) : buildFallbackDashboard());
                setSalesL2ContractRows(salesL2Rows);
                setSalesL3ContractRows(salesL3Rows);
            } catch (_error) {
                setDashboard(buildFallbackDashboard());
                setSalesL2ContractRows([]);
                setSalesL3ContractRows([]);
            } finally {
                setLoading(false);
            }
        };

        loadDashboard();
    }, [globalMonth, globalYear, refreshKey, grain]);

    useEffect(() => {
        resetSalesDrillState();
    }, [globalMonth, globalYear]);

    const cityMap = useMemo(() => {
        return Object.fromEntries((dashboard?.cities || []).map((row) => [row.city, row]));
    }, [dashboard]);

    const selectedCityRows = selectedCity ? dashboard?.orgs_by_city[selectedCity] || [] : [];
    const salesL2Rows = useMemo(() => {
        const sourceRegion = normalizeRawSalesRegionName(selectedSalesRegion);
        return [...salesL2ContractRows]
            .filter((row) => !sourceRegion || row.raw_region_name === sourceRegion || row.region_name === getSalesRegionDisplayName(sourceRegion))
            .map((row, index) => ({
                key: `${row.raw_region_name}::${row.model_spec_name}::${index}`,
                region: row.region_name,
                rawRegionName: row.raw_region_name,
                modelName: row.model_name,
                specName: row.spec_name,
                modelSpecName: row.model_spec_name,
                quantity: row.sales_volume,
                amount: row.amount_total,
                avg_price: row.avg_price,
                canDrill: row.can_drill,
            }))
            .sort((a, b) => b.quantity - a.quantity);
    }, [salesL2ContractRows, selectedSalesRegion]);
    const salesL3Rows = useMemo(() => {
        const sourceRegion = normalizeRawSalesRegionName(selectedSalesRegion);
        return [...salesL3ContractRows]
            .filter((row) => !sourceRegion || row.raw_region_name === sourceRegion || row.region_name === getSalesRegionDisplayName(sourceRegion))
            .filter((row) => !selectedSalesProduct || row.model_spec_name === selectedSalesProduct)
            .map((row, index) => ({
                key: `${row.raw_region_name}::${row.model_spec_name}::${row.customer_type}::${index}`,
                region: row.region_name,
                rawRegionName: row.raw_region_name,
                modelSpecName: row.model_spec_name,
                customerType: row.customer_type,
                quantity: row.sales_volume,
                amount: row.amount_total,
                avg_price: row.avg_price,
            }))
            .sort((a, b) => b.quantity - a.quantity);
    }, [salesL3ContractRows, selectedSalesProduct, selectedSalesRegion]);
    const productionL2Rows = dashboard?.production_bases || [];
    const currentLevel: 'L1' | 'L2' | 'L3' = mapMetric === 'sales'
        ? (selectedSalesProduct ? 'L3' : selectedSalesRegion ? 'L2' : 'L1')
        : (selectedProductionBase ? 'L2' : 'L1');
    const selectedCitySummary = selectedCity ? cityMap[selectedCity] : null;
    const selectedProductionBaseRow = selectedProductionBase
        ? productionL2Rows.find((row) => row.name === selectedProductionBase) || null
        : null;

    useEffect(() => {
        if (!dashboard) {
            return;
        }

        if (currentLevel === 'L1') {
            onContextChange({
                level: 'L1',
                scene: mapMetric,
                summary: `当前位于全省热力总览，覆盖 ${dashboard.province_summary.city_count} 个地市，可继续点击区域进入组织汇总。`,
                metrics: [
                    `全省均价 ${dashboard.province_summary.avg_price.toFixed(2)} 元/吨`,
                    `全省销量 ${toWanTon(dashboard.province_summary.sales)} 万吨`,
                    `组织产量 ${toWanTon(dashboard.province_summary.production_output)} 万吨`,
                    `全省库存 ${toWanTon(dashboard.province_summary.inventory).toFixed(2)} 万吨`,
                    `计划达成率 ${(dashboard.province_summary.plan_completion * 100).toFixed(1)}%`,
                ],
                detailCount: 0,
                globalYear,
                globalMonth,
            });
            return;
        }

        if (currentLevel === 'L2') {
            if (mapMetric === 'sales') {
                onContextChange({
                    level: 'L2',
                    city: selectedCity,
                    org: selectedSalesRegion,
                    scene: mapMetric,
                    summary: `${getSalesRegionDisplayName(selectedSalesRegion) || selectedSalesRegion} 已进入型号 / 规格汇总，可比较销量、金额与均价。`,
                    metrics: salesL2Rows.slice(0, 4).map((row) =>
                        `${row.modelSpecName}：销量 ${toWanTon(row.quantity)} 万吨，金额 ${(row.amount / 10000).toFixed(2)} 万元，均价 ${row.avg_price.toFixed(2)} 元/吨`,
                    ),
                    detailCount: salesL2Rows.length,
                    globalYear,
                    globalMonth,
                });
                return;
            }
            return;
        }

        if (mapMetric === 'sales') {
            onContextChange({
                level: 'L3',
                city: selectedCity,
                org: selectedSalesRegion,
                product: selectedSalesProduct,
                scene: mapMetric,
                summary: `${getSalesRegionDisplayName(selectedSalesRegion) || selectedSalesRegion} 已进入客户类型汇总，可继续看客户结构。`,
                metrics: [
                    `销售区域 ${getSalesRegionDisplayName(selectedSalesRegion) || selectedSalesRegion}`,
                    selectedSalesProduct ? `当前关注型号 / 规格 ${selectedSalesProduct}` : '当前关注客户类型结构',
                    `客户数 ${salesL3Rows.length}`,
                ],
                detailCount: salesL3Rows.length,
                globalYear,
                globalMonth,
            });
            return;
        }

        if (selectedProductionBaseRow) {
            onContextChange({
                level: 'L2',
                city: selectedProductionBaseRow.city,
                org: selectedProductionBase,
                scene: mapMetric,
                summary: `${selectedProductionBase} 已进入基地画像层，可查看生产量、库容与运转率。`,
                metrics: [
                    `基地生产量 ${toWanTon(selectedProductionBaseRow.actual)} 万吨`,
                    `库容比 ${(selectedProductionBaseRow.stock_ratio * 100).toFixed(1)}%`,
                    `磨机运转率 ${selectedProductionBaseRow.mill_run_rate.toFixed(2)}%`,
                    `窑线运转率 ${selectedProductionBaseRow.kiln_run_rate.toFixed(2)}%`,
                ],
                detailCount: 0,
                globalYear,
                globalMonth,
            });
        }
    }, [currentLevel, dashboard, globalMonth, globalYear, mapMetric, onContextChange, productionL2Rows, salesL2Rows.length, salesL3Rows.length, selectedProductionBase, selectedProductionBaseRow, selectedSalesProduct, selectedSalesRegion]);

    useEffect(() => {
        if (!dashboard) {
            return;
        }

        if (mapMetric === 'sales') {
            if (selectedSalesRegion && !(dashboard.sales_region_products || []).some((row) => row.region === normalizeRawSalesRegionName(selectedSalesRegion))) {
                setSelectedSalesRegion('');
                setSelectedSalesProduct('');
                return;
            }
            return;
        }
        if (selectedProductionBase && !(dashboard.production_bases || []).some((row) => row.name === selectedProductionBase)) {
            setSelectedProductionBase('');
        }
    }, [dashboard, mapMetric, selectedProductionBase, selectedSalesRegion]);

    useEffect(() => {
        if (mapMetric !== 'sales') {
            return;
        }
        if (!salesContractHasData) {
            resetSalesDrillState();
        }
    }, [mapMetric, salesContractHasData]);

    useEffect(() => {
        if (focusSceneParam === 'production') {
            setMapMetric('production');
        } else if (focusSceneParam === 'sales' || focusRegionParam || focusProductParam) {
            setMapMetric('sales');
        }
    }, [focusRegionParam, focusProductParam, focusSceneParam]);

    useEffect(() => {
        if (autoDrillApplied || loading || !dashboard || mapMetric !== 'sales' || !salesContractHasData) {
            return;
        }
        if (!focusRegionParam && !focusProductParam) {
            return;
        }
        setSelectedCity(focusRegionParam);
        setSelectedSalesRegion(focusRegionParam);
        setSelectedSalesProduct(focusProductParam);
        setSelectedSalesCustomer('');
        setDrawerVisible(true);
        setAutoDrillApplied(true);
    }, [autoDrillApplied, dashboard, focusProductParam, focusRegionParam, loading, mapMetric, salesContractHasData]);

    useEffect(() => {
        setSelectedCity('');
        setSelectedOrg('');
        setSelectedSalesRegion('');
        setSelectedSalesProduct('');
        setSelectedProductionBase('');
        setDrawerVisible(false);
        setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] });
    }, [mapMetric]);

    const metricRange = useMemo(() => {
        const values = mapMetric === 'production'
            ? (dashboard?.production_bases || []).map((item) => item.actual)
            : (dashboard?.sales_regions || []).map((item) => item.value);
        const min = values.length ? Math.min(...values) : 0;
        const max = values.length ? Math.max(...values) : 1;
        return { min, max };
    }, [dashboard, mapMetric]);

    const hoveredCitySummary = hoveredCity ? cityMap[hoveredCity] : null;
    const salesCityInfo = useMemo(() => {
        const cityInfo = new Map<string, { value: number; avgPrice: number; regions: string[]; color: string }>();
        (dashboard?.sales_regions || []).forEach((region) => {
            region.cities.forEach((city) => {
                const hit = cityInfo.get(city);
                if (!hit) {
                    cityInfo.set(city, { value: region.value, avgPrice: region.avg_price, regions: [region.displayName], color: region.color });
                } else {
                    hit.value += region.value;
                    hit.regions.push(region.displayName);
                    if (region.value >= hit.value) {
                        hit.color = region.color;
                    }
                }
            });
        });
        return cityInfo;
    }, [dashboard]);
    const productionBaseMarkers = useMemo<ProductionMarker[]>(() => {
        return (dashboard?.production_bases || []).filter((item) => BASE_COORDS[item.name]).map((item) => {
            return {
                org: item.name,
                city: item.city,
                coord: BASE_COORDS[item.name],
                production_output: item.actual,
                inventory: item.inventory,
                sales: item.sales,
                plan_completion: item.plan_completion,
                stock_ratio: item.stock_ratio,
                warning_status: item.warning_status,
                mill_run_rate: item.mill_run_rate,
                kiln_run_rate: item.kiln_run_rate,
            };
        });
    }, [dashboard]);
    const hoveredProductionMarker = useMemo(() => {
        if (mapMetric !== 'production' || !hoveredCity) {
            return null;
        }
        return productionBaseMarkers.find((item) => item.city === hoveredCity) || null;
    }, [hoveredCity, mapMetric, productionBaseMarkers]);

    const selectedCityTopOrg = useMemo(() => {
        if (mapMetric === 'production') {
            if (selectedProductionBaseRow) {
                return {
                    org: selectedProductionBaseRow.name,
                    sales: selectedProductionBaseRow.sales,
                    production_output: selectedProductionBaseRow.actual,
                };
            }
            if (!productionL2Rows.length) {
                return null;
            }
            const topBase = [...productionL2Rows].sort((a, b) => b.actual - a.actual)[0];
            return {
                org: topBase.name,
                sales: topBase.sales,
                production_output: topBase.actual,
            };
        }
        if (!selectedCityRows.length) {
            return null;
        }
        return [...selectedCityRows].sort((a, b) => {
            if (mapMetric === 'production') return b.production_output - a.production_output;
            return b.sales - a.sales;
        })[0];
    }, [mapMetric, productionL2Rows, selectedCityRows, selectedProductionBaseRow]);

    const quickAlerts = useMemo<QuickAlert[]>(() => {
        const salesRows = dashboard?.sales_region_products || [];
        const productionRows = dashboard?.production_bases || [];
        const inventoryRows = (dashboard?.cities || []).filter((row) => row.inventory > 0);
        if (mapMetric === 'production') {
            if (!productionRows.length) {
                return [];
            }
            const highestProduction = [...productionRows].sort((a, b) => b.actual - a.actual)[0];
            const lowestCompletion = [...productionRows].sort((a, b) => a.plan_completion - b.plan_completion)[0];
            return [
                {
                    title: '基地生产关注',
                    content: `${highestProduction.name} 当前产量 ${toWanTon(highestProduction.actual)} 万吨，可优先查看基地日度波动。`,
                },
                {
                    title: '计划达成关注',
                    content: `${lowestCompletion.name} 当前完成率 ${(lowestCompletion.plan_completion * 100).toFixed(1)}%，建议优先排查停窑与运转率。`,
                },
            ];
        }
        if (!salesRows.length) {
            return [];
        }
        const regionAgg = new Map<string, { sales: number; order: number; amount: number }>();
        salesRows.forEach((row) => {
            const current = regionAgg.get(row.region) || { sales: 0, order: 0, amount: 0 };
            current.sales += row.sales;
            current.order += row.order_volume;
            current.amount += row.amount;
            regionAgg.set(row.region, current);
        });
        const salesRegions = [...regionAgg.entries()].map(([region, item]) => ({
            region,
            displayName: getSalesRegionDisplayName(region) || region,
            sales: item.sales,
            order: item.order,
            completion: item.order > 0 ? item.sales / item.order : 0,
        }));
        const lowestCompletion = [...salesRegions].sort((a, b) => a.completion - b.completion)[0];
        const highestInventory = inventoryRows.length
            ? [...inventoryRows].sort((a, b) => b.inventory - a.inventory)[0]
            : null;
        return [
            {
                title: '销售达成偏弱',
                content: `${lowestCompletion.displayName} 当前达成 ${(lowestCompletion.completion * 100).toFixed(1)}%，建议优先查看型号 / 规格和客户类型。`,
            },
            ...(highestInventory
                ? [{
                    title: '库存压力关注',
                    content: `${highestInventory.city.replace('市', '')} 当前库存 ${toWanTon(highestInventory.inventory).toFixed(2)} 万吨，建议结合发运节奏跟进。`,
                }]
                : []),
        ];
    }, [dashboard?.cities, dashboard?.production_bases, dashboard?.sales_region_products, mapMetric]);

    const orgColumns = [
        { title: '组织', dataIndex: 'org', key: 'org' },
        { title: '主力产品', dataIndex: 'product', key: 'product' },
        { title: '销量(万吨)', dataIndex: 'sales', key: 'sales', render: (value: number) => toWanTon(value) },
        { title: '均价(元/吨)', dataIndex: 'avg_price', key: 'avg_price', render: (value: number) => value.toFixed(2) },
        { title: '组织产量(万吨)', dataIndex: 'production_output', key: 'production_output', render: (value: number) => toWanTon(value) },
        { title: '库存(万吨)', dataIndex: 'inventory', key: 'inventory', render: (value: number) => toWanTon(value) },
        { title: '计划达成率', dataIndex: 'plan_completion', key: 'plan_completion', render: (value: number) => `${(value * 100).toFixed(1)}%` },
        {
            title: '穿透',
            key: 'action',
            render: (_: unknown, record: OrgRow) => (
                <Button type="link" onClick={(e) => { e.stopPropagation(); setSelectedOrg(record.org); setDrawerVisible(true); }}>
                    进入明细
                </Button>
            ),
        },
    ];
    const salesL2Columns = [
        { title: '销售区域', dataIndex: 'region', key: 'region', render: (value: string) => getSalesRegionDisplayName(value) || value },
        { title: '型号', dataIndex: 'modelName', key: 'modelName' },
        { title: '规格', dataIndex: 'specName', key: 'specName' },
        { title: '型号 / 规格', dataIndex: 'modelSpecName', key: 'modelSpecName' },
        { title: '销量(万吨)', dataIndex: 'quantity', key: 'quantity', render: (value: number) => toWanTon(value) },
        { title: '金额(万元)', dataIndex: 'amount', key: 'amount', render: (value: number) => Number((value / 10000).toFixed(2)) },
        { title: '均价(元/吨)', dataIndex: 'avg_price', key: 'avg_price', render: (value: number) => value.toFixed(2) },
        {
            title: '穿透',
            key: 'action',
            render: (_: unknown, record: { modelSpecName: string }) => (
                <Button
                    type="link"
                    onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSalesProduct(record.modelSpecName);
                        setSelectedSalesCustomer('');
                    }}
                >
                    查看客户类型
                </Button>
            ),
        },
    ];
    const salesL3Columns = [
        { title: '销售区域', dataIndex: 'region', key: 'region', render: (value: string) => getSalesRegionDisplayName(value) || value },
        { title: '型号 / 规格', dataIndex: 'modelSpecName', key: 'modelSpecName' },
        { title: '客户类型', dataIndex: 'customerType', key: 'customerType' },
        { title: '销量(万吨)', dataIndex: 'quantity', key: 'quantity', render: (value: number) => toWanTon(value) },
        { title: '金额(万元)', dataIndex: 'amount', key: 'amount', render: (value: number) => Number((value / 10000).toFixed(2)) },
        { title: '均价(元/吨)', dataIndex: 'avg_price', key: 'avg_price', render: (value: number) => value.toFixed(2) },
    ];
    const salesCustomerPieOption = useMemo(() => ({
        tooltip: { trigger: 'item' },
        legend: { bottom: 0, icon: 'circle' },
        series: [
            {
                type: 'pie',
                radius: ['42%', '68%'],
                center: ['50%', '44%'],
                avoidLabelOverlap: true,
                itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 8 },
                label: {
                    formatter: ({ name, value }: { name: string; value: number }) => `${name}\n${toWanTon(value)} 万吨`,
                    color: '#17344d',
                    fontSize: 12,
                },
                data: salesL3Rows.slice(0, 6).map((row) => ({
                    name: row.customerType,
                    value: row.quantity,
                })),
            },
        ],
    }), [salesL3Rows]);
    const productionL2Columns = [
        { title: '基地（项目）', dataIndex: 'name', key: 'name' },
        { title: '区域', dataIndex: 'city', key: 'city', render: (value: string) => value.replace('市', '') },
        { title: '生产量(万吨)', dataIndex: 'actual', key: 'actual', render: (value: number) => toWanTon(value) },
        { title: '库容比', dataIndex: 'stock_ratio', key: 'stock_ratio', render: (value: number) => `${(value * 100).toFixed(1)}%` },
        { title: '磨机运转率', dataIndex: 'mill_run_rate', key: 'mill_run_rate', render: (value: number) => `${value.toFixed(2)}%` },
        { title: '窑线运转率', dataIndex: 'kiln_run_rate', key: 'kiln_run_rate', render: (value: number) => `${value.toFixed(2)}%` },
        {
            title: '状态',
            dataIndex: 'warning_status',
            key: 'warning_status',
            render: (value: string) => <Tag color={value === '红色预警' ? 'red' : value === '黄色预警' ? 'orange' : 'green'}>{value || '正常'}</Tag>,
        },
    ];

    const closeDrawer = () => {
        setDrawerVisible(false);
        setSelectedCity('');
        setSelectedOrg('');
        setSelectedSalesRegion('');
        setSelectedSalesProduct('');
        setSelectedSalesCustomer('');
        setSelectedProductionBase('');
        setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] });
    };
    const jumpToSalesAnalysis = () => {
        const params = new URLSearchParams();
        if (selectedSalesRegion) {
            params.set('region', normalizeRawSalesRegionName(selectedSalesRegion));
        }
        if (selectedSalesProduct) {
            params.set('product', selectedSalesProduct);
        }
        params.set('source', currentLevel);
        navigate(`/dashboard/sales?${params.toString()}`);
        closeDrawer();
    };
    const jumpToInventoryAnalysis = () => {
        const params = new URLSearchParams();
        if (selectedCityTopOrg?.org) {
            params.set('base', selectedCityTopOrg.org);
        }
        params.set('source', currentLevel);
        navigate(`/dashboard/inventory?${params.toString()}`);
        closeDrawer();
    };
    const jumpToProductionAnalysis = () => {
        const params = new URLSearchParams();
        if (selectedProductionBase) {
            params.set('base', selectedProductionBase);
        } else if (selectedCityTopOrg?.org) {
            params.set('base', selectedCityTopOrg.org);
        }
        params.set('source', currentLevel);
        navigate(`/dashboard/production?${params.toString()}`);
        closeDrawer();
    };
    const jumpToActiveAnalysis = mapMetric === 'production' ? jumpToProductionAnalysis : jumpToSalesAnalysis;
    const jumpToActiveAnalysisLabel = mapMetric === 'production' ? '前往生产分析' : '前往销售分析';

    if (loading || !dashboard) {
        return (
            <Card className="cement-glass-card" style={{ minHeight: screens.lg ? 640 : 420 }}>
                <Spin size="large" />
            </Card>
        );
    }

    const stageTitle = currentLevel === 'L1'
        ? (mapMetric === 'sales' ? '先选择地市，进入组织经营层' : '先点击基地点位，进入基地生产画像')
        : currentLevel === 'L2'
            ? (mapMetric === 'sales' ? `已定位 ${selectedSalesRegion}，当前按型号 / 规格汇总，可继续看客户类型` : `已定位 ${selectedProductionBase}，可查看基地生产画像`)
            : (mapMetric === 'sales' ? `已定位 ${selectedSalesRegion} / ${selectedSalesProduct}，当前按客户类型汇总，可查看客户结构` : `已定位 ${selectedProductionBase}`);

    const metricTitle = mapMetric === 'production' ? '基地生产点位' : '销售区域热力';
    const topOrgMetricText = selectedCityTopOrg
        ? mapMetric === 'production'
            ? `当前产量最高基地是 ${selectedCityTopOrg.org}，产量 ${toWanTon(selectedCityTopOrg.production_output)} 万吨。`
            : `当前主力销售组织是 ${selectedCityTopOrg.org}，销量 ${toWanTon(selectedCityTopOrg.sales)} 万吨。`
        : '当前地市暂无组织明细。';
    const salesRankingRows = [...(dashboard?.sales_regions || [])]
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);
    const productionRankingRows = [...(dashboard?.production_bases || [])]
        .sort((a, b) => b.actual - a.actual)
        .slice(0, 5);
    const activeRankingRows = mapMetric === 'sales'
        ? salesRankingRows.map((row) => ({
            key: row.name,
            label: row.displayName,
            value: row.value,
        }))
        : productionRankingRows.map((row) => ({
            key: row.name,
            label: row.name,
            value: row.actual,
        }));
    const activeRankingMax = Math.max(...activeRankingRows.map((row) => row.value), 1);
    const openSalesRegion = (city: string, region: string) => {
        if (!salesContractHasData) {
            message.warning('当前周期暂无销售下钻数据，请切换到有数据月份。');
            resetSalesDrillState();
            return;
        }
        setSelectedCity(city);
        setSelectedSalesRegion(region);
        setSelectedSalesProduct('');
        setSelectedOrg('');
        setDrawerVisible(true);
        setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] });
    };

    return (
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {!compactOverview ? (
                <Row gutter={16}>
                    <Col xs={24} sm={12} xl={6}>
                        <Card className="cement-glass-card cement-kpi-card">
                            <Statistic title="销售总量" value={toWanTon(dashboard.province_summary.sales)} precision={2} suffix="万吨" />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} xl={6}>
                        <Card className="cement-glass-card cement-kpi-card">
                            <Statistic title="销售均价" value={dashboard.province_summary.avg_price} precision={2} suffix="元/吨" />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} xl={6}>
                        <Card className="cement-glass-card cement-kpi-card">
                            <Statistic title="组织产量" value={toWanTon(dashboard.province_summary.production_output)} precision={2} suffix="万吨" />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} xl={6}>
                        <Card className="cement-glass-card cement-kpi-card">
                            <Statistic title="库存总量" value={toWanTon(dashboard.province_summary.inventory)} precision={2} suffix="万吨" />
                        </Card>
                    </Col>
                </Row>
            ) : null}

            <Row gutter={16} align="stretch">
                <Col xs={24} lg={15} xl={16}>
                    <Card
                        className="cement-glass-card"
                        title="福建经营地图"
                        extra={(
                            <Segmented
                                size={screens.md ? 'middle' : 'small'}
                                value={mapMetric}
                                onChange={(value) => setMapMetric(value as 'sales' | 'production')}
                                options={[
                                    { label: '区域销售', value: 'sales' },
                                    { label: '基地生产', value: 'production' },
                                ]}
                            />
                        )}
                    >
                        {!compactOverview ? (
                            <div style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                                <div>
                                    <Text strong>{metricTitle}</Text>
                                    <div style={{ marginTop: 4 }}>
                                        <Text type="secondary">{stageTitle}</Text>
                                    </div>
                                </div>
                                <Tag color="blue" className="cement-soft-tag">{currentLevel}</Tag>
                            </div>
                        ) : (
                            <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'flex-end' }}>
                                <Tag color="blue" className="cement-soft-tag">{currentLevel}</Tag>
                            </div>
                        )}
                        <div className="cement-map-stage">
                            <div style={{ display: 'grid', gap: 10 }}>
                                {!compactOverview ? (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                                        <Text type="secondary">
                                            {mapMetric === 'sales' && '销售取销售表部门维度映射到区域，颜色越深表示该区域销量越高。'}
                                            {mapMetric === 'production' && '生产以福建底图定位基地，颜色只表达状态优先级。'}
                                        </Text>
                                        <Space size={10}>
                                            {mapMetric === 'production' ? (
                                                <>
                                                    <span style={{ width: 12, height: 12, borderRadius: 999, background: '#2e9b57', display: 'inline-block' }} />
                                                    <Text type="secondary">正常</Text>
                                                    <span style={{ width: 12, height: 12, borderRadius: 999, background: '#f29f05', display: 'inline-block' }} />
                                                    <Text type="secondary">关注</Text>
                                                    <span style={{ width: 12, height: 12, borderRadius: 999, background: '#d64545', display: 'inline-block' }} />
                                                    <Text type="secondary">异常</Text>
                                                    <Text type="secondary">点位仅用于定位</Text>
                                                </>
                                            ) : (
                                                <>
                                                    <span
                                                        style={{
                                                            width: 12,
                                                            height: 12,
                                                            borderRadius: 999,
                                                            background: '#e7f0fa',
                                                            display: 'inline-block',
                                                        }}
                                                    />
                                                    <Text type="secondary">浅</Text>
                                                    <span
                                                        style={{
                                                            width: 12,
                                                            height: 12,
                                                            borderRadius: 999,
                                                            background: '#2b6cb0',
                                                            display: 'inline-block',
                                                        }}
                                                    />
                                                    <Text type="secondary">深</Text>
                                                </>
                                            )}
                                        </Space>
                                    </div>
                                ) : null}
                                <div className="cement-map-svg-wrap">
                                    {SVG_MAP_FEATURES.length > 0 ? (
                                        <svg
                                            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                            className="cement-map-svg"
                                            role="img"
                                            aria-label="福建经营地图"
                                            style={{
                                                borderRadius: 24,
                                                background: 'linear-gradient(180deg, rgba(200,216,236,0.98) 0%, rgba(220,231,243,0.98) 58%, rgba(188,205,225,0.96) 100%)',
                                            }}
                                        >
                                            {SVG_MAP_FEATURES.map((feature) => {
                                                const current = cityMap[feature.name];
                                                const salesHit = salesCityInfo.get(feature.name);
                                                const isSalesRegionCity = mapMetric === 'production' || Boolean(salesHit);
                                                const rawValue = mapMetric === 'production'
                                                    ? (current?.production_output || 0)
                                                    : salesHit?.value || 0;
                                                const ratio = (rawValue - metricRange.min) / Math.max(metricRange.max - metricRange.min, 1);
                                                const isActive = selectedCity === feature.name;
                                                const isHovered = hoveredCity === feature.name;
                                                return (
                                                    <g key={feature.name}>
                                                        <path
                                                            d={feature.path}
                                                            fill={mapMetric === 'production'
                                                                ? (isActive ? '#2b6cb0' : getProductionMetricColor(ratio))
                                                                : (!isSalesRegionCity ? '#e7f0fa' : (isActive ? '#1f5d99' : salesHit?.color || getMetricColor(ratio)))}
                                                            stroke={mapMetric === 'production'
                                                                ? (isActive ? '#e8f2ff' : isHovered ? '#8cb7e6' : '#ffffff')
                                                                : (isActive ? '#1f5d99' : isHovered ? '#2b6cb0' : '#ffffff')}
                                                            strokeWidth={isActive ? 3 : isHovered ? 2.6 : 1.8}
                                                            className="cement-map-region"
                                                            onMouseEnter={() => setHoveredCity(feature.name)}
                                                            onMouseLeave={() => setHoveredCity('')}
                                                            onClick={(event) => {
                                                                if (mapMetric === 'sales' && !isSalesRegionCity) {
                                                                    return;
                                                                }
                                                                if (mapMetric === 'sales') {
                                                                    const dataCandidates = [...new Set(salesCityInfo.get(feature.name)?.regions || [])];
                                                                    const candidates = SALES_CITY_CANDIDATES[feature.name] || dataCandidates;
                                                                    if (candidates.length > 1) {
                                                                        const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
                                                                        setRegionSelector({
                                                                            visible: true,
                                                                            x: (event.clientX - (rect?.left || 0)) + 12,
                                                                            y: (event.clientY - (rect?.top || 0)) + 12,
                                                                            city: feature.name.replace('市', ''),
                                                                            candidates,
                                                                        });
                                                                        setDrawerVisible(false);
                                                                        return;
                                                                    }
                                                                    openSalesRegion(feature.name, candidates[0] || '');
                                                                } else {
                                                                    setSelectedCity(feature.name);
                                                                    setSelectedOrg('');
                                                                    setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] });
                                                                    setDrawerVisible(false);
                                                                }
                                                            }}
                                                        >
                                                            <title>{feature.name}</title>
                                                        </path>
                                                        <text
                                                            x={feature.labelX}
                                                            y={feature.labelY}
                                                            textAnchor="middle"
                                                            className={`cement-map-label ${mapMetric === 'production' ? 'cement-map-label--light' : ''}`}
                                                            pointerEvents="none"
                                                        >
                                                            {feature.name.replace('市', '')}
                                                        </text>
                                                    </g>
                                                );
                                            })}
                                            {mapMetric === 'production' ? productionBaseMarkers.map((item) => {
                                                const ratio = (item.production_output - metricRange.min) / Math.max(metricRange.max - metricRange.min, 1);
                                                const { x, y } = projectGeoPoint(item.coord);
                                                const markerColor = item.warning_status === '红色预警'
                                                    ? '#d64545'
                                                    : item.warning_status === '黄色预警'
                                                        ? '#f29f05'
                                                        : getProductionMetricColor(ratio);
                                                const markerSize = Math.max(7, Math.min(11, 7 + Math.round((item.production_output / Math.max(metricRange.max, 1)) * 4)));
                                                return (
                                                    <g
                                                        key={`${item.city}-${item.org}`}
                                                        onMouseEnter={() => setHoveredCity(item.city)}
                                                        onMouseLeave={() => setHoveredCity('')}
                                                        onClick={() => {
                                                            setSelectedCity(item.city);
                                                            setSelectedOrg('');
                                                            setSelectedProductionBase(item.org);
                                                            setDrawerVisible(true);
                                                        }}
                                                        style={{ cursor: 'pointer' }}
                                                    >
                                                        <circle
                                                            cx={x}
                                                            cy={y}
                                                            r={markerSize}
                                                            fill={markerColor}
                                                            stroke="#ffffff"
                                                            strokeWidth={2}
                                                        />
                                                        <text
                                                            x={x}
                                                            y={y - 14}
                                                            textAnchor="middle"
                                                            className="cement-map-marker-label cement-map-marker-label--production"
                                                        >
                                                            {getProductionBaseShortLabel(item.org)}
                                                        </text>
                                                    </g>
                                                );
                                            }) : null}
                                        </svg>
                                    ) : null}
                                    {mapMetric === 'sales' && regionSelector.visible ? (
                                        <div
                                            style={{
                                                position: 'absolute',
                                                left: Math.min(regionSelector.x, MAP_WIDTH - 180),
                                                top: Math.min(regionSelector.y, MAP_HEIGHT - 180),
                                                zIndex: 12,
                                                minWidth: 148,
                                                borderRadius: 16,
                                                padding: 10,
                                                background: 'rgba(255,255,255,0.96)',
                                                border: '1px solid rgba(120,144,168,0.18)',
                                                boxShadow: '0 18px 38px rgba(23,43,77,0.16)',
                                                backdropFilter: 'blur(16px)',
                                            }}
                                        >
                                            <Text strong style={{ display: 'block', marginBottom: 8 }}>{regionSelector.city}</Text>
                                            <Space direction="vertical" size={8} style={{ width: '100%' }}>
                                                {regionSelector.candidates.map((region) => (
                                                    <Button
                                                        key={region}
                                                        block
                                                        onClick={() => openSalesRegion(`${regionSelector.city}市`, region)}
                                                    >
                                                        {getSalesRegionDisplayName(region) || region}
                                                    </Button>
                                                ))}
                                                <Button
                                                    type="text"
                                                    block
                                                    onClick={() => setRegionSelector({ visible: false, x: 0, y: 0, city: '', candidates: [] })}
                                                >
                                                    取消
                                                </Button>
                                            </Space>
                                        </div>
                                    ) : null}
                                            {mapMetric === 'sales' && SVG_MAP_FEATURES.length === 0 ? (
                                                <div className="cement-city-board">
                                                    {CITY_LAYOUT.map((item) => {
                                                        const salesHit = salesCityInfo.get(item.city);
                                                        const isSalesRegionCity = Boolean(salesHit);
                                                        const rawValue = salesHit?.value || 0;
                                                        const ratio = (rawValue - metricRange.min) / Math.max(metricRange.max - metricRange.min, 1);
                                                        const isActive = selectedCity === item.city;
                                                        return (
                                                    <button
                                                        key={item.city}
                                                        type="button"
                                                        className={`cement-map-node ${isActive ? 'cement-map-node--active' : ''}`}
                                                        style={{
                                                            left: item.left,
                                                            top: item.top,
                                                            background: !isSalesRegionCity ? '#e7f0fa' : (isActive ? '#1f5d99' : salesHit?.color || getMetricColor(ratio)),
                                                        }}
                                                        disabled={!isSalesRegionCity}
                                                        onMouseEnter={() => setHoveredCity(item.city)}
                                                        onMouseLeave={() => setHoveredCity('')}
                                                        onClick={(event) => {
                                                            if (!isSalesRegionCity) {
                                                                return;
                                                            }
                                                            const candidates = [...new Set(salesCityInfo.get(item.city)?.regions || [])];
                                                            const selectorCandidates = SALES_CITY_CANDIDATES[item.city] || candidates;
                                                            if (selectorCandidates.length > 1) {
                                                                const stage = event.currentTarget.parentElement?.getBoundingClientRect();
                                                                setRegionSelector({
                                                                    visible: true,
                                                                    x: (event.clientX - (stage?.left || 0)) + 12,
                                                                    y: (event.clientY - (stage?.top || 0)) + 12,
                                                                    city: item.city.replace('市', ''),
                                                                    candidates: selectorCandidates,
                                                                });
                                                                setDrawerVisible(false);
                                                                return;
                                                            }
                                                            openSalesRegion(item.city, selectorCandidates[0] || '');
                                                        }}
                                                    >
                                                        <span>{item.city.replace('市', '')}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                    {mapMetric === 'production' && SVG_MAP_FEATURES.length === 0 ? (
                                        <div className="cement-map-fallback-board">
                                            {productionBaseMarkers.map((item) => {
                                                const ratio = (item.production_output - metricRange.min) / Math.max(metricRange.max - metricRange.min, 1);
                                                const isActive = selectedCity === item.city;
                                                const { x, y } = projectGeoPoint(item.coord);
                                                return (
                                                    <button
                                                        key={`${item.city}-${item.org}`}
                                                        type="button"
                                                        className={`cement-map-node cement-map-node--org ${isActive ? 'cement-map-node--active' : ''}`}
                                                        style={{
                                                            left: `${(x / MAP_WIDTH) * 100}%`,
                                                            top: `${(y / MAP_HEIGHT) * 100}%`,
                                                            background: isActive ? '#1f5d99' : getMetricColor(ratio),
                                                        }}
                                                        onMouseEnter={() => setHoveredCity(item.city)}
                                                        onMouseLeave={() => setHoveredCity('')}
                                                        onClick={() => {
                                                            setSelectedCity(item.city);
                                                            setSelectedOrg('');
                                                            setSelectedProductionBase(item.org);
                                                            setDrawerVisible(true);
                                                        }}
                                                    >
                                                        <span>{item.org}</span>
                                                        <small>{toWanTon(item.production_output)} 万吨</small>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                    {hoveredCitySummary ? (
                                        <div className="cement-map-tooltip">
                                            <Text strong>{mapMetric === 'production' && hoveredProductionMarker ? hoveredProductionMarker.org : hoveredCity}</Text>
                                            {mapMetric === 'sales' ? (
                                                <>
                                                    {salesCityInfo.get(hoveredCity) ? (
                                                        <>
                                                            <div><Text type="secondary">区域销量 {toWanTon(salesCityInfo.get(hoveredCity)?.value || 0)} 万吨</Text></div>
                                                            <div><Text type="secondary">主销部门 {(salesCityInfo.get(hoveredCity)?.regions || []).join('、')}</Text></div>
                                                            <div><Text type="secondary">区域均价 {(salesCityInfo.get(hoveredCity)?.avgPrice || 0).toFixed(2)} 元/吨</Text></div>
                                                        </>
                                                    ) : (
                                                        <div><Text type="secondary">该地市不在销售区域口径内，不参与销售部门热力展示。</Text></div>
                                                    )}
                                                </>
                                            ) : (
                                                <>
                                                    <div><Text type="secondary">基地产量 {toWanTon(hoveredProductionMarker?.production_output || hoveredCitySummary.production_output)} 万吨</Text></div>
                                                    {hoveredProductionMarker ? <div><Text type="secondary">库容比 {(hoveredProductionMarker.stock_ratio * 100).toFixed(1)}%</Text></div> : null}
                                                    {hoveredProductionMarker ? <div><Text type="secondary">磨机/窑线 {hoveredProductionMarker.mill_run_rate.toFixed(1)}% / {hoveredProductionMarker.kiln_run_rate.toFixed(1)}%</Text></div> : null}
                                                    <div><Text type="secondary">所属区域 {(hoveredProductionMarker?.city || hoveredCity).replace('市', '')}</Text></div>
                                                </>
                                            )}
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </Card>
                </Col>

                <Col xs={24} lg={9} xl={8}>
                    <Space direction="vertical" size={16} style={{ width: '100%' }}>
                        <Card
                            className="cement-muted-card"
                            title={selectedCity ? `${selectedCity.replace('市', '')}异常与焦点` : '快速发现异常'}
                            extra={<Button type="link" onClick={jumpToActiveAnalysis}>{jumpToActiveAnalysisLabel}</Button>}
                        >
                            <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                {quickAlerts.slice(0, 2).map((item) => (
                                    <Alert
                                        key={item.title}
                                        type="warning"
                                        showIcon
                                        style={{ borderRadius: 14 }}
                                        message={item.title}
                                        description={item.content}
                                    />
                                ))}
                                {mapMetric === 'production' && selectedProductionBaseRow ? (
                                    <>
                                        <Row gutter={12}>
                                            <Col span={12}>
                                                <Statistic title="基地产量" value={toWanTon(selectedProductionBaseRow.actual)} precision={2} suffix="万吨" />
                                            </Col>
                                            <Col span={12}>
                                                <Statistic title="库容比" value={selectedProductionBaseRow.stock_ratio * 100} precision={1} suffix="%" />
                                            </Col>
                                        </Row>
                                                <Alert
                                            type="info"
                                            showIcon
                                            style={{ borderRadius: 14 }}
                                            message={`${selectedProductionBaseRow.name} 磨机运转率 ${selectedProductionBaseRow.mill_run_rate.toFixed(2)}%，窑线运转率 ${selectedProductionBaseRow.kiln_run_rate.toFixed(2)}%，当前库存 ${toWanTon(selectedProductionBaseRow.inventory).toFixed(2)} 万吨。`}
                                        />
                                    </>
                                ) : selectedCitySummary ? (
                                    <>
                                        <Row gutter={12}>
                                            <Col span={12}>
                                                <Statistic title={mapMetric === 'sales' ? '区域销量' : '销量'} value={toWanTon(selectedCitySummary.sales)} precision={2} suffix="万吨" />
                                            </Col>
                                            <Col span={12}>
                                                <Statistic title={mapMetric === 'sales' ? '区域均价' : '产量'} value={mapMetric === 'sales' ? selectedCitySummary.avg_price : toWanTon(selectedCitySummary.production_output)} precision={2} suffix={mapMetric === 'sales' ? '元/吨' : '万吨'} />
                                            </Col>
                                        </Row>
                                        <Alert type="info" showIcon style={{ borderRadius: 14 }} message={topOrgMetricText} />
                                    </>
                                ) : null}
                            </Space>
                        </Card>
                        <Card className="cement-muted-card" title={mapMetric === 'sales' ? '销售区域排行' : '生产基地排行'}>
                            <Space direction="vertical" size={14} style={{ width: '100%' }}>
                                <Text type="secondary">
                                    {mapMetric === 'sales' ? '跟随地图切到销售视角，展示销售区域 TOP5。' : '跟随地图切到生产视角，展示生产基地 TOP5。'}
                                </Text>
                                <div className="cement-ranking-chart">
                                    {activeRankingRows.map((row, index) => (
                                        <div key={row.key} className="cement-ranking-row">
                                            <div className="cement-ranking-row__head">
                                                <Text>{index + 1}. {row.label}</Text>
                                                <Text type="secondary">{toWanTon(row.value)} 万吨</Text>
                                            </div>
                                            <div className="cement-ranking-row__track">
                                                <div
                                                    className={`cement-ranking-row__bar ${mapMetric === 'production' ? 'cement-ranking-row__bar--production' : ''}`}
                                                    style={{ width: `${Math.max((row.value / activeRankingMax) * 100, 12)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Space>
                        </Card>
                    </Space>
                </Col>
            </Row>

            <Drawer
                title={mapMetric === 'sales'
                    ? `L2 型号 / 规格汇总${selectedSalesRegion ? `｜${getSalesRegionDisplayName(selectedSalesRegion) || selectedSalesRegion}` : ''}`
                    : `L2 基地画像${selectedProductionBase ? `｜${selectedProductionBase}` : ''}`}
                extra={mapMetric === 'sales'
                    ? <Button type="link" onClick={jumpToSalesAnalysis}>前往销售分析</Button>
                    : <Button type="link" onClick={jumpToProductionAnalysis}>前往生产分析</Button>}
                placement="right"
                width={screens.lg ? 800 : '100%'}
                onClose={closeDrawer}
                open={drawerVisible && currentLevel === 'L2'}
            >
                {mapMetric === 'sales' ? (
                    salesL2Rows.length ? (
                        <Table
                            rowKey="key"
                            dataSource={salesL2Rows}
                            columns={salesL2Columns}
                            pagination={false}
                            onRow={(record) => ({
                                onClick: () => {
                                    setSelectedSalesProduct(record.modelSpecName);
                                    setSelectedSalesCustomer('');
                                },
                            })}
                        />
                    ) : (
                        <Empty description={salesContractHasData ? '当前筛选条件暂无销售下钻数据，请切换区域或月份。' : '当前周期暂无销售下钻数据，请切换到有数据月份。'} />
                    )
                ) : drawerVisible ? (
                    selectedProductionBaseRow ? (
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            <Row gutter={[16, 16]}>
                                <Col xs={24} sm={12}>
                                    <Card className="cement-glass-card" size="small">
                                        <Statistic title="基地生产量" value={toWanTon(selectedProductionBaseRow.actual)} precision={2} suffix="万吨" />
                                    </Card>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Card className="cement-glass-card" size="small">
                                        <Statistic title="库容比" value={selectedProductionBaseRow.stock_ratio * 100} precision={1} suffix="%" />
                                    </Card>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Card className="cement-glass-card" size="small">
                                        <Statistic title="磨机运转率" value={selectedProductionBaseRow.mill_run_rate} precision={2} suffix="%" />
                                    </Card>
                                </Col>
                                <Col xs={24} sm={12}>
                                    <Card className="cement-glass-card" size="small">
                                        <Statistic title="窑线运转率" value={selectedProductionBaseRow.kiln_run_rate} precision={2} suffix="%" />
                                    </Card>
                                </Col>
                            </Row>
                            <Alert
                                type={selectedProductionBaseRow.warning_status === '红色预警' ? 'error' : selectedProductionBaseRow.warning_status === '黄色预警' ? 'warning' : 'info'}
                                showIcon
                                style={{ borderRadius: 14 }}
                                message={`${selectedProductionBaseRow.name} 当前库存 ${toWanTon(selectedProductionBaseRow.inventory).toFixed(2)} 万吨，预警状态：${selectedProductionBaseRow.warning_status || '正常'}。`}
                            />
                            <Table
                                rowKey="name"
                                dataSource={[selectedProductionBaseRow]}
                                columns={productionL2Columns}
                                pagination={false}
                            />
                        </Space>
                    ) : (
                        <Empty description="请先在 L1 地图上点击任一基地点位进入 L2。" />
                    )
                ) : (
                    <Empty description="请先在 L1 地图上点击任一基地点位进入 L2。" />
                )}
            </Drawer>

            <Drawer
                title={mapMetric === 'sales'
                    ? `L3 客户类型汇总${selectedSalesRegion ? `｜${getSalesRegionDisplayName(selectedSalesRegion) || selectedSalesRegion}` : ''}${selectedSalesProduct ? ` / ${selectedSalesProduct}` : ''}`
                    : ''}
                extra={mapMetric === 'sales'
                    ? <Button type="link" onClick={jumpToSalesAnalysis}>前往销售分析</Button>
                    : null}
                placement="right"
                width={screens.lg ? 1000 : '100%'}
                onClose={() => {
                    if (mapMetric === 'sales') {
                        setSelectedSalesProduct('');
                        setSelectedSalesCustomer('');
                    }
                }}
                open={mapMetric === 'sales' && drawerVisible && currentLevel === 'L3'}
            >
                {mapMetric === 'sales' ? (
                    salesL3Rows.length ? (
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            <Card
                                className="cement-glass-card"
                                size="small"
                                title="客户类型占比"
                                extra={<Tag color="blue" className="cement-soft-tag">当前按客户类型汇总</Tag>}
                            >
                                <ReactECharts option={salesCustomerPieOption} style={{ height: 320 }} />
                            </Card>
                            <Table
                                rowKey="key"
                                dataSource={salesL3Rows}
                                columns={salesL3Columns}
                                pagination={{ pageSize: 10 }}
                                scroll={{ x: 880 }}
                            />
                        </Space>
                    ) : (
                        <Empty description={salesContractHasData ? '当前筛选条件暂无客户类型汇总数据，请切换型号 / 规格或月份。' : '当前周期暂无销售下钻数据，请切换到有数据月份。'} />
                    )
                ) : (
                    <Empty description="当前仅保留销售 L3 客户类型汇总层。" />
                )}
            </Drawer>
        </Space>
    );
};

export type { DrillContext };
export default FujianMap;
