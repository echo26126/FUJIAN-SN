import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './layouts/MainLayout';
import { Login } from './pages/Login';

const Home = lazy(() => import('./pages/dashboard/Home'));
const Overview = lazy(() => import('./pages/dashboard/Overview'));
const Sales = lazy(() => import('./pages/dashboard/Sales'));
const Inventory = lazy(() => import('./pages/dashboard/Inventory'));
const Production = lazy(() => import('./pages/dashboard/Production'));
const AIOffice = lazy(() => import('./pages/AIOffice'));
const DataManage = lazy(() => import('./pages/DataManage'));
const Analysis = lazy(() => import('./pages/Analysis'));
const PricingAnalysis = lazy(() => import('./pages/PricingAnalysis'));

const App: React.FC = () => {
    return (
        <BrowserRouter>
            <Suspense fallback={<div style={{ padding: 24 }}>加载中...</div>}>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path="/" element={<MainLayout />}>
                        <Route index element={<Navigate to="/dashboard/home" replace />} />
                        <Route path="dashboard" element={<Navigate to="/dashboard/home" replace />} />
                        <Route path="dashboard/home" element={<Home />} />
                        <Route path="dashboard/overview" element={<Overview />} />
                        <Route path="dashboard/sales" element={<Sales />} />
                        <Route path="dashboard/inventory" element={<Inventory />} />
                        <Route path="dashboard/production" element={<Production />} />
                        <Route path="ai-office" element={<AIOffice />} />
                        <Route path="data-manage" element={<DataManage />} />
                        <Route path="analysis" element={<Analysis />} />
                        <Route path="pricing-analysis" element={<PricingAnalysis />} />
                        <Route path="business-data" element={<div style={{ padding: 24, textAlign: 'center' }}>建设中...</div>} />
                    </Route>
                </Routes>
            </Suspense>
        </BrowserRouter>
    );
};

export default App;
