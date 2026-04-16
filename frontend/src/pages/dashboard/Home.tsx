import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Row, Space, Tag, Typography } from 'antd';
import {
    ArrowRightOutlined,
    BuildOutlined,
    DashboardOutlined,
    FundOutlined,
    InboxOutlined,
    FireOutlined,
    SoundOutlined,
    PushpinOutlined,
} from '@ant-design/icons';
import { useNavigate, useOutletContext } from 'react-router-dom';
import type { LayoutOutletContext } from '../../layouts/layoutContext';
import InsightCards from '../../components/InsightCards';
import type { DrillContext } from '../../components/FujianMap';
import { fetchOverviewContract, toNumber, toWanTon, type OverviewContractResponse } from '../../lib/dashboard';
import RoleAvatar from '../../components/RoleAvatar';
import AnalysisAssistantEntry from '../../components/AnalysisAssistantEntry';

const { Text, Title } = Typography;

const Home: React.FC = () => {
    const { globalGrain, globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [overviewData, setOverviewData] = useState<OverviewContractResponse | null>(null);

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            try {
                const monthValue = String(globalMonth).padStart(2, '0');
                const yearRangeStart = `${globalYear}-01-01`;
                const yearRangeEnd = `${globalYear}-${monthValue}-31`;
                const response = await fetchOverviewContract(
                    globalGrain,
                    globalYear,
                    globalGrain === 'month' ? globalMonth : undefined,
                    globalGrain === 'year' ? yearRangeStart : undefined,
                    globalGrain === 'year' ? yearRangeEnd : undefined,
                );
                setOverviewData(response);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [globalGrain, globalMonth, globalYear]);

    const kpis = useMemo(() => {
        const salesSummary = overviewData?.sales_summary || {};
        const warningSummary = overviewData?.warning_summary || {};
        const inventorySummary = overviewData?.inventory_summary || {};
        const productionSummary = overviewData?.production_summary || {};
        const contractKpis = overviewData?.kpis || {};
        const inventoryRisk = toNumber(contractKpis.inventory_risk?.value ?? inventorySummary.stock_ratio ?? 0) * 100;
        const inventoryValue = toWanTon(contractKpis.inventory_total?.value ?? inventorySummary.total_inventory ?? 0);
        const productionOutput = toWanTon(contractKpis.production_output?.value ?? productionSummary.production_output ?? 0);
        const completionRate = toNumber(contractKpis.production_plan_completion_rate?.value ?? productionSummary.production_plan_completion_rate ?? 0) * 100;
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
        };
    }, [overviewData]);

    const hasOverviewData = useMemo(() => {
        return !!overviewData;
    }, [overviewData]);

    const currentPeriodLabel = useMemo(() => {
        const period = overviewData?.period || `${globalYear}-${String(globalMonth).padStart(2, '0')}`;
        if (/^\d{4}-\d{2}$/.test(period)) {
            const [year, month] = period.split('-');
            return `${year}年${Number(month)}月`;
        }
        if (/^\d{4}$/.test(period)) {
            return `${period}年`;
        }
        return period;
    }, [globalMonth, globalYear, overviewData?.period]);

    const currentIssues = overviewData?.current_issues || [];
    const leadIssueId = overviewData?.lead_issue;
    const supportingIssueIds = overviewData?.supporting_issues || [];
    const agentWorkspace = overviewData?.agent_workspace || [];

    const leadIssue = useMemo(() => {
        if (!leadIssueId || !currentIssues.length) return null;
        return currentIssues.find(i => i.issue_id === leadIssueId) || null;
    }, [leadIssueId, currentIssues]);

    const supportingIssues = useMemo(() => {
        if (!supportingIssueIds.length || !currentIssues.length) return [];
        return supportingIssueIds.map(id => currentIssues.find(i => i.issue_id === id)).filter(Boolean);
    }, [supportingIssueIds, currentIssues]);

    const insights = useMemo(() => {
        if (!hasOverviewData || !leadIssue) {
            return [
                { title: '发现的问题', description: '当前周期数据缺失或未提取到有效经营特征，需补充基础数据。', tone: 'warning' as const },
                { title: '综合判断', description: '当前由于样本数据完整度不足，为避免误导性判断，AI 已暂停特征推演。请联系数据管理员核实底层数据接入情况。', tone: 'info' as const },
                { title: '下一步', description: '优先补齐本期产销存与财务实际数据，确认系统日更数据的时效性。', tone: 'success' as const },
            ];
        }
        
        let nextTopicUrl = '/sales';
        if (leadIssue.linked_page === 'inventory') nextTopicUrl = '/inventory';
        if (leadIssue.linked_page === 'production') nextTopicUrl = '/production';
        if (leadIssue.linked_page === 'pricing') nextTopicUrl = '/pricing';

        const riskLevel = leadIssue.severity === 'high' ? '高' : '中';
        const actionUrl = `${nextTopicUrl}?issue=${leadIssue.issue_id}&source=${encodeURIComponent('首页')}&context=${encodeURIComponent(leadIssue.title)}&risk=${riskLevel}`;
        
        return [
            { title: '发现的问题', description: leadIssue.title, tone: 'warning' as const },
            { title: '综合判断', description: leadIssue.summary, tone: 'info' as const },
            { 
                title: '下一步', 
                description: leadIssue.next_action, 
                tone: 'success' as const,
                actionUrl,
                actionLabel: `前往${leadIssue.linked_page === 'inventory' ? '库存页' : leadIssue.linked_page === 'production' ? '生产页' : leadIssue.linked_page === 'pricing' ? '价策页' : '销售页'}核对`
            },
        ];
    }, [hasOverviewData, leadIssue, supportingIssues]);

    const drillContext = useMemo<DrillContext>(() => {
        const homeKpis: Record<string, string> = {
            产量: `${kpis.productionOutput.toFixed(2)} 万吨`,
            产量达成率: `${kpis.completionRate.toFixed(1)}%`,
            销售: `${kpis.salesVolume.toFixed(2)} 万吨`,
            订单承接率: `${kpis.salesPlanCompletion.toFixed(1)}%`,
            库存: `${kpis.inventoryValue.toFixed(2)} 万吨`,
            预警基地: `${kpis.warningCount} 个`,
            经营平衡: `${kpis.balanceScore.toFixed(1)} 分`,
        };
        const metrics = [
            `周期：${currentPeriodLabel}`,
            `产量 ${kpis.productionOutput.toFixed(2)} 万吨`,
            `销售 ${kpis.salesVolume.toFixed(2)} 万吨`,
            `库存 ${kpis.inventoryValue.toFixed(2)} 万吨`,
            `经营平衡 ${kpis.balanceScore.toFixed(1)} 分`,
        ];
        const summary = hasOverviewData
            ? `首页已提炼本期 ${insights.length} 个全局核心问题，需依次进入专题验证。`
            : `首页样本不足，请结合当前周期继续分析缺口原因。`;

        return {
            level: 'L1',
            summary,
            metrics,
            detailCount: insights.length,
            scene: 'home',
            tab: 'overview',
            grain: globalGrain,
            timeRangeLabel: currentPeriodLabel,
            globalYear,
            globalMonth,
            topMenu: 'AI价策智联',
            subMenu: '首页',
            homeKpis,
            homeDiscoveries: insights.map((item) => ({ title: item.title, summary: item.description })),
            homeJudgment: insights.find((item) => item.title === 'AI 判断')?.description,
        };
    }, [
        currentPeriodLabel,
        globalGrain,
        globalMonth,
        globalYear,
        hasOverviewData,
        insights,
        kpis.balanceScore,
        kpis.inventoryValue,
        kpis.productionOutput,
        kpis.salesPlanCompletion,
        kpis.salesVolume,
        kpis.completionRate,
        kpis.warningCount,
    ]);

    const topCards = [
        {
            title: '销售',
            icon: <FundOutlined />,
            accent: '#f29f05',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.salesVolume.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '订单承接率',
            auxValue: loading || !hasOverviewData ? '--' : `${kpis.salesPlanCompletion.toFixed(1)}%`,
            insightLabel: '目标',
            insightValue: loading || !hasOverviewData ? '--' : `${kpis.salesPlanCompletion.toFixed(0)}%`,
            trendText: '本环比 0%',
        },
        {
            title: '生产',
            icon: <BuildOutlined />,
            accent: '#2e9b57',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.productionOutput.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '达成率',
            auxValue: loading || !hasOverviewData ? '--' : `${kpis.completionRate.toFixed(1)}%`,
            insightLabel: '计划完成',
            insightValue: loading || !hasOverviewData ? '--' : `${kpis.completionRate.toFixed(0)}%`,
            trendText: loading || !hasOverviewData ? '待更新' : '计划跟踪',
        },
        {
            title: '库存',
            icon: <InboxOutlined />,
            accent: '#2b6cb0',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.inventoryValue.toFixed(2)}`,
            mainSuffix: '万吨',
            auxLabel: '预警基地',
            auxValue: loading || !hasOverviewData ? '--' : `${kpis.warningCount} 个`,
            insightLabel: '总库存',
            insightValue: loading || !hasOverviewData ? '--' : `${kpis.inventoryValue.toFixed(2)} 万吨`,
            trendText: '个 关注',
        },
        {
            title: '经营平衡',
            icon: <DashboardOutlined />,
            accent: '#16a3b7',
            mainValue: loading || !hasOverviewData ? '--' : `${kpis.balanceScore.toFixed(1)}`,
            mainSuffix: '分',
            auxLabel: '状态',
            auxValue: loading || !hasOverviewData ? '暂无数据' : kpis.inventoryStatus,
            insightLabel: '综合评分',
            insightValue: loading || !hasOverviewData ? '--' : `${kpis.balanceScore.toFixed(0)}`,
            trendText: kpis.inventoryStatus === '正常' ? '状态稳定' : '持续关注',
        },
    ];

    const roleSeats = useMemo(() => {
        const defaultSeat = (name: string, status: '工作' | '待确认' | '闲置', extract: string) => ({
            name,
            status,
            extract,
        });

        if (!agentWorkspace || agentWorkspace.length === 0) {
            return [
                defaultSeat('市场', '待确认', '关注重点区域需求波动信号'),
                defaultSeat('销售', '工作', '正在分析订单承接结构合理性'),
                defaultSeat('库存', '工作', '正在排查基地库存分布情况'),
                defaultSeat('生产', '闲置', '当前产能平稳，暂无干预事项'),
                defaultSeat('价策', '待确认', '跟进最新价格信号及策略预判'),
                defaultSeat('财务', '闲置', '当前利润空间在目标范围内'),
            ];
        }
        return agentWorkspace.map(agent => {
            const newStatus = (agent.role_status || (agent.status === 'pending' ? '待确认' : (agent.status === 'active' || agent.status === 'critical' ? '工作' : '闲置'))) as '工作' | '待确认' | '闲置';
            const extract = agent.last_action_text || agent.next_action || agent.current_finding || '当前轮协同暂未触发。';

            return {
                name: agent.role_name || agent.agent_name,
                status: newStatus,
                extract,
            };
        });
    }, [agentWorkspace]);

    const actionZone = useMemo(() => {
        if (!hasOverviewData || !leadIssue) {
            return {
                mainIssue: '样本覆盖不足，需要先补齐关键字段',
                judgment: '当前以样本完整性为先，避免在缺数状态下过度判断。',
                actions: ['优先补齐生产计划与运转率字段', '核针对库存与销售核心指标口径'],
                risk: '样本不足导致判断偏差',
                nextTopic: '销售监控',
                issueId: '',
                riskLevel: 'low' as 'high' | 'medium' | 'low',
            };
        }
        
        let nextTopic = '销售监控';
        if (leadIssue.linked_page === 'inventory') nextTopic = '库存监控';
        if (leadIssue.linked_page === 'production') nextTopic = '生产监控';
        if (leadIssue.linked_page === 'pricing') nextTopic = '价策分析';

        const businessHeadline = (() => {
            if (leadIssue.title === '库存风险上升') {
                return '部分基地库存持续偏高，需优先核对去化节奏';
            }
            if (leadIssue.title === '产销执行偏差') {
                return '重点基地产销节奏偏离，需复核排产与发运匹配';
            }
            if (leadIssue.title === '订单承接压力') {
                return '重点区域订单承接走弱，兑现节奏需尽快修正';
            }
            return leadIssue.title;
        })();

        return {
            mainIssue: businessHeadline,
            judgment: leadIssue.summary,
            actions: [leadIssue.next_action, ...supportingIssues.map(i => i?.next_action)].filter(Boolean).slice(0, 3),
            risk: leadIssue.severity === 'high' ? '核心指标触发高位预警，建议立即介入' : '跨专题口径若不一致，动作执行会偏离',
            nextTopic,
            issueId: leadIssue.issue_id,
            riskLevel: leadIssue.severity,
        };
    }, [hasOverviewData, leadIssue, supportingIssues]);



    const renderRoleNode = (roleName: string) => {
        const seat = roleSeats.find(s => s.name === roleName) || { name: roleName, status: '闲置', extract: '--' };
        const statusTheme = seat.status === '工作'
            ? { bg: '#e8f1ff', color: '#1d4ed8', border: '#bfdbfe' }
            : seat.status === '待确认'
                ? { bg: '#fff4e8', color: '#c2410c', border: '#fed7aa' }
                : { bg: '#eef2f7', color: '#475569', border: '#cbd5e1' };

        // Set action text color based on status
        let actionColor = '#64748b'; // default secondary
        let actionFontWeight: React.CSSProperties['fontWeight'] = 400;
        
        if (seat.status === '工作') {
            actionColor = '#1d4ed8'; // Deeper, stronger emphasis color
            actionFontWeight = 600;
        } else if (seat.status === '待确认') {
            actionColor = '#c2410c'; // Weak reminder color
            actionFontWeight = 500;
        } else if (seat.status === '闲置') {
            actionColor = '#64748b'; // Neutral dark gray
        }

        return (
            <div style={{ 
                background: '#fff', 
                borderRadius: 12, 
                padding: '16px 20px', 
                border: seat.status === '工作' ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                boxShadow: seat.status === '工作' ? '0 4px 12px rgba(37, 99, 235, 0.08)' : '0 2px 6px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                flexDirection: 'row',
                textAlign: 'left',
                height: '100%',
                minHeight: '88px',
            }}>
                <RoleAvatar role={seat.name} size={52} isActive={true} className={seat.status === '工作' ? 'cement-role-avatar-working' : ''} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: 6 }}>
                        <Text style={{ fontSize: 18, color: '#0f172a', fontWeight: 700 }}>{seat.name}</Text>
                        <Tag style={{ margin: 0, border: `1px solid ${statusTheme.border}`, fontWeight: 600, background: statusTheme.bg, color: statusTheme.color, borderRadius: 4, padding: '0 8px' }}>{seat.status}</Tag>
                    </div>
                    <Text ellipsis={{ tooltip: seat.extract }} style={{ fontSize: 14, color: actionColor, fontWeight: actionFontWeight, display: 'block', width: '100%', lineHeight: 1.5 }}>
                        {seat.extract}
                    </Text>
                </div>
            </div>
        );
    };

    const insightVisual = (
        <div className="cement-home-insight-visual" aria-hidden="true">
            <div className="cement-home-insight-visual__orb" />
            <div className="cement-home-insight-visual__card">
                <span className="cement-home-insight-visual__line cement-home-insight-visual__line--short" />
                <span className="cement-home-insight-visual__line" />
                <span className="cement-home-insight-visual__line cement-home-insight-visual__line--mid" />
            </div>
        </div>
    );

    return (
        <Space direction="vertical" size={10} style={{ width: '100%', padding: 8 }} className="cement-home-page">
            <Row gutter={[16, 16]}>
                {topCards.map((item) => (
                    <Col xs={24} sm={12} xl={6} key={item.title}>
                        <Card bordered={false} style={{ borderRadius: 8, background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                            <div style={{ display: 'flex', gap: 16 }}>
                                <div style={{ 
                                    width: 56, height: 56, borderRadius: 12, 
                                    background: item.accent, color: '#fff', 
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, flexShrink: 0 
                                }}>
                                    {item.icon}
                                </div>
                                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <div>
                                            <Text type="secondary" style={{ fontSize: 16, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>{item.title}</Text>
                                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                                                <Text strong style={{ fontSize: 24, color: '#10233d', lineHeight: 1.1 }}>{item.mainValue}</Text>
                                                <Text type="secondary" style={{ fontSize: 13 }}>{item.mainSuffix}</Text>
                                            </div>
                                            <Text style={{ fontSize: 12, color: '#16a3b7', display: 'block', marginTop: 2 }}>↑ {item.trendText}</Text>
                                        </div>
                                        <div style={{ flexShrink: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'flex-end', marginTop: 14 }}>
                                            <div style={{ width: 60, height: 4, background: '#e2e8f0', borderRadius: 2, marginBottom: 4, overflow: 'hidden' }}>
                                                <div style={{ width: item.auxValue === '暂无数据' ? '0%' : item.auxValue.replace(/[^0-9]/g, '') + '%', height: '100%', background: item.accent }} />
                                            </div>
                                            <Text type="secondary" style={{ fontSize: 11 }}>{item.auxLabel} {item.auxValue}</Text>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    </Col>
                ))}
            </Row>

            <Card bordered={false} style={{ borderRadius: 16, background: '#fff', padding: '16px 20px', boxShadow: '0 4px 12px rgba(0,0,0,0.03)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Space size={6} align="center">
                            <PushpinOutlined style={{ color: '#334155', fontSize: 14 }} />
                            <Text strong style={{ fontSize: 14, color: '#334155' }}>当前重点问题</Text>
                        </Space>
                    </div>
                    <AnalysisAssistantEntry drillContext={drillContext} tooltipTitle="AI 洞察" drawerTitle="AI 洞察" actionMode="drawer" />
                </div>
                
                <Row gutter={[16, 16]}>
                    {/* Left: Issue & Judgment */}
                    <Col xs={24} xl={16} style={{ borderRight: '1px solid #f1f5f9', paddingRight: 20 }}>
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px' }}>
                                <Text strong style={{ fontSize: 24, color: '#0f172a', lineHeight: 1.3, fontWeight: 700 }}>{actionZone.mainIssue}</Text>
                                {actionZone.riskLevel === 'high' && <Tag style={{ margin: 0, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontWeight: 600, padding: '2px 8px', borderRadius: 4 }}>高风险</Tag>}
                                {actionZone.riskLevel === 'medium' && <Tag style={{ margin: 0, border: '1px solid #fed7aa', background: '#fff7ed', color: '#ea580c', fontWeight: 600, padding: '2px 8px', borderRadius: 4 }}>中风险</Tag>}
                                {actionZone.riskLevel === 'low' && <Tag style={{ margin: 0, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569', fontWeight: 600, padding: '2px 8px', borderRadius: 4 }}>低风险</Tag>}
                            </div>
                            <div>
                                <Text style={{ fontSize: 16, color: '#334155', fontWeight: 500, lineHeight: 1.6 }}>{actionZone.judgment}</Text>
                            </div>
                            <div style={{ marginTop: 8 }}>
                                <Button type="primary" size="large" style={{ borderRadius: 6, fontWeight: 500, boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.1), 0 2px 4px -1px rgba(37, 99, 235, 0.06)', background: '#2563eb' }} onClick={() => navigate((insights.find(i => i.title === '下一步') as any)?.actionUrl || '/sales')}>
                                    {(insights.find(i => i.title === '下一步') as any)?.actionLabel || `前往${actionZone.nextTopic}核对明细`} <ArrowRightOutlined />
                                </Button>
                            </div>
                        </Space>
                    </Col>

                    {/* Right: Public Opinion */}
                    <Col xs={24} xl={8}>
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            <Space size={6} align="center" style={{ marginBottom: 4 }}>
                                <SoundOutlined style={{ color: '#334155', fontSize: 14 }} />
                                <Text strong style={{ fontSize: 14, color: '#334155' }}>市场舆情 (TOP 3)</Text>
                            </Space>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                                    <Tag style={{ minWidth: 40, textAlign: 'center', border: '1px solid #fca5a5', background: '#fef2f2', color: '#ef4444', padding: '0 4px', fontSize: 12 }}>热点</Tag>
                                    <Text style={{ fontSize: 14, color: '#334155', lineHeight: 1.4 }}>多地雨水增多，影响部分工程进度与出货</Text>
                                </div>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                                    <Tag style={{ minWidth: 40, textAlign: 'center', border: '1px solid #fdba74', background: '#fff7ed', color: '#f59e0b', padding: '0 4px', fontSize: 12 }}>关注</Tag>
                                    <Text style={{ fontSize: 14, color: '#334155', lineHeight: 1.4 }}>周边竞对有小幅价格下调试探</Text>
                                </div>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                                    <Tag style={{ minWidth: 40, textAlign: 'center', border: '1px solid #bae6fd', background: '#f0f9ff', color: '#0ea5e9', padding: '0 4px', fontSize: 12 }}>动态</Tag>
                                    <Text style={{ fontSize: 14, color: '#334155', lineHeight: 1.4 }}>核心渠道商反馈库存压力增加</Text>
                                </div>
                            </div>
                        </Space>
                    </Col>
                </Row>
            </Card>

            <Card bordered={false} style={{ borderRadius: 16, background: '#f8fafc', padding: '8px 0 4px' }}>
                <div style={{ marginBottom: 24, padding: '0 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', minHeight: 28 }}>
                        <Title level={4} style={{ margin: 0, fontSize: 18 }}>价策智联工作台</Title>
                    </div>
                    <Button type="default" size="middle" shape="round" style={{ borderColor: '#cbd5e1', color: '#475569', background: '#fff' }} onClick={() => navigate(`/ai-office?issue=${actionZone.issueId}`)}>
                        进入完整协同过程 <ArrowRightOutlined />
                    </Button>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, padding: '0 16px 16px', alignItems: 'stretch' }}>
                    {renderRoleNode('市场')}
                    {renderRoleNode('销售')}
                    {renderRoleNode('库存')}
                    {renderRoleNode('生产')}
                    {renderRoleNode('价策')}
                    {renderRoleNode('财务')}
                </div>
            </Card>
        </Space>
    );
};

export default Home;
