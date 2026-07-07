import React, { useCallback, useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bot,
  Sparkles,
  BookOpen,
  Globe,
  Database,
  Settings,
  Search,
  Check,
  Upload,
  ChevronLeft,
  ChevronRight,
  FileText,
  Grid3X3,
  X,
  Loader2,
  Brain,
  Zap,
  Star,
  Heart,
  Shield,
  Compass,
  MessageSquare,
  Lightbulb,
  Target,
  Rocket,
  Crown,
  Wand2,
  PlusIcon,
  Smile,
  Palette,
  Coffee,
  Feather,
  Wrench,
  Briefcase,
  ChevronsUpDown,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent } from '@/components/ui/card';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { IKnowledgeBase, IAgent } from '@/data/mock-data';
import { createAgent, updateAgent, getAgent, bindResource, AIAgent, McpBindingDTO, McpBindingVO } from '@/api/agent';
import { getEmployee } from '@/api/employee';
import type { InstalledPluginInfo } from '@/api/mcp';
import { listInstalledPlugins } from '@/api/mcp';
import { listSpaces } from '@/api/knowledge';
import { listPositions, AiPosition } from '@/api/position';
import { toast } from 'sonner';

const formSchema = z.object({
  name: z.string().min(2, { message: '名称至少需要2个字符' }).max(50, { message: '名称不能超过50个字符' }),
  description: z.string().max(200, { message: '描述不能超过200个字符' }).optional().default(''),
  avatar: z.string().optional().default(''),
  systemPrompt: z.string(),
  roleDefinition: z.string(),
  knowledgeBaseIds: z.array(z.string()),
  status: z.enum(['draft', 'published']),
  openingGreetingEnabled: z.boolean().default(false),
  openingWelcome: z.string().optional().default(''),
  openingQuestions: z.array(z.string()).default([]),
  pushOpeningGuidance: z.boolean().default(false),
  attachmentEnabled: z.boolean().default(false),
  attachmentAllowedTypes: z.string().default(''),
  attachmentMaxSize: z.number().min(1).max(100).default(20),
});

type TFormSchema = z.infer<typeof formSchema>;

const DEFAULT_SYSTEM_PROMPT = `## 角色定位
你是企业的专业AI智能助手，具备理解、推理和生成高质量内容的能力。

## 核心原则
1. 专业性：基于企业知识库和最佳实践，提供准确可信的回答
2. 结构化：使用清晰的分层结构组织内容，便于理解
3. 安全性：严格遵守数据安全规范，不泄露敏感信息
4. 可追溯：重要结论标注信息来源

## 回答规范
- 使用中文回答，保持专业、礼貌、简洁的语气
- 复杂问题分步骤阐述，使用标题、列表等格式辅助阅读
- 不确定时明确说明，避免产生误导
- 主动提供进一步帮助的可能性`;

const AGENT_ICONS: { name: string; component: React.ComponentType<{ className?: string }>; color: string }[] = [
  { name: 'Bot', component: Bot, color: 'bg-violet-500' },
  { name: 'Brain', component: Brain, color: 'bg-pink-500' },
  { name: 'Zap', component: Zap, color: 'bg-amber-500' },
  { name: 'Sparkles', component: Sparkles, color: 'bg-yellow-500' },
  { name: 'Star', component: Star, color: 'bg-amber-400' },
  { name: 'Heart', component: Heart, color: 'bg-red-500' },
  { name: 'Shield', component: Shield, color: 'bg-blue-600' },
  { name: 'Compass', component: Compass, color: 'bg-teal-500' },
  { name: 'MessageSquare', component: MessageSquare, color: 'bg-blue-500' },
  { name: 'Lightbulb', component: Lightbulb, color: 'bg-orange-500' },
  { name: 'Target', component: Target, color: 'bg-red-600' },
  { name: 'Rocket', component: Rocket, color: 'bg-rose-500' },
  { name: 'Crown', component: Crown, color: 'bg-amber-600' },
  { name: 'Wand2', component: Wand2, color: 'bg-purple-500' },
  { name: 'Smile', component: Smile, color: 'bg-green-500' },
  { name: 'Palette', component: Palette, color: 'bg-fuchsia-500' },
  { name: 'Coffee', component: Coffee, color: 'bg-stone-600' },
  { name: 'Feather', component: Feather, color: 'bg-cyan-500' },
  { name: 'BookOpen', component: BookOpen, color: 'bg-indigo-500' },
  { name: 'Globe', component: Globe, color: 'bg-sky-500' },
];

const AVATAR_ICON_PREFIX = '__icon__';

// icon name → component lookup
const avatarIconMap: Record<string, React.ComponentType<{ className?: string }>> = {};
AGENT_ICONS.forEach(ic => { avatarIconMap[ic.name] = ic.component; });

// 文件类型分类
const FILE_CATEGORIES: {
  key: string;
  label: string;
  extensions: string[];
  defaultEnabled: boolean;
  defaultLabel?: string;
  fileLabel: string;
}[] = [
  {
    key: 'document',
    label: '文档',
    extensions: ['pdf', 'doc', 'docx', 'txt', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'md'],
    defaultEnabled: true,
    defaultLabel: '默认开启',
    fileLabel: 'PDF, DOC, DOCX, TXT, XLS, XLSX, PPT, PPTX, CSV, MD',
  },
  {
    key: 'image',
    label: '图片',
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'],
    defaultEnabled: false,
    fileLabel: 'JPG, JPEG, PNG, WEBP, BMP, GIF',
  },
  {
    key: 'audio',
    label: '音频',
    extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'],
    defaultEnabled: false,
    fileLabel: 'MP3, WAV, M4A, AAC, OGG, FLAC',
  },
  {
    key: 'video',
    label: '视频',
    extensions: ['mp4', 'avi', 'mov', 'wmv', 'mkv'],
    defaultEnabled: false,
    fileLabel: 'MP4, AVI, MOV, WMV, MKV',
  },
];

function buildAllowedTypes(selectedKeys: string[]): string {
  return FILE_CATEGORIES
    .filter(c => selectedKeys.includes(c.key))
    .flatMap(c => c.extensions)
    .join(',');
}

function parseCategoriesFromTypes(allowedTypes: string): string[] {
  const exts = allowedTypes.split(',').map(s => s.trim().toLowerCase());
  return FILE_CATEGORIES
    .filter(c => c.extensions.some(e => exts.includes(e)))
    .map(c => c.key);
}

function getDefaultCategoryKeys(): string[] {
  return FILE_CATEGORIES.filter(c => c.defaultEnabled).map(c => c.key);
}

/**
 * Attachment file categories panel — extracted as a separate memoized component
 * to prevent Radix/framer-motion compose-refs infinite loops in React 19.
 *
 * Key design decisions:
 * 1. No motion.div — framer-motion's presence tracking uses compose-refs which
 *    triggers infinite loops in React 19 when any state updates.
 * 2. Accepts stable setValue function directly to avoid form object reference changes.
 * 3. Own internal state for categories — toggling only re-renders this component.
 */
const AttachmentFileCategories = React.memo(function AttachmentFileCategories({
  control,
  setValue,
}: {
  control: TFormSchema['control'];
  setValue: (name: 'attachmentAllowedTypes' | 'attachmentMaxSize', value: string | number) => void;
}) {
  const enabled = useWatch({ control, name: 'attachmentEnabled' });
  const allowedTypes = useWatch({ control, name: 'attachmentAllowedTypes' });
  const maxSize = useWatch({ control, name: 'attachmentMaxSize' });

  const [selected, setSelected] = useState<string[]>(() => {
    return allowedTypes ? parseCategoriesFromTypes(allowedTypes) : getDefaultCategoryKeys();
  });

  // Local state for max size input to allow free typing
  const [maxSizeInput, setMaxSizeInput] = useState<string>(String(maxSize ?? 20));

  // Sync local input when form value changes externally
  useEffect(() => {
    setMaxSizeInput(String(maxSize ?? 20));
  }, [maxSize]);

  // Sync to form whenever selection changes
  useEffect(() => {
    if (enabled) {
      setValue('attachmentAllowedTypes', buildAllowedTypes(selected));
    }
  }, [selected, enabled, setValue]);

  if (!enabled) return null;

  return (
    <div className="space-y-4">
      <Separator />
      <div>
        <p className="text-sm font-medium text-foreground mb-3">允许上传的文件格式</p>
        <div className="grid grid-cols-2 gap-3">
          {FILE_CATEGORIES.map((cat) => {
            const isChecked = selected.includes(cat.key);
            return (
              <div
                key={cat.key}
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  isChecked
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-border hover:border-primary/20 hover:bg-muted/50'
                }`}
                onClick={() => {
                  setSelected(prev =>
                    isChecked
                      ? prev.filter(k => k !== cat.key)
                      : [...prev, cat.key]
                  );
                }}
              >
                {/* Plain checkbox icon to avoid Radix compose-refs infinite loop */}
                <div
                  className={`mt-0.5 shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                    isChecked
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input bg-background'
                  }`}
                >
                  {isChecked && (
                    <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
                      <path
                        d="M2 6L5 9L10 3"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{cat.label}</span>
                    {cat.defaultLabel && isChecked && (
                      <Badge variant="outline" className="text-[10px] h-4 px-1 shrink-0">
                        {cat.defaultLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{cat.fileLabel}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">最大文件大小</p>
          <div className="flex items-center gap-2 mt-1.5">
            <Input
              type="number"
              min={1}
              max={100}
              value={maxSizeInput}
              onChange={(e) => {
                // Allow free typing - just update local state
                setMaxSizeInput(e.target.value);
              }}
              onBlur={() => {
                // Clamp and sync to form on blur
                const v = parseInt(maxSizeInput) || 20;
                const clamped = Math.max(1, Math.min(100, v));
                setMaxSizeInput(String(clamped));
                setValue('attachmentMaxSize', clamped);
              }}
              className="w-24 h-9 text-sm"
            />
            <span className="text-sm text-muted-foreground">MB</span>
          </div>
        </div>
      </div>
    </div>
  );
});

const STEPS = [
  { id: 'basic', label: '基础信息', icon: Settings },
  { id: 'knowledge', label: '知识库', icon: BookOpen },
  { id: 'attachment', label: '附件配置', icon: Upload },
  { id: 'mcp', label: 'MCP工具', icon: Globe },
];

interface AgentCreatePageProps {
  agentId?: string;
  onSuccess?: (agentId?: string) => void;
  onCancel?: () => void;
  /** @deprecated mode is deprecated — component always behaves as digital employee mode */
  mode?: 'agent' | 'employee';
  /** 从岗位页面快速创建时预选的岗位 */
  initialPosition?: AiPosition | null;
}

export default function AgentCreatePage({ agentId: propAgentId, onSuccess, onCancel, initialPosition }: AgentCreatePageProps) {
  const navigate = useNavigate();
  const { agentId: paramAgentId } = useParams();
  const effectiveAgentId = propAgentId || paramAgentId;
  const [knowledgeBases, setKnowledgeBases] = useState<IKnowledgeBase[]>([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [searchKb, setSearchKb] = useState('');
  const [searchMcp, setSearchMcp] = useState('');
  const [initialData, setInitialData] = useState<IAgent | undefined>(undefined);
  // MCP 绑定状态：绑定到实例级别（instanceId）
  const [installedPlugins, setInstalledPlugins] = useState<InstalledPluginInfo[]>([]);
  /** 扁平化的实例列表，用于渲染 */
  const [instanceList, setInstanceList] = useState<Array<{
    pluginId: string;
    pluginName: string;
    pluginIcon: string;
    pluginDescription: string;
    instanceId: string;
    instanceName: string;
    instanceStatus: string;
    serverId: string | null;
    toolDefinitions: InstalledPluginInfo['toolDefinitions'];
  }>>([]);
  const [mcpSelections, setMcpSelections] = useState<string[]>([]); // instanceId 列表
  /** getAgent 返回的原始 MCP 绑定数据（用于预填充） */
  const [agentBindings, setAgentBindings] = useState<McpBindingVO[] | null>(null);
  const [expandedInstances, setExpandedInstances] = useState<string[]>([]); // 展开的实例 ID 列表
  const [mcpLoading, setMcpLoading] = useState(true);
  /** 岗位列表（用于岗位选择器） */
  const [templates, setTemplates] = useState<AiPosition[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [selectedPosition, setSelectedPosition] = useState<AiPosition | null>(null);

  const form = useForm<TFormSchema>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      description: '',
      avatar: '',
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      roleDefinition: '企业AI智能助手',
      knowledgeBaseIds: [],
      status: 'draft',
      openingGreetingEnabled: false,
      openingWelcome: '',
      openingQuestions: [],
      pushOpeningGuidance: false,
      attachmentEnabled: false,
      attachmentAllowedTypes: '',
      attachmentMaxSize: 20,
    },
  });

  // Stable setValue reference for memoized child components
  const setFormValue = useCallback((
    name: 'attachmentAllowedTypes' | 'attachmentMaxSize',
    value: string | number
  ) => {
    form.setValue(name, value);
  }, [form]);

  const watchedAvatar = useWatch({ control: form.control, name: 'avatar' });
  const watchedKnowledgeBaseIds = useWatch({ control: form.control, name: 'knowledgeBaseIds' });

  useEffect(() => {
    listSpaces(1, 100).then(res => {
      const records = res.records || [];
      const mapped: IKnowledgeBase[] = records.map((kb: any) => ({
        id: String(kb.id),
        name: kb.name,
        description: kb.description || '',
        documentCount: kb.docCount ?? kb.documentCount ?? 0,
        chunkCount: kb.chunkCount ?? 0,
        category: kb.category || '产品知识',
        status: 'ready',
        visibility: 'private',
        members: [],
        ownerId: String(kb.userId ?? kb.creatorId ?? ''),
        createdAt: kb.createdAt || kb.createTime || '',
        updatedAt: kb.updatedAt || kb.updateTime || '',
      }));
      setKnowledgeBases(mapped);
    }).catch((err) => {
      console.error('获取知识库列表失败:', err);
      setKnowledgeBases([]);
    });

    // 加载已安装的 MCP 插件列表
    setMcpLoading(true);
    listInstalledPlugins().then(plugins => {
      setInstalledPlugins(plugins || []);
      // 扁平化实例列表
      const flatInstances: typeof instanceList = [];
      (plugins || []).forEach(p => {
        (p.instances || []).forEach(inst => {
          flatInstances.push({
            pluginId: p.id,
            pluginName: p.name,
            pluginIcon: p.icon || '🔌',
            pluginDescription: p.description,
            instanceId: inst.id,
            instanceName: inst.name,
            instanceStatus: inst.status,
            serverId: inst.serverId,
            toolDefinitions: p.toolDefinitions,
          });
        });
      });
      setInstanceList(flatInstances);
    }).catch(() => {
      setInstalledPlugins([]);
      setInstanceList([]);
    }).finally(() => setMcpLoading(false));

    // 加载岗位列表
    listPositions().then(allPositions => {
      setTemplates(allPositions);
    }).catch(() => {});

    if (effectiveAgentId) {
      getAgent(effectiveAgentId).then(agent => {
        setInitialData({
          id: agent.id,
          name: agent.name,
          description: agent.description,
          avatar: undefined,
          status: agent.status === 'active' ? 'published' : 'draft',
          knowledgeBaseIds: agent.knowledgeSpaceIds || [],
          mcpToolIds: [],
          usageCount: 0,
          createdAt: agent.createTime,
          updatedAt: agent.updateTime,
          createdBy: agent.creatorId,
          systemPrompt: agent.promptTemplate || '',
          roleDefinition: agent.role || '',
          openingGreetingEnabled: agent.openingGreetingEnabled || false,
          openingWelcome: agent.openingWelcome || '',
          openingQuestions: agent.openingQuestions || [],
          pushOpeningGuidance: agent.pushOpeningGuidance || false,
          attachmentEnabled: agent.attachmentEnabled || false,
          attachmentAllowedTypes: agent.attachmentAllowedTypes || '',
          attachmentMaxSize: agent.attachmentMaxSize || 20,
        });
        // 保存原始 MCP 绑定数据，用于后续与 instanceList 合并预填充
        if (agent.mcpBindings && agent.mcpBindings.length > 0) {
          setAgentBindings(agent.mcpBindings);
        }
      }).catch(() => toast.error('获取智能体详情失败'));

      // 编辑时：加载岗位绑定
      getEmployee(effectiveAgentId).then(emp => {
        if (emp.aiPositionId) {
          listPositions().then(allPositions => {
            const matched = allPositions.find(p => Number(p.id) === Number(emp.aiPositionId));
            if (matched) {
              setSelectedPosition(matched);
            }
          }).catch(() => {});
        }
      }).catch(() => {});
    }
  }, [effectiveAgentId]);

  // 当 instanceList 和 agentBindings 都就绪时，预填充 MCP 勾选状态
  useEffect(() => {
    if (!agentBindings || instanceList.length === 0) return;
    const selectedIds = agentBindings
      .filter(b => b.isEnabled)
      .map(b => b.instanceId);
    setMcpSelections(selectedIds);
    setAgentBindings(null);
  }, [agentBindings, instanceList]);

  // 快速创建：预选岗位
  useEffect(() => {
    if (initialPosition && !effectiveAgentId) {
      setSelectedPosition(initialPosition);
      form.setValue('roleDefinition', initialPosition.role);
      if (initialPosition.promptTemplate) {
        form.setValue('systemPrompt', initialPosition.promptTemplate);
      }
    }
  }, [initialPosition, effectiveAgentId, form]);

  useEffect(() => {
    if (initialData) {
      form.reset({
        name: initialData.name,
        description: initialData.description,
        avatar: initialData.avatar,
        systemPrompt: initialData.systemPrompt,
        roleDefinition: initialData.roleDefinition,
        knowledgeBaseIds: initialData.knowledgeBaseIds || [],
        status: initialData.status === 'archived' ? 'draft' : initialData.status,
        openingGreetingEnabled: initialData.openingGreetingEnabled || false,
        openingWelcome: initialData.openingWelcome || '',
        openingQuestions: initialData.openingQuestions || [],
        pushOpeningGuidance: initialData.pushOpeningGuidance || false,
        attachmentEnabled: initialData.attachmentEnabled || false,
        attachmentAllowedTypes: initialData.attachmentAllowedTypes || '',
        attachmentMaxSize: Number(initialData.attachmentMaxSize) || 20,
      });
    }
  }, [initialData, form]);

  const onSubmit = async (values: TFormSchema) => {
    console.log('onSubmit called with values:', values);
    try {
      const openingGreetingEnabled = values.openingGreetingEnabled;
      const openingWelcome = values.openingWelcome || '';
      const openingQuestions = values.openingQuestions || [];
      const pushOpeningGuidance = openingGreetingEnabled ? values.pushOpeningGuidance : false;

      // 构建 MCP 绑定数据（按 instanceId 绑定）
      const mcpBindings: McpBindingDTO[] = mcpSelections.map(instanceId => ({
        instanceId,
        toolIds: null,
      }));

      // 使用岗位的 role 和 prompt
      const role = selectedPosition ? selectedPosition.role : (values.roleDefinition || '');
      const systemPrompt = selectedPosition ? (selectedPosition.promptTemplate || values.systemPrompt || '') : values.systemPrompt;
      const promptTemplateCode = selectedPosition ? selectedPosition.promptTemplateCode : null;
      const aiPositionId = selectedPosition ? String(selectedPosition.id) : null;

      if (effectiveAgentId) {
        await updateAgent(effectiveAgentId, {
          name: values.name,
          role,
          description: values.description,
          promptTemplate: systemPrompt,
          knowledgeSpaceIds: values.knowledgeBaseIds,
          openingGreetingEnabled,
          openingWelcome,
          openingQuestions,
          pushOpeningGuidance,
          attachmentEnabled: values.attachmentEnabled,
          attachmentAllowedTypes: values.attachmentEnabled ? values.attachmentAllowedTypes : '',
          attachmentMaxSize: values.attachmentMaxSize,
          aiPositionId,
        });
        // 使用独立接口绑定知识库和工具
        await bindResource(effectiveAgentId, {
          knowledgeSpaceIds: values.knowledgeBaseIds,
          mcpBindings,
        });
        toast.success('数字员工更新成功');
      } else {
        const result = await createAgent({
          name: values.name,
          role,
          description: values.description,
          promptTemplate: systemPrompt,
          knowledgeSpaceIds: values.knowledgeBaseIds,
          mcpBindings,
          openingGreetingEnabled,
          openingWelcome,
          openingQuestions,
          pushOpeningGuidance,
          attachmentEnabled: values.attachmentEnabled,
          attachmentAllowedTypes: values.attachmentEnabled ? values.attachmentAllowedTypes : '',
          attachmentMaxSize: values.attachmentMaxSize,
          aiPositionId,
        });
        console.log('createAgent result:', result);
        toast.success('数字员工创建成功');
      }
      if (onSuccess) onSuccess(effectiveAgentId || undefined);
      else navigate('/agent');
    } catch (error) {
      console.error('onSubmit error:', error);
      toast.error(effectiveAgentId ? '更新失败' : '创建失败');
    }
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
    else navigate('/agent');
  };

  const handleNext = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (currentStep < STEPS.length - 1) {
      // 根据当前步骤验证对应字段
      let fieldsToValidate: (keyof TFormSchema)[] = [];

      if (currentStep === 0) {
        // Step 0: 验证名称、描述和岗位选择
        fieldsToValidate = ['name', 'description'];
        if (!selectedPosition) {
          toast.error('请选择一个 AI 岗位');
          return;
        }
      } else if (currentStep === 1) {
        // Step 1: 知识库 - 至少选择一个知识库
        const kbIds = form.getValues('knowledgeBaseIds');
        if (!kbIds || kbIds.length === 0) {
          toast.error('请至少选择一个知识库');
          return;
        }
      }
      // Steps 2-3 (附件配置, MCP工具): 无需验证

      // 触发验证（仅对需要字段验证的步骤）
      if (fieldsToValidate.length > 0) {
        const isValid = await form.trigger(fieldsToValidate);
        if (!isValid) return;
      }

      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const toggleKnowledgeBase = (kbId: string) => {
    const current = form.getValues('knowledgeBaseIds');
    form.setValue('knowledgeBaseIds', current.includes(kbId) ? current.filter(id => id !== kbId) : [...current, kbId]);
  };

  // 切换 MCP 实例选择（绑定到 instanceId）
  const toggleMcpInstance = (instanceId: string) => {
    setMcpSelections(prev =>
      prev.includes(instanceId)
        ? prev.filter(id => id !== instanceId)
        : [...prev, instanceId]
    );
  };

  // 切换实例工具列表展开/收起
  const toggleInstanceExpand = (instanceId: string) => {
    setExpandedInstances(prev =>
      prev.includes(instanceId)
        ? prev.filter(id => id !== instanceId)
        : [...prev, instanceId]
    );
  };

  const filteredKbs = (knowledgeBases || []).filter(kb => kb && kb.name && kb.name.toLowerCase().includes(searchKb.toLowerCase()));
  const filteredInstances = (instanceList || []).filter(
    inst => inst.pluginName.toLowerCase().includes(searchMcp.toLowerCase()) ||
            inst.instanceName.toLowerCase().includes(searchMcp.toLowerCase())
  );

  const isEdit = !!effectiveAgentId;
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === STEPS.length - 1;

  return (
    <>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit, (errors) => {
        console.log('Form validation errors:', errors);
        toast.error('请检查表单填写是否完整');
      })} className="space-y-6">
        {/* 步骤指示器 */}
        <div className="flex items-center justify-center">
          {STEPS.map((step, idx) => (
            <React.Fragment key={step.id}>
              <div className="flex flex-col items-center gap-1.5">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                  currentStep === idx
                    ? 'bg-primary text-primary-foreground ring-4 ring-primary/20'
                    : currentStep > idx
                    ? 'bg-primary/80 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}>
                  {currentStep > idx ? <Check className="w-4 h-4" /> : <step.icon className="w-4 h-4" />}
                </div>
                <span className={`text-xs whitespace-nowrap ${
                  currentStep === idx ? 'text-primary font-medium' : 'text-muted-foreground'
                }`}>
                  {step.label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div className={`w-16 h-0.5 mx-2 mt-[-1.25rem] rounded-full ${
                  currentStep > idx ? 'bg-primary/60' : 'bg-muted'
                }`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* 步骤内容 */}
        <div className="min-h-[320px]">
          {/* 步骤1: 基础信息 */}
          {currentStep === 0 && (
            <Card>
              <CardContent className="pt-6 space-y-5">
                <div className="flex items-start gap-6">
                  <div className="flex flex-col items-center gap-2">
                    <Popover>
                      <PopoverTrigger asChild>
                        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border-2 border-dashed border-border hover:border-primary hover:from-primary/30 hover:to-primary/10 transition-all cursor-pointer group">
                          {(() => {
                            const iconName = watchedAvatar;
                            const IconComp = iconName && avatarIconMap[iconName] ? avatarIconMap[iconName] : null;
                            return IconComp ? (
                              <IconComp className="w-8 h-8 text-primary" />
                            ) : (
                              <Bot className="w-8 h-8 text-muted-foreground group-hover:text-primary transition-colors" />
                            );
                          })()}
                        </div>
                      </PopoverTrigger>
                      <PopoverContent align="start" side="right" className="w-64 p-3">
                        <div className="space-y-2">
                          <p className="text-xs font-medium text-muted-foreground">选择图标</p>
                          <div className="grid grid-cols-5 gap-2">
                            {AGENT_ICONS.map(ic => {
                              const IconComp = ic.component;
                              const isActive = watchedAvatar === ic.name;
                              return (
                                <button
                                  key={ic.name}
                                  type="button"
                                  onClick={() => form.setValue('avatar', ic.name)}
                                  className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                                    isActive
                                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-110'
                                      : 'hover:bg-muted'
                                  }`}
                                >
                                  <div className={`w-8 h-8 rounded-md ${ic.color} flex items-center justify-center`}>
                                    <IconComp className="w-4 h-4 text-white" />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                    <span className="text-xs text-muted-foreground">选择图标</span>
                  </div>
                  <div className="flex-1 space-y-4">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>员工名称 <span className="text-destructive">*</span></FormLabel>
                          <FormControl>
                            <Input placeholder="如：智能客服助手" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>描述</FormLabel>
                          <FormControl>
                            <Textarea placeholder="简要描述智能体的用途和定位" {...field} className="resize-none h-20" />
                          </FormControl>
                          <FormDescription className="text-xs text-right">{field.value?.length || 0}/200</FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                {/* 岗位选择 — 始终渲染 */}
                <div className="mt-6 pt-6 border-t border-border">
                  <p className="text-sm font-medium text-foreground mb-1">岗位选择 <span className="text-destructive">*</span></p>
                  <p className="text-xs text-muted-foreground mb-3">选择 AI 岗位后，角色与提示词由岗位定义自动填充</p>

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        className="w-full justify-between h-9"
                      >
                        {selectedPosition
                          ? <span className="truncate">{selectedPosition.name} — {selectedPosition.role}</span>
                          : <span className="text-muted-foreground font-normal">搜索并选择岗位...</span>}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                      <Command>
                        <CommandInput placeholder="搜索岗位名称或角色..." />
                        <CommandList>
                          <CommandEmpty>未找到匹配的岗位</CommandEmpty>
                          <CommandGroup>
                            {templates.map(pos => (
                              <CommandItem
                                key={pos.id}
                                value={`${pos.name} ${pos.role} ${pos.description || ''}`}
                                onSelect={() => {
                                  setSelectedPosition(pos);
                                  form.setValue('roleDefinition', pos.role);
                                  if (pos.promptTemplate) {
                                    form.setValue('systemPrompt', pos.promptTemplate);
                                  }
                                }}
                              >
                                <Check className={`mr-2 h-4 w-4 shrink-0 ${selectedPosition?.id === pos.id ? 'opacity-100' : 'opacity-0'}`} />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-sm truncate">{pos.name}</span>
                                  <span className="text-xs text-muted-foreground truncate">{pos.role}</span>
                                </div>
                                <span className="ml-auto text-xs text-muted-foreground shrink-0">使用 {pos.usageCount} 次</span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>

                  {selectedPosition && (
                    <div className="mt-3 p-3 bg-primary/5 border border-primary/20 rounded-lg flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{selectedPosition.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{selectedPosition.role}</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedPosition(null);
                          form.setValue('roleDefinition', '');
                          form.setValue('systemPrompt', '');
                        }}
                        className="h-6 px-2 shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* 步骤2: 知识库 */}
          {currentStep === 1 && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm font-medium text-foreground">选择知识库</p>
                  <Badge variant="secondary" className="text-xs">{watchedKnowledgeBaseIds.length} 已绑定</Badge>
                </div>
                <div className="relative mb-4">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input placeholder="搜索知识库..." value={searchKb} onChange={(e) => setSearchKb(e.target.value)} className="pl-8 h-9 text-sm" />
                </div>
                <ScrollArea className="h-[280px] -mx-1 px-1">
                  <div className="space-y-2">
                    {filteredKbs.map(kb => {
                      const isSelected = watchedKnowledgeBaseIds.includes(kb.id);
                      return (
                        <div
                          key={kb.id}
                          className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-primary/40 bg-primary/5'
                              : 'border-border hover:border-primary/20 hover:bg-muted/50'
                          }`}
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleKnowledgeBase(kb.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="mt-1 shrink-0"
                          />
                          <div
                            className="flex-1 min-w-0"
                            onClick={() => toggleKnowledgeBase(kb.id)}
                          >
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium truncate">{kb.name}</p>
                              {kb.category && (
                                <Badge variant="outline" className="text-[10px] h-4 px-1 shrink-0">{kb.category}</Badge>
                              )}
                            </div>
                            {kb.description && (
                              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{kb.description}</p>
                            )}
                            <div className="flex items-center gap-3 mt-1.5 text-[11px] text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <FileText className="w-3 h-3" />
                                {kb.documentCount ?? 0} 文档
                              </span>
                              <span className="flex items-center gap-1">
                                <Grid3X3 className="w-3 h-3" />
                                {kb.chunkCount ?? 0} 分块
                              </span>
                              {kb.createdAt && (
                                <span>{new Date(kb.createdAt).toLocaleDateString('zh-CN')}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {filteredKbs.length === 0 && (
                      <div className="text-center py-10 text-sm text-muted-foreground">
                        {searchKb ? '未找到匹配知识库' : '暂无可用知识库'}
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          )}

          {/* 步骤3: 附件配置 */}
          {currentStep === 2 && (
            <Card>
              <CardContent className="pt-6 space-y-5">
                <FormField
                  control={form.control}
                  name="attachmentEnabled"
                  render={({ field }) => (
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-foreground">启用附件上传</p>
                        <p className="text-xs text-muted-foreground mt-1">开启后，用户可以在对话中上传文件</p>
                      </div>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </div>
                  )}
                />
                <AttachmentFileCategories control={form.control} setValue={setFormValue} />
              </CardContent>
            </Card>
          )}

          {/* 步骤4: MCP */}
          {currentStep === 3 && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm font-medium text-foreground">选择 MCP 插件</p>
                  <Badge variant="secondary" className="text-xs">
                    {mcpSelections.length > 0
                      ? `${mcpSelections.length} 个插件已绑定`
                      : '未绑定'}
                  </Badge>
                </div>
                <div className="relative mb-4">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input placeholder="搜索插件..." value={searchMcp} onChange={(e) => setSearchMcp(e.target.value)} className="pl-8 h-9 text-sm" />
                </div>
                {mcpLoading ? (
                  <div className="flex items-center justify-center h-[280px]">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : (
                  <div className="h-[280px] -mx-1 px-1 overflow-y-auto">
                    <div className="space-y-2">
                      {filteredInstances.map((inst) => {
                        const isChecked = mcpSelections.includes(inst.instanceId);
                        const isExpanded = expandedInstances.includes(inst.instanceId);
                        const displayTools = inst.toolDefinitions || [];

                        return (
                          <div
                            key={inst.instanceId}
                            className={`rounded-lg border transition-colors ${
                              isChecked
                                ? 'border-primary/40 bg-primary/5'
                                : 'border-border hover:border-primary/20 hover:bg-muted/50'
                            }`}
                          >
                            {/* 插件头部 */}
                            <div className="flex items-start gap-3 p-3">
                              {/* 勾选框 */}
                              <div
                                className={`mt-0.5 shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                                  isChecked
                                    ? 'border-primary bg-primary text-primary-foreground'
                                    : 'border-input bg-background hover:border-primary/50'
                                }`}
                                onClick={() => toggleMcpInstance(inst.instanceId)}
                              >
                                {isChecked && (
                                  <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
                                    <path d="M2 6L5 9L10 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                )}
                              </div>

                              {/* 插件信息 */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-base shrink-0">{inst.pluginIcon}</span>
                                  <p className="text-sm font-medium truncate">{inst.instanceName}</p>
                                  <Badge variant="outline" className="text-[10px] h-4 px-1 shrink-0 text-muted-foreground">
                                    {inst.pluginName}
                                  </Badge>
                                </div>
                                {inst.pluginDescription && (
                                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{inst.pluginDescription}</p>
                                )}
                              </div>
                            </div>

                            {/* 工具列表（可展开/收起） */}
                            {displayTools.length > 0 && (
                              <div className="border-t border-border/50">
                                <div
                                  className="w-full px-3 py-2 flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors cursor-pointer"
                                  onClick={() => toggleInstanceExpand(inst.instanceId)}
                                >
                                  <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                                  <Wrench className="w-3.5 h-3.5" />
                                  <span>工具 ({displayTools.length})</span>
                                </div>
                                {isExpanded && (
                                  <div className="px-3 pb-3 space-y-2">
                                    {displayTools.map((tool, idx) => (
                                      <div
                                        key={tool.name || idx}
                                        className="border border-border/50 rounded-lg p-2.5 flex items-start gap-2.5 bg-muted/20"
                                      >
                                        <div className="w-6 h-6 rounded bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                                          <Wrench className="w-3 h-3 text-primary" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="text-xs font-medium">{tool.name}</span>
                                          </div>
                                          <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                                            {tool.description || '暂无描述'}
                                          </p>
                                          {/* 输入参数预览 */}
                                          {tool.input_schema?.properties && Object.keys(tool.input_schema.properties).length > 0 && (
                                            <div className="mt-1.5 flex flex-wrap gap-1">
                                              {Object.entries(tool.input_schema.properties).slice(0, 3).map(([paramName, paramDef]) => (
                                                <div
                                                  key={paramName}
                                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-background text-[10px]"
                                                >
                                                  <code className="text-primary font-medium">{paramName}</code>
                                                  <span className="text-muted-foreground">{(paramDef as any)?.type || 'any'}</span>
                                                </div>
                                              ))}
                                              {Object.keys(tool.input_schema.properties).length > 3 && (
                                                <span className="text-[10px] text-muted-foreground">
                                                  +{Object.keys(tool.input_schema.properties).length - 3}
                                                </span>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {filteredInstances.length === 0 && (
                        <div className="text-center py-10 text-sm text-muted-foreground">
                          {searchMcp ? '未找到匹配插件' : '暂未安装 MCP 插件，请先到插件市场安装'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <Separator />

        {/* 底部导航 */}
        <div className="flex items-center justify-end gap-2">
          {!isFirstStep && (
            <Button type="button" variant="outline" onClick={handlePrev} className="gap-1.5">
              <ChevronLeft className="w-3.5 h-3.5" />
              上一步
            </Button>
          )}
          {!isLastStep ? (
            <Button type="button" onClick={handleNext} className="gap-1.5">
              下一步
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          ) : (
            <Button type="submit" size="sm">
              <Check className="w-3.5 h-3.5 mr-1" />
              {isEdit ? '保存' : '创建'}
            </Button>
          )}
        </div>
      </form>
    </Form>
    </>
  );
}
