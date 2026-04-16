import React from 'react';
import { Avatar } from 'antd';
import { UserOutlined } from '@ant-design/icons';

export type RoleType = '市场' | '销售' | '库存' | '生产' | '价策' | '财务' | string;

interface RoleAvatarProps {
    role: RoleType;
    size?: number;
    isActive?: boolean;
    className?: string;
}

const RoleAvatar: React.FC<RoleAvatarProps> = ({ role, size = 40, isActive = true, className = '' }) => {
    let color = '#334155';
    let seed = 'Felix';

    switch (role) {
        case '市场': 
            color = '#1e40af'; // 深蓝
            seed = 'Christian'; // 市场
            break;
        case '销售': 
            color = '#c2410c'; // 深橙
            seed = 'Eden'; // 销售
            break;
        case '库存': 
            color = '#0f766e'; // 深青
            seed = 'Jude'; // 库存
            break;
        case '生产': 
            color = '#166534'; // 深绿
            seed = 'Adrian'; // 生产
            break;
        case '价策': 
            color = '#4338ca'; // 深靛蓝
            seed = 'Liam'; // 价策
            break;
        case '财务': 
            color = '#991b1b'; // 深红
            seed = 'Avery'; // 财务
            break;
        default:
            seed = role;
    }

    // 使用 notionists 风格，该风格偏向干净、现代的插画风人物，适合商务/职业化拟人
    const avatarSrc = `https://api.dicebear.com/9.x/notionists/svg?seed=${seed}&backgroundColor=transparent`;

    return (
        <Avatar
            className={className}
            size={size}
            style={{
                backgroundColor: isActive ? color : '#e2e8f0',
                color: isActive ? '#ffffff' : '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: size * 0.5,
                transition: 'all 0.3s',
                boxShadow: isActive ? `0 4px 12px ${color}40` : 'none',
                border: isActive ? `2px solid ${color}20` : '2px solid #f1f5f9'
            }}
            src={avatarSrc}
            icon={<UserOutlined />}
        />
    );
};

export default RoleAvatar;
