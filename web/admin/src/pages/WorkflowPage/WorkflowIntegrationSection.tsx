import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  PlugIcon,
  DatabaseIcon,
  BotIcon,
  LinkIcon,
  SettingsIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  PlusIcon,
  Trash2Icon,
  RefreshCwIcon,
  ChevronRightIcon,
  ToggleLeftIcon,
  ToggleRightIcon,
  ArrowRightLeftIcon,
  WorkflowIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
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
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

// MCP工具配置
interface IMcpConfig {
  id: string;
  name: string;
  toolId: string;
  enabled: boolean;
  parameters: Record<string, string>;
}

// 知识库联动配置
interface IKbConfig {
  id: string;
  knowledgeBaseId: string;
  knowledgeBaseName: string;
  enabled: boolean;
  searchMode: 'semantic' | 'fulltext' | 'hybrid';
  topK: number;
  threshold: number;
}

// 智能体联动配置
interface IAgentConfig {
  id: string;
  agentId: string;
  agentName: string;
  enabled: boolean;
  triggerMode: 'manual' | 'auto' | 'conditional';
  inputMapping: Record<string, string>;
  outputMapping: Record<string, string>;
}

// 模拟MCP工具列表
const mockMcpTools = [
  { id: 'mcp-001', name: 'ERP数据查询', description: '查询企业ERP系统中的订单、库存、客户数据' },
  { id: 'mcp-002', name: '邮件发送', description: '通过企业邮箱发送通知邮件' },
  { id: 'mcp-003', name: '文件处理', description: '读取、写入、转换文件格式' },
  { id: 'mcp-004', name: '数据库操作', description: '执行SQL查询和数据库操作' },
  { id: 'mcp-005', name: 'API调用', description: '调用第三方系统API接口' },
];

// 模拟知识库列表
const mockKnowledgeBases = [
  { id: 'kb-001', name: '产品知识库', documentCount: 128 },
  { id: 'kb-002', name: '客服话术库', documentCount: 256 },
  { id: 'kb-003', name: '销售培训资料', documentCount: 64 },
];

// 模拟智能体列表
const mockAgents = [
  { id: 'agent-001', name: '客服助手', description: '处理客户咨询和问题解答' },
  { id: 'agent-002', name: '销售顾问', description: '辅助销售话术和产品推荐' },
  { id: 'agent-003', name: '数据分析员', description: '分析业务数据并生成报告' },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.1 },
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

export default function WorkflowIntegrationSection() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'mcp' | 'knowledge' | 'agent'>('mcp');
  const [mcpConfigs, setMcpConfigs] = useState<IMcpConfig[]>([]);
  const [kbConfigs, setKbConfigs] = useState<IKbConfig[]>([]);
  const [agentConfigs, setAgentConfigs] = useState<IAgentConfig[]>([]);
  const [isMcpDialogOpen, setIsMcpDialogOpen] = useState(false);
  const [isKbDialogOpen, setIsKbDialogOpen] = useState(false);
  const [isAgentDialogOpen, setIsAgentDialogOpen] = useState(false);

  // 添加MCP配置
  const handleAddMcpConfig = (toolId: string) => {
    const tool = mockMcpTools.find((t) => t.id === toolId);
    if (!tool) return;

    const newConfig: IMcpConfig = {
      id: `mcp-config-${Date.now()}`,
      name: tool.name,
      toolId: tool.id,
      enabled: true,
      parameters: {},
    };

    setMcpConfigs([...mcpConfigs, newConfig]);
    setIsMcpDialogOpen(false);
    toast.success(t('workflow.mcpConfigAdded') || 'MCP工具配置已添加');
  };

  // 添加知识库配置
  const handleAddKbConfig = (kbId: string) => {
    const kb = mockKnowledgeBases.find((k) => k.id === kbId);
    if (!kb) return;

    const newConfig: IKbConfig = {
      id: `kb-config-${Date.now()}`,
      knowledgeBaseId: kb.id,
      knowledgeBaseName: kb.name,
      enabled: true,
      searchMode: 'semantic',
      topK: 5,
      threshold: 0.7,
    };

    setKbConfigs([...kbConfigs, newConfig]);
    setIsKbDialogOpen(false);
    toast.success('知识库联动已配置');
  };

  // 添加智能体配置
  const handleAddAgentConfig = (agentId: string) => {
    const agent = mockAgents.find((a) => a.id === agentId);
    if (!agent) return;

    const newConfig: IAgentConfig = {
      id: `agent-config-${Date.now()}`,
      agentId: agent.id,
      agentName: agent.name,
      enabled: true,
      triggerMode: 'manual',
      inputMapping: {},
      outputMapping: {},
    };

    setAgentConfigs([...agentConfigs, newConfig]);
    setIsAgentDialogOpen(false);
    toast.success('智能体联动已配置');
  };

  // 删除配置
  const handleDeleteMcpConfig = (id: string) => {
    setMcpConfigs(mcpConfigs.filter((c) => c.id !== id));
    toast.success('配置已删除');
  };

  const handleDeleteKbConfig = (id: string) => {
    setKbConfigs(kbConfigs.filter((c) => c.id !== id));
    toast.success('配置已删除');
  };

  const handleDeleteAgentConfig = (id: string) => {
    setAgentConfigs(agentConfigs.filter((c) => c.id !== id));
    toast.success('配置已删除');
  };

  // 切换启用状态
  const toggleMcpEnabled = (id: string) => {
    setMcpConfigs(
      mcpConfigs.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const toggleKbEnabled = (id: string) => {
    setKbConfigs(
      kbConfigs.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  const toggleAgentEnabled = (id: string) => {
    setAgentConfigs(
      agentConfigs.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c))
    );
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 顶部说明 */}
      <motion.div variants={itemVariants}>
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <LinkIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h3 className="font-semibold text-foreground">{t('workflow.integrationSystem') || '工作流深度联动体系'}</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  {t('workflow.integrationDescription') || '实现工作流与MCP工具、知识库、智能体的深度打通，变量全局互通，无需人工二次录入'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Tab切换 */}
      <motion.div variants={itemVariants}>
        <div className="flex gap-2 border-b border-border">
          <button
            onClick={() => setActiveTab('mcp')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'mcp'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <div className="flex items-center gap-2">
              <PlugIcon className="w-4 h-4" />
              {t('workflow.mcpIntegration') || 'MCP工具联动'}
              {mcpConfigs.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {mcpConfigs.length}
                </Badge>
              )}
            </div>
          </button>
          <button
            onClick={() => setActiveTab('knowledge')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'knowledge'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <div className="flex items-center gap-2">
              <DatabaseIcon className="w-4 h-4" />
              {t('workflow.knowledgeIntegration') || '知识库联动'}
              {kbConfigs.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {kbConfigs.length}
                </Badge>
              )}
            </div>
          </button>
          <button
            onClick={() => setActiveTab('agent')}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'agent'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <div className="flex items-center gap-2">
              <BotIcon className="w-4 h-4" />
              {t('workflow.agentIntegration') || '智能体联动'}
              {agentConfigs.length > 0 && (
                <Badge variant="secondary" className="text-xs">
                  {agentConfigs.length}
                </Badge>
              )}
            </div>
          </button>
        </div>
      </motion.div>

      {/* MCP工具联动配置 */}
      {activeTab === 'mcp' && (
        <motion.div variants={itemVariants} className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-foreground">{t('workflow.mcpIntegration') || 'MCP工具联动'}</h3>
              <p className="text-sm text-muted-foreground">
                {t('workflow.mcpDescription') || '工作流节点可直接调用MCP插件，实现ERP查询、数据推送、文件处理等跨系统自动化'}
              </p>
            </div>
            <Button onClick={() => setIsMcpDialogOpen(true)} className="gap-2">
              <PlusIcon className="w-4 h-4" />
              {t('workflow.addMcp') || '添加MCP工具'}
            </Button>
          </div>

          {mcpConfigs.length === 0 ? (
            <Card className="border-dashed border-border">
              <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <PlugIcon className="w-12 h-12 mb-3 text-muted" />
                <p className="text-sm">{t('workflow.noMcpConfig') || '暂无MCP工具配置'}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => setIsMcpDialogOpen(true)}
                >
                  <PlusIcon className="w-4 h-4 mr-2" />
                  {t('workflow.addConfig') || '添加配置'}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {mcpConfigs.map((config) => (
                <Card key={config.id} className={config.enabled ? '' : 'opacity-60'}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <PlugIcon className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{config.name}</span>
                            {config.enabled ? (
                              <Badge className="bg-success text-success-foreground text-xs">
                                <CheckCircleIcon className="w-3 h-3 mr-1" />
                                {t('common.enabled') || '已启用'}
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                {t('common.disabled') || '已禁用'}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t('workflow.toolId') || '工具ID'}: {config.toolId}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleMcpEnabled(config.id)}
                        >
                          {config.enabled ? (
                            <ToggleRightIcon className="w-5 h-5 text-primary" />
                          ) : (
                            <ToggleLeftIcon className="w-5 h-5 text-muted-foreground" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteMcpConfig(config.id)}
                        >
                          <Trash2Icon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* 知识库联动配置 */}
      {activeTab === 'knowledge' && (
        <motion.div variants={itemVariants} className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-foreground">{t('workflow.knowledgeIntegration') || '知识库联动'}</h3>
              <p className="text-sm text-muted-foreground">
                {t('workflow.knowledgeDescription') || '流程执行中可实时检索内网知识库，实现资料匹配、标准比对、内容生成、合规校验'}
              </p>
            </div>
            <Button onClick={() => setIsKbDialogOpen(true)} className="gap-2">
              <PlusIcon className="w-4 h-4" />
              {t('workflow.addKnowledgeBase') || '添加知识库'}
            </Button>
          </div>

          {kbConfigs.length === 0 ? (
            <Card className="border-dashed border-border">
              <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <DatabaseIcon className="w-12 h-12 mb-3 text-muted" />
                <p className="text-sm">{t('workflow.noKnowledgeConfig') || '暂无知识库联动配置'}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => setIsKbDialogOpen(true)}
                >
                  <PlusIcon className="w-4 h-4 mr-2" />
                  {t('workflow.addConfig') || '添加配置'}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {kbConfigs.map((config) => (
                <Card key={config.id} className={config.enabled ? '' : 'opacity-60'}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                          <DatabaseIcon className="w-5 h-5 text-blue-500" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{config.knowledgeBaseName}</span>
                            {config.enabled ? (
                              <Badge className="bg-success text-success-foreground text-xs">
                                <CheckCircleIcon className="w-3 h-3 mr-1" />
                                {t('common.enabled') || '已启用'}
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                {t('common.disabled') || '已禁用'}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1">
                            <Badge variant="outline" className="text-xs">
                              {config.searchMode === 'semantic'
                                ? t('workflow.semanticSearch') || '语义检索'
                                : config.searchMode === 'fulltext'
                                ? t('workflow.fulltextSearch') || '全文检索'
                                : t('workflow.hybridSearch') || '混合检索'}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              Top {config.topK} · {t('workflow.threshold') || '阈值'} {config.threshold}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleKbEnabled(config.id)}
                        >
                          {config.enabled ? (
                            <ToggleRightIcon className="w-5 h-5 text-primary" />
                          ) : (
                            <ToggleLeftIcon className="w-5 h-5 text-muted-foreground" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteKbConfig(config.id)}
                        >
                          <Trash2Icon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* 智能体联动配置 */}
      {activeTab === 'agent' && (
        <motion.div variants={itemVariants} className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-foreground">智能体联动</h3>
              <p className="text-sm text-muted-foreground">
                支持智能体触发流程、流程结果喂给智能体、多智能体协同执行复杂流程任务
              </p>
            </div>
            <Button onClick={() => setIsAgentDialogOpen(true)} className="gap-2">
              <PlusIcon className="w-4 h-4" />
              添加智能体
            </Button>
          </div>

          {agentConfigs.length === 0 ? (
            <Card className="border-dashed border-border">
              <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <BotIcon className="w-12 h-12 mb-3 text-muted" />
                <p className="text-sm">暂无智能体联动配置</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => setIsAgentDialogOpen(true)}
                >
                  <PlusIcon className="w-4 h-4 mr-2" />
                  添加配置
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {agentConfigs.map((config) => (
                <Card key={config.id} className={config.enabled ? '' : 'opacity-60'}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                          <BotIcon className="w-5 h-5 text-purple-500" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{config.agentName}</span>
                            {config.enabled ? (
                              <Badge className="bg-success text-success-foreground text-xs">
                                <CheckCircleIcon className="w-3 h-3 mr-1" />
                                已启用
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                已禁用
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <Badge variant="outline" className="text-xs">
                              {config.triggerMode === 'manual'
                                ? '手动触发'
                                : config.triggerMode === 'auto'
                                ? '自动触发'
                                : '条件触发'}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              ID: {config.agentId}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleAgentEnabled(config.id)}
                        >
                          {config.enabled ? (
                            <ToggleRightIcon className="w-5 h-5 text-primary" />
                          ) : (
                            <ToggleLeftIcon className="w-5 h-5 text-muted-foreground" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteAgentConfig(config.id)}
                        >
                          <Trash2Icon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* MCP工具选择对话框 */}
      <Dialog open={isMcpDialogOpen} onOpenChange={setIsMcpDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>添加MCP工具</DialogTitle>
            <DialogDescription>
              选择要添加到工作流的MCP工具插件
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {mockMcpTools.map((tool) => (
              <Card
                key={tool.id}
                className="cursor-pointer hover:border-primary transition-colors"
                onClick={() => handleAddMcpConfig(tool.id)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <PlugIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-medium">{tool.name}</h4>
                      <p className="text-xs text-muted-foreground">{tool.description}</p>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* 知识库选择对话框 */}
      <Dialog open={isKbDialogOpen} onOpenChange={setIsKbDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>添加知识库联动</DialogTitle>
            <DialogDescription>
              选择要联动的知识库，实现流程内实时检索
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {mockKnowledgeBases.map((kb) => (
              <Card
                key={kb.id}
                className="cursor-pointer hover:border-primary transition-colors"
                onClick={() => handleAddKbConfig(kb.id)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                      <DatabaseIcon className="w-5 h-5 text-blue-500" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-medium">{kb.name}</h4>
                      <p className="text-xs text-muted-foreground">
                        {kb.documentCount} 个文档
                      </p>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* 智能体选择对话框 */}
      <Dialog open={isAgentDialogOpen} onOpenChange={setIsAgentDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>添加智能体联动</DialogTitle>
            <DialogDescription>
              选择要与工作流联动的AI智能体
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {mockAgents.map((agent) => (
              <Card
                key={agent.id}
                className="cursor-pointer hover:border-primary transition-colors"
                onClick={() => handleAddAgentConfig(agent.id)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                      <BotIcon className="w-5 h-5 text-purple-500" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-medium">{agent.name}</h4>
                      <p className="text-xs text-muted-foreground">{agent.description}</p>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
