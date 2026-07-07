import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  CloudIcon,
  ServerIcon,
  DownloadIcon,
  PlusIcon,
  RefreshCwIcon,
  CheckCircleIcon,
  CpuIcon,
  Loader2Icon,
  SearchIcon,
  StarIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/shared';
import { CanEdit, GuestModeNotice } from '@/components/permission';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  listModels,
  createModel,
  updateModel,
  deleteModel,
  testModelConnection,
  enableModel,
  disableModel,
  setDefaultModel,
  getProviders,
} from '@/api/models';
import { cancelTask } from '@/api/tasks';
import { containerVariants } from './constants';

/** 后端业务错误消息翻译 */
const MODEL_ERROR_MESSAGES: Record<string, string> = {
  'model.cannotDisableDefault': '默认模型不能被禁用，请先设置其他模型为默认',
  'model.configNotFound': '模型配置不存在',
  'model.notFound': '模型不存在',
  'model.noActiveConfig': '没有活跃的模型配置',
};
function translateError(msg: string): string {
  return MODEL_ERROR_MESSAGES[msg] || msg;
}
import DownloadSection from './DownloadSection';
import AdvancedSettings from './AdvancedSettings';
import ModelListSection from './ModelListSection';
import type { ModelConfig, Provider, DownloadTask } from '@/api/models';

// 供应商图标映射
const PROVIDER_ICONS: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  openai: { icon: StarIcon, color: 'bg-emerald-500' },
  deepseek: { icon: CpuIcon, color: 'bg-blue-500' },
};

export default function ModelManagementPage() {
  const [activeTab, setActiveTab] = useState('list');
  const [models, setModels] = useState<ModelConfig[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [downloadTasks, setDownloadTasks] = useState<Map<string, DownloadTask>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 对话框状态
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelConfig | null>(null);

  // 新增/编辑模型表单
  const [formData, setFormData] = useState<{
    name: string;
    type: 'api' | 'local';
    provider: string;
    apiKey: string;
    apiEndpoint: string;
    modelName: string;
    modelPath: string;
    adapterPath: string;
    gpuEnabled: boolean;
    maxTokens: number;
    temperature: number;
    remarks: string;
  }>({
    name: '',
    type: 'api',
    provider: 'openai',
    apiKey: '',
    apiEndpoint: '',
    modelName: '',
    modelPath: '',
    adapterPath: '',
    gpuEnabled: false,
    maxTokens: 4096,
    temperature: 0.7,
    remarks: '',
  });

  // 添加模式: quick(内置快捷) / custom(自定义)
  const [addMode, setAddMode] = useState<'quick' | 'custom'>('quick');

  // 加载数据
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const modelResult = await listModels(undefined, 1, 100);
      setModels(modelResult.records || []);

      const providerResult = await getProviders();
      setProviders(providerResult || []);
    } catch (error) {
      console.error('加载数据失败:', error);
      toast.error('加载模型数据失败');
    } finally {
      setIsLoading(false);
    }
  };

  // 统计数据
  const stats = {
    total: models.length,
    active: models.filter(m => m.enabled).length,
    apiTotal: models.filter((m) => m.type === 'api').length,
    localTotal: models.filter((m) => m.type === 'local').length,
    downloading: downloadTasks.size,
  };

  // 过滤模型
  const filteredModels = models.filter((m) => {
    if (searchQuery && !m.name.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  // 获取提供商名称
  const getProviderName = (providerId: string) => {
    const provider = providers.find((p) => p.id === providerId);
    return provider?.name || providerId;
  };

  // 打开添加对话框（仅支持 API 模型，本地模型走下载安装）
  const handleOpenAdd = () => {
    setAddMode('quick');
    setFormData({
      name: '',
      type: 'api',
      provider: 'openai',
      apiKey: '',
      apiEndpoint: 'https://api.openai.com/v1',
      modelName: '',
      modelPath: '',
      adapterPath: '',
      gpuEnabled: false,
      maxTokens: 4096,
      temperature: 0.7,
      remarks: '',
    });
    setIsAddDialogOpen(true);
  };

  // 打开编辑对话框
  const handleOpenEdit = (model: ModelConfig) => {
    setSelectedModel(model);
    setFormData({
      name: model.name,
      type: model.type as 'api' | 'local',
      provider: model.provider,
      apiKey: '',
      apiEndpoint: model.apiEndpoint || '',
      modelName: model.modelName || '',
      modelPath: model.modelPath || '',
      adapterPath: model.adapterPath || '',
      gpuEnabled: model.gpuEnabled || false,
      maxTokens: model.maxTokens,
      temperature: model.temperature,
      remarks: model.remarks || '',
    });
    setIsEditDialogOpen(true);
  };

  // 创建模型
  const handleCreate = async () => {
    let submitData = { ...formData };
    if (!submitData.name && submitData.modelName) {
      const pName = getProviderName(submitData.provider);
      submitData.name = `${pName} - ${submitData.modelName}`;
    }
    if (!submitData.name) {
      toast.error('请输入模型名称');
      return;
    }
    if (submitData.type === 'api' && !submitData.modelName) {
      toast.error('请输入模型标识');
      return;
    }

    try {
      const newModel = await createModel(submitData);
      toast.success('模型配置已创建');
      setIsAddDialogOpen(false);
      setModels(prev => [...prev, newModel]);
    } catch (error: any) {
      console.error('创建模型失败:', error);
      toast.error(translateError(error?.response?.data?.message || error?.message || '创建失败'));
    }
  };

  // 更新模型
  const handleUpdate = async () => {
    if (!selectedModel) return;

    try {
      await updateModel(selectedModel.id, formData);
      toast.success('模型配置已更新');
      setIsEditDialogOpen(false);
      loadData();
    } catch (error) {
      console.error('更新模型失败:', error);
      toast.error('更新失败');
    }
  };

  // 删除模型
  const handleDelete = async (id: string) => {
    try {
      await deleteModel(id);
      toast.success('模型已删除');
      loadData();
    } catch (error: any) {
      console.error('删除模型失败:', error);
      toast.error(translateError(error?.response?.data?.message || error?.message || '删除失败'));
    }
  };

  // 测试连接
  const handleTest = async (id: string) => {
    try {
      const result = await testModelConnection(id);
      if (result.success) {
        toast.success(result.message || '连接测试成功');
      } else {
        toast.error(result.message || '测试失败');
      }
      loadData();
    } catch (error) {
      console.error('测试连接失败:', error);
      toast.error('测试失败');
    }
  };

  // 启用/禁用
  const handleToggleEnable = async (id: string, currentEnabled: boolean) => {
    try {
      if (currentEnabled) {
        await disableModel(id);
        toast.success('模型已禁用');
      } else {
        await enableModel(id);
        toast.success('模型已启用');
      }
      loadData();
    } catch (error: any) {
      console.error('操作失败:', error);
      toast.error(translateError(error?.response?.data?.message || error?.message || '操作失败'));
    }
  };

  // 设为默认
  const handleSetDefault = async (id: string) => {
    try {
      await setDefaultModel(id);
      toast.success('已设为默认模型');
      loadData();
    } catch (error: any) {
      console.error('设置默认失败:', error);
      toast.error(translateError(error?.response?.data?.message || error?.message || '设置失败'));
    }
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="w-full space-y-6"
    >
      {/* 游客模式提示 */}
      <GuestModeNotice />

      {/* 页面头部 */}
      <section className="w-full">
        <PageHeader
          title="模型管理"
          description="管理API模型和私有化部署模型，支持一键下载安装"
          actions={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={loadData}>
                <RefreshCwIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
              <CanEdit>
                <Button className="gap-2" onClick={handleOpenAdd}>
                  <PlusIcon className="w-4 h-4" />
                  添加模型
                </Button>
              </CanEdit>
            </div>
          }
        />
      </section>

      {/* 状态统计 */}
      <section className="w-full flex items-center gap-4">
        <div className="flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg">
          <CloudIcon className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">{stats.total}</span>
          <span className="text-xs text-muted-foreground">模型总数</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg">
          <CloudIcon className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">{stats.apiTotal}</span>
          <span className="text-xs text-muted-foreground">API</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg">
          <CpuIcon className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">{stats.localTotal}</span>
          <span className="text-xs text-muted-foreground">本地</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 bg-success/10 rounded-lg">
          <CheckCircleIcon className="w-4 h-4 text-success" />
          <span className="text-sm font-medium text-success">{stats.active}</span>
          <span className="text-xs text-muted-foreground">已启用</span>
        </div>
        {stats.downloading > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 bg-primary/10 rounded-lg">
            <DownloadIcon className="w-4 h-4 text-primary animate-bounce" />
            <span className="text-sm font-medium text-primary">{stats.downloading}</span>
            <span className="text-xs text-muted-foreground">下载中</span>
          </div>
        )}
      </section>

      {/* 全局下载进度条 */}
      {Array.from(downloadTasks.values()).some(t => t.status === 'running' || t.status === 'downloading') && (
        <section className="w-full space-y-2">
          {Array.from(downloadTasks.entries()).map(([taskId, task]) => {
            if (task.status !== 'running' && task.status !== 'downloading') return null;
            return (
              <Card key={taskId} className="border-primary/30 bg-primary/5">
                <CardContent className="py-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <DownloadIcon className="w-4 h-4 text-primary animate-bounce" />
                      <span className="text-sm font-medium">{task.modelId}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">{task.progress}%</span>
                      <Button variant="ghost" size="sm" className="h-6 text-xs text-muted-foreground"
                        onClick={async () => {
                          try {
                            await cancelTask('model_download', taskId);
                            setDownloadTasks(prev => { const m = new Map(prev); m.delete(taskId); return m; });
                            toast.success('已取消下载');
                          } catch { toast.error('取消失败'); }
                        }}>
                        取消
                      </Button>
                    </div>
                  </div>
                  <Progress value={task.progress} className="h-1.5" />
                  {task.message && (
                    <p className="text-xs text-muted-foreground mt-1 truncate">{task.message}</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </section>
      )}

      {/* 主内容区 */}
      <section className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex items-center justify-between mb-4">
            <TabsList>
              <TabsTrigger value="list" className="gap-2">
                <ServerIcon className="w-4 h-4" />
                模型列表
              </TabsTrigger>
              <TabsTrigger value="download" className="gap-2">
                <DownloadIcon className="w-4 h-4" />
                模型下载
              </TabsTrigger>
            </TabsList>

          </div>

          <TabsContent value="list" className="mt-0">
            <ModelListSection
              models={filteredModels}
              providers={providers}
              isLoading={isLoading}
              onEdit={handleOpenEdit}
              onDelete={handleDelete}
              onTest={handleTest}
              onToggleEnable={handleToggleEnable}
              onSetDefault={handleSetDefault}
            />
          </TabsContent>

          <TabsContent value="download" className="mt-0">
            <DownloadSection
              downloadTasks={downloadTasks}
              setDownloadTasks={setDownloadTasks}
              onDownloadComplete={loadData}
            />
          </TabsContent>
        </Tabs>
      </section>

      {/* 添加/编辑模型对话框 */}
      <Dialog open={isAddDialogOpen || isEditDialogOpen} onOpenChange={(open) => {
        if (!open) {
          setIsAddDialogOpen(false);
          setIsEditDialogOpen(false);
          setSelectedModel(null);
        }
      }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isEditDialogOpen ? '编辑模型配置' : '添加模型配置'}</DialogTitle>
            <DialogDescription>
              {isEditDialogOpen ? '修改模型连接配置' : '填写模型配置信息'}
            </DialogDescription>
          </DialogHeader>

          {isEditDialogOpen ? (
            /* ===== 编辑模式 ===== */
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>模型名称</Label>
                <Input value={formData.name} onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))} />
              </div>
              {formData.type === 'api' && (
                <>
                  <div className="space-y-2">
                    <Label>API Key</Label>
                    <Input type="password" placeholder="输入新的 API 密钥（留空不修改）" value={formData.apiKey}
                      onChange={(e) => setFormData(p => ({ ...p, apiKey: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>API Endpoint</Label>
                    <Input value={formData.apiEndpoint}
                      onChange={(e) => setFormData(p => ({ ...p, apiEndpoint: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>模型标识</Label>
                    <Input value={formData.modelName}
                      onChange={(e) => setFormData(p => ({ ...p, modelName: e.target.value }))} />
                  </div>
                </>
              )}
              {formData.type === 'local' && (
                <>
                  <div className="space-y-2">
                    <Label>模型路径</Label>
                    <Input value={formData.modelPath} onChange={(e) => setFormData(p => ({ ...p, modelPath: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>LoRA Adapter 路径 (可选)</Label>
                    <Input value={formData.adapterPath} onChange={(e) => setFormData(p => ({ ...p, adapterPath: e.target.value }))} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={formData.gpuEnabled} onCheckedChange={(c) => setFormData(p => ({ ...p, gpuEnabled: c }))} />
                    <Label>启用 GPU 加速</Label>
                  </div>
                </>
              )}
              <AdvancedSettings formData={formData} onChange={setFormData} />
              <DialogFooter>
                <Button variant="outline" onClick={() => { setIsEditDialogOpen(false); setSelectedModel(null); }}>取消</Button>
                <Button onClick={handleUpdate}>保存</Button>
              </DialogFooter>
            </div>
          ) : (
            /* ===== API 模型添加（仅 API，本地模型走下载安装） ===== */
            <div className="space-y-5">
              <div className="flex items-center gap-2 p-1 bg-muted/50 rounded-lg">
                <button
                  className={`flex-1 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${addMode === 'quick' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  onClick={() => setAddMode('quick')}
                >
                  模型服务商
                </button>
                <button
                  className={`flex-1 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${addMode === 'custom' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  onClick={() => setAddMode('custom')}
                >
                  自定义
                </button>
              </div>

              {addMode === 'quick' ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>服务商</Label>
                    <Select value={formData.provider} onValueChange={(v) => {
                      const provider = providers.find(p => p.id === v);
                      setFormData(p => ({ ...p, provider: v, apiEndpoint: provider?.defaultEndpoint || p.apiEndpoint, modelName: '' }));
                    }}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="选择服务商" />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.filter(p => p.type === 'api' && p.id !== 'custom').map((p) => {
                          const iconInfo = PROVIDER_ICONS[p.id];
                          const IconComp = iconInfo?.icon;
                          return (
                            <SelectItem key={p.id} value={p.id}>
                              <span className="flex items-center gap-2">
                                {IconComp && <IconComp className="w-4 h-4" />}
                                {p.name}
                              </span>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>模型</Label>
                    <Select value={formData.modelName} onValueChange={(v) => setFormData(p => ({ ...p, modelName: v }))}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="选择模型" />
                      </SelectTrigger>
                      <SelectContent>
                        {(providers.find(p => p.id === formData.provider)?.defaultModels || []).map((m) => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                        <SelectItem value="__custom__">自定义模型标识...</SelectItem>
                      </SelectContent>
                    </Select>
                    {formData.modelName === '__custom__' && (
                      <Input
                        className="mt-2"
                        placeholder="输入模型标识"
                        value=""
                        onChange={(e) => setFormData(p => ({ ...p, modelName: e.target.value }))}
                      />
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>API 密钥（可选，免费模型可留空）</Label>
                    <Input
                      type="password"
                      placeholder="输入 API 密钥（免费模型可留空）"
                      value={formData.apiKey}
                      onChange={(e) => setFormData(p => ({ ...p, apiKey: e.target.value }))}
                    />
                  </div>

                  <AdvancedSettings formData={formData} onChange={setFormData} />
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>取消</Button>
                    <Button onClick={handleCreate}>创建</Button>
                  </DialogFooter>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>提供商</Label>
                    <Input placeholder="例如：OpenAI、Anthropic" value={formData.provider}
                      onChange={(e) => setFormData(p => ({ ...p, provider: e.target.value, apiEndpoint: '' }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>API Endpoint</Label>
                    <Input placeholder="https://api.openai.com/v1" value={formData.apiEndpoint}
                      onChange={(e) => setFormData(p => ({ ...p, apiEndpoint: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>API Key（可选，免费模型可留空）</Label>
                    <Input type="password" placeholder="输入 API 密钥（免费模型可留空）" value={formData.apiKey}
                      onChange={(e) => setFormData(p => ({ ...p, apiKey: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>模型标识</Label>
                    <Input placeholder="例如：gpt-4" value={formData.modelName}
                      onChange={(e) => setFormData(p => ({ ...p, modelName: e.target.value }))} />
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>取消</Button>
                    <Button onClick={handleCreate}>创建</Button>
                  </DialogFooter>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
