import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Drawer, List, Row, Space, Tag, Typography, Timeline } from 'antd';
import { ArrowRightOutlined, CheckCircleOutlined, RobotOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useLocation, useOutletContext, useNavigate } from 'react-router-dom';
import AIAssistant from '../components/AIAssistant';
import type { LayoutOutletContext } from '../layouts/layoutContext';
import { fetchAiOfficeContract, type AIOfficeContractResponse } from '../lib/dashboard';
import RoleAvatar from '../components/RoleAvatar';

const { Title, Paragraph, Text } = Typography;

const AIOffice: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const location = useLocation();
    const navigate = useNavigate();
    const queryParams = new URLSearchParams(location.search);
    const issueId = queryParams.get('issue') || '';
    const issueText = queryParams.get('issue') || '';
    const sourceText = queryParams.get('source') || '专题页助手入口';
    const contextText = queryParams.get('context') || '';
    const riskText = queryParams.get('risk') || '中风险：待继续核对关键口径。';

    const [aiOpen, setAiOpen] = useState(false);
    const [presetQuestion, setPresetQuestion] = useState<string>();
    const [presetToken, setPresetToken] = useState(0);
    const [officeData, setOfficeData] = useState<AIOfficeContractResponse | null>(null);

    useEffect(() => {
        if (issueId) {
            fetchAiOfficeContract(issueId, globalYear, globalMonth).then((res) => {
                setOfficeData(res);
            });
        }
    }, [globalYear, globalMonth, issueId]);

    const agentPanels = useMemo(() => {
        const activeMap: Record<string, boolean> = {};
        if (officeData?.judgment_chain) {
            officeData.judgment_chain.forEach(chain => {
                chain.agents.forEach(a => {
                    activeMap[a] = true;
                });
            });
        }
        return [
            { name: '市场', status: activeMap['市场'] ? '协同中' : '已判断', source: '价策分析', active: !!activeMap['市场'], note: '提供市场需求与价格信号' },
            { name: '销售', status: activeMap['销售'] ? '协同中' : '分析中', source: '销售监控', active: !!activeMap['销售'], note: '提供订单承接与销量支撑' },
            { name: '库存', status: activeMap['库存'] ? '协同中' : '已关注', source: '库存监控', active: !!activeMap['库存'], note: '提供预警与去化约束' },
            { name: '生产', status: activeMap['生产'] ? '协同中' : '待复核', source: '生产监控', active: !!activeMap['生产'], note: '提供产能与计划约束' },
            { name: '价策', status: activeMap['价策'] ? '协同中' : '待判断', source: '价策分析', active: !!activeMap['价策'], note: '提供价格对标与策略' },
            { name: '财务', status: activeMap['财务'] ? '协同中' : '待接入', source: '财务口径', active: !!activeMap['财务'], note: '利润弹性待补数' },
        ];
    }, [officeData]);

    const judgmentChain = useMemo(() => {
        return officeData?.judgment_chain || [
            { title: '库存高位预警', desc: '检测到福州南等3个基地库存超80%', agents: ['库存'] },
            { title: '产能约束复核', desc: '若不降库，预计3天后触发窑线停机', agents: ['生产', '库存'] },
            { title: '去化与价格策略制定', desc: '建议在非核心市场适度降价走量', agents: ['价策', '销售', '市场'] }
        ];
    }, [officeData]);

    const actionList = useMemo(() => {
        return officeData?.action_list || ['下调次级市场C30袋装价格 5元/吨', '锁定高库存基地出货流向优先保供'];
    }, [officeData]);

    const eventRecords = useMemo(() => {
        return [
            { time: '10:00', event: '系统识别到库存预警信号', source: '库存' },
            { time: '10:05', event: '触发产销协同校验', source: '生产' },
            { time: '10:12', event: '生成初步价策调整方案', source: '价策' },
            { time: '10:15', event: '下发建议动作至相关专题', source: '系统' },
        ];
    }, []);

    const summary = officeData?.summary || '建议优先处理高位基地库存去化，防范窑线停机风险。';
    const missingHistory = officeData?.missing_history || false;
    const carriedIssue = issueText || '当前问题待识别，建议先确认主问题后继续推演。';

    const handoffSummary = useMemo(() => [
        { title: '来源与风险', value: `${sourceText}｜${riskText}` },
        { title: '当前问题概述', value: carriedIssue },
        { title: '当前已知结论', value: summary },
        { title: '多角色判断摘要', value: judgmentChain.slice(0, 2).map((item) => `${item.title}`).join('；') || '等待角色判断同步' },
        { title: '携带上下文', value: contextText || '未携带详细上下文，按当前问题进入继续推演。' },
    ], [carriedIssue, contextText, judgmentChain, riskText, sourceText, summary]);

    const drillContext = useMemo(() => ({
        scene: 'ai_office' as const,
        topMenu: 'AI办公室',
        subMenu: summary,
        tab: 'overview' as const,
        grain: 'month' as const,
        timeRangeLabel: `${globalYear}年${globalMonth}月`,
        level: 'L1' as const,
        summary: summary,
        issue: carriedIssue,
        source: sourceText,
        context: contextText || `AI办公室承接问题：${carriedIssue}`,
        risk: riskText,
        metrics: [],
        detailCount: 0,
        city: '',
    }), [carriedIssue, contextText, globalMonth, globalYear, riskText, sourceText, summary]);

    return (
        <Space direction="vertical" size={18} style={{ width: '100%', padding: 16 }}>
            {/* 1. 顶部：当前问题总览 */}
            <Card className="cement-glass-card">
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
                    <Tag color="cyan" className="cement-soft-tag">AI 办公室 · 完整过程页</Tag>
                    <Title level={3} style={{ margin: 0, color: '#10233d' }}>当前问题总览</Title>
                    <Paragraph style={{ margin: 0, color: '#5f728c', fontSize: 16, fontWeight: 500 }}>
                        {carriedIssue}
                    </Paragraph>
                </Space>
            </Card>

            <Card className="cement-glass-card" title="默认承接区">
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                    {handoffSummary.map((item) => (
                        <div key={item.title} style={{ display: 'grid', gap: 4 }}>
                            <Text type="secondary" style={{ fontSize: 12 }}>{item.title}</Text>
                            <Text style={{ color: '#17344d' }}>{item.value}</Text>
                        </div>
                    ))}
                    <div style={{ display: 'grid', gap: 8 }}>
                        <Text type="secondary" style={{ fontSize: 12 }}>推荐追问</Text>
                        <Space wrap>
                            {[
                                '基于当前来源与风险，先给可执行动作顺序',
                                '哪些角色先动，哪些角色后动，为什么',
                                '如果先手动作失败，下一套协同预案是什么',
                            ].map((question) => (
                                <Button
                                    key={question}
                                    size="small"
                                    onClick={() => {
                                        setPresetQuestion(question);
                                        setPresetToken((value) => value + 1);
                                        setAiOpen(true);
                                    }}
                                >
                                    {question}
                                </Button>
                            ))}
                        </Space>
                    </div>
                </Space>
            </Card>

            <Row gutter={[16, 16]}>
                {/* 2. 左侧：6 角色协同席位 */}
                <Col xs={24} xl={6}>
                    <Card className="cement-glass-card" title="角色协同席位" style={{ height: '100%' }}>
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                            {agentPanels.map((agent) => (
                                <Card
                                    key={agent.name}
                                    size="small"
                                    className="cement-muted-card"
                                    style={{
                                        borderColor: agent.active ? 'rgba(43,108,176,0.6)' : 'rgba(148,163,184,0.2)',
                                        boxShadow: agent.active ? '0 4px 12px rgba(43,108,176,0.08)' : undefined,
                                    }}
                                >
                                    <Space direction="vertical" size={6} style={{ width: '100%' }}>
                                        <Space align="center" size={10}>
                                            <RoleAvatar role={agent.name} size={32} isActive={agent.active} />
                                            <Text strong>{agent.name}</Text>
                                            {agent.active ? <Tag color="blue" style={{ margin: 0 }}>当前主责</Tag> : null}
                                        </Space>
                                        <Space wrap size={6}>
                                            <Tag color={agent.status.includes('中') ? 'processing' : 'default'} style={{ margin: 0 }}>{agent.status}</Tag>
                                            <Text type="secondary" style={{ fontSize: 12 }}>来源: {agent.source}</Text>
                                        </Space>
                                        <Text style={{ fontSize: 13, color: '#17344d' }}>{agent.note}</Text>
                                    </Space>
                                </Card>
                            ))}
                        </Space>
                    </Card>
                </Col>

                {/* 3. 中部：时间线 / 判断链 */}
                <Col xs={24} xl={11}>
                    <Card className="cement-glass-card" title="时间线 / 判断链" style={{ height: '100%' }}>
                        <Space direction="vertical" size={16} style={{ width: '100%' }}>
                            {missingHistory && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    message="因缺乏历史证据链，当前仅能展示实时推演过程摘要。"
                                />
                            )}
                            <Timeline style={{ marginTop: 16 }}>
                                {judgmentChain.map((item, index) => (
                                    <Timeline.Item key={index} color={index === judgmentChain.length - 1 ? 'blue' : 'gray'}>
                                        <Space direction="vertical" size={4} style={{ width: '100%', marginBottom: 16 }}>
                                            <Space align="center">
                                                <Text strong style={{ fontSize: 15 }}>{item.title}</Text>
                                                <Space size={4}>
                                                    {item.agents.map((agent) => (
                                                        <Tag key={agent} color="default" style={{ margin: 0, fontSize: 12 }}>{agent}</Tag>
                                                    ))}
                                                </Space>
                                            </Space>
                                            <Text type="secondary" style={{ fontSize: 14 }}>{item.desc}</Text>
                                        </Space>
                                    </Timeline.Item>
                                ))}
                            </Timeline>
                            <Alert
                                type="success"
                                showIcon
                                message={
                                    <Space direction="vertical" size={4}>
                                        <Text strong>最终综合判断</Text>
                                        <Text>{summary}</Text>
                                    </Space>
                                }
                            />
                        </Space>
                    </Card>
                </Col>

                {/* 4. 右侧：动作 / 风险 / 继续追问 */}
                <Col xs={24} xl={7}>
                    <Card className="cement-glass-card" title="执行与追问" style={{ height: '100%' }}>
                        <Space direction="vertical" size={24} style={{ width: '100%' }}>
                            <div>
                                <Text type="secondary" style={{ fontSize: 12 }}>建议动作</Text>
                                <div style={{ marginTop: 8 }}>
                                    <Space direction="vertical" size={8}>
                                        {actionList.map((item) => (
                                            <Space key={item} align="start">
                                                <CheckCircleOutlined style={{ color: '#2e9b57', marginTop: 4 }} />
                                                <Text style={{ fontSize: 14, color: '#10233d' }}>{item}</Text>
                                            </Space>
                                        ))}
                                    </Space>
                                </div>
                            </div>
                            
                            <div>
                                <Text type="secondary" style={{ fontSize: 12 }}>风险提示</Text>
                                <div style={{ marginTop: 8, padding: 12, background: '#fff1f0', borderRadius: 6, border: '1px solid #ffa39e' }}>
                                    <Text type="danger" style={{ fontSize: 13 }}>! 生产计划与设备运转率仍缺失，需补齐后再锁定产能约束。</Text>
                                </div>
                            </div>

                            <div style={{ padding: '16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>下一步操作</Text>
                                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                                    <Space wrap>
                                        <Button type="default" size="small" onClick={() => navigate('/dashboard/inventory')}>
                                            去库存监控
                                        </Button>
                                        <Button type="default" size="small" onClick={() => navigate('/analysis')}>
                                            去价策分析
                                        </Button>
                                    </Space>
                                    <Button type="primary" block icon={<RobotOutlined />} onClick={() => setAiOpen(true)}>
                                        针对此问题继续追问
                                    </Button>
                                </Space>
                            </div>
                        </Space>
                    </Card>
                </Col>
            </Row>

            {/* 5. 底部：事件记录 */}
            <Card className="cement-glass-card" title="事件记录">
                <Row gutter={[16, 16]}>
                    {eventRecords.map((record, idx) => (
                        <Col xs={24} sm={12} md={6} key={idx}>
                            <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #f1f5f9' }}>
                                <Space direction="vertical" size={4}>
                                    <Space align="center" size={8}>
                                        <ClockCircleOutlined style={{ color: '#8b9bb4' }} />
                                        <Text type="secondary" style={{ fontSize: 12 }}>{record.time}</Text>
                                        <Tag color="default" style={{ margin: 0 }}>{record.source}</Tag>
                                    </Space>
                                    <Text style={{ fontSize: 13, color: '#17344d' }}>{record.event}</Text>
                                </Space>
                            </div>
                        </Col>
                    ))}
                </Row>
            </Card>

            <Drawer
                title="继续推演助手"
                placement="right"
                width={520}
                open={aiOpen}
                onClose={() => setAiOpen(false)}
                styles={{ body: { padding: 16, height: '100%', overflow: 'hidden' } }}
            >
                <AIAssistant
                    drillContext={drillContext}
                    presetRequest={presetQuestion ? { question: presetQuestion, token: presetToken } : null}
                />
            </Drawer>
        </Space>
    );
};

export default AIOffice;
