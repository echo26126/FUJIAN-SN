import React, { useState } from 'react';
import { Card, Input, Button, Typography, Space, message, Layout } from 'antd';
import { UserOutlined, LockOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';

const { Title, Text } = Typography;

export const Login: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const handleLogin = () => {
        setLoading(true);
        setTimeout(() => {
            message.success('登录成功');
            navigate('/dashboard/home');
        }, 800);
    };

    return (
        <Layout style={{ minHeight: '100vh', background: '#f0f2f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Card style={{ width: 400, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                    <Title level={3}>福建水泥 AI价策智联</Title>
                    <Text type="secondary">欢迎使用平台，请输入凭证</Text>
                </div>
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                    <Input size="large" prefix={<UserOutlined />} placeholder="请输入用户名" defaultValue="admin" />
                    <Input.Password size="large" prefix={<LockOutlined />} placeholder="请输入密码" defaultValue="123456" />
                    <Button type="primary" size="large" block onClick={handleLogin} loading={loading}>
                        登 录
                    </Button>
                </Space>
            </Card>
        </Layout>
    );
};
