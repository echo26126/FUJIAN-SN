import React from 'react';
import { useOutletContext } from 'react-router-dom';
import PricingDecisionPanel from '../components/PricingDecisionPanel';
import type { LayoutOutletContext } from '../layouts/layoutContext';

const PricingAnalysis: React.FC = () => {
    const { globalYear, globalMonth } = useOutletContext<LayoutOutletContext>();

    return (
        <PricingDecisionPanel
            timeRangeLabel={`${globalYear}年${globalMonth}月`}
            globalYear={globalYear}
            globalMonth={globalMonth}
        />
    );
};

export default PricingAnalysis;