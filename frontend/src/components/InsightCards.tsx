import React from 'react';
import { Button, Card, Space, Typography } from 'antd';
import { BulbOutlined, RobotOutlined, SafetyCertificateOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';

const { Paragraph, Text, Title } = Typography;

export type InsightCardItem = {
    title: string;
    headline?: string;
    description: string;
    tone: 'warning' | 'info' | 'success';
    actionUrl?: string;
    actionLabel?: string;
};

type InsightCardsProps = {
    items: InsightCardItem[];
    title?: string;
    eyebrow?: string;
    headline?: string;
    leadVisual?: React.ReactNode;
    extra?: React.ReactNode;
    actionText?: string;
    onActionClick?: () => void;
    quickActions?: string[];
    onQuickAction?: (question: string) => void;
};

const toneIconMap = {
    warning: <SafetyCertificateOutlined />,
    info: <BulbOutlined />,
    success: <ThunderboltOutlined />,
};

const InsightCards: React.FC<InsightCardsProps> = ({
    items,
    title = '决策助手',
    eyebrow = '',
    headline,
    leadVisual,
    extra,
    actionText,
    onActionClick,
    quickActions = [],
    onQuickAction,
}) => {
    const navigate = useNavigate();
    const [leadItem, ...restItems] = items;

    if (!leadItem) {
        return null;
    }

    return (
        <Card
            className="cement-glass-card cement-ai-board-card"
            title={title}
            extra={extra || (actionText && onActionClick ? (
                <Button type="link" icon={<RobotOutlined />} onClick={onActionClick}>
                    {actionText}
                </Button>
            ) : undefined)}
        >
            <div className="cement-ai-board">
                <div className={`cement-ai-board__lead cement-ai-board__lead--${leadItem.tone}`}>
                    {leadVisual ? (
                        <div className="cement-ai-board__visual">
                            {leadVisual}
                        </div>
                    ) : null}
                    {eyebrow ? (
                        <Text className="cement-ai-board__eyebrow">{eyebrow}</Text>
                    ) : null}
                    <Text className="cement-ai-board__lead-tag">{leadItem.title}</Text>
                    {leadItem.headline || headline ? (
                        <Title level={3} className="cement-ai-board__title">{leadItem.headline || headline}</Title>
                    ) : null}
                    <Paragraph className="cement-ai-board__summary">
                        {leadItem.description}
                    </Paragraph>
                    {leadItem.actionUrl && leadItem.actionLabel && (
                        <Button type="primary" size="small" style={{ marginTop: 12, borderRadius: 6 }} onClick={() => navigate(leadItem.actionUrl!)}>
                            {leadItem.actionLabel}
                        </Button>
                    )}
                </div>
                <div className="cement-ai-board__aside">
                    {restItems.map((item) => (
                        <div key={item.title} className={`cement-ai-note cement-ai-note--${item.tone}`}>
                            <Space align="start" size={10}>
                                <div className={`cement-ai-note__icon cement-ai-note__icon--${item.tone}`}>
                                    {toneIconMap[item.tone]}
                                </div>
                                <div style={{ flex: 1 }}>
                                    <Text className="cement-ai-note__title">{item.title}</Text>
                                    <Paragraph className="cement-ai-note__text">{item.description}</Paragraph>
                                    {item.actionUrl && item.actionLabel && (
                                        <Button type="primary" size="small" style={{ marginTop: 8, borderRadius: 6 }} onClick={() => navigate(item.actionUrl!)}>
                                            {item.actionLabel}
                                        </Button>
                                    )}
                                </div>
                            </Space>
                        </div>
                    ))}
                </div>
            </div>
            {quickActions.length > 0 && onQuickAction ? (
                <div className="cement-ai-question-row">
                    {quickActions.map((question) => (
                        <Button key={question} className="cement-ai-question" onClick={() => onQuickAction(question)}>
                            {question}
                        </Button>
                    ))}
                </div>
            ) : null}
        </Card>
    );
};

export default InsightCards;
