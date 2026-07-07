import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  BookOpen,
  Headphones,
  BarChart3,
  Server,
  Users,
  TrendingUp,
  FileText,
  Code2,
  Receipt,
  Kanban,
  Shield,
  Mic,
  BotIcon,
  MoreHorizontalIcon,
  Edit3Icon,
  CopyIcon,
  Trash2Icon,
  PlayIcon,
  SearchIcon,
  SparklesIcon,
  BookOpenIcon,
  PuzzleIcon,
  MessageSquareIcon,
  ClockIcon,
  ShieldCheckIcon,
  LockIcon,
  UsersIcon,
  EyeIcon,
  MoreVerticalIcon,
  XIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useTranslation } from '@/hooks/use-translation';
import { SearchBar } from '@/components/shared/SearchBar';
import type { IAgent } from '@/data/mock-data';
import { listAgents, updateAgent, AIAgent } from '@/api/agent';
import { listPositions, AiPosition } from '@/api/position';
import { toast } from 'sonner';
import logger from '@/lib/logger';

const templateColorMap: Record<string, string> = {
  enterprise: 'bg-violet-500',
  knowledge: 'bg-blue-500',
  support: 'bg-amber-500',
  analyst: 'bg-emerald-500',
  it: 'bg-cyan-500',
  hr: 'bg-pink-500',
  sales: 'bg-orange-500',
  document: 'bg-indigo-500',
  code: 'bg-sky-500',
  finance: 'bg-emerald-500',
  project: 'bg-purple-500',
  audit: 'bg-red-500',
  marketing: 'bg-rose-500',
  legal: 'bg-stone-700',
  admin: 'bg-teal-500',
  procurement: 'bg-yellow-600',
  logistics: 'bg-sky-600',
  product: 'bg-fuchsia-500',
  learning: 'bg-lime-600',
  security: 'bg-slate-700',
};

const templateIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  Building2: Building2,
  BookOpen: BookOpen,
  HeadphonesIcon: Headphones,
  Headphones: Headphones,
  BarChart3: BarChart3,
  Server: Server,
  Users: Users,
  TrendingUp: TrendingUp,
  FileText: FileText,
  Code: Code2,
  Code2: Code2,
  Receipt: Receipt,
  Kanban: Kanban,
  Shield: Shield,
  Mic: Mic,
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 200,
      damping: 20,
    },
  },
};

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

interface DisplayTemplate {
  id: string;
  name: string;
  description: string;
  promptTemplate: string;
  category: string;
  icon: string;
  tags: string;
  usageCount: number;
}

interface IAgentListSectionProps {
  refreshKey?: number;
  onCreate?: () => void;
  onEdit?: (agent: IAgent) => void;
  onDelete?: (agent: IAgent) => void;
  onDuplicate?: (agent: IAgent) => void;
  onChat?: (agent: IAgent) => void;
  onChatPreset?: (preset: DisplayTemplate) => void;
  onUsePreset?: (preset: DisplayTemplate) => void;
}

const AgentListSection: React.FC<IAgentListSectionProps> = ({
  refreshKey,
  onCreate,
  onEdit,
  onDelete,
  onDuplicate,
  onChat,
  onChatPreset,
  onUsePreset,
}) => {
  const { t } = useTranslation();
  const [agents, setAgents] = useState<IAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<DisplayTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('my');
  const [activeCategory, setActiveCategory] = useState<string>(t('common.all') || '全部');

  // 权限配置弹框
  const [isPermissionDialogOpen, setIsPermissionDialogOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<IAgent | null>(null);
  const [permissions, setPermissions] = useState({
    publicAccess: false,
    allowChat: true,
    allowEdit: false,
    allowShare: false,
  });

  // 详情弹框
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<DisplayTemplate | null>(null);

  // 翻译分类名称
  const translateCategory = (cat: string) => {
    const key = `agent.category.${cat}`;
    return t(key) || cat;
  };

  // 提取行业分类
  const categories = [t('common.all') || '全部', ...Array.from(new Set(templates.map(p => p.category)))];

  // 状态徽章
  const getStatusBadge = (status: IAgent['status']) => {
    switch (status) {
      case 'published':
        return <Badge className="text-xs bg-success text-success-foreground hover:bg-success/90">{t('agent.published') || '已发布'}</Badge>;
      case 'draft':
        return <Badge variant="secondary" className="text-xs">{t('agent.draft') || '草稿'}</Badge>;
      case 'archived':
        return <Badge variant="outline" className="text-xs">{t('agent.archived') || '已归档'}</Badge>;
      default:
        return null;
    }
  };

  // 将 AIAgent 映射为 IAgent
  const mapAIAgentToIAgent = (aiAgent: AIAgent): IAgent => ({
    id: aiAgent.id,
    name: aiAgent.name,
    description: aiAgent.description,
    avatar: undefined,
    status: aiAgent.status === 'active' ? 'published' : 'draft',
    knowledgeBaseIds: aiAgent.knowledgeSpaceIds || [],
    mcpToolIds: [],
    usageCount: 0,
    createdAt: aiAgent.createTime,
    updatedAt: aiAgent.updateTime,
    createdBy: aiAgent.creatorId,
    systemPrompt: '',
    roleDefinition: '',
    attachmentEnabled: aiAgent.attachmentEnabled,
    attachmentAllowedTypes: aiAgent.attachmentAllowedTypes,
    attachmentMaxSize: aiAgent.attachmentMaxSize,
    modelConfigId: aiAgent.modelConfigId,
  });

  useEffect(() => {
    const fetchAgents = async () => {
      setLoading(true);
      try {
        const data = await listAgents(1, 100);
        if (data && Array.isArray(data)) {
          setAgents(data.map(mapAIAgentToIAgent));
        } else if (data && data.records) {
          setAgents(data.records.map(mapAIAgentToIAgent));
        } else {
          toast.error('获取智能体列表失败');
        }
      } catch (error) {
        toast.error('获取智能体列表失败');
      } finally {
        setLoading(false);
      }
    };
    fetchAgents();
  }, [refreshKey]);

  useEffect(() => {
    const fetchTemplates = async () => {
      setTemplatesLoading(true);
      try {
        const data = await listPositions();
        if (data && Array.isArray(data)) {
          setTemplates(data.map((t: AiPosition) => ({
            id: t.id,
            name: t.name,
            description: t.description || '',
            promptTemplate: t.promptTemplate || '',
            category: t.category || '',
            icon: t.icon || 'Bot',
            tags: t.tags || '',
            usageCount: t.usageCount ?? 0,
          })));
        }
      } catch (error) {
        logger.error('获取模板列表失败:', error);
      } finally {
        setTemplatesLoading(false);
      }
    };
    fetchTemplates();
  }, []);

  const handleToggleStatus = async (agent: IAgent) => {
    const newStatus = agent.status === 'published' ? 'inactive' : 'active';
    try {
      await updateAgent(agent.id, { status: newStatus });
      setAgents(prev => prev.map(a =>
        a.id === agent.id
          ? { ...a, status: a.status === 'published' ? 'draft' : 'published' as IAgent['status'] }
          : a
      ));
      toast.success(newStatus === 'inactive' ? '已暂停发布' : '已发布');
    } catch (error) {
      toast.error('更新状态失败');
    }
  };

  const handleOpenPermissionDialog = (agent: IAgent) => {
    setSelectedAgent(agent);
    setPermissions({
      publicAccess: false,
      allowChat: true,
      allowEdit: false,
      allowShare: false,
    });
    setIsPermissionDialogOpen(true);
  };

  const handleSavePermissions = () => {
    setIsPermissionDialogOpen(false);
    setSelectedAgent(null);
  };

  const filteredAgents = agents.filter((agent) =>
    agent.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    agent.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredTemplates = templates.filter((template) => {
    const matchesSearch = template.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      template.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = activeCategory === (t('common.all') || '全部') || template.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="w-full">
      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:inline-flex h-auto p-1">
          <TabsTrigger value="my" className="gap-2 py-2.5">
            <BotIcon className="w-4 h-4" />
            <span className="hidden sm:inline">{t('agent.myAgents') || '我的智能体'}</span>
            <span className="sm:hidden">{t('agent.myAgents')?.split('智能体')[0] || '我的'}</span>
            <Badge variant="secondary" className="ml-1 text-[10px] h-4 px-1">
              {filteredAgents.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="preset" className="gap-2 py-2.5">
            <SparklesIcon className="w-4 h-4" />
            <span className="hidden sm:inline">{t('agent.templates') || '行业预制'}</span>
            <span className="sm:hidden">{t('agent.templates') || '预制'}</span>
            <Badge variant="secondary" className="ml-1 text-[10px] h-4 px-1">
              {templates.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* 我的智能体 */}
        <TabsContent value="my" className="m-0 mt-6">
          {/* 搜索栏 */}
          <div className="mb-6">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t('common.search') || '搜索智能体...'}
            />
          </div>
          {filteredAgents.length === 0 ? (
            <div className="w-full flex flex-col items-center justify-center py-16 bg-muted/30 rounded-lg border border-dashed border-border">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <BotIcon className="w-8 h-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-medium text-foreground mb-2">{t('common.noData') || '暂无智能体'}</h3>
              <p className="text-sm text-muted-foreground mb-4">{t('agent.myAgents') ? `点击"${t('agent.createAgent')}"按钮开始创建，或使用${t('agent.templates') || '行业预制智能体'}` : '点击"创建智能体"按钮开始创建，或使用行业预制智能体'}</p>
              <Button onClick={() => setActiveTab('preset')} variant="outline">
                <SparklesIcon className="w-4 h-4 mr-2" />
                {t('agent.templates') || '浏览行业预制'}
              </Button>
            </div>
          ) : (
            <motion.div
              className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {filteredAgents.map((agent) => {
                const statusColor = agent.status === 'published' ? 'text-emerald-600' : agent.status === 'draft' ? 'text-muted-foreground' : 'text-muted-foreground';
                const statusLabel = agent.status === 'published' ? (t('agent.published') || '已发布') : agent.status === 'draft' ? (t('agent.draft') || '草稿') : (t('agent.archived') || '已归档');
                return (
                <motion.div key={agent.id} variants={itemVariants}>
                  <Card className="group h-full hover:shadow-md hover:border-primary/20 transition-all duration-200">
                    <CardContent className="p-5">
                      {/* 头部：图标+名称+版本+状态+开关 */}
                      <div className="flex items-start gap-3 mb-3">
                        <Avatar className="w-10 h-10 rounded-xl flex-shrink-0 ring-1 ring-border/40">
                          <AvatarImage src={agent.avatar} />
                          <AvatarFallback className="bg-gradient-to-br from-primary/80 to-primary text-white rounded-xl text-xs font-semibold">
                            <BotIcon className="w-4 h-4" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-[15px] font-semibold truncate text-foreground">{agent.name}</h3>
                            {agent.status === 'published' && (
                              <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-emerald-600 border-emerald-200 bg-emerald-50 shrink-0">
                                {t('agent.published') || '已发布'}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] font-mono text-muted-foreground/70 tabular-nums">v1.0.0</span>
                            <span className="text-border">·</span>
                            <span className={`text-[11px] font-medium ${statusColor}`}>{statusLabel}</span>
                          </div>
                        </div>
                        <Switch
                          checked={agent.status === 'published'}
                          onCheckedChange={() => handleToggleStatus(agent)}
                          className="data-[state=checked]:bg-primary mt-0.5"
                        />
                      </div>

                      {/* 描述 */}
                      <p className="text-[13px] text-muted-foreground leading-relaxed line-clamp-2 mb-4 min-h-[2.6em]">{agent.description}</p>

                      {/* 统计数据 - 紧凑一行 */}
                      <div className="flex items-center gap-4 text-[11px] text-muted-foreground/80 mb-4 pb-4 border-b border-border/50">
                        <span className="flex items-center gap-1"><BookOpenIcon className="w-3 h-3" />{agent.knowledgeBaseIds?.length || 0} {t('nav.knowledge') || '知识库'}</span>
                        <span className="flex items-center gap-1"><PuzzleIcon className="w-3 h-3" />{agent.mcpToolIds?.length || 0} MCP</span>
                        <span className="flex items-center gap-1"><MessageSquareIcon className="w-3 h-3" />{agent.usageCount.toLocaleString()} {t('common.calls') || '次对话'}</span>
                      </div>

                      {/* 操作按钮 - 与MCP一致风格 */}
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          className="h-7 text-[12px] px-2.5 hover:bg-primary/5 rounded-md"
                          onClick={() => onChat?.(agent)}
                          disabled={agent.status !== 'published'}
                        >
                          <PlayIcon className="w-3.5 h-3.5 mr-1.5" />
                          对话
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-7 px-2 ml-auto hover:bg-primary/5">
                              <MoreVerticalIcon className="w-3.5 h-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => onEdit?.(agent)}>
                              <Edit3Icon className="w-4 h-4 mr-2" />
                              {t('common.edit') || '编辑'}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => onDuplicate?.(agent)}>
                              <CopyIcon className="w-4 h-4 mr-2" />
                              {t('common.copy') || '复制'}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleOpenPermissionDialog(agent)}>
                              <ShieldCheckIcon className="w-4 h-4 mr-2" />
                              {t('agent.accessControl') || '权限配置'}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => onDelete?.(agent)}
                              className="text-destructive"
                            >
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              {t('common.delete') || '删除'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
              })}
            </motion.div>
          )}
        </TabsContent>

        {/* 行业预制智能体 */}
        <TabsContent value="preset" className="m-0 mt-6">
          {/* 分类快速筛选 */}
          {categories.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`inline-flex items-center px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                    activeCategory === cat
                      ? 'bg-primary text-white shadow-sm shadow-primary/30 hover:shadow-md hover:shadow-primary/40'
                      : 'bg-white border border-border text-muted-foreground hover:border-primary/40 hover:text-primary hover:bg-primary/5'
                  }`}
                >
                  {cat === (t('common.all') || '全部') ? cat : translateCategory(cat)}
                </button>
              ))}
            </div>
          )}

          {templatesLoading ? (
            <div className="flex items-center justify-center py-12">
              <span className="text-muted-foreground">加载中...</span>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <span className="text-muted-foreground">暂无模板</span>
            </div>
          ) : (
          <motion.div
            className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
          >
            {filteredTemplates.map((template) => {
              const IconComponent = templateIconMap[template.icon] || BotIcon;
              const colorClass = templateColorMap[template.category] || 'bg-primary';
                return (
                <motion.div key={template.id} variants={itemVariants}>
                  <Card
                    className="group h-full hover:shadow-md hover:border-primary/20 transition-all duration-200 cursor-pointer"
                    onClick={() => {
                      setSelectedTemplate(template);
                      setIsDetailDialogOpen(true);
                    }}
                  >
                    <CardContent className="p-5">
                      {/* Header */}
                      <div className="flex items-start gap-3 mb-3">
                        <div className={`w-10 h-10 rounded-xl ${colorClass} flex items-center justify-center flex-shrink-0 shadow-sm`}>
                          <IconComponent className="w-[18px] h-[18px] text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-[15px] font-semibold truncate text-foreground">{template.name}</h3>
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-violet-600 border-violet-200 bg-violet-50 shrink-0">
                              {t('agent.templates') || '预制'}
                            </Badge>
                          </div>
                          <span className="text-[11px] font-mono text-muted-foreground/70 tabular-nums block mt-1">{translateCategory(template.category)}</span>
                        </div>
                      </div>

                      {/* 描述 */}
                      <p className="text-[13px] text-muted-foreground leading-relaxed line-clamp-2 mb-4 min-h-[2.6em]">{template.description}</p>

                      {/* 统计数据 */}
                      <div className="flex items-center gap-4 text-[11px] text-muted-foreground/80 mb-4 pb-4 border-b border-border/50">
                        <span className="flex items-center gap-1"><SparklesIcon className="w-3 h-3" />使用 {template.usageCount} 次</span>
                        {template.tags && (
                          <span className="flex items-center gap-1">{template.tags}</span>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[12px] px-2.5 hover:bg-primary/5 rounded-md"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUsePreset?.(template);
                          }}
                        >
                          <CopyIcon className="w-3.5 h-3.5 mr-1.5" />
                          {t('agent.applyTemplate') || '使用'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[12px] px-2.5 hover:bg-primary/5 rounded-md ml-auto"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChatPreset?.(template);
                          }}
                        >
                          <PlayIcon className="w-3.5 h-3.5 mr-1.5" />
                          {t('common.test') || '体验'}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </motion.div>
          )}

        </TabsContent>
      </Tabs>

      {/* 权限配置弹框 */}
      <Dialog open={isPermissionDialogOpen} onOpenChange={setIsPermissionDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheckIcon className="w-5 h-5 text-primary" />
              {t('agent.accessControl') || '权限配置'}
            </DialogTitle>
            <DialogDescription>
              {t('agent.accessControl') ? `配置智能体「${selectedAgent?.name}」的访问权限` : `配置智能体「${selectedAgent?.name}」的${t('agent.accessControl') || '访问权限'}`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-5">
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <UsersIcon className="w-4 h-4 text-muted-foreground" />
                  {t('agent.accessControl') || '访问控制'}
                </Label>
                <div className="space-y-3 pl-6">
                  <div className="flex items-start space-x-3">
                    <Checkbox
                      id="publicAccess"
                      checked={permissions.publicAccess}
                      onCheckedChange={(checked) =>
                        setPermissions((prev) => ({ ...prev, publicAccess: checked as boolean }))
                      }
                    />
                    <div className="space-y-1">
                      <Label htmlFor="publicAccess" className="text-sm font-medium cursor-pointer">
                        {t('agent.publicAccess') || '公开访问'}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t('agent.publicAccessDesc') || '允许所有用户访问此智能体'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start space-x-3">
                    <Checkbox
                      id="allowChat"
                      checked={permissions.allowChat}
                      onCheckedChange={(checked) =>
                        setPermissions((prev) => ({ ...prev, allowChat: checked as boolean }))
                      }
                    />
                    <div className="space-y-1">
                      <Label htmlFor="allowChat" className="text-sm font-medium cursor-pointer">
                        {t('agent.allowChat') || '允许对话'}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t('agent.allowChatDesc') || '用户可以与智能体进行对话交互'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <LockIcon className="w-4 h-4 text-muted-foreground" />
                  {t('agent.adminPermission') || '管理权限'}
                </Label>
                <div className="space-y-3 pl-6">
                  <div className="flex items-start space-x-3">
                    <Checkbox
                      id="allowEdit"
                      checked={permissions.allowEdit}
                      onCheckedChange={(checked) =>
                        setPermissions((prev) => ({ ...prev, allowEdit: checked as boolean }))
                      }
                    />
                    <div className="space-y-1">
                      <Label htmlFor="allowEdit" className="text-sm font-medium cursor-pointer">
                        {t('agent.allowEdit') || '允许编辑'}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t('agent.allowEditDesc') || '允许其他用户编辑此智能体配置'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start space-x-3">
                    <Checkbox
                      id="allowShare"
                      checked={permissions.allowShare}
                      onCheckedChange={(checked) =>
                        setPermissions((prev) => ({ ...prev, allowShare: checked as boolean }))
                      }
                    />
                    <div className="space-y-1">
                      <Label htmlFor="allowShare" className="text-sm font-medium cursor-pointer">
                        {t('agent.allowShare') || '允许分享'}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {t('agent.allowShareDesc') || '允许用户将此智能体分享给其他人'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPermissionDialogOpen(false)}>
              <XIcon className="w-4 h-4 mr-2" />
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleSavePermissions}>
              <ShieldCheckIcon className="w-4 h-4 mr-2" />
              {t('common.save') || '保存配置'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 详情弹框 */}
      <Dialog open={isDetailDialogOpen} onOpenChange={setIsDetailDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh]">
          {selectedTemplate && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl ${templateColorMap[selectedTemplate.category] || 'bg-primary'} flex items-center justify-center flex-shrink-0`}>
                    <BotIcon className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <DialogTitle>{selectedTemplate.name}</DialogTitle>
                    <DialogDescription className="mt-1">{translateCategory(selectedTemplate.category)}</DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <DialogBody>
                <div className="space-y-5">
                  {/* 描述 */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">{t('common.description') || '描述'}</Label>
                    <p className="text-sm">{selectedTemplate.description}</p>
                  </div>

                  {/* 提示词预览 */}
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                      <BotIcon className="w-4 h-4" />
                      {t('agent.persona') || '人设设定'}
                    </Label>
                    <p className="text-sm leading-relaxed whitespace-pre-line">{selectedTemplate.promptTemplate}</p>
                  </div>

                  {/* 标签 */}
                  {selectedTemplate.tags && (
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">标签</Label>
                      <div className="flex flex-wrap gap-2">
                        {selectedTemplate.tags.split(',').map((tag, idx) => (
                          <Badge key={idx} variant="secondary">{tag.trim()}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </DialogBody>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDetailDialogOpen(false)}>
                  {t('common.close') || '关闭'}
                </Button>
                <Button
                  onClick={() => {
                    setIsDetailDialogOpen(false);
                    onUsePreset?.(selectedTemplate);
                  }}
                >
                  <CopyIcon className="w-4 h-4 mr-2" />
                  {t('agent.applyTemplate') || '使用模板'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgentListSection;
