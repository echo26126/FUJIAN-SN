import React, { useEffect, useMemo, useState } from 'react';
import { Layout, Menu, Space, Typography, Select, Dropdown, Avatar, Grid, Segmented, Button } from 'antd';
import { 
    DashboardOutlined, 
    FundOutlined,
    InboxOutlined,
    BuildOutlined,
    RobotOutlined, 
    DatabaseOutlined, 
    UserOutlined,
    LogoutOutlined,
    MenuFoldOutlined,
    MenuUnfoldOutlined,
} from '@ant-design/icons';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { fetchTimeOptions } from '../lib/dashboard';
import { BRANDING_EVENT_NAME, readCustomerLogo } from '../lib/branding';
import brandLogo from '../assets/fjnh-brand.svg';

const { Header, Content, Sider } = Layout;
const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

export const MainLayout: React.FC = () => {
    const screens = useBreakpoint();
    const [collapsed, setCollapsed] = useState(false);
    const [globalGrain, setGlobalGrain] = useState<'month' | 'year'>('month');
    const [globalYear, setGlobalYear] = useState('2025');
    const [globalMonth, setGlobalMonth] = useState('12');
    const [availableYears, setAvailableYears] = useState<number[]>([]);
    const [monthsByYear, setMonthsByYear] = useState<Record<string, number[]>>({});
    const [customerLogo, setCustomerLogo] = useState('');
    
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        const load = async () => {
            try {
                const options = await fetchTimeOptions();
                const years = options.years || [];
                const monthMap = options.months_by_year || {};
                setAvailableYears(years);
                setMonthsByYear(monthMap);
                if (years.length === 0) return;
                const nextYear = years.includes(Number(globalYear)) ? globalYear : String(years[years.length - 1]);
                const yearMonths = monthMap[nextYear] || [];
                const nextMonth = yearMonths.includes(Number(globalMonth))
                    ? globalMonth
                    : (yearMonths.length ? String(yearMonths[yearMonths.length - 1]) : globalMonth);
                if (nextYear !== globalYear) setGlobalYear(nextYear);
                if (nextMonth !== globalMonth) setGlobalMonth(nextMonth);
            } catch {
                // fallback to current hardcoded defaults if time-options is unavailable
            }
        };

        load();
    }, []);

    useEffect(() => {
        const yearMonths = monthsByYear[globalYear] || [];
        if (yearMonths.length === 0) return;
        if (!yearMonths.includes(Number(globalMonth))) {
            setGlobalMonth(String(yearMonths[yearMonths.length - 1]));
        }
    }, [globalMonth, globalYear, monthsByYear]);

    useEffect(() => {
        const syncBranding = () => setCustomerLogo(readCustomerLogo());
        syncBranding();
        window.addEventListener('storage', syncBranding);
        window.addEventListener(BRANDING_EVENT_NAME, syncBranding);
        return () => {
            window.removeEventListener('storage', syncBranding);
            window.removeEventListener(BRANDING_EVENT_NAME, syncBranding);
        };
    }, []);

    const periodOptions = useMemo(() => {
        const years = availableYears.length ? availableYears : [2025];
        return years.flatMap((year) => {
            const months = monthsByYear[String(year)] && monthsByYear[String(year)].length ? monthsByYear[String(year)] : [12];
            return months.map((month) => ({
                label: `${year}年${month}月`,
                value: `${year}-${month}`,
            }));
        });
    }, [availableYears, monthsByYear]);

    const selectedPeriod = `${globalYear}-${globalMonth}`;
    const displayLogo = customerLogo || brandLogo;

    const handleMenuClick = (e: any) => {
        navigate(e.key);
    };

    const menuItems = [
        {
            key: '/dashboard/home',
            icon: <DashboardOutlined />,
            label: '经营首页',
        },
        {
            key: '/dashboard/sales',
            icon: <FundOutlined />,
            label: '销售监控',
        },
        {
            key: '/dashboard/inventory',
            icon: <InboxOutlined />,
            label: '库存监控',
        },
        {
            key: '/dashboard/production',
            icon: <BuildOutlined />,
            label: '生产监控',
        },
        {
            key: '/pricing-analysis',
            icon: <FundOutlined />,
            label: '价策分析',
        },
        {
            key: '/ai-office',
            icon: <RobotOutlined />,
            label: 'AI 办公室',
        },
        {
            key: '/data-manage',
            icon: <DatabaseOutlined />,
            label: '数据管理',
        },
    ];

    const currentMenuLabel = useMemo(() => {
        const current = menuItems.find((item) => item.key === location.pathname);
        return current?.label || 'AI价策智联';
    }, [location.pathname]);

    return (
        <Layout style={{ minHeight: '100vh' }} className="cement-shell">
            <Sider 
                collapsible 
                collapsed={collapsed} 
                onCollapse={(value) => setCollapsed(value)}
                trigger={null}
                width={240}
                collapsedWidth={screens.lg ? 80 : 0}
                breakpoint="lg"
                theme="dark"
                className="cement-shell__sider"
            >
                <div className="cement-shell__brand">
                    {!collapsed ? (
                        <div className="cement-shell__brand-stack">
                            <div className="cement-shell__brand-image-wrap">
                                <img
                                    src={displayLogo}
                                    alt={customerLogo ? '客户品牌LOGO' : '福建水泥品牌LOGO'}
                                    className="cement-shell__brand-image"
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="cement-shell__client-brand cement-shell__client-brand--collapsed">
                            <div className="cement-shell__client-logo">
                                <img
                                    src={displayLogo}
                                    alt={customerLogo ? '客户品牌LOGO' : '福建水泥品牌LOGO'}
                                    className="cement-shell__client-logo-image"
                                />
                            </div>
                        </div>
                    )}
                </div>
                <Menu
                    theme="dark"
                    mode="inline"
                    selectedKeys={[location.pathname]}
                    items={menuItems}
                    onClick={handleMenuClick}
                    className="cement-shell__menu"
                />
            </Sider>
            <Layout>
                <Header className="cement-shell__header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: screens.md ? 'nowrap' : 'wrap' }}>
                    <Space size={12} align="center">
                        <Button
                            type="text"
                            className="cement-shell__collapse-btn"
                            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                            onClick={() => setCollapsed((value) => !value)}
                            aria-label={collapsed ? '展开菜单' : '收起菜单'}
                        />
                        <Text className="cement-shell__current-menu">{currentMenuLabel}</Text>
                    </Space>
                    <Space size="large" wrap style={{ justifyContent: screens.md ? 'flex-end' : 'space-between', width: screens.md ? 'auto' : '100%' }}>
                        <Space className="cement-shell__timebox" size={10} align="center" wrap>
                            <div className="cement-shell__grain-control">
                                <Text className="cement-shell__grain-label">周期</Text>
                                <Segmented
                                    size="middle"
                                    value={globalGrain}
                                    onChange={(value) => setGlobalGrain(value as 'month' | 'year')}
                                    options={[
                                        { label: '月', value: 'month' },
                                        { label: '年', value: 'year' },
                                    ]}
                                    className="cement-shell__grain-toggle"
                                />
                            </div>
                            <Select
                                value={selectedPeriod}
                                onChange={(value) => {
                                    const [year, month] = String(value).split('-');
                                    setGlobalYear(year);
                                    setGlobalMonth(month);
                                }}
                                options={periodOptions}
                                style={{ width: 136 }}
                                className="cement-shell__period-select"
                                popupMatchSelectWidth={false}
                            />
                        </Space>
                        <Dropdown menu={{ items: [{ key: 'logout', icon: <LogoutOutlined />, label: '退出登录', onClick: () => navigate('/login') }] }}>
                            <Space style={{ cursor: 'pointer' }}>
                                <Avatar icon={<UserOutlined />} />
                                <Text>Admin</Text>
                            </Space>
                        </Dropdown>
                    </Space>
                </Header>
                <Content className="cement-shell__content">
                    <Outlet context={{ globalGrain, globalYear: Number(globalYear), globalMonth: Number(globalMonth) }} />
                </Content>
            </Layout>
        </Layout>
    );
};
