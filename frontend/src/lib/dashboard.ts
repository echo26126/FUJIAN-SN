import axios from 'axios';

export type DomainName = 'overview' | 'sales' | 'production' | 'inventory';
export type Grain = 'day' | 'month' | 'year';

export type DomainViewResponse = {
    domain: DomainName;
    grain: Grain;
    period: string;
    l1: Record<string, any>;
    l2_rows: Array<Record<string, any>>;
    l3_fields: string[];
};

export type SummaryRow = {
    period?: string;
    template_type?: string;
    metric_name?: string;
    org_name?: string;
    region_name?: string;
    product_name?: string;
    inventory_category?: string;
    quantity_total?: number | string;
    amount_total?: number | string;
    avg_price?: number | string;
    record_count?: number | string;
};

export type SummaryResponse = {
    grain: 'day' | 'week' | 'month' | 'year';
    rows: SummaryRow[];
};

export type OverviewContractResponse = {
    contract_version: string;
    grain: Grain;
    period: string;
    current_issues?: Array<{
        issue_id: string;
        title: string;
        summary: string;
        source_agents: string[];
        severity: 'high' | 'medium' | 'low';
        next_action: string;
        linked_page: string;
    }>;
    lead_issue?: string;
    supporting_issues?: string[];
    agent_workspace?: Array<{
        role_name?: string;
        role_status?: '工作' | '待确认' | '闲置';
        last_action_text?: string;
        updated_at?: string;
        needs_confirmation?: boolean;
        is_active?: boolean;
        is_blocked?: boolean;
        status_reason?: string;
        agent_name: string;
        agent_role?: string;
        status: string;
        current_finding: string;
        current_judgment?: string;
        next_action: string;
        linked_page?: string;
        priority_rank?: number;
        is_primary?: boolean;
    }>;
    workspace_collaboration_alert?: {
        should_escalate?: boolean;
        alert_level?: string;
        title?: string;
        reason?: string;
        working_count?: number;
        pending_count?: number;
        overdue_pending_count?: number;
    };
    kpis: {
        sales_volume?: { value?: number; status?: string };
        sales_avg_price?: { value?: number; status?: string };
        inventory_total?: { value?: number; status?: string };
        inventory_risk?: { value?: number; status?: string };
        production_output?: { value?: number; status?: string };
        production_plan_completion_rate?: { value?: number; status?: string };
    };
    sales_summary?: Record<string, any>;
    production_summary?: Record<string, any>;
    inventory_summary?: Record<string, any>;
    warning_summary?: Record<string, any>;
    map_rows?: Array<Record<string, any>>;
    production_rank_rows?: Array<Record<string, any>>;
    warning_base_rows?: Array<Record<string, any>>;
    contracts?: Record<string, any>;
};

export type TimeOptionsResponse = {
    years: number[];
    months_by_year: Record<string, number[]>;
};

const requestCache = new Map<string, Promise<any>>();

const buildRequestKey = (url: string, params?: Record<string, any>) => {
    const entries = Object.entries(params || {})
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => [
            key,
            Array.isArray(value) ? [...value] : value,
        ]);
    return `${url}::${JSON.stringify(entries)}`;
};

export const cachedGet = async <T>(url: string, params?: Record<string, any>) => {
    const cacheKey = buildRequestKey(url, params);
    if (requestCache.has(cacheKey)) {
        return requestCache.get(cacheKey) as Promise<T>;
    }
    const request = axios.get<T>(url, { params })
        .then((response) => response.data)
        .catch((error) => {
            requestCache.delete(cacheKey);
            throw error;
        });
    requestCache.set(cacheKey, request);
    return request;
};

export const toNumber = (value: number | string | undefined | null) => {
    if (typeof value === 'string') {
        const normalized = value.replace(/,/g, '').trim();
        if (!normalized) return 0;
        const parsed = Number(normalized);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

export const toWanTon = (value: number | string | undefined | null, precision = 2) => {
    return Number((toNumber(value) / 10000).toFixed(precision));
};

export const fetchDomainView = async (
    domain: DomainName,
    grain: Grain,
    globalYear?: number,
    globalMonth?: number,
) => {
    return cachedGet<DomainViewResponse>('/api/data/domain-view', {
        domain,
        grain,
        global_year: globalYear,
        global_month: globalMonth,
    });
};

export const fetchOverviewContract = async (
    grain: 'month' | 'year',
    globalYear?: number,
    globalMonth?: number,
    startDate?: string,
    endDate?: string,
) => {
    return cachedGet<OverviewContractResponse>('/api/data/overview-contract', {
        grain,
        global_year: globalYear,
        global_month: globalMonth,
        start_date: startDate,
        end_date: endDate,
    });
};

export type AIOfficeContractResponse = {
    contract_version: string;
    issue_id: string;
    period: string;
    judgment_chain: Array<{
        title: string;
        desc: string;
        agents: string[];
    }>;
    action_list: string[];
    summary: string;
    missing_history: boolean;
};

export const fetchAiOfficeContract = async (
    issueId: string,
    globalYear?: number,
    globalMonth?: number,
) => {
    return cachedGet<AIOfficeContractResponse>('/api/data/ai-office-contract', {
        issue_id: issueId,
        global_year: globalYear,
        global_month: globalMonth,
    });
};

export const fetchSummary = async (
    grain: 'day' | 'week' | 'month' | 'year',
    globalYear?: number,
    globalMonth?: number,
) => {
    return cachedGet<SummaryResponse>('/api/data/summary', {
        grain,
        global_year: globalYear,
        global_month: globalMonth,
    });
};

export const fetchTimeOptions = async () => {
    return cachedGet<TimeOptionsResponse>('/api/data/time-options');
};
