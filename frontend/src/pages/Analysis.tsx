import React from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import BusinessAnalysisPanel from '../components/BusinessAnalysisPanel';
import type { LayoutOutletContext } from '../layouts/layoutContext';

const Analysis: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();
    const [searchParams] = useSearchParams();
    const resolvedTopic = searchParams.get('topic') || 'sales';

    return (
        <BusinessAnalysisPanel
            timeRangeLabel={`${globalYear}年${globalMonth}月`}
            globalYear={globalYear}
            globalMonth={globalMonth}
            initialTopic={resolvedTopic === 'inventory' || resolvedTopic === 'production' ? resolvedTopic : 'sales'}
        />
    );
};

export default Analysis;
