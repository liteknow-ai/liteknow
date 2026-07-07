import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  BotIcon,
  DatabaseIcon,
  WorkflowIcon,
  ExternalLinkIcon,
  CheckIcon,
  XIcon,
  SettingsIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  GlobeIcon,
  LayoutGridIcon,
  RefreshCwIcon,
  SearchIcon,
  Loader2Icon,
  PlusIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  getAllCapabilities,
  createCapability,
  updateCapabilityStatus,
  deleteCapability,
  updateCapability,
  type ExternalCapability,
  type ExternalCapabilityDTO,
} from '@/api/open-platform';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 24 },
  },
};

function getTypeIcon(type: string) {
  switch (type) {
    case 'agent': return <BotIcon className="w-5 h-5" />;
    case 'knowledge': return <DatabaseIcon className="w-5 h-5" />;
    case 'workflow': return <WorkflowIcon className="w-5 h-5" />;
    default: return <ExternalLinkIcon className="w-5 h-5" />;
  }
}

function parseChannels(channelsStr?: string): string[] {
  if (!channelsStr) return [];
  try {
    return JSON.parse(channelsStr);
  } catch {
    return channelsStr.split(',').map(c => c.trim()).filter(Boolean);
  }
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return '-';
  return dateStr.replace('T', ' ').substring(0, 16);
}

const typeColors: Record<string, string> = {
  agent: 'bg-violet-500',
  knowledge: 'bg-blue-500',
  workflow: 'bg-amber-500',
};

export default function ExternalCapabilitySection() {
  const { t } = useTranslation();
  const [capabilities, setCapabilities] = useState<ExternalCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  const [selectedCapability, setSelectedCapability] = useState<ExternalCapability | null>(null);
  const [showAccessKey, setShowAccessKey] = useState<string | null>(null);
  const [operatingId, setOperatingId] = useState<string | null>(null);

  // 创建表单
  const [createType, setCreateType] = useState<'agent' | 'knowledge' | 'workflow'>('agent');
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createSourceId, setCreateSourceId] = useState('');
  const [createChannels, setCreateChannels] = useState<string[]>([]);

  // 配置表单
  const [configAllowAnonymous, setConfigAllowAnonymous] = useState(false);
  const [configRateLimit, setConfigRateLimit] = useState(100);
  const [configResponseMode, setConfigResponseMode] = useState<'sync' | 'async'>('sync');
  const [configTimeout, setConfigTimeout] = useState(30);

  const loadCapabilities = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAllCapabilities();
      setCapabilities(data);
    } catch (e: any) {
      toast.error(e.message || '加载对外能力失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCapabilities();
  }, [loadCapabilities]);

  const filteredCapabilities = capabilities.filter((cap) =>
    cap.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (cap.description || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const stats = {
    total: capabilities.length,
    active: capabilities.filter((c) => c.status === 'active').length,
    agents: capabilities.filter((c) => c.type === 'agent').length,
    knowledgeWorkflow: capabilities.filter((c) => c.type === 'knowledge' || c.type === 'workflow').length,
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    setOperatingId(id);
    try {
      const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
      // API uses Long id, but the frontend works with string
      await updateCapabilityStatus(id, newStatus);
      toast.success(t('openPlatform.toast.statusUpdated') || '状态已更新');
      await loadCapabilities();
    } catch (e: any) {
      toast.error(e.message || '更新状态失败');
    } finally {
      setOperatingId(null);
    }
  };

  const handleCopy = (text: string, msg: string) => {
    navigator.clipboard.writeText(text);
    toast.success(msg);
  };

  const handleCreate = async () => {
    if (!createName || !createSourceId) {
      toast.error(t('openPlatform.toast.fillComplete') || '请填写完整信息');
      return;
    }

    try {
      await createCapability({
        type: createType,
        name: createName,
        description: createDescription,
        sourceId: parseInt(createSourceId, 10),
        channels: createChannels,
      } as ExternalCapabilityDTO);

      setShowCreateDialog(false);
      resetCreateForm();
      toast.success(t('openPlatform.toast.capabilityCreated') || '对外能力已创建');
      await loadCapabilities();
    } catch (e: any) {
      toast.error(e.message || '创建失败');
    }
  };

  const resetCreateForm = () => {
    setCreateName('');
    setCreateDescription('');
    setCreateSourceId('');
    setCreateChannels([]);
    setCreateType('agent');
  };

  const openConfigDialog = (cap: ExternalCapability) => {
    setSelectedCapability(cap);
    setConfigAllowAnonymous(cap.allowAnonymous === 1);
    setConfigRateLimit(cap.rateLimit || 100);
    setConfigResponseMode((cap.responseMode as 'sync' | 'async') || 'sync');
    setConfigTimeout(cap.timeout || 30);
    setShowConfigDialog(true);
  };

  const handleSaveConfig = async () => {
    if (!selectedCapability) return;
    try {
      await updateCapability(selectedCapability.id, {
        name: selectedCapability.name,
        description: selectedCapability.description,
        type: selectedCapability.type,
        sourceId: selectedCapability.sourceId,
        channels: parseChannels(selectedCapability.channels),
        allowAnonymous: configAllowAnonymous ? 1 : 0,
        rateLimit: configRateLimit,
        responseMode: configResponseMode,
        timeout: configTimeout,
      } as ExternalCapabilityDTO);
      setShowConfigDialog(false);
      toast.success('配置已保存');
      await loadCapabilities();
    } catch (e: any) {
      toast.error(e.message || '保存配置失败');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
        <span className="ml-3 text-muted-foreground">{t('common.loading') || '加载中...'}</span>
      </div>
    );
  }

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计概览 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{t('openPlatform.capability.stat.total') || '总对外能力'}</p>
                  <p className="text-2xl font-bold">{stats.total}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ExternalLinkIcon className="w-5 h-5 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{t('openPlatform.capability.stat.enabled') || '已启用'}</p>
                  <p className="text-2xl font-bold text-success">{stats.active}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center">
                  <CheckIcon className="w-5 h-5 text-success" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{t('openPlatform.capability.stat.agent') || '智能体'}</p>
                  <p className="text-2xl font-bold text-violet-500">{stats.agents}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-violet-500/10 flex items-center justify-center">
                  <BotIcon className="w-5 h-5 text-violet-500" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{t('openPlatform.capability.stat.knowledgeWorkflow') || '知识库/工作流'}</p>
                  <p className="text-2xl font-bold text-blue-500">{stats.knowledgeWorkflow}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  <LayoutGridIcon className="w-5 h-5 text-blue-500" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </motion.section>

      {/* 操作栏 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="relative w-full sm:w-80">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={t('openPlatform.capability.searchPlaceholder') || '搜索对外能力...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button onClick={() => setShowCreateDialog(true)}>
            <PlusIcon className="w-4 h-4 mr-2" />
            {t('openPlatform.capability.create') || '创建对外能力'}
          </Button>
        </div>
      </motion.section>

      {/* 能力列表 */}
      <motion.section variants={itemVariants} className="w-full">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <GlobeIcon className="w-5 h-5 text-primary" />
              {t('openPlatform.capability.listTitle') || '对外能力列表'}
            </CardTitle>
            <CardDescription>
              {t('openPlatform.capability.listDesc') || '管理已发布的对外服务能力，包括智能体、知识库、工作流'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {filteredCapabilities.length === 0 ? (
                <div className="text-center py-12">
                  <GlobeIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">{t('openPlatform.capability.empty') || '暂无对外能力'}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('openPlatform.capability.emptyHint') || '点击右上角按钮创建对外能力'}
                  </p>
                </div>
              ) : (
                filteredCapabilities.map((capability) => {
                  const channels = parseChannels(capability.channels);
                  const typeColor = typeColors[capability.type] || 'bg-gray-500';
                  return (
                    <motion.div
                      key={capability.id}
                      variants={itemVariants}
                      className="p-4 rounded-lg border border-border/50 hover:border-primary/30 transition-colors"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                        {/* 左侧：基本信息 */}
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0 ${typeColor}`}>
                            {getTypeIcon(capability.type)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-semibold text-sm truncate">{capability.name}</h3>
                              <Badge className={
                                capability.type === 'agent' ? 'bg-violet-500 text-white' :
                                capability.type === 'knowledge' ? 'bg-blue-500 text-white' :
                                'bg-amber-500 text-white'
                              }>
                                {capability.type === 'agent' ? (t('openPlatform.type.agent') || '智能体') :
                                 capability.type === 'knowledge' ? (t('openPlatform.type.knowledge') || '知识库') :
                                 (t('openPlatform.type.workflow') || '工作流')}
                              </Badge>
                              <Badge variant={capability.status === 'active' ? 'default' : 'secondary'}>
                                {capability.status === 'active' ? (t('openPlatform.status.enabled') || '已启用') : (t('openPlatform.status.disabled') || '已停用')}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">{capability.description}</p>
                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                              <span className="text-xs text-muted-foreground">{t('openPlatform.capability.channels') || '发布渠道：'}</span>
                              {channels.map((ch) => (
                                <span key={ch} className="text-xs px-2 py-0.5 rounded text-muted-foreground bg-muted">
                                  {ch === 'feishu' ? '飞书' : ch === 'wecom' ? '企微' : ch === 'wechat' ? '微信' : ch}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 中间：API信息 */}
                        <div className="flex flex-col gap-2 lg:w-80">
                          <div className="flex items-center gap-2">
                            <code className="text-xs bg-muted px-2 py-1 rounded flex-1 truncate">
                              {capability.endpoint}
                            </code>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleCopy(capability.endpoint, 'API端点已复制')}
                            >
                              <CopyIcon className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                          <div className="flex items-center gap-2">
                            <code className="text-xs bg-muted px-2 py-1 rounded flex-1 truncate">
                              {showAccessKey === capability.id
                                ? capability.accessKey
                                : 'sk-****************'}
                            </code>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setShowAccessKey(showAccessKey === capability.id ? null : capability.id)}
                            >
                              {showAccessKey === capability.id
                                ? <EyeOffIcon className="w-3.5 h-3.5" />
                                : <EyeIcon className="w-3.5 h-3.5" />
                              }
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => handleCopy(capability.accessKey, '访问密钥已复制')}
                            >
                              <CopyIcon className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {/* 右侧：操作 */}
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={capability.status === 'active'}
                            disabled={operatingId === capability.id}
                            onCheckedChange={() => handleToggleStatus(capability.id, capability.status)}
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openConfigDialog(capability)}
                          >
                            <SettingsIcon className="w-4 h-4 mr-1" />
                            {t('openPlatform.action.configure') || '配置'}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </motion.section>

      {/* 创建对话框 */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('openPlatform.capability.createDialog.title') || '创建对外能力'}</DialogTitle>
            <DialogDescription>
              {t('openPlatform.capability.createDialog.desc') || '将内部智能体、知识库或工作流发布为对外API服务'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>{t('openPlatform.capability.form.type') || '能力类型'}</Label>
              <Select
                value={createType}
                onValueChange={(v) => {
                  setCreateType(v as typeof createType);
                  setCreateSourceId('');
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">
                    <div className="flex items-center gap-2">
                      <BotIcon className="w-4 h-4 text-violet-500" /> 智能体
                    </div>
                  </SelectItem>
                  <SelectItem value="knowledge">
                    <div className="flex items-center gap-2">
                      <DatabaseIcon className="w-4 h-4 text-blue-500" /> 知识库
                    </div>
                  </SelectItem>
                  <SelectItem value="workflow">
                    <div className="flex items-center gap-2">
                      <WorkflowIcon className="w-4 h-4 text-amber-500" /> 工作流
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('openPlatform.capability.form.serviceName') || '对外服务名称'}</Label>
              <Input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="请输入对外服务名称"
              />
            </div>

            <div className="space-y-2">
              <Label>{t('openPlatform.capability.form.serviceName') || '服务描述'}</Label>
              <Input
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="请输入服务描述"
              />
            </div>

            <div className="space-y-2">
              <Label>源资源 ID</Label>
              <Input
                type="number"
                value={createSourceId}
                onChange={(e) => setCreateSourceId(e.target.value)}
                placeholder="请输入对应的智能体/知识库/工作流 ID"
              />
            </div>

            <div className="space-y-2">
              <Label>{t('openPlatform.capability.form.channels') || '发布渠道'}</Label>
              <div className="flex flex-wrap gap-4">
                {['feishu', 'wecom', 'wechat'].map((channel) => (
                  <div key={channel} className="flex items-center gap-2">
                    <Checkbox
                      id={`create-${channel}`}
                      checked={createChannels.includes(channel)}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setCreateChannels([...createChannels, channel]);
                        } else {
                          setCreateChannels(createChannels.filter((c) => c !== channel));
                        }
                      }}
                    />
                    <Label htmlFor={`create-${channel}`} className="font-normal cursor-pointer">
                      {channel === 'feishu' ? '飞书' : channel === 'wecom' ? '企业微信' : '微信公众号'}
                    </Label>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleCreate}>{t('openPlatform.action.create') || '创建'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 配置对话框 */}
      <Dialog open={showConfigDialog} onOpenChange={setShowConfigDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selectedCapability?.name || '配置'} - 对外能力配置</DialogTitle>
            <DialogDescription>配置对外服务的访问权限和限制策略</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <span className="text-sm">允许匿名访问</span>
              <Switch checked={configAllowAnonymous} onCheckedChange={setConfigAllowAnonymous} />
            </div>

            <div className="space-y-2">
              <Label>速率限制（次/分钟）</Label>
              <Input
                type="number"
                value={configRateLimit}
                onChange={(e) => setConfigRateLimit(parseInt(e.target.value, 10) || 100)}
              />
            </div>

            <div className="space-y-2">
              <Label>响应模式</Label>
              <Select value={configResponseMode} onValueChange={(v) => setConfigResponseMode(v as 'sync' | 'async')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sync">同步响应</SelectItem>
                  <SelectItem value="async">异步回调</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>超时时间（秒）</Label>
              <Input
                type="number"
                value={configTimeout}
                onChange={(e) => setConfigTimeout(parseInt(e.target.value, 10) || 30)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfigDialog(false)}>取消</Button>
            <Button onClick={handleSaveConfig}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
