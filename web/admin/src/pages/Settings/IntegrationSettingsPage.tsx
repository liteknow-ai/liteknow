import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PlusIcon,
  RefreshCcwIcon,
  PlayIcon,
  Trash2Icon,
  EditIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  Loader2Icon,
  SettingsIcon,
  KeyIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import {
  listConnectors,
  createConnector,
  updateConnector,
  deleteConnector,
  testConnection,
  syncData,
  Connector,
  ConnectorCreateDTO,
  CONNECTOR_TYPES,
} from '@/api/connector';

// Type-specific configuration fields
const CONFIG_FIELDS: Record<string, { fields: { key: string; label: string; type: 'text' | 'password' | 'number' | 'textarea'; required?: boolean; placeholder?: string }[] }> = {
  ldap: {
    fields: [
      { key: 'serverUrl', label: '服务器地址', type: 'text', required: true, placeholder: 'ldap://server:389' },
      { key: 'baseDN', label: 'Base DN', type: 'text', required: true, placeholder: 'dc=company,dc=com' },
      { key: 'bindDN', label: 'Bind DN', type: 'text', required: true, placeholder: 'cn=admin,dc=company,dc=com' },
      { key: 'bindPassword', label: 'Bind密码', type: 'password', required: true },
      { key: 'searchFilter', label: '搜索过滤器', type: 'text', placeholder: '(uid={username})' },
    ],
  },
  wechat: {
    fields: [
      { key: 'corpId', label: '企业ID', type: 'text', required: true },
      { key: 'agentId', label: '应用AgentId', type: 'text', required: true },
      { key: 'secret', label: '应用Secret', type: 'password', required: true },
      { key: 'token', label: 'Token', type: 'text' },
      { key: 'encodingAESKey', label: 'EncodingAESKey', type: 'text' },
    ],
  },
  dingtalk: {
    fields: [
      { key: 'corpId', label: '企业ID', type: 'text', required: true },
      { key: 'agentId', label: '应用AgentId', type: 'text', required: true },
      { key: 'appSecret', label: '应用Secret', type: 'password', required: true },
      { key: 'appKey', label: '应用Key', type: 'text', required: true },
    ],
  },
  feishu: {
    fields: [
      { key: 'appId', label: '应用ID', type: 'text', required: true },
      { key: 'appSecret', label: '应用Secret', type: 'password', required: true },
      { key: 'encryptKey', label: 'EncryptKey', type: 'text' },
      { key: 'verificationToken', label: 'VerificationToken', type: 'text' },
    ],
  },
  database: {
    fields: [
      { key: 'host', label: '主机地址', type: 'text', required: true, placeholder: 'localhost' },
      { key: 'port', label: '端口', type: 'number', required: true, placeholder: '3306' },
      { key: 'database', label: '数据库名', type: 'text', required: true },
      { key: 'username', label: '用户名', type: 'text', required: true },
      { key: 'password', label: '密码', type: 'password', required: true },
      { key: 'driver', label: '驱动类型', type: 'text', placeholder: 'mysql/postgresql/oracle' },
    ],
  },
  api: {
    fields: [
      { key: 'baseUrl', label: 'Base URL', type: 'text', required: true, placeholder: 'https://api.example.com' },
      { key: 'apiKey', label: 'API Key', type: 'password', required: true },
      { key: 'headers', label: '自定义Headers', type: 'textarea', placeholder: '{"X-Custom-Header": "value"}' },
      { key: 'timeout', label: '超时时间(ms)', type: 'number', placeholder: '30000' },
    ],
  },
  knowledge: {
    fields: [
      { key: 'baseUrl', label: '知识库地址', type: 'text', required: true },
      { key: 'apiKey', label: 'API Key', type: 'password', required: true },
      { key: 'collectionId', label: 'Collection ID', type: 'text' },
    ],
  },
};

// Connector type color mapping
const TYPE_COLORS: Record<string, string> = {
  ldap: 'bg-blue-100 text-blue-600',
  wechat: 'bg-green-100 text-green-600',
  dingtalk: 'bg-blue-100 text-blue-600',
  feishu: 'bg-cyan-100 text-cyan-600',
  database: 'bg-purple-100 text-purple-600',
  api: 'bg-orange-100 text-orange-600',
  knowledge: 'bg-indigo-100 text-indigo-600',
};

// Status badge style
const STATUS_STYLES: Record<string, string> = {
  connected: 'bg-green-100 text-green-700 border-green-200',
  disconnected: 'bg-gray-100 text-gray-700 border-gray-200',
  error: 'bg-red-100 text-red-700 border-red-200',
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  connected: <CheckCircleIcon className="w-4 h-4" />,
  disconnected: <XCircleIcon className="w-4 h-4" />,
  error: <AlertCircleIcon className="w-4 h-4" />,
};

export default function IntegrationSettingsPage() {
  const { t } = useTranslation();
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [loading, setLoading] = useState(true);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedConnector, setSelectedConnector] = useState<Connector | null>(null);
  const [testingConnection, setTestingConnection] = useState<string | null>(null);
  const [syncingData, setSyncingData] = useState<string | null>(null);

  // Form state for create/edit
  const [formData, setFormData] = useState<{
    name: string;
    type: string;
    description: string;
    config: Record<string, string>;
  }>({
    name: '',
    type: '',
    description: '',
    config: {},
  });

  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);

  // Load connectors
  const loadConnectors = async () => {
    setLoading(true);
    try {
      const result = await listConnectors(1, 100);
      setConnectors(result.records || []);
    } catch (error) {
      toast.error(t('common.loadFailed') || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConnectors();
  }, []);

  // Reset form
  const resetForm = () => {
    setFormData({ name: '', type: '', description: '', config: {} });
  };

  // Open create dialog
  const handleCreate = () => {
    resetForm();
    setCreateDialogOpen(true);
  };

  // Open edit dialog
  const handleEdit = (connector: Connector) => {
    setSelectedConnector(connector);
    setFormData({
      name: connector.name,
      type: connector.type,
      description: connector.description || '',
      config: connector.config || {},
    });
    setEditDialogOpen(true);
  };

  // Open delete dialog
  const handleDeleteConfirm = (connector: Connector) => {
    setSelectedConnector(connector);
    setDeleteDialogOpen(true);
  };

  // Submit create
  const handleCreateSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error(t('settings.connectorNameRequired') || '请输入连接器名称');
      return;
    }
    if (!formData.type) {
      toast.error(t('settings.connectorTypeRequired') || '请选择连接器类型');
      return;
    }

    try {
      await createConnector({
        name: formData.name,
        type: formData.type,
        description: formData.description,
        config: formData.config,
      });
      toast.success(t('settings.connectorCreated') || '连接器创建成功');
      setCreateDialogOpen(false);
      resetForm();
      loadConnectors();
    } catch (error) {
      toast.error(t('common.createFailed') || '创建失败');
    }
  };

  // Submit edit
  const handleEditSubmit = async () => {
    if (!selectedConnector) return;

    try {
      await updateConnector(selectedConnector.id, {
        name: formData.name,
        description: formData.description,
        config: formData.config,
      });
      toast.success(t('settings.connectorUpdated') || '连接器更新成功');
      setEditDialogOpen(false);
      resetForm();
      loadConnectors();
    } catch (error) {
      toast.error(t('common.updateFailed') || '更新失败');
    }
  };

  // Confirm delete
  const handleDeleteSubmit = async () => {
    if (!selectedConnector) return;

    try {
      await deleteConnector(selectedConnector.id);
      toast.success(t('settings.connectorDeleted') || '连接器删除成功');
      setDeleteDialogOpen(false);
      loadConnectors();
    } catch (error) {
      toast.error(t('common.deleteFailed') || '删除失败');
    }
  };

  // Test connection
  const handleTestConnection = async (connector: Connector) => {
    setTestingConnection(connector.id);
    try {
      const result = await testConnection(connector.id);
      if (result.success) {
        toast.success(t('settings.connectionTestSuccess') || '连接测试成功');
      } else {
        toast.error(result.message || t('settings.connectionTestFailed') || '连接测试失败');
      }
      loadConnectors();
    } catch (error) {
      toast.error(t('settings.connectionTestFailed') || '连接测试失败');
    } finally {
      setTestingConnection(null);
    }
  };

  // Sync data
  const handleSyncData = async (connector: Connector) => {
    setSyncingData(connector.id);
    try {
      await syncData(connector.id);
      toast.success(t('settings.syncSuccess') || '数据同步成功');
      loadConnectors();
    } catch (error) {
      toast.error(t('settings.syncFailed') || '数据同步失败');
    } finally {
      setSyncingData(null);
    }
  };

  // Handle type change in form
  const handleTypeChange = (type: string) => {
    const defaultConfig: Record<string, string> = {};
    const fields = CONFIG_FIELDS[type]?.fields || [];
    fields.forEach((f) => {
      defaultConfig[f.key] = '';
    });
    setFormData({ ...formData, type, config: defaultConfig });
  };

  // Handle config field change
  const handleConfigChange = (key: string, value: string) => {
    setFormData({
      ...formData,
      config: { ...formData.config, [key]: value },
    });
  };

  // Copy API key
  const handleCopyApiKey = () => {
    navigator.clipboard.writeText(apiKey);
    toast.success(t('common.copied') || '已复制');
  };

  // Regenerate API key
  const handleRegenerateApiKey = () => {
    const newKey = 'sk-' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    setApiKey(newKey);
    toast.success(t('settings.apiKeyRegenerated') || 'API Key已重新生成');
  };

  // Get connector type display name
  const getTypeName = (type: string) => {
    return CONNECTOR_TYPES.find((t) => t.id === type)?.name || type;
  };

  const containerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: 'spring', stiffness: 100, damping: 15 },
    },
  };

  return (
    <SettingsLayout>
      <div className="space-y-6">
        {/* Header */}
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <SettingsIcon className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-semibold">
                      {t('settings.integration') || '集成对接'}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t('settings.integrationDesc') || '配置外部系统连接与数据同步'}
                    </p>
                  </div>
                </div>
                <Button onClick={handleCreate} size="sm">
                  <PlusIcon className="w-4 h-4 mr-2" />
                  {t('settings.addConnector') || '添加连接器'}
                </Button>
              </div>
            </CardHeader>
          </Card>
        </motion.div>

        {/* Connector List */}
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t('settings.connectorList') || '连接器列表'}</CardTitle>
              <CardDescription>
                {t('settings.connectorListDesc') || '已配置的外部系统连接'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : connectors.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                  <InfoIcon className="w-8 h-8 mb-2" />
                  <p className="text-sm">{t('settings.noConnector') || '暂无连接器配置'}</p>
                  <p className="text-xs mt-1">{t('settings.noConnectorDesc') || '点击上方按钮添加连接器'}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <AnimatePresence>
                    {connectors.map((connector) => (
                      <motion.div
                        key={connector.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-sm ${TYPE_COLORS[connector.type] || 'bg-gray-100 text-gray-600'}`}>
                            {getTypeName(connector.type).substring(0, 4)}
                          </div>
                          <div>
                            <p className="font-medium">{connector.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {getTypeName(connector.type)}
                              {connector.description && ` · ${connector.description}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          {/* Status */}
                          <Badge variant="outline" className={STATUS_STYLES[connector.status]}>
                            <span className="flex items-center gap-1">
                              {STATUS_ICONS[connector.status]}
                              {connector.status === 'connected' ? (t('common.connected') || '已连接') :
                               connector.status === 'error' ? (t('common.error') || '异常') :
                               (t('common.disconnected') || '未连接')}
                            </span>
                          </Badge>

                          {/* Sync status */}
                          {connector.syncStatus && (
                            <span className="text-xs text-muted-foreground">
                              {connector.lastSyncTime && `${t('settings.lastSync') || '最近同步'}: ${connector.lastSyncTime}`}
                            </span>
                          )}

                          {/* Actions */}
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleTestConnection(connector)}
                              disabled={testingConnection === connector.id}
                              title={t('settings.testConnection') || '测试连接'}
                            >
                              {testingConnection === connector.id ? (
                                <Loader2Icon className="w-4 h-4 animate-spin" />
                              ) : (
                                <PlayIcon className="w-4 h-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleSyncData(connector)}
                              disabled={syncingData === connector.id}
                              title={t('settings.syncData') || '同步数据'}
                            >
                              {syncingData === connector.id ? (
                                <Loader2Icon className="w-4 h-4 animate-spin" />
                              ) : (
                                <RefreshCcwIcon className="w-4 h-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(connector)}
                              title={t('common.edit') || '编辑'}
                            >
                              <EditIcon className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteConfirm(connector)}
                              title={t('common.delete') || '删除'}
                            >
                              <Trash2Icon className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* API Management */}
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <KeyIcon className="w-4 h-4 text-muted-foreground" />
                <CardTitle className="text-sm">{t('settings.apiManagement') || 'API管理'}</CardTitle>
              </div>
              <CardDescription>
                {t('settings.apiManagementDesc') || '管理系统的API访问密钥'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>API Key</Label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      value={apiKey}
                      type={showApiKey ? 'text' : 'password'}
                      readOnly
                      className="pr-10"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full"
                      onClick={() => setShowApiKey(!showApiKey)}
                    >
                      {showApiKey ? (
                        <EyeOffIcon className="w-4 h-4" />
                      ) : (
                        <EyeIcon className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                  <Button variant="outline" size="icon" onClick={handleCopyApiKey}>
                    <CopyIcon className="w-4 h-4" />
                  </Button>
                  <Button variant="outline" onClick={handleRegenerateApiKey}>
                    {t('settings.regenerate') || '重新生成'}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('settings.apiKeyDesc') || '用于外部系统调用本系统API的密钥，请妥善保管'}
                </p>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Connector Types Info */}
        <motion.div variants={containerVariants} initial="hidden" animate="visible">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t('settings.supportedTypes') || '支持的连接器类型'}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {CONNECTOR_TYPES.map((type) => (
                  <div
                    key={type.id}
                    className="flex items-center gap-2 p-3 border rounded-lg hover:bg-accent/50 transition-colors"
                  >
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${TYPE_COLORS[type.id]}`}>
                      {type.name.substring(0, 4)}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{type.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {type.category === 'auth' ? (t('settings.categoryAuth') || '身份认证') :
                         type.category === 'data' ? (t('settings.categoryData') || '数据同步') :
                         (t('settings.categoryKnowledge') || '知识库')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Create Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('settings.addConnector') || '添加连接器'}</DialogTitle>
            <DialogDescription>
              {t('settings.addConnectorDesc') || '配置新的外部系统连接'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>{t('settings.connectorName') || '连接器名称'}</Label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={t('settings.connectorNamePlaceholder') || '输入名称'}
              />
            </div>

            <div className="space-y-2">
              <Label>{t('settings.connectorType') || '连接器类型'}</Label>
              <Select value={formData.type} onValueChange={handleTypeChange}>
                <SelectTrigger>
                  <SelectValue placeholder={t('settings.selectType') || '选择类型'} />
                </SelectTrigger>
                <SelectContent>
                  {CONNECTOR_TYPES.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      <div className="flex items-center gap-2">
                        <span>{type.name}</span>
                        <span className="text-xs text-muted-foreground">
                          ({type.category === 'auth' ? '身份认证' : type.category === 'data' ? '数据同步' : '知识库'})
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('settings.connectorDesc') || '描述'}</Label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder={t('settings.connectorDescPlaceholder') || '简要描述'}
              />
            </div>

            {formData.type && CONFIG_FIELDS[formData.type]?.fields && (
              <>
                <Separator />
                <div className="space-y-3">
                  <Label className="text-sm font-medium">{t('settings.connectionConfig') || '连接配置'}</Label>
                  {CONFIG_FIELDS[formData.type].fields.map((field) => (
                    <div key={field.key} className="space-y-1">
                      <Label className="text-xs">
                        {field.label}
                        {field.required && <span className="text-red-500 ml-1">*</span>}
                      </Label>
                      {field.type === 'textarea' ? (
                        <Textarea
                          value={formData.config[field.key] || ''}
                          onChange={(e) => handleConfigChange(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          rows={3}
                        />
                      ) : (
                        <Input
                          type={field.type}
                          value={formData.config[field.key] || ''}
                          onChange={(e) => handleConfigChange(field.key, e.target.value)}
                          placeholder={field.placeholder}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleCreateSubmit}>
              {t('common.create') || '创建'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('settings.editConnector') || '编辑连接器'}</DialogTitle>
            <DialogDescription>
              {t('settings.editConnectorDesc') || '修改连接器配置'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>{t('settings.connectorName') || '连接器名称'}</Label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label>{t('settings.connectorDesc') || '描述'}</Label>
              <Input
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>

            {formData.type && CONFIG_FIELDS[formData.type]?.fields && (
              <>
                <Separator />
                <div className="space-y-3">
                  <Label className="text-sm font-medium">{t('settings.connectionConfig') || '连接配置'}</Label>
                  {CONFIG_FIELDS[formData.type].fields.map((field) => (
                    <div key={field.key} className="space-y-1">
                      <Label className="text-xs">
                        {field.label}
                        {field.required && <span className="text-red-500 ml-1">*</span>}
                      </Label>
                      {field.type === 'textarea' ? (
                        <Textarea
                          value={formData.config[field.key] || ''}
                          onChange={(e) => handleConfigChange(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          rows={3}
                        />
                      ) : (
                        <Input
                          type={field.type}
                          value={formData.config[field.key] || ''}
                          onChange={(e) => handleConfigChange(field.key, e.target.value)}
                          placeholder={field.placeholder}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleEditSubmit}>
              {t('common.save') || '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.deleteConnector') || '删除连接器'}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.deleteConnectorDesc') || '确定要删除此连接器吗？删除后无法恢复。'}
              {selectedConnector && (
                <span className="block mt-2 font-medium">{selectedConnector.name}</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel') || '取消'}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteSubmit} className="bg-destructive text-destructive-foreground">
              {t('common.delete') || '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsLayout>
  );
}