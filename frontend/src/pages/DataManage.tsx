import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card, Col, Descriptions, Drawer, Empty, message, Row, Spin, Space, Table, Tag, Typography, Upload } from 'antd';
import { DeleteOutlined, FileExcelOutlined, PictureOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import axios from 'axios';
import { clearCustomerLogo, readCustomerLogo, saveCustomerLogo } from '../lib/branding';

const { Title, Text, Paragraph } = Typography;

type UploadBatchRow = {
    batch_id: string;
    source_filename: string;
    template_type: string;
    template_name: string;
    stability: string;
    risk_level: string;
    ingestion_path: string;
    ingestion_path_label: string;
    recognized_by: string[];
    status: string;
    record_count: number;
    sheet_summary: Record<string, number>;
    issues: string[];
    created_at: string;
};

type UploadBatchListResponse = {
    total: number;
    rows: UploadBatchRow[];
};

type UploadBatchDetailResponse = {
    batch: UploadBatchRow;
    summary: {
        record_count: number;
        date_span: {
            start: string;
            end: string;
        };
        metric_counts: Array<{ metric_name: string; count: number }>;
        org_counts: Array<{ org_name: string; count: number }>;
        region_counts: Array<{ region_name: string; count: number }>;
        latest_records: Array<Record<string, any>>;
    };
};

type TemplateGuide = {
    template_key: string;
    template_name: string;
    use_case: string;
    parser_template_type: string;
    required_fields: string[];
    field_descriptions: Record<string, string>;
    required_notes: string[];
    example_notes: string[];
    common_errors: string[];
    download_filename: string;
    download_url: string;
};

type TemplateGuideListResponse = {
    templates: TemplateGuide[];
};

type UploadResultSummary = {
    filename: string;
    template_name: string;
    template_type: string;
    record_count: number;
    risk_level: string;
    ingestion_path: string;
    ingestion_path_label: string;
    issues: string[];
    batch_id: string;
};

const templateColorMap: Record<string, string> = {
    sales_data: 'blue',
    sales_order: 'geekblue',
    production_daily: 'orange',
    operations_plan: 'purple',
    market_price: 'gold',
    competitor_price: 'red',
};

const riskColorMap: Record<string, string> = {
    低: 'green',
    中: 'gold',
    高: 'red',
};

const DataManage: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [batches, setBatches] = useState<UploadBatchRow[]>([]);
    const [total, setTotal] = useState(0);
    const [selectedBatchId, setSelectedBatchId] = useState<string>('');
    const [batchDetail, setBatchDetail] = useState<UploadBatchDetailResponse | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [instructionOpen, setInstructionOpen] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState<TemplateGuide | null>(null);
    const [customerLogo, setCustomerLogo] = useState('');
    const [templateLoading, setTemplateLoading] = useState(false);
    const [templateGuides, setTemplateGuides] = useState<TemplateGuide[]>([]);
    const [lastUploadResult, setLastUploadResult] = useState<UploadResultSummary | null>(null);

    const loadBatches = async () => {
        setLoading(true);
        try {
            const response = await axios.get<UploadBatchListResponse>('/api/data/batches', { params: { limit: 12 } });
            setBatches(response.data.rows || []);
            setTotal(response.data.total || 0);
        } catch (error) {
            message.error('批次列表加载失败');
        } finally {
            setLoading(false);
        }
    };

    const loadBatchDetail = async (batchId: string) => {
        if (!batchId) return;
        setSelectedBatchId(batchId);
        setDrawerOpen(true);
        setDetailLoading(true);
        try {
            const response = await axios.get<UploadBatchDetailResponse>(`/api/data/batches/${batchId}`);
            setBatchDetail(response.data);
        } catch (error) {
            message.error('批次详情加载失败');
            setDrawerOpen(false);
        } finally {
            setDetailLoading(false);
        }
    };

    const loadTemplateGuides = async () => {
        setTemplateLoading(true);
        try {
            const response = await axios.get<TemplateGuideListResponse>('/api/data/templates');
            setTemplateGuides(response.data.templates || []);
        } catch (error) {
            message.error('模板列表加载失败');
        } finally {
            setTemplateLoading(false);
        }
    };

    useEffect(() => {
        loadBatches();
        loadTemplateGuides();
        setCustomerLogo(readCustomerLogo());
    }, []);

    const triggerTemplateDownload = (template: TemplateGuide) => {
        const link = document.createElement('a');
        link.href = template.download_url;
        link.download = template.download_filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleLogoBeforeUpload = (file: File) => {
        const isImage = file.type.startsWith('image/');
        if (!isImage) {
            message.error('请上传 PNG、JPG、SVG 等图片文件');
            return Upload.LIST_IGNORE;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const result = typeof reader.result === 'string' ? reader.result : '';
            if (!result) {
                message.error('LOGO 读取失败，请重试');
                return;
            }
            saveCustomerLogo(result);
            setCustomerLogo(result);
            message.success('客户品牌 LOGO 已更新，左侧菜单即时生效');
        };
        reader.readAsDataURL(file);
        return false;
    };

    const stats = useMemo(() => {
        const totalRecords = batches.reduce((sum, item) => sum + (item.record_count || 0), 0);
        const latest = batches[0];
        return {
            totalBatches: total,
            totalRecords,
            latestTemplate: latest?.template_name || '暂无',
            latestTime: latest?.created_at || '暂无',
        };
    }, [batches, total]);

    const uploadProps = {
        name: 'file',
        action: '/api/data/upload',
        accept: '.xls,.xlsx',
        showUploadList: false,
        onChange(info: any) {
            if (info.file.status === 'done') {
                const result = info.file.response?.result;
                const issues = (result?.issues || []) as string[];
                setLastUploadResult({
                    filename: info.file.name,
                    template_name: result?.template_name || '未知模板',
                    template_type: result?.template_type || 'unknown',
                    record_count: Number(result?.record_count || 0),
                    risk_level: result?.risk_level || '未知',
                    ingestion_path: result?.ingestion_path || '',
                    ingestion_path_label: result?.ingestion_path_label || '',
                    issues,
                    batch_id: result?.batch_id || '',
                });
                message.success(`${info.file.name} 上传成功：模板=${result?.template_name || '-'}，写入=${result?.record_count || 0}条`);
                loadBatches().then(() => {
                    if (result?.batch_id) {
                        loadBatchDetail(result.batch_id);
                    }
                });
            } else if (info.file.status === 'error') {
                const detail = info.file.response?.detail || `${info.file.name} 上传失败`;
                setLastUploadResult({
                    filename: info.file.name,
                    template_name: '识别失败',
                    template_type: 'unknown',
                    record_count: 0,
                    risk_level: '高',
                    ingestion_path: '',
                    ingestion_path_label: '',
                    issues: [String(detail)],
                    batch_id: '',
                });
                message.error(detail);
            }
        },
    };

    const columns = [
        {
            title: '文件名称',
            dataIndex: 'source_filename',
            key: 'source_filename',
            render: (value: string) => <Text strong>{value}</Text>,
        },
        {
            title: '模板类型',
            dataIndex: 'template_name',
            key: 'template_name',
            render: (_: string, row: UploadBatchRow) => (
                <Tag color={templateColorMap[row.template_type] || 'default'}>{row.template_name}</Tag>
            ),
        },
        {
            title: '接入路径',
            dataIndex: 'ingestion_path_label',
            key: 'ingestion_path_label',
            render: (value: string) => <Tag>{value || '未标注'}</Tag>,
        },
        {
            title: '记录数',
            dataIndex: 'record_count',
            key: 'record_count',
            render: (value: number) => `${value} 条`,
        },
        {
            title: '风险等级',
            dataIndex: 'risk_level',
            key: 'risk_level',
            render: (value: string) => <Tag color={riskColorMap[value] || 'default'}>{value}</Tag>,
        },
        {
            title: '识别方式',
            dataIndex: 'recognized_by',
            key: 'recognized_by',
            render: (value: string[]) => value?.map((item) => <Tag key={item}>{item}</Tag>),
        },
        {
            title: '创建时间',
            dataIndex: 'created_at',
            key: 'created_at',
        },
        {
            title: '操作',
            key: 'action',
            render: (_: unknown, row: UploadBatchRow) => (
                <Button type="link" icon={<SearchOutlined />} onClick={() => loadBatchDetail(row.batch_id)}>
                    查看摘要
                </Button>
            ),
        },
    ];

    return (
        <Space direction="vertical" size={18} style={{ width: '100%', padding: 16 }}>
            <div className="cement-page-hero">
                <Row gutter={20} align="middle">
                    <Col xs={24} lg={15}>
                        <Space direction="vertical" size={8}>
                            <Tag color="cyan" className="cement-soft-tag">数据管理</Tag>
                            <Title level={2} style={{ margin: 0, color: '#10233d' }}>上传后即生效的业务数据台账</Title>
                            <Paragraph style={{ margin: 0, color: '#5f728c', fontSize: 15 }}>
                                数据接入默认主路径为客户固定格式原始文件直传（销售数据/销售订单/生产日报），标准模板上传仅作为兜底。上传后系统自动识别并写入统一事实表，批次台账即时可追踪。
                            </Paragraph>
                        </Space>
                    </Col>
                    <Col xs={24} lg={9}>
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                        <Card className="cement-glass-card" style={{ borderRadius: 20 }}>
                            <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                <Text type="secondary">快速上传</Text>
                                <Upload {...uploadProps} showUploadList={{ showRemoveIcon: false }}>
                                    <Button size="large" type="primary" icon={<UploadOutlined />} className="cement-quick-action" style={{ width: '100%' }}>
                                        选择 Excel 文件并上传
                                    </Button>
                                </Upload>
                                <Text type="secondary" style={{ fontSize: 13, lineHeight: 1.5, display: 'block' }}>系统会自动识别模板、写入统一事实表并返回成功记录数，若存在格式异常将明确提示报错。</Text>
                            </Space>
                        </Card>
                        <Card className="cement-glass-card" size="small" style={{ borderRadius: 18 }}>
                            <Space direction="vertical" size={10} style={{ width: '100%' }}>
                                <Space align="center" size={8}>
                                    <PictureOutlined style={{ color: '#2b6cb0' }} />
                                    <Text strong>客户品牌 LOGO</Text>
                                </Space>
                                <div style={{ borderRadius: 12, background: '#f8fafc', border: '1px dashed #cbd5e1', minHeight: 64, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px 12px' }}>
                                    {customerLogo ? (
                                        <img src={customerLogo} alt="客户品牌LOGO预览" style={{ maxWidth: '100%', maxHeight: 44, objectFit: 'contain', display: 'block' }} />
                                    ) : (
                                        <Text type="secondary" style={{ fontSize: 12 }}>未上传正式 LOGO</Text>
                                    )}
                                </div>
                                <Space wrap>
                                    <Upload accept="image/*" showUploadList={false} beforeUpload={handleLogoBeforeUpload}>
                                        <Button size="small" icon={<UploadOutlined />}>上传 LOGO</Button>
                                    </Upload>
                                    {customerLogo ? (
                                        <Button size="small" icon={<DeleteOutlined />} onClick={() => {
                                            clearCustomerLogo();
                                            setCustomerLogo('');
                                            message.success('客户品牌 LOGO 已清除');
                                        }}>
                                            清除
                                        </Button>
                                    ) : null}
                                </Space>
                                <Text type="secondary" style={{ fontSize: 12 }}>建议上传客户正式提供的 PNG、SVG 或 JPG 文件。</Text>
                            </Space>
                        </Card>
                        </Space>
                    </Col>
                </Row>
            </div>

            <Row gutter={16}>
                <Col xs={24} sm={12} xl={6}>
                    <Card className="cement-glass-card cement-kpi-card">
                        <Text type="secondary">批次数</Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong style={{ fontSize: 24 }}>{stats.totalBatches}</Text>
                        </div>
                    </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                    <Card className="cement-glass-card cement-kpi-card">
                        <Text type="secondary">累计记录数</Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong style={{ fontSize: 24 }}>{stats.totalRecords}</Text>
                        </div>
                    </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                    <Card className="cement-glass-card cement-kpi-card">
                        <Text type="secondary">最近模板</Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong style={{ fontSize: 24 }}>{stats.latestTemplate}</Text>
                        </div>
                    </Card>
                </Col>
                <Col xs={24} sm={12} xl={6}>
                    <Card className="cement-glass-card cement-kpi-card">
                        <Text type="secondary">最近时间</Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong style={{ fontSize: 24 }}>{stats.latestTime}</Text>
                        </div>
                    </Card>
                </Col>
            </Row>

            <Card className="cement-glass-card" title="标准数据模板">
                <Spin spinning={templateLoading}>
                    <Row gutter={[16, 16]}>
                        {templateGuides.map((template) => (
                            <Col xs={24} sm={12} lg={8} xl={8} key={template.template_key}>
                                <Card size="small" bordered style={{ borderRadius: 12, borderColor: '#e2e8f0', transition: 'all 0.3s' }} hoverable>
                                    <Space direction="vertical" size={12} style={{ width: '100%' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Space>
                                                <FileExcelOutlined style={{ color: '#16a3b7', fontSize: 18 }} />
                                                <Text strong style={{ fontSize: 15, color: '#10233d' }}>{template.template_name}</Text>
                                            </Space>
                                            <Tag color={templateColorMap[template.parser_template_type] || 'default'} style={{ margin: 0, border: 'none' }}>
                                                {template.parser_template_type}
                                            </Tag>
                                        </div>
                                        <Text type="secondary" style={{ fontSize: 13, display: 'block', minHeight: 40 }}>
                                            {template.use_case}
                                        </Text>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 12, borderTop: '1px dashed #e2e8f0' }}>
                                            <Button type="link" size="small" style={{ padding: 0 }} onClick={() => {
                                                setSelectedTemplate(template);
                                                setInstructionOpen(true);
                                            }}>
                                                填写说明
                                            </Button>
                                            <Button
                                                type="primary"
                                                ghost
                                                size="small"
                                                icon={<FileExcelOutlined />}
                                                onClick={() => {
                                                    triggerTemplateDownload(template);
                                                    message.success(`开始下载 ${template.template_name}`);
                                                }}
                                            >
                                                下载模板
                                            </Button>
                                        </div>
                                    </Space>
                                </Card>
                            </Col>
                        ))}
                    </Row>
                </Spin>
            </Card>

            <Card className="cement-glass-card" title="近期上传批次" style={{ marginBottom: 6 }}>
                <Spin spinning={loading}>
                    {batches.length > 0 ? (
                        <Table
                            rowKey="batch_id"
                            dataSource={batches}
                            pagination={false}
                            columns={columns}
                        />
                    ) : (
                        <Empty description="暂无上传批次，先上传一份 Excel 看看效果" />
                    )}
                </Spin>
            </Card>

            <Card className="cement-muted-card" title="最新上传反馈">
                {lastUploadResult ? (
                    <Descriptions bordered size="small" column={2}>
                        <Descriptions.Item label="上传结果">
                            {lastUploadResult.batch_id ? <Tag color="green">上传成功</Tag> : <Tag color="red">上传失败</Tag>}
                        </Descriptions.Item>
                        <Descriptions.Item label="识别模板">{lastUploadResult.template_name}</Descriptions.Item>
                        <Descriptions.Item label="写入记录数">{lastUploadResult.record_count} 条</Descriptions.Item>
                        <Descriptions.Item label="风险等级">{lastUploadResult.risk_level}</Descriptions.Item>
                        <Descriptions.Item label="识别路径" span={2}>
                            {lastUploadResult.ingestion_path_label || '未识别'}
                        </Descriptions.Item>
                        <Descriptions.Item label="联动状态" span={2}>
                            {lastUploadResult.batch_id ? '数据已进入批次台账，可联动看板更新。' : '未进入批次台账，请按模板修正后重新上传。'}
                        </Descriptions.Item>
                        <Descriptions.Item label="风险/异常提示" span={2}>
                            {lastUploadResult.issues.length ? lastUploadResult.issues.join('；') : '无异常提示。'}
                        </Descriptions.Item>
                    </Descriptions>
                ) : (
                    <Empty description="上传完成后将展示模板识别、写入记录与风险提示" />
                )}
            </Card>

            <Drawer
                title={`批次详情${selectedBatchId ? ` · ${selectedBatchId.slice(0, 8)}` : ''}`}
                width={860}
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                destroyOnClose={false}
            >
                <Spin spinning={detailLoading}>
                    {batchDetail ? (
                        <>
                            <Descriptions bordered size="small" column={2} style={{ marginBottom: 20 }}>
                                <Descriptions.Item label="文件名称">{batchDetail.batch.source_filename}</Descriptions.Item>
                                <Descriptions.Item label="模板类型">{batchDetail.batch.template_name}</Descriptions.Item>
                                <Descriptions.Item label="风险等级">
                                    <Tag color={riskColorMap[batchDetail.batch.risk_level] || 'default'} className="cement-soft-tag">{batchDetail.batch.risk_level}</Tag>
                                </Descriptions.Item>
                                <Descriptions.Item label="接入路径">{batchDetail.batch.ingestion_path_label || '未标注'}</Descriptions.Item>
                                <Descriptions.Item label="识别方式">
                                    {batchDetail.batch.recognized_by?.map((item) => <Tag key={item} className="cement-soft-tag">{item}</Tag>)}
                                </Descriptions.Item>
                                <Descriptions.Item label="记录数">{batchDetail.summary.record_count}</Descriptions.Item>
                                <Descriptions.Item label="数据区间">
                                    {batchDetail.summary.date_span.start || '-'} 至 {batchDetail.summary.date_span.end || '-'}
                                </Descriptions.Item>
                            </Descriptions>

                            <Card size="small" title="解析摘要" className="cement-muted-card" style={{ marginBottom: 16 }}>
                                <div style={{ display: 'grid', gap: 8 }}>
                                    <Text>Sheet 汇总：{Object.keys(batchDetail.batch.sheet_summary || {}).length > 0 ? JSON.stringify(batchDetail.batch.sheet_summary) : '无'}</Text>
                                    <Text>问题提示：{batchDetail.batch.issues?.length ? batchDetail.batch.issues.join('；') : '无'}</Text>
                                </div>
                            </Card>

                            <Card size="small" title="TOP 指标 / 组织 / 区域" className="cement-muted-card" style={{ marginBottom: 16 }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
                                    <div>
                                        <Text strong>指标</Text>
                                        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                                            {batchDetail.summary.metric_counts.map((item) => (
                                                <Tag key={item.metric_name} className="cement-soft-tag">{item.metric_name}：{item.count}</Tag>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <Text strong>组织</Text>
                                        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                                            {batchDetail.summary.org_counts.map((item) => (
                                                <Tag key={item.org_name} className="cement-soft-tag">{item.org_name}：{item.count}</Tag>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <Text strong>区域</Text>
                                        <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                                            {batchDetail.summary.region_counts.map((item) => (
                                                <Tag key={item.region_name} className="cement-soft-tag">{item.region_name}：{item.count}</Tag>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </Card>

                            <Card size="small" title="最新明细样例" className="cement-muted-card">
                                <Table
                                    size="small"
                                    rowKey={(record, index) => `${record.record_id || 'row'}-${index}`}
                                    pagination={false}
                                    dataSource={batchDetail.summary.latest_records}
                                    columns={[
                                        { title: '日期', dataIndex: 'record_date', key: 'record_date' },
                                        { title: '组织', dataIndex: 'org_name', key: 'org_name' },
                                        { title: '区域', dataIndex: 'region_name', key: 'region_name' },
                                        { title: '产品', dataIndex: 'product_name', key: 'product_name' },
                                        { title: '数量', dataIndex: 'quantity', key: 'quantity' },
                                        { title: '价格', dataIndex: 'price', key: 'price' },
                                    ]}
                                />
                            </Card>
                        </>
                    ) : (
                        <Empty description="点击批次摘要后查看详情" />
                    )}
                </Spin>
            </Drawer>

            <Drawer
                title={(selectedTemplate?.template_name || '') + ' - 填写说明'}
                placement="right"
                width={480}
                onClose={() => setInstructionOpen(false)}
                open={instructionOpen}
            >
                {selectedTemplate && (
                    <Space direction="vertical" size={24} style={{ width: '100%' }}>
                        <Descriptions column={1} bordered size="small" layout="vertical">
                            <Descriptions.Item label={<Text strong>适用专题</Text>}>
                                <Tag color={templateColorMap[selectedTemplate.parser_template_type] || 'default'}>
                                    {selectedTemplate.parser_template_type}
                                </Tag>
                            </Descriptions.Item>
                            <Descriptions.Item label={<Text strong>用途说明</Text>}>
                                <Text>{selectedTemplate.use_case}</Text>
                            </Descriptions.Item>
                            <Descriptions.Item label={<Text strong>包含字段</Text>}>
                                <Space wrap>
                                    {selectedTemplate.required_fields.map((f: string) => (
                                        <Tag key={f} style={{ margin: 0 }}>{f}</Tag>
                                    ))}
                                </Space>
                            </Descriptions.Item>
                        </Descriptions>
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 12, fontSize: 16 }}>字段说明</Text>
                            <div style={{ display: 'grid', gap: 8 }}>
                                {Object.entries(selectedTemplate.field_descriptions || {}).map(([field, desc]) => (
                                    <Text key={field}>
                                        <Tag style={{ marginRight: 8 }}>{field}</Tag>
                                        {desc}
                                    </Text>
                                ))}
                            </div>
                        </div>
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 12, fontSize: 16 }}>填写规范与必填项</Text>
                            <ul style={{ paddingLeft: 20, color: '#334155', lineHeight: 1.8 }}>
                                {(selectedTemplate.required_notes || []).map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </div>
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 12, fontSize: 16 }}>示例说明</Text>
                            <ul style={{ paddingLeft: 20, color: '#334155', lineHeight: 1.8 }}>
                                {(selectedTemplate.example_notes || []).map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </div>
                        <div>
                            <Text strong style={{ display: 'block', marginBottom: 12, fontSize: 16, color: '#b91c1c' }}>常见错误与风险提示</Text>
                            <Space direction="vertical" size={8} style={{ width: '100%', background: '#fef2f2', padding: 16, borderRadius: 8, border: '1px solid #fecaca' }}>
                                {(selectedTemplate.common_errors || []).map((item) => (
                                    <Text key={item} style={{ color: '#991b1b', fontSize: 14 }}>- {item}</Text>
                                ))}
                            </Space>
                        </div>
                    </Space>
                )}
            </Drawer>
        </Space>
    );
};

export default DataManage;
