import React, { useMemo, useState } from 'react';
import { Button, Tooltip, Drawer } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { DrillContext } from './FujianMap';
import AIAssistant from './AIAssistant';

type AnalysisAssistantEntryProps = {
    drillContext: DrillContext;
    drawerTitle?: string;
    tooltipTitle?: string;
    presetQuestion?: string;
    actionMode?: 'drawer' | 'ai_office';
};

const InsightEntryIcon: React.FC = () => (
    <span className="cement-ai-entry-orb" aria-hidden="true">
        <svg viewBox="0 0 48 48" width="18" height="18">
            <defs>
                <linearGradient id="cement-ai-entry-orb-fill" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#8AF5FF" />
                    <stop offset="55%" stopColor="#3CC4E0" />
                    <stop offset="100%" stopColor="#2B6CB0" />
                </linearGradient>
            </defs>
            <circle cx="24" cy="24" r="17" fill="url(#cement-ai-entry-orb-fill)" opacity="0.95" />
            <circle cx="24" cy="24" r="8" fill="rgba(255,255,255,0.94)" />
            <path d="M24 5 L27.4 14.3 L37 11 L29.7 18.3 L38.5 24 L29.7 29.7 L37 37 L27.4 33.7 L24 43 L20.6 33.7 L11 37 L18.3 29.7 L9.5 24 L18.3 18.3 L11 11 L20.6 14.3 Z" fill="rgba(255,255,255,0.42)" />
        </svg>
    </span>
);

const AnalysisAssistantEntry: React.FC<AnalysisAssistantEntryProps> = ({
    drillContext,
    tooltipTitle,
    drawerTitle = 'AI 问答',
    presetQuestion,
    actionMode = 'ai_office',
}) => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [drawerOpen, setDrawerOpen] = useState(false);

    const defaultTooltip = actionMode === 'drawer' ? '打开 AI 侧边栏' : '进入综合推演';
    const finalTooltip = tooltipTitle || defaultTooltip;

    const tooltipLabel = useMemo(
        () => (finalTooltip.startsWith('进入') || finalTooltip.startsWith('打开') ? finalTooltip : `进入${finalTooltip}`),
        [finalTooltip],
    );

    const handleAction = () => {
        if (actionMode === 'drawer') {
            setDrawerOpen(true);
            return;
        }

        const issueId = searchParams.get('issue') || '';
        const source = drillContext.topMenu || '专题页';
        const contextStr = drillContext.subMenu || drillContext.summary || '';
        const risk = searchParams.get('risk') || '';
        navigate(`/ai-office?issue=${encodeURIComponent(issueId)}&source=${encodeURIComponent(source)}&context=${encodeURIComponent(contextStr)}&risk=${encodeURIComponent(risk)}`);
    };

    return (
        <>
            <Tooltip title={tooltipLabel}>
                <Button
                    type="primary"
                    shape="circle"
                    icon={<InsightEntryIcon />}
                    aria-label={tooltipLabel}
                    className="cement-ai-icon-pulse"
                    onClick={handleAction}
                />
            </Tooltip>
            {actionMode === 'drawer' && (
                <Drawer
                    title={drawerTitle}
                    placement="right"
                    width={520}
                    open={drawerOpen}
                    onClose={() => setDrawerOpen(false)}
                    styles={{ body: { padding: 16, height: '100%', overflow: 'hidden' } }}
                >
                    {drawerOpen && (
                        <AIAssistant 
                            drillContext={drillContext} 
                            presetRequest={presetQuestion ? { question: presetQuestion, token: Date.now() } : null} 
                            embedded 
                            onClose={() => setDrawerOpen(false)} 
                        />
                    )}
                </Drawer>
            )}
        </>
    );
};

export default AnalysisAssistantEntry;
