import React, { useMemo, useState } from 'react';
import { Button, Card, Col, Row, Space, Tag, Typography } from 'antd';
import AIAssistant from './AIAssistant';
import type { DrillContext } from './FujianMap';

const { Paragraph, Text, Title } = Typography;

type AIOfficePanelProps = {
    timeRangeLabel: string;
    globalYear: number;
    globalMonth?: number;
};

const agentCards = [
    {
        title: '市场助手',
        responsibility: '识别区域需求、竞品价差和促销窗口',
        input: '区域销量、竞品价格、渠道反馈、库存压力',
        output: '目标区域建议、促销节奏、价格带判断',
        partners: '销售助手、物流助手',
    },
    {
        title: '销售助手',
        responsibility: '制定客户分层策略和订单承接方案',
        input: '客户结构、订单、价格、信用状态',
        output: '客户名单、报价策略、接单建议',
        partners: '市场助手、财务助手',
    },
    {
        title: '物流助手',
        responsibility: '安排发运节奏、调拨路径和配送优先级',
        input: '到达地、库存分布、在途情况、发运约束',
        output: '发运排程、跨区调拨建议、物流约束提醒',
        partners: '销售助手、生产/库管助手',
    },
    {
        title: '生产/库管助手',
        responsibility: '监控产量、库存、库容比和组织间调拨',
        input: '库存、生产计划、库容预警、熟料去化',
        output: '排产调整、去库存建议、调拨建议',
        partners: '物流助手、市场助手',
    },
    {
        title: '财务助手',
        responsibility: '评估授信边界、应收风险与回款优先级',
        input: '应收余额、账龄、客户级别、回款节奏',
        output: '风险分层、发货控制建议、授信约束',
        partners: '销售助手、物流助手',
    },
];

const scenarioMap: Record<string, Omit<DrillContext, 'level' | 'summary' | 'metrics' | 'detailCount'>> = {
    inventory_promo: {
        scene: 'ai_office',
        topMenu: 'AI办公室',
        subMenu: '库存预警触发促销联动',
        tab: 'inventory',
        grain: 'day',
        timeRangeLabel: '2025年12月',
        agentRoles: ['市场助手', '销售助手', '物流助手', '生产/库管助手'],
    },
    credit_control: {
        scene: 'ai_office',
        topMenu: 'AI办公室',
        subMenu: '信用风险触发发货控制',
        tab: 'sales',
        grain: 'month',
        timeRangeLabel: '2025年12月',
        agentRoles: ['销售助手', '财务助手', '物流助手'],
    },
};

const AIOfficePanel: React.FC<AIOfficePanelProps> = ({
    timeRangeLabel,
    globalYear,
    globalMonth,
}) => {
    const [activeScenario, setActiveScenario] = useState<'inventory_promo' | 'credit_control'>('inventory_promo');

    const drillContext = useMemo<DrillContext>(() => {
        const base = scenarioMap[activeScenario];
        const metrics = activeScenario === 'inventory_promo'
            ? ['库容比 86%', '库存压力等级 红色预警', '近7日发运完成率 91%', '建议联动促销']
            : ['应收余额 高位', '账龄偏长', '发货风险等级 黄色预警', '建议分层控制发货'];
        const summary = activeScenario === 'inventory_promo'
            ? 'AI 办公室当前聚焦库存预警触发促销联动，需要市场、销售、物流、生产库管形成执行闭环。'
            : 'AI 办公室当前聚焦信用风险触发发货控制，需要销售、财务、物流联动制定放货规则。';
        return {
            ...base,
            level: 'L2',
            summary,
            metrics,
            detailCount: 0,
            globalYear,
            globalMonth,
            timeRangeLabel,
        };
    }, [activeScenario, globalMonth, globalYear, timeRangeLabel]);

    return (
        <div>
            <Card style={{ marginBottom: 16 }}>
                <Space direction="vertical" size={8}>
                    <Title level={4} style={{ margin: 0 }}>AI 办公室</Title>
                    <Paragraph style={{ margin: 0 }}>
                        AI 办公室不是单一聊天框，而是把市场、销售、物流、生产库管、财务等助手纳入统一协同体系，
                        面向库存预警、信用风险等跨部门问题输出可执行联动方案。
                    </Paragraph>
                    <Space wrap>
                        <Tag color="blue">一级菜单：AI办公室</Tag>
                        <Tag color="purple">全局时间范围：{timeRangeLabel}</Tag>
                        <Tag color="gold">目标：体系说明 + 协同场景 + 结构化建议</Tag>
                    </Space>
                </Space>
            </Card>
            <Row gutter={16} style={{ marginBottom: 16 }}>
                {agentCards.map((item) => (
                    <Col span={8} key={item.title} style={{ marginBottom: 16 }}>
                        <Card title={item.title} size="small">
                            <Space direction="vertical" size={6}>
                                <Text>职责：{item.responsibility}</Text>
                                <Text>输入：{item.input}</Text>
                                <Text>输出：{item.output}</Text>
                                <Text>协同对象：{item.partners}</Text>
                            </Space>
                        </Card>
                    </Col>
                ))}
            </Row>
            <Row gutter={24}>
                <Col span={14}>
                    <Card title="协同场景清单" style={{ marginBottom: 16 }}>
                        <Space wrap>
                            <Button type={activeScenario === 'inventory_promo' ? 'primary' : 'default'} onClick={() => setActiveScenario('inventory_promo')}>
                                库存预警触发促销联动
                            </Button>
                            <Button type={activeScenario === 'credit_control' ? 'primary' : 'default'} onClick={() => setActiveScenario('credit_control')}>
                                信用风险触发发货控制
                            </Button>
                        </Space>
                        <Paragraph style={{ marginTop: 12, marginBottom: 0 }}>
                            {activeScenario === 'inventory_promo'
                                ? '当前场景聚焦高库位组织的去化联动，由市场识别区域机会、销售制定促销策略、物流安排发运、生产库管确认可调拨库存。'
                                : '当前场景聚焦客户信用风险升高后的发货控制，由财务定义授信边界、销售调整接单策略、物流执行放货校验。'}
                        </Paragraph>
                    </Card>
                    <Card title="页面结构说明">
                        <Space direction="vertical" size={10}>
                            <Text>1. 顶部显示 AI 办公室定位、目标和时间范围。</Text>
                            <Text>2. 中部展示 5 类助手的职责、输入、输出和协同对象。</Text>
                            <Text>3. 下方场景区展示首批 2 个跨部门联动场景。</Text>
                            <Text>4. 右侧 AI 面板输出结构化结论，支持继续追问。</Text>
                        </Space>
                    </Card>
                </Col>
                <Col span={10}>
                    <AIAssistant drillContext={drillContext} />
                </Col>
            </Row>
        </div>
    );
};

export default AIOfficePanel;
