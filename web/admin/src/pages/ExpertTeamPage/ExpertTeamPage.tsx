import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  PlusIcon, UsersIcon, PlayIcon,
  HistoryIcon, MoreHorizontalIcon, RefreshCwIcon,
  LayoutTemplateIcon, BotIcon, BriefcaseIcon,
  UserIcon, CodeIcon, BrainIcon, MessageSquareIcon,
  SparklesIcon, ShieldIcon, SearchIcon, ChevronRightIcon,
  ClockIcon, Building2Icon, BookOpenIcon, HeadphonesIcon,
  BarChart3Icon, ServerIcon, TrendingUpIcon, FileTextIcon,
  ReceiptIcon, KanbanIcon, MicIcon, LightbulbIcon,
  GlobeIcon, ImageIcon, PenToolIcon, DatabaseIcon,
  NetworkIcon, SettingsIcon, DollarSignIcon, ScaleIcon,
  ShoppingCartIcon, TruckIcon, PackageIcon, GraduationCapIcon,
  BellIcon, FlagIcon, PowerIcon, RouteIcon,
} from 'lucide-react';
import { Loader2Icon, DownloadIcon, ChevronUpIcon, ChevronDownIcon, XIcon } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import {
  listTeams, createTeam, updateTeam, deleteTeam,
  executeTeam, getTeamLogs, getResolutionStatus,
  createTeamFromTemplate,
  type AiTeam, type ExpertTeamExecLog, type ResolutionStatus,
} from '@/api/expert-team';
import {
  listPositions, deletePosition, createPosition, updatePosition,
  type AiPosition, type CreatePositionDTO,
} from '@/api/position';
import {
  listEmployees, deleteEmployee, updateEmployee, updateEmployeePosition,
  type AiAgentVO,
} from '@/api/employee';
import { bindResource } from '@/api/agent';
import { listSpaces } from '@/api/knowledge';
import type { KnowledgeSpace } from '@/api/knowledge';
import { listInstalledPlugins } from '@/api/mcp';
import AgentCreatePage from '@/pages/AgentPage/AgentCreatePage';
import AgentChatSection from '@/pages/AgentPage/AgentChatSection';
import type { IAgent } from '@/types/models';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const modeLabels: Record<string, string> = {
  serial: '串行',
  parallel: '并行',
  hybrid: '混合',
};

const statusBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  running: { label: '执行中', variant: 'outline' },
  success: { label: '成功', variant: 'default' },
  failed: { label: '失败', variant: 'destructive' },
};

const methodLabels: Record<string, string> = {
  direct: '直绑',
  position: '岗位匹配',
  fallback: '角色描述',
};

const categoryColor: Record<string, string> = {
  enterprise: 'from-blue-500/20 to-blue-600/10 border-blue-200/30',
  knowledge: 'from-cyan-500/20 to-cyan-600/10 border-cyan-200/30',
  support: 'from-emerald-500/20 to-emerald-600/10 border-emerald-200/30',
  analyst: 'from-violet-500/20 to-violet-600/10 border-violet-200/30',
  it: 'from-slate-500/20 to-slate-600/10 border-slate-200/30',
  hr: 'from-pink-500/20 to-pink-600/10 border-pink-200/30',
  sales: 'from-green-500/20 to-green-600/10 border-green-200/30',
  marketing: 'from-orange-500/20 to-orange-600/10 border-orange-200/30',
  document: 'from-amber-500/20 to-amber-600/10 border-amber-200/30',
  code: 'from-green-500/20 to-green-600/10 border-green-200/30',
  finance: 'from-yellow-500/20 to-yellow-600/10 border-yellow-200/30',
  project: 'from-indigo-500/20 to-indigo-600/10 border-indigo-200/30',
  audit: 'from-red-500/20 to-red-600/10 border-red-200/30',
  legal: 'from-purple-500/20 to-purple-600/10 border-purple-200/30',
  admin: 'from-gray-500/20 to-gray-600/10 border-gray-200/30',
  procurement: 'from-teal-500/20 to-teal-600/10 border-teal-200/30',
  logistics: 'from-sky-500/20 to-sky-600/10 border-sky-200/30',
  product: 'from-fuchsia-500/20 to-fuchsia-600/10 border-fuchsia-200/30',
  learning: 'from-rose-500/20 to-rose-600/10 border-rose-200/30',
  security: 'from-red-500/20 to-red-600/10 border-red-200/30',
  analysis: 'from-blue-500/20 to-blue-600/10 border-blue-200/30',
  creative: 'from-purple-500/20 to-purple-600/10 border-purple-200/30',
  coding: 'from-green-500/20 to-green-600/10 border-green-200/30',
  qa: 'from-orange-500/20 to-orange-600/10 border-orange-200/30',
};
const categoryIcon: Record<string, typeof BotIcon> = {
  enterprise: Building2Icon,
  knowledge: BookOpenIcon,
  support: HeadphonesIcon,
  analyst: BarChart3Icon,
  it: ServerIcon,
  hr: UsersIcon,
  sales: TrendingUpIcon,
  marketing: TrendingUpIcon,
  document: FileTextIcon,
  code: CodeIcon,
  finance: ReceiptIcon,
  project: KanbanIcon,
  audit: ShieldIcon,
  legal: ScaleIcon,
  admin: SettingsIcon,
  procurement: ShoppingCartIcon,
  logistics: TruckIcon,
  product: PackageIcon,
  learning: GraduationCapIcon,
  security: ShieldIcon,
  analysis: BrainIcon,
  creative: SparklesIcon,
  coding: CodeIcon,
  qa: MessageSquareIcon,
};

// Map position icon strings (from seed data) to Lucide components
const positionIconMap: Record<string, typeof BotIcon> = {
  Building2: Building2Icon,
  BookOpen: BookOpenIcon,
  HeadphonesIcon: HeadphonesIcon,
  Headphones: HeadphonesIcon,
  BarChart3: BarChart3Icon,
  Server: ServerIcon,
  Users: UsersIcon,
  TrendingUp: TrendingUpIcon,
  FileText: FileTextIcon,
  Code: CodeIcon,
  Receipt: ReceiptIcon,
  Kanban: KanbanIcon,
  Shield: ShieldIcon,
  Mic: MicIcon,
  Bot: BotIcon,
  Briefcase: BriefcaseIcon,
  User: UserIcon,
  Lightbulb: LightbulbIcon,
  Globe: GlobeIcon,
  Image: ImageIcon,
  Pen: PenToolIcon,
  Database: DatabaseIcon,
  Network: NetworkIcon,
  Settings: SettingsIcon,
  DollarSign: DollarSignIcon,
  Scale: ScaleIcon,
  ShoppingCart: ShoppingCartIcon,
  Truck: TruckIcon,
  Package: PackageIcon,
  GraduationCap: GraduationCapIcon,
  Bell: BellIcon,
  Flag: FlagIcon,
};

function renderPositionIcon(iconName?: string, className = 'w-5 h-5') {
  if (!iconName) return <BotIcon className={className} />;
  const Icon = positionIconMap[iconName];
  return Icon ? <Icon className={className} /> : <BotIcon className={className} />;
}

import DispatchRulePage from '@/pages/DispatchRulePage/DispatchRulePage';

const tabRoutes = ['positions', 'employees', 'team-templates', 'my-teams', 'dispatch-rules'];

export default function ExpertPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = tabRoutes.includes(location.pathname.split('/').pop() || '')
    ? location.pathname.split('/').pop()!
    : 'positions';

  const onTabChange = (tab: string) => {
    navigate(`/expert/${tab}`, { replace: true });
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.section variants={itemVariants}>
        <PageHeader
          title="专家"
          description="管理 AI 岗位、数字员工、专家团队与执行"
          icon={<UsersIcon className="w-6 h-6" />}
        />
      </motion.section>

      <Tabs value={activeTab} onValueChange={onTabChange}>
        <TabsList>
          <TabsTrigger value="positions"><BriefcaseIcon className="w-4 h-4 mr-2" />AI岗位</TabsTrigger>
          <TabsTrigger value="employees"><BotIcon className="w-4 h-4 mr-2" />数字员工</TabsTrigger>
          <TabsTrigger value="team-templates"><LayoutTemplateIcon className="w-4 h-4 mr-2" />专家团队</TabsTrigger>
          <TabsTrigger value="my-teams"><UsersIcon className="w-4 h-4 mr-2" />我的团队</TabsTrigger>
          <TabsTrigger value="dispatch-rules"><SettingsIcon className="w-4 h-4 mr-2" />路由规则</TabsTrigger>
        </TabsList>

        <TabsContent value="positions"><PositionManageSection /></TabsContent>
        <TabsContent value="employees"><EmployeeSection /></TabsContent>
        <TabsContent value="team-templates"><TeamTemplateSection /></TabsContent>
        <TabsContent value="my-teams"><MyTeamSection /></TabsContent>
        <TabsContent value="dispatch-rules" className="pt-6"><DispatchRulePage /></TabsContent>
      </Tabs>
    </motion.div>
  );
}

// ========== Card Grid Wrapper ==========

function CardGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {children}
    </div>
  );
}

function getCategoryIcon(category?: string) {
  if (!category) return BotIcon;
  return categoryIcon[category] || BotIcon;
}

function formatDate(dateStr?: string) {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ========== 导入导出工具函数 ==========

function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ImportDialog({ open, onOpenChange, data, label, onImport, loading, existing = [], matchKey = 'name' }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  data: any[];
  label: string;
  onImport: (strategy: 'skip' | 'overwrite') => void;
  loading: boolean;
  existing?: any[];
  matchKey?: string;
}) {
  const [strategy, setStrategy] = useState<'skip' | 'overwrite'>('skip');
  const existingSet = new Set(existing.map(e => String(e[matchKey])));
  const duplicates = data.filter(d => existingSet.has(String(d[matchKey])));
  const hasDuplicates = duplicates.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>导入{label}</DialogTitle>
          <DialogDescription>
            共 {data.length} 条记录{hasDuplicates ? `，其中 ${duplicates.length} 条与现有记录重复` : ''}
          </DialogDescription>
        </DialogHeader>

        {hasDuplicates && (
          <div className="flex items-center gap-2 p-3 rounded-lg border bg-muted/30">
            <span className="text-sm text-muted-foreground">重复处理:</span>
            <div className="flex rounded-md border overflow-hidden">
              <button
                type="button"
                onClick={() => setStrategy('skip')}
                className={`px-3 py-1 text-xs font-medium transition-colors ${
                  strategy === 'skip'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-accent'
                }`}
              >
                跳过
              </button>
              <button
                type="button"
                onClick={() => setStrategy('overwrite')}
                className={`px-3 py-1 text-xs font-medium transition-colors ${
                  strategy === 'overwrite'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-accent'
                }`}
              >
                覆盖
              </button>
            </div>
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-0.5 py-2">
          {data.slice(0, 20).map((item, i) => {
            const isDuplicate = existingSet.has(String(item[matchKey]));
            return (
              <div
                key={i}
                className={`text-sm px-3 py-1 rounded flex items-center justify-between ${
                  isDuplicate ? 'border-l-2 border-amber-400 bg-amber-50/50' : 'hover:bg-muted/30'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-medium">{item.name || item.role || `#${i + 1}`}</span>
                  {item.role && <span className="text-muted-foreground ml-2 text-xs">({item.role})</span>}
                </div>
                {isDuplicate && (
                  <Badge variant="outline" className="text-[10px] h-4 shrink-0 ml-2 text-amber-600 border-amber-300">
                    重复
                  </Badge>
                )}
              </div>
            );
          })}
          {data.length > 20 && (
            <div className="text-xs text-muted-foreground px-3 py-1">...还有 {data.length - 20} 条</div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>取消</Button>
          <Button onClick={() => onImport(strategy)} disabled={loading}>
            {loading && <Loader2Icon className="w-4 h-4 animate-spin mr-2" />}
            确认导入{hasDuplicates && strategy === 'skip' ? `（跳过 ${duplicates.length} 条）` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ========== Tab: 岗位管理 ==========

const CATEGORIES = [
  { value: '', label: '全部' },
  { value: 'enterprise', label: '企业通用' },
  { value: 'knowledge', label: '知识管理' },
  { value: 'support', label: '客户支持' },
  { value: 'analyst', label: '商业分析' },
  { value: 'it', label: '技术运维' },
  { value: 'hr', label: '人力资源' },
  { value: 'sales', label: '销售' },
  { value: 'marketing', label: '市场营销' },
  { value: 'document', label: '文档写作' },
  { value: 'code', label: '编程开发' },
  { value: 'finance', label: '财务合规' },
  { value: 'project', label: '项目管理' },
  { value: 'audit', label: '合规审计' },
  { value: 'legal', label: '法务' },
  { value: 'admin', label: '行政办公' },
  { value: 'procurement', label: '采购' },
  { value: 'logistics', label: '供应链' },
  { value: 'product', label: '产品管理' },
  { value: 'learning', label: '培训学习' },
  { value: 'security', label: '数据安全' },
];

function PositionManageSection() {
  const [positions, setPositions] = useState<AiPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState<AiPosition | null>(null);
  const [showCreateEmployee, setShowCreateEmployee] = useState(false);
  const [createEmployeePosition, setCreateEmployeePosition] = useState<AiPosition | null>(null);
  const [form, setForm] = useState<CreatePositionDTO>({
    name: '', role: '', description: '', category: '', icon: '', tags: '', promptTemplate: '',
  });

  const [importData, setImportData] = useState<any[]>([]);
  const [importExisting, setImportExisting] = useState<AiPosition[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [importing, setImporting] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const fetchPositions = async () => {
    setLoading(true);
    try {
      const data = await listPositions(category || undefined, search || undefined);
      setPositions(data);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPositions(); }, [search, category]);

  const openCreate = () => {
    setForm({ name: '', role: '', description: '', category: '', icon: '', tags: '', promptTemplate: '' });
    setShowCreate(true);
  };

  const openEdit = (p: AiPosition) => {
    setForm({
      name: p.name,
      role: p.role,
      description: p.description || '',
      category: p.category || '',
      icon: p.icon || '',
      tags: p.tags || '',
      promptTemplate: p.promptTemplate || '',
    });
    setShowEdit(p);
  };

  const handleCreate = async () => {
    try {
      await createPosition(form);
      toast.success('创建成功');
      setShowCreate(false);
      fetchPositions();
    } catch (e: any) { toast.error(e.message || '创建失败'); }
  };

  const handleUpdate = async () => {
    if (!showEdit?.id) return;
    try {
      await updatePosition(showEdit.id, form);
      toast.success('更新成功');
      setShowEdit(null);
      fetchPositions();
    } catch (e: any) { toast.error(e.message || '更新失败'); }
  };

  const handleExport = async () => {
    try {
      const all = await listPositions();
      downloadJson(all, `ai-positions-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success(`已导出 ${all.length} 条岗位`);
    } catch (e: any) { toast.error(e.message || '导出失败'); }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string);
        const arr = Array.isArray(data) ? data : [data];
        setImportData(arr);
        const existing = await listPositions();
        setImportExisting(existing);
        setShowImport(true);
      } catch { toast.error('文件格式错误，请上传有效的 JSON 文件'); }
    };
    reader.readAsText(file);
    if (importRef.current) importRef.current.value = '';
  };

  const handleImportConfirm = async (strategy: 'skip' | 'overwrite') => {
    setImporting(true);
    let success = 0, fail = 0;
    const existingMap = new Map(importExisting.map(e => [e.name, e]));
    for (const item of importData) {
      try {
        const name = item.name || item.role || '';
        const existingItem = existingMap.get(name);
        const payload: CreatePositionDTO = {
          name,
          role: item.role || item.name || '',
          description: item.description || '',
          category: item.category || '',
          icon: item.icon || '',
          tags: item.tags || '',
          promptTemplate: item.promptTemplate || '',
        };
        if (existingItem && strategy === 'overwrite') {
          await updatePosition(existingItem.id, payload);
          success++;
        } else if (existingItem && strategy === 'skip') {
          continue;
        } else {
          await createPosition(payload);
          success++;
        }
      } catch { fail++; }
    }
    setImporting(false);
    setShowImport(false);
    toast.success(`导入完成：成功 ${success} 条${fail ? `，失败 ${fail} 条` : ''}`);
    fetchPositions();
  };

  return (
    <section className="w-full space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索岗位..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <Button variant="outline" size="sm" className="h-9 gap-1" onClick={handleExport}>
          <FileTextIcon className="w-4 h-4" />
          导出
        </Button>
        <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => importRef.current?.click()}>
          <DownloadIcon className="w-4 h-4" />
          导入
        </Button>
        <input ref={importRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
        <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchPositions}>
          <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
        <Button size="sm" className="h-9" onClick={openCreate}>
          <PlusIcon className="w-4 h-4 mr-1.5" />新建岗位
        </Button>
      </div>

      {/* Quick Category Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1">
        {CATEGORIES.map(c => (
          <button
            key={c.value}
            onClick={() => setCategory(c.value)}
            className={`px-3 py-1.5 text-xs rounded-full border whitespace-nowrap transition-colors shrink-0 ${
              category === c.value
                ? 'bg-primary text-primary-foreground border-primary font-medium'
                : 'bg-background text-muted-foreground border-border/60 hover:border-primary/30 hover:text-foreground'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Card Grid */}
      {loading ? (
        <div className="flex justify-center py-12"><Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : positions.length === 0 ? (
        <div className="text-center py-12">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <BriefcaseIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无岗位</h3>
          <p className="text-sm text-muted-foreground">岗位定义 AI 员工的工作职责和能力模型</p>
        </div>
      ) : (
        <CardGrid>
          {positions.map(p => {
            const tags = p.tags ? p.tags.split(',').filter(Boolean) : [];
            return (
              <Card key={p.id} className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                <CardContent className="p-5">
                  {/* Header */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      {renderPositionIcon(p.icon, 'w-4 h-4 text-primary')}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-medium truncate">{p.name}</h3>
                        {p.isSystem && (
                          <Badge variant="secondary" className="text-[10px] h-4 px-1.5 shrink-0">系统</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{p.role}</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity -mr-1.5 -mt-1 w-7 h-7 shrink-0">
                          <MoreHorizontalIcon className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(p)}>编辑</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setCreateEmployeePosition(p); setShowCreateEmployee(true); }}>
                          <BotIcon className="w-4 h-4 mr-2" />创建数字员工
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => deletePosition(p.id).then(() => { toast.success('已删除'); fetchPositions(); }).catch(e => toast.error(e.message))}>删除</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Description */}
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">{p.description || '暂无描述'}</p>

                  {/* Tags & Stats */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mb-4 pb-4 border-b border-border/50 flex-wrap">
                    {p.category && (
                      <Badge variant="outline" className="text-[10px] h-4 px-1.5">{p.category?.split(',').filter(Boolean).map(v => CATEGORIES.find(c => c.value === v)?.label || v).join('、') || '-'}</Badge>
                    )}
                    <span>使用 {p.usageCount ?? 0} 次</span>
                    {tags.length > 0 && (
                      <span className="truncate max-w-[160px]" title={tags.join(', ')}>{tags.slice(0, 3).join(' · ')}{tags.length > 3 ? ` +${tags.length - 3}` : ''}</span>
                    )}
                  </div>

                  {/* Tags chips */}
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {tags.slice(0, 4).map((tag, i) => (
                        <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-secondary/40 text-secondary-foreground/70">{tag}</span>
                      ))}
                      {tags.length > 4 && <span className="text-[10px] text-muted-foreground">+{tags.length - 4}</span>}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </CardGrid>
      )}

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>新建岗位</DialogTitle><DialogDescription>定义 AI 岗位的工作职责和能力模型</DialogDescription></DialogHeader>
          <PositionForm form={form} onChange={setForm} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>取消</Button>
            <Button onClick={handleCreate}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!showEdit} onOpenChange={v => { if (!v) setShowEdit(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>编辑岗位</DialogTitle><DialogDescription>修改岗位定义</DialogDescription></DialogHeader>
          <PositionForm form={form} onChange={setForm} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(null)}>取消</Button>
            <Button onClick={handleUpdate}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportDialog open={showImport} onOpenChange={setShowImport} data={importData} label="岗位" onImport={handleImportConfirm} loading={importing} existing={importExisting} matchKey="name" />

      {/* 创建数字员工 Dialog */}
      <Dialog open={showCreateEmployee} onOpenChange={v => { if (!v) { setShowCreateEmployee(false); setCreateEmployeePosition(null); } }}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden">
          <div className="overflow-y-auto max-h-[90vh] px-6 py-6">
            <AgentCreatePage
              mode="employee"
              initialPosition={createEmployeePosition}
              onSuccess={() => {
                setShowCreateEmployee(false);
                setCreateEmployeePosition(null);
              }}
              onCancel={() => {
                setShowCreateEmployee(false);
                setCreateEmployeePosition(null);
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

// ========== Tab: 员工管理 ==========

function EmployeeSection() {
  const [employees, setEmployees] = useState<AiAgentVO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [positions, setPositions] = useState<AiPosition[]>([]);
  const [showPositionDlg, setShowPositionDlg] = useState<AiAgentVO | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);
  const [chatAgent, setChatAgent] = useState<IAgent | null>(null);
  const [editEmployeeId, setEditEmployeeId] = useState<string | null>(null);
  const pageSize = 20;

  const fetchEmployees = async () => {
    setLoading(true);
    try {
      const res = await listEmployees(page, pageSize);
      setEmployees(res.records);
      setTotal(res.total);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchEmployees(); }, [page]);

  const openPositionDlg = (emp: AiAgentVO) => {
    setShowPositionDlg(emp);
    setSelectedPosition('');
    // 懒加载岗位列表
    listPositions().then(setPositions).catch(() => {});
  };

  const handleAssignPosition = async () => {
    if (!showPositionDlg?.id) return;
    try {
      const posId = selectedPosition ? Number(selectedPosition) : null;
      await updateEmployeePosition(showPositionDlg.id, posId);
      toast.success('岗位已更新');
      setShowPositionDlg(null);
      fetchEmployees();
    } catch (e: any) {
      toast.error(e.message || '更新失败');
    }
  };

  return (
    <section className="w-full space-y-6">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">共 {total} 个数字员工</div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchEmployees}>
            <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
          <Button size="sm" className="h-9" onClick={() => setShowCreate(true)}>
            <PlusIcon className="w-4 h-4 mr-1.5" />创建数字员工
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : employees.length === 0 ? (
        <div className="text-center py-12">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <BotIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无员工</h3>
          <p className="text-sm text-muted-foreground">创建数字员工并分配岗位</p>
        </div>
      ) : (
        <>
          <CardGrid>
            {employees.map(emp => (
              <Card key={emp.id} className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                <CardContent className="p-5">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-base">
                      {emp.avatar || <BotIcon className="w-4 h-4 text-primary" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-medium truncate">{emp.name}</h3>
                        <Badge variant={emp.status === 'active' ? 'default' : 'secondary'} className="text-[10px] h-4 px-1.5 shrink-0">
                          {emp.status === 'active' ? '活跃' : '停用'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{emp.role}</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity -mr-1.5 -mt-1 w-7 h-7 shrink-0">
                          <MoreHorizontalIcon className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditEmployeeId(String(emp.id))}>
                          <SettingsIcon className="w-4 h-4 mr-2" />编辑
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => {
                          setChatAgent({
                            id: String(emp.id),
                            name: emp.name,
                            description: emp.description,
                            roleDefinition: emp.role,
                            systemPrompt: emp.promptTemplate || '',
                            knowledgeBaseIds: emp.knowledgeSpaceIds || [],
                            mcpToolIds: [],
                            status: emp.status === 'active' ? 'published' : 'draft',
                            createdAt: emp.createTime || '',
                            updatedAt: emp.updateTime || '',
                            createdBy: emp.creatorId || '',
                            usageCount: 0,
                          });
                        }}>
                          <MessageSquareIcon className="w-4 h-4 mr-2" />对话测试
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => openPositionDlg(emp)}>
                          <BriefcaseIcon className="w-4 h-4 mr-2" />分配岗位
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => {
                          const newStatus = emp.status === 'active' ? 'inactive' : 'active';
                          updateEmployee(emp.id, { status: newStatus }).then(() => {
                            toast.success(newStatus === 'active' ? '已启用' : '已停用');
                            fetchEmployees();
                          }).catch(e => toast.error(e.message));
                        }}>
                          <PowerIcon className={`w-4 h-4 mr-2 ${emp.status === 'active' ? 'text-muted-foreground' : 'text-destructive'}`} />
                          {emp.status === 'active' ? '停用' : '启用'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => deleteEmployee(emp.id).then(() => { toast.success('已删除'); fetchEmployees(); }).catch(e => toast.error(e.message))}>删除</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">{emp.description || '暂无描述'}</p>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground pb-1">
                    <span>员工编号: {emp.employeeNo || emp.id}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </CardGrid>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>共 {total} 条</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</Button>
              <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>下一页</Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={!!showPositionDlg} onOpenChange={v => { if (!v) setShowPositionDlg(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>分配岗位 — {showPositionDlg?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Label>选择岗位</Label>
            <Select value={selectedPosition} onValueChange={setSelectedPosition}>
              <SelectTrigger><SelectValue placeholder="不分配（无岗位）" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">无岗位</SelectItem>
                {positions.map(p => (
                  <SelectItem key={p.id} value={String(p.id)}>{p.name} ({p.role})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPositionDlg(null)}>取消</Button>
            <Button onClick={handleAssignPosition}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Employee Dialog — 复用 AgentCreatePage 向导 */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden">
          <div className="overflow-y-auto max-h-[90vh] px-6 py-6">
            <AgentCreatePage
              mode="employee"
              onSuccess={() => {
                setShowCreate(false);
                fetchEmployees();
              }}
              onCancel={() => setShowCreate(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* 编辑数字员工 Dialog */}
      <Dialog open={!!editEmployeeId} onOpenChange={v => { if (!v) setEditEmployeeId(null); }}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden">
          <div className="overflow-y-auto max-h-[90vh] px-6 py-6">
            <AgentCreatePage
              mode="employee"
              agentId={editEmployeeId || undefined}
              onSuccess={() => {
                setEditEmployeeId(null);
                fetchEmployees();
              }}
              onCancel={() => setEditEmployeeId(null)}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* 对话测试 Dialog */}
      <Dialog open={!!chatAgent} onOpenChange={() => setChatAgent(null)}>
        {chatAgent && (
          <DialogContent
            className="max-w-3xl max-h-[85vh] p-0 overflow-hidden"
            showCloseButton={false}
          >
            <div className="flex flex-col h-[85vh]">
              <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-violet-500/10 to-purple-500/10 flex items-center justify-between shrink-0">
                <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
                    <MessageSquareIcon className="w-4 h-4 text-white" />
                  </div>
                  {`与 ${chatAgent.name} 对话`}
                </DialogTitle>
                <button
                  onClick={() => setChatAgent(null)}
                  className="rounded-sm opacity-70 hover:opacity-100 transition-opacity p-1"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <AgentChatSection agent={chatAgent} />
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

// ========== 团队角色配置展示 ==========

function TeamConfigRoles({ teamConfig }: { teamConfig?: string }) {
  if (!teamConfig) return null;
  try {
    const roles = JSON.parse(teamConfig);
    if (!Array.isArray(roles) || roles.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1 mb-4">
        {roles.map((r: any, i: number) => (
          <span key={i} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-secondary/40 text-secondary-foreground/70">
            <UserIcon className="w-3 h-3" />
            {r.role || r.name || `角色${i + 1}`}
          </span>
        ))}
      </div>
    );
  } catch { return null; }
}

// ========== Tab: 团队模板 ==========

const TEMPLATE_CATEGORIES = [
  { value: '', label: '全部' },
  { value: 'content', label: '内容创作' },
  { value: 'bid', label: '标书制作' },
  { value: 'analysis', label: '数据分析' },
  { value: 'development', label: '代码开发' },
  { value: 'support', label: '客户支持' },
  { value: 'marketing', label: '市场营销' },
  { value: 'project', label: '项目管理' },
  { value: 'writing', label: '文档撰写' },
  { value: 'knowledge', label: '知识管理' },
  { value: 'review', label: '质检审核' },
  { value: 'hr', label: '人力资源' },
  { value: 'finance', label: '财务审计' },
  { value: 'research', label: '调研分析' },
];

/** 从 teamConfig JSON 中移除 prompt 字段 */
function stripPromptFromConfig(teamConfig?: string): string | undefined {
  if (!teamConfig) return teamConfig;
  try {
    const parsed = JSON.parse(teamConfig);
    if (!Array.isArray(parsed)) return teamConfig;
    return JSON.stringify(parsed.map(({ prompt, ...rest }: any) => rest));
  } catch { return teamConfig; }
}

function TeamTemplateSection() {
  const [templates, setTemplates] = useState<AiTeam[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState<AiTeam | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [form, setForm] = useState<Partial<AiTeam>>({});

  const [importData, setImportData] = useState<any[]>([]);
  const [importExisting, setImportExisting] = useState<AiTeam[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [importing, setImporting] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const [positions, setPositions] = useState<AiPosition[]>([]);
  const [employees, setEmployees] = useState<AiAgentVO[]>([]);
  const pageSize = 20;

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await listTeams({ type: 'template', category: category || undefined, page, size: pageSize });
      setTemplates(res.records);
      setTotal(res.total);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [page, category]);

  const loadPositionsAndEmployees = () => {
    listPositions().then(setPositions).catch(() => {});
    listEmployees(1, 9999).then(res => setEmployees(res.records)).catch(() => {});
  };

  const openCreate = () => {
    loadPositionsAndEmployees();
    setForm({ name: '', description: '', category: '', executionMode: 'serial', teamConfig: '', type: 'template' });
    setShowCreate(true);
  };

  const openEdit = (t: AiTeam) => {
    loadPositionsAndEmployees();
    setForm({ name: t.name, description: t.description, category: t.category, executionMode: t.executionMode, teamConfig: t.teamConfig, dispatchEnabled: t.dispatchEnabled, dispatchCategory: t.dispatchCategory });
    setShowEdit(t);
  };

  const handleCreate = async () => {
    try {
      await createTeam({ ...form, type: 'template', teamConfig: stripPromptFromConfig(form.teamConfig) || '' });
      toast.success('创建成功');
      setShowCreate(false);
      fetchData();
    } catch (e: any) { toast.error(e.message || '创建失败'); }
  };

  const handleUpdate = async () => {
    if (!showEdit?.id) return;
    try {
      await updateTeam(showEdit.id, { ...form, teamConfig: stripPromptFromConfig(form.teamConfig) || '' });
      toast.success('更新成功');
      setShowEdit(null);
      fetchData();
    } catch (e: any) { toast.error(e.message || '更新失败'); }
  };

  const handleExport = async () => {
    try {
      const res = await listTeams({ type: 'template', page: 1, size: 9999 });
      downloadJson(res.records, `team-templates-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success(`已导出 ${res.total} 条模板`);
    } catch (e: any) { toast.error(e.message || '导出失败'); }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string);
        const arr = Array.isArray(data) ? data : [data];
        setImportData(arr);
        const res = await listTeams({ type: 'template', page: 1, size: 9999 });
        setImportExisting(res.records);
        setShowImport(true);
      } catch { toast.error('文件格式错误，请上传有效的 JSON 文件'); }
    };
    reader.readAsText(file);
    if (importRef.current) importRef.current.value = '';
  };

  const handleImportConfirm = async (strategy: 'skip' | 'overwrite') => {
    setImporting(true);
    let success = 0, fail = 0;
    const existingMap = new Map(importExisting.map(e => [e.name, e]));
    for (const item of importData) {
      try {
        const name = item.name || '未命名模板';
        const existingItem = existingMap.get(name);
        const payload = {
          name,
          description: item.description || '',
          category: item.category || '',
          icon: item.icon || '',
          teamConfig: item.teamConfig || '',
          executionMode: item.executionMode || 'serial',
          type: 'template' as const,
        };
        if (existingItem && strategy === 'overwrite') {
          await updateTeam(existingItem.id!, payload);
          success++;
        } else if (existingItem && strategy === 'skip') {
          continue;
        } else {
          await createTeam(payload);
          success++;
        }
      } catch { fail++; }
    }
    setImporting(false);
    setShowImport(false);
    toast.success(`导入完成：成功 ${success} 条${fail ? `，失败 ${fail} 条` : ''}`);
    fetchData();
  };

  return (
    <section className="w-full space-y-6">
      {/* Filter Bar + Quick Category Filter 合并为一行 */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1 flex-1">
          {TEMPLATE_CATEGORIES.map(c => (
            <button
              key={c.value}
              onClick={() => { setCategory(c.value); setPage(1); }}
              className={`px-3 py-1.5 text-xs rounded-full border whitespace-nowrap transition-colors shrink-0 ${
                category === c.value
                  ? 'bg-primary text-primary-foreground border-primary font-medium'
                  : 'bg-background text-muted-foreground border-border/60 hover:border-primary/30 hover:text-foreground'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={handleExport}>
            <FileTextIcon className="w-4 h-4" />
            导出
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => importRef.current?.click()}>
            <DownloadIcon className="w-4 h-4" />
            导入
          </Button>
          <input ref={importRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchData}>
            <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
          <Button size="sm" className="h-9" onClick={openCreate}>
            <PlusIcon className="w-4 h-4 mr-1.5" />新建模板
          </Button>
          <Button variant="secondary" size="sm" className="h-9" onClick={() => setShowWizard(true)}>
            <UsersIcon className="w-4 h-4 mr-1.5" />从模板创建
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : templates.length === 0 ? (
        <div className="text-center py-12">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <LayoutTemplateIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无模板</h3>
          <p className="text-sm text-muted-foreground">创建专家团队来编排多角色协作流程</p>
        </div>
      ) : (
        <>
          <CardGrid>
            {templates.map(t => {
              const CatIcon = getCategoryIcon(t.category);
              return (
                <Card key={t.id} className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                  <CardContent className="p-5">
                    {/* Header */}
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <CatIcon className="w-4 h-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-medium truncate">{t.name}</h3>
                          <Badge variant="secondary" className="text-[10px] h-4 px-1.5 shrink-0">
                            {modeLabels[t.executionMode] || t.executionMode}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {t.category?.split(',').filter(Boolean).map(v => TEMPLATE_CATEGORIES.find(c => c.value === v)?.label || v).join('、')}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity -mr-1.5 -mt-1 w-7 h-7 shrink-0">
                            <MoreHorizontalIcon className="w-3.5 h-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(t)}>编辑</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => deleteTeam(t.id!).then(() => { toast.success('已删除'); fetchData(); }).catch(e => toast.error(e.message))}>删除</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* Description */}
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">{t.description || '暂无描述'}</p>

                    {/* Roles */}
                    <TeamConfigRoles teamConfig={t.teamConfig} />

                    {/* Meta */}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground pt-0">
                      <span>使用 {t.useCount ?? 0} 次</span>
                      {t.updatedAt && (
                        <span className="ml-auto flex items-center gap-1">
                          <ClockIcon className="w-3 h-3" />
                          {formatDate(t.updatedAt)}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </CardGrid>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>共 {total} 条</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</Button>
              <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>下一页</Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>新建模板</DialogTitle><DialogDescription>选择岗位组成团队协作模板</DialogDescription></DialogHeader>
          <TeamForm form={form} onChange={setForm} positions={positions} employees={employees} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>取消</Button>
            <Button onClick={handleCreate}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!showEdit} onOpenChange={v => { if (!v) setShowEdit(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>编辑模板</DialogTitle><DialogDescription>修改模板岗位组成</DialogDescription></DialogHeader>
          <TeamForm form={form} onChange={setForm} positions={positions} employees={employees} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(null)}>取消</Button>
            <Button onClick={handleUpdate}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CreateTeamWizard open={showWizard} onOpenChange={setShowWizard} onSuccess={() => { setShowWizard(false); fetchData(); }} />

      <ImportDialog open={showImport} onOpenChange={setShowImport} data={importData} label="专家团队" onImport={handleImportConfirm} loading={importing} existing={importExisting} matchKey="name" />
    </section>
  );
}

// ========== Tab: 我的团队 ==========

function MyTeamSection() {
  const [teams, setTeams] = useState<AiTeam[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [showCreateWizard, setShowCreateWizard] = useState(false);

  const [showExecute, setShowExecute] = useState<AiTeam | null>(null);
  const [showLogs, setShowLogs] = useState<AiTeam | null>(null);
  const [showResolve, setShowResolve] = useState<AiTeam | null>(null);
  const [resolveStatus, setResolveStatus] = useState<ResolutionStatus[]>([]);
  const [execInput, setExecInput] = useState('');
  const [executing, setExecuting] = useState(false);
  const [logs, setLogs] = useState<ExpertTeamExecLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const pageSize = 20;

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await listTeams({ type: 'team', page, size: pageSize });
      setTeams(res.records);
      setTotal(res.total);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [page]);

  const openExecute = async (t: AiTeam) => {
    setShowExecute(t);
    setExecInput('');
    setResolveStatus([]);
    if (t.id) {
      try {
        const status = await getResolutionStatus(t.id);
        setResolveStatus(status);
      } catch (_) {}
    }
  };

  const handleExecute = async () => {
    if (!showExecute?.id || !execInput.trim()) return;
    setExecuting(true);
    try {
      const result = await executeTeam(showExecute.id, 0, execInput);
      toast.success('执行完成');
      setShowExecute(null);
      fetchData();
    } catch (e: any) {
      toast.error(e.message || '执行失败');
    } finally {
      setExecuting(false);
    }
  };

  const openLogs = async (t: AiTeam) => {
    setShowLogs(t);
    if (!t.id) return;
    setLogsLoading(true);
    try {
      const data = await getTeamLogs(t.id);
      setLogs(data);
    } catch (e: any) {
      toast.error(e.message || '加载日志失败');
    } finally {
      setLogsLoading(false);
    }
  };

  return (
    <section className="w-full space-y-6">
      <div className="flex items-center justify-end gap-2">
          <Button size="sm" className="h-9" onClick={() => setShowCreateWizard(true)}>
            <PlusIcon className="w-4 h-4 mr-1.5" />创建团队
          </Button>
          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchData}>
            <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : teams.length === 0 ? (
        <div className="text-center py-12">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <UsersIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无团队</h3>
          <p className="text-sm text-muted-foreground">从专家团队创建你的专属协作团队</p>
        </div>
      ) : (
        <>
          <CardGrid>
            {teams.map(t => (
              <Card key={t.id} className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                <CardContent className="p-5">
                  {/* Header */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <UsersIcon className="w-4 h-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-medium truncate">{t.name}</h3>
                        <Badge variant="secondary" className="text-[10px] h-4 px-1.5 shrink-0">
                          {modeLabels[t.executionMode] || t.executionMode}
                        </Badge>
                      </div>
                      {t.sourceTemplateId && (
                        <p className="text-xs text-muted-foreground mt-0.5">来源模板 #{t.sourceTemplateId}</p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity -mr-1.5 -mt-1 w-7 h-7 shrink-0">
                          <MoreHorizontalIcon className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openExecute(t)}>
                          <PlayIcon className="w-4 h-4 mr-2" />执行
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openLogs(t)}>
                          <HistoryIcon className="w-4 h-4 mr-2" />执行日志
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => deleteTeam(t.id!).then(() => { toast.success('已删除'); fetchData(); }).catch(e => toast.error(e.message))}>删除</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Description */}
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">{t.description || '暂无描述'}</p>

                  {/* Meta */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground pt-0">
                    <span>使用 {t.useCount ?? 0} 次</span>
                    {t.updatedAt && (
                      <span className="ml-auto flex items-center gap-1">
                        <ClockIcon className="w-3 h-3" />
                        {formatDate(t.updatedAt)}
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </CardGrid>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>共 {total} 条</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</Button>
              <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>下一页</Button>
            </div>
          </div>
        </>
      )}

      {/* 执行 Dialog */}
      <Dialog open={!!showExecute} onOpenChange={v => { if (!v) setShowExecute(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>执行团队 — {showExecute?.name}</DialogTitle>
            <DialogDescription>模式: {modeLabels[showExecute?.executionMode || 'serial']}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {resolveStatus.length > 0 && (
              <div className="space-y-2">
                <Label>员工解析</Label>
                <div className="rounded-lg border p-3 space-y-2 text-sm">
                  {resolveStatus.map((rs, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <span>{rs.role}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">{rs.resolvedEmployeeName || '(角色描述)'}</span>
                        <Badge variant="outline" className="text-xs">{methodLabels[rs.resolutionMethod]}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label>输入内容</Label>
              <Textarea value={execInput} onChange={e => setExecInput(e.target.value)} placeholder="输入要处理的内容..." rows={5} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowExecute(null)}>取消</Button>
            <Button onClick={handleExecute} disabled={executing || !execInput.trim()}>
              {executing && <Loader2Icon className="w-4 h-4 animate-spin mr-2" />}
              <PlayIcon className="w-4 h-4 mr-2" />执行
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 执行日志 Dialog */}
      <Dialog open={!!showLogs} onOpenChange={v => { if (!v) setShowLogs(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>执行日志 — {showLogs?.name}</DialogTitle><DialogDescription>最近执行记录</DialogDescription></DialogHeader>
          {logsLoading ? (
            <div className="flex justify-center py-8"><Loader2Icon className="w-6 h-6 animate-spin" /></div>
          ) : logs.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">暂无执行记录</div>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {logs.map(log => (
                <div key={log.id} className="p-4 rounded-lg border space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Badge variant={statusBadge[log.status]?.variant}>{statusBadge[log.status]?.label || log.status}</Badge>
                      <span className="text-xs text-muted-foreground">{log.executionMode && modeLabels[log.executionMode]}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{log.durationMs != null ? `${log.durationMs}ms` : '-'} | {new Date(log.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="text-sm"><span className="text-muted-foreground">输入: </span>{log.inputText?.substring(0, 100)}</div>
                  {log.outputText && <div className="text-sm"><span className="text-muted-foreground">输出: </span>{log.outputText.substring(0, 200)}</div>}
                  {log.errorMessage && <div className="text-sm text-destructive"><span className="text-muted-foreground">错误: </span>{log.errorMessage}</div>}
                  {log.expertBindings && (
                    <div className="text-xs text-muted-foreground">
                      <span className="text-muted-foreground">绑定: </span>{log.expertBindings}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CreateTeamWizard open={showCreateWizard} onOpenChange={setShowCreateWizard} onSuccess={() => { setShowCreateWizard(false); fetchData(); }} />
    </section>
  );
}

// ========== 创建团队向导（3步） ==========

function CreateTeamWizard({ open, onOpenChange, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; onSuccess: () => void }) {
  const [step, setStep] = useState(1);
  const [templates, setTemplates] = useState<AiTeam[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<AiTeam | null>(null);
  const [resolution, setResolution] = useState<ResolutionStatus[]>([]);
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(1);
      setSelectedTemplate(null);
      setResolution([]);
      setTeamName('');
      listTeams({ type: 'template', page: 1, size: 100 }).then(res => setTemplates(res.records)).catch(() => {});
    }
  }, [open]);

  const selectTemplate = async (t: AiTeam) => {
    setSelectedTemplate(t);
    setTeamName(t.name + '（团队）');
    setLoading(true);
    try {
      const status = await getResolutionStatus(t.id!);
      setResolution(status);
    } catch (_) {}
    setLoading(false);
    setStep(2);
  };

  const handleCreate = async () => {
    if (!selectedTemplate?.id) return;
    setLoading(true);
    try {
      await createTeamFromTemplate({
        sourceTemplateId: selectedTemplate.id,
        name: teamName,
      });
      toast.success('团队创建成功');
      onSuccess();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || '创建失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {step === 1 && '选择模板'}
            {step === 2 && '确认员工匹配'}
            {step === 3 && '确认创建'}
          </DialogTitle>
          <DialogDescription>
            {step === 1 && '选择一个专家团队模板来创建你的专属团队'}
            {step === 2 && '查看各岗位的员工匹配情况'}
            {step === 3 && '确认信息后创建团队'}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-2 max-h-80 overflow-y-auto py-2">
            {templates.map(t => {
              const CatIcon = getCategoryIcon(t.category);
              return (
                <div
                  key={t.id}
                  className={`p-2.5 rounded-lg border cursor-pointer transition-colors hover:bg-accent ${selectedTemplate?.id === t.id ? 'border-primary bg-primary/5' : ''}`}
                  onClick={() => selectTemplate(t)}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                      <CatIcon className="w-4 h-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {t.description}
                      </div>
                    </div>
                    <Badge variant="secondary" className="text-xs shrink-0">{modeLabels[t.executionMode] || t.executionMode}</Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-2">
            {loading ? (
              <div className="flex justify-center py-8"><Loader2Icon className="w-6 h-6 animate-spin" /></div>
            ) : (
              <div className="space-y-2">
                {resolution.map((rs, i) => (
                  <div key={i} className="flex items-center justify-between p-2.5 rounded-lg border">
                    <div>
                      <span className="text-sm font-medium">{rs.role}</span>
                      <span className="text-xs text-muted-foreground ml-2">#{rs.order}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm">{rs.resolvedEmployeeName || '(角色描述)'}</span>
                      <Badge variant="outline" className="text-xs">{methodLabels[rs.resolutionMethod]}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              <Label>团队名称</Label>
              <Input value={teamName} onChange={e => setTeamName(e.target.value)} placeholder="输入团队名称" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep(1)}>上一步</Button>
              <Button onClick={() => setStep(3)} disabled={!teamName.trim()}>下一步</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border p-4 space-y-3">
              <div className="flex justify-between"><span className="text-muted-foreground">模板</span><span>{selectedTemplate?.name}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">团队名称</span><span>{teamName}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">执行模式</span><span>{modeLabels[selectedTemplate?.executionMode || 'serial']}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">角色数</span><span>{resolution.length} 个</span></div>
              <div className="pt-2 border-t">
                <div className="text-xs text-muted-foreground mb-2">员工匹配</div>
                {resolution.map((rs, i) => (
                  <div key={i} className="flex justify-between text-sm py-1">
                    <span>{rs.role}</span>
                    <span>{rs.resolvedEmployeeName || '(角色描述)'} <Badge variant="outline" className="text-xs ml-1">{methodLabels[rs.resolutionMethod]}</Badge></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep(2)}>上一步</Button>
              <Button onClick={handleCreate} disabled={loading}>
                {loading && <Loader2Icon className="w-4 h-4 animate-spin mr-2" />}
                确认创建
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ========== 多选分类组件 ==========

function CategoryMultiSelect({ value, onChange, options }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const selected = value ? value.split(',').filter(Boolean) : [];
  const available = options.filter(o => o.value);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const toggle = (optValue: string) => {
    const next = selected.includes(optValue)
      ? selected.filter(v => v !== optValue)
      : [...selected, optValue];
    onChange(next.join(','));
  };

  const filtered = search
    ? available.filter(o => o.label.includes(search))
    : available;

  const displayLabels = selected
    .map(v => options.find(o => o.value === v)?.label || v)
    .filter(Boolean);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 flex-wrap w-full min-h-[2.25rem] px-3 py-1.5 rounded-md border border-input bg-background text-sm hover:bg-accent transition-colors text-left"
      >
        {displayLabels.length > 0 ? (
          <>
            {displayLabels.slice(0, 4).map((label, i) => (
              <span key={i} className="inline-flex items-center px-1.5 py-0.5 rounded text-xs bg-primary/10 text-primary">
                {label}
              </span>
            ))}
            {displayLabels.length > 4 && (
              <span className="text-xs text-muted-foreground">+{displayLabels.length - 4}</span>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">选择分类</span>
        )}
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-md border border-border/50 bg-popover shadow-md">
          <div className="p-2">
            <div className="relative">
              <SearchIcon className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="搜索分类..."
                className="pl-7 h-8 text-xs"
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-xs text-muted-foreground">无匹配结果</div>
            ) : (
              filtered.map(opt => {
                const isSelected = selected.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-accent cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggle(opt.value)}
                      className="rounded border-border/60"
                    />
                    {opt.label}
                  </label>
                );
              })
            )}
          </div>
          {selected.length > 0 && (
            <div className="border-t border-border/50 p-1">
              <button
                type="button"
                onClick={() => onChange('')}
                className="w-full px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-accent rounded transition-colors text-left"
              >
                清除所有分类
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ========== 岗位表单 ==========

function PositionForm({ form, onChange }: { form: CreatePositionDTO; onChange: (f: CreatePositionDTO) => void }) {
  return (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>名称 *</Label>
          <Input value={form.name} onChange={e => onChange({ ...form, name: e.target.value })} placeholder="如 数据分析师" />
        </div>
        <div className="space-y-2">
          <Label>角色标识 *</Label>
          <Input value={form.role} onChange={e => onChange({ ...form, role: e.target.value })} placeholder="如 data-analyst" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>分类</Label>
          <CategoryMultiSelect value={form.category || ''} onChange={v => onChange({ ...form, category: v })} options={CATEGORIES} />
        </div>
        <div className="space-y-2">
          <Label>图标</Label>
          <Input value={form.icon || ''} onChange={e => onChange({ ...form, icon: e.target.value })} placeholder="如 BotIcon" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>描述</Label>
        <Textarea value={form.description || ''} onChange={e => onChange({ ...form, description: e.target.value })} placeholder="描述岗位职责和定位" rows={3} />
      </div>
      <div className="space-y-2">
        <Label>擅长领域（逗号分隔）</Label>
        <Input value={form.tags || ''} onChange={e => onChange({ ...form, tags: e.target.value })} placeholder="如 财务分析, 数据报表, 经营分析" />
      </div>
      <div className="space-y-2">
        <Label>提示词模板</Label>
        <Textarea value={form.promptTemplate} onChange={e => onChange({ ...form, promptTemplate: e.target.value })} placeholder="岗位的系统提示词" rows={4} className="font-mono text-xs" />
      </div>
    </div>
  );
}

// ========== 工作流可视化 ==========

function WorkflowDiagram({ displayMembers, executionMode }: {
  displayMembers: { member: any; position: AiPosition | null; employee: AiAgentVO | null }[];
  executionMode: string;
}) {
  if (displayMembers.length < 2) return null;

  return (
    <div className="rounded-md border border-border/50 p-3 bg-card space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">协作流程</span>
        <Badge variant="outline" className="text-[10px]">{modeLabels[executionMode] || executionMode}</Badge>
      </div>

      {executionMode === 'parallel' && (
        <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
          {displayMembers.map((dm, i) => (
            <span key={i} className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] bg-primary/5 border border-primary/10">
              {renderPositionIcon(dm.position?.icon, 'w-3 h-3')}
              {dm.position?.name || dm.member.role}
            </span>
          ))}
        </div>
      )}

      {executionMode === 'serial' && (
        <div className="flex items-center justify-center gap-0 flex-wrap pt-1">
          {displayMembers.map((dm, i) => (
            <span key={i} className="inline-flex items-center gap-1 text-[10px]">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary/5 border border-primary/10">
                {renderPositionIcon(dm.position?.icon, 'w-3 h-3')}
                {dm.position?.name || dm.member.role}
              </span>
              {i < displayMembers.length - 1 && <ChevronRightIcon className="w-3 h-3 text-muted-foreground/40 mx-0.5" />}
            </span>
          ))}
        </div>
      )}

      {executionMode === 'hybrid' && (
        <div className="space-y-1 pt-1">
          {renderHybridLayers(displayMembers)}
        </div>
      )}
    </div>
  );
}

function renderHybridLayers(displayMembers: { member: any; position: AiPosition | null; employee: AiAgentVO | null }[]) {
  // Compute DAG layers
  const inDegree: Record<number, number> = {};
  const depsMap: Record<number, number[]> = {};

  displayMembers.forEach(dm => {
    const order = dm.member.order ?? 0;
    depsMap[order] = dm.member.dependsOn || [];
    inDegree[order] = depsMap[order].length;
  });

  const layers: { order: number; name: string }[][] = [];
  const assigned = new Set<number>();

  while (assigned.size < displayMembers.length) {
    const layer = displayMembers
      .filter(dm => !assigned.has(dm.member.order) && depsMap[dm.member.order].every((d: number) => assigned.has(d)));
    if (layer.length === 0) break;
    layers.push(layer.map(dm => ({ order: dm.member.order, name: dm.position?.name || dm.member.role })));
    layer.forEach(dm => assigned.add(dm.member.order));
  }

  return layers.map((layer, l) => (
    <div key={l} className="flex items-center gap-1.5">
      {l > 0 && <div className="w-3 text-center text-muted-foreground/30 text-[10px] shrink-0">↓</div>}
      <div className="flex items-center gap-1 flex-wrap">
        {layer.map((item, n) => (
          <span key={n} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-primary/5 border border-primary/10">
            #{item.order} {item.name}
          </span>
        ))}
      </div>
    </div>
  ));
}

// ========== 添加专家弹框 ==========

function AddExpertDialog({ open, onOpenChange, positions, employees, onAddPosition, onAddEmployee }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  positions: AiPosition[];
  employees: AiAgentVO[];
  onAddPosition: (pos: AiPosition) => void;
  onAddEmployee: (emp: AiAgentVO) => void;
}) {
  const [tab, setTab] = useState<'position' | 'employee'>('position');
  const [search, setSearch] = useState('');

  // Reset search when opening
  useEffect(() => { if (open) setSearch(''); }, [open]);

  const handleAddPosition = (pos: AiPosition) => {
    onAddPosition(pos);
    onOpenChange(false);
  };

  const handleAddEmployee = (emp: AiAgentVO) => {
    onAddEmployee(emp);
    onOpenChange(false);
  };

  const filteredPositions = search
    ? positions.filter(p => p.name.includes(search) || p.role.includes(search))
    : positions;

  const filteredEmployees = search
    ? employees.filter(e => e.name.includes(search) || e.role.includes(search))
    : employees;

  const hasData = tab === 'position' ? filteredPositions.length > 0 : filteredEmployees.length > 0;
  const totalCount = tab === 'position' ? positions.length : employees.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pb-2">
          <DialogTitle>添加专家</DialogTitle>
          <DialogDescription>选择岗位或数字员工添加到团队</DialogDescription>
        </DialogHeader>

        {/* Search */}
        <div className="relative">
          <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="搜索..."
            className="pl-8 h-8 text-xs"
          />
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1 rounded-lg bg-muted/50 p-0.5">
          <button type="button" onClick={() => setTab('position')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              tab === 'position' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            岗位
            <span className="ml-1 text-[10px] text-muted-foreground/60">({positions.length})</span>
          </button>
          <button type="button" onClick={() => setTab('employee')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              tab === 'employee' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            数字员工
            <span className="ml-1 text-[10px] text-muted-foreground/60">({employees.length})</span>
          </button>
        </div>

        {/* List */}
        <div className="min-h-0 flex-1 overflow-y-auto max-h-[260px] -mx-3 px-3">
          {!hasData ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              {search ? (
                <>
                  <SearchIcon className="w-6 h-6 mb-2 opacity-30" />
                  <span className="text-xs">未找到匹配结果</span>
                </>
              ) : (
                <span className="text-xs">暂无{tab === 'position' ? '可用岗位' : '可用员工'}</span>
              )}
            </div>
          ) : (
            <div className="space-y-0.5 py-1">
              {(tab === 'position' ? filteredPositions : filteredEmployees).map((item: any) => {
                const isPos = tab === 'position';
                const name = isPos ? item.name : item.name;
                const role = isPos ? item.role : item.role;
                return (
                  <button key={item.id} type="button" onClick={() => isPos ? handleAddPosition(item) : handleAddEmployee(item)}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md hover:bg-accent transition-colors text-left group"
                  >
                    <div className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/15 transition-colors">
                      {isPos
                        ? renderPositionIcon(item.icon, 'w-3.5 h-3.5 text-primary')
                        : <BotIcon className="w-3.5 h-3.5 text-primary" />
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate leading-tight">{name}</div>
                      <div className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">{role}</div>
                    </div>
                    <div className="w-5 h-5 rounded-full border border-border/60 flex items-center justify-center shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <PlusIcon className="w-3 h-3 text-muted-foreground" />
                    </div>
                  </button>
                );
              })}
              {totalCount > (tab === 'position' ? filteredPositions.length : filteredEmployees.length) && (
                <div className="text-[11px] text-muted-foreground text-center py-2">
                  已筛选 {tab === 'position' ? filteredPositions.length : filteredEmployees.length} / {totalCount} 项
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ========== 团队表单 ==========

function TeamForm({ form, onChange, positions, employees = [] }: { form: Partial<AiTeam>; onChange: (f: Partial<AiTeam>) => void; positions: AiPosition[]; employees?: AiAgentVO[] }) {
  const [members, setMembers] = useState<any[]>([]);

  // Sync members from teamConfig whenever props change
  useEffect(() => {
    if (!form.teamConfig) { setMembers([]); return; }
    try {
      const parsed = JSON.parse(form.teamConfig);
      setMembers(Array.isArray(parsed) ? parsed : []);
    } catch { setMembers([]); }
  }, [form.teamConfig]);

  const findEmployee = (agentId?: number | null) =>
    agentId ? employees.find(e => String(e.id) === String(agentId)) ?? null : null;

  const findPosition = (templateId?: number | null) =>
    templateId ? positions.find(p => String(p.id) === String(templateId)) ?? null : null;

  const updateConfig = (newMembers: any[]) => {
    setMembers(newMembers);
    onChange({ ...form, teamConfig: JSON.stringify(newMembers) });
  };

  const addPosition = (pos: AiPosition) => {
    if (members.some(m => String(m.templateId) === String(pos.id))) return;
    updateConfig([...members, {
      role: pos.role, order: members.length + 1, templateId: pos.id, agentId: null, dependsOn: [],
    }]);
  };

  const removeMember = (index: number) => {
    updateConfig(members.filter((_, i) => i !== index).map((m, i) => ({ ...m, order: i + 1 })));
  };

  const moveMember = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === members.length - 1)) return;
    const swap = direction === 'up' ? index - 1 : index + 1;
    const arr = [...members];
    [arr[index], arr[swap]] = [arr[swap], arr[index]];
    updateConfig(arr.map((m, i) => ({ ...m, order: i + 1 })));
  };

  const availPositions = positions.filter(p => !members.some(m => String(m.templateId) === String(p.id)));

  // Build display list with position & employee lookups
  const displayMembers = members.map(m => ({
    member: m,
    position: findPosition(m.templateId),
    employee: findEmployee(m.agentId),
  }));

  // Add expert dialog state
  const [showAddExpert, setShowAddExpert] = useState(false);

  const addEmployeeMember = (emp: AiAgentVO) => {
    if (members.some(m => String(m.agentId) === String(emp.id))) return;
    const pos = emp.aiPositionId ? findPosition(emp.aiPositionId) : null;
    updateConfig([...members, {
      role: pos?.role || emp.role,
      order: members.length + 1,
      templateId: pos?.id ?? null,
      agentId: Number(emp.id),
      dependsOn: [],
    }]);
  };

  return (
    <div className="space-y-4 py-4">
      <div className="space-y-2">
        <Label>名称 *</Label>
        <Input value={form.name || ''} onChange={e => onChange({ ...form, name: e.target.value })} placeholder="如 市场分析团队" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>分类</Label>
          <CategoryMultiSelect value={form.category || ''} onChange={v => onChange({ ...form, category: v })} options={TEMPLATE_CATEGORIES} />
        </div>
        <div className="space-y-2">
          <Label>执行模式</Label>
          <Select value={form.executionMode || 'serial'} onValueChange={v => onChange({ ...form, executionMode: v as any })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="serial">串行（按顺序逐个执行）</SelectItem>
              <SelectItem value="parallel">并行（同时执行所有角色）</SelectItem>
              <SelectItem value="hybrid">混合（有依赖的并行）</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label>描述</Label>
        <Textarea value={form.description || ''} onChange={e => onChange({ ...form, description: e.target.value })} placeholder="描述模板用途和适用场景" rows={3} />
      </div>

      {/* 路由设置 */}
      <div className="rounded-lg border border-border/50 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <RouteIcon className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">路由设置</span>
        </div>
        <div className="flex items-center gap-3">
          <Switch
            checked={form.dispatchEnabled ?? false}
            onCheckedChange={v => onChange({ ...form, dispatchEnabled: v })}
          />
          <div className="flex-1 min-w-0">
            <Label className="text-sm">允许作为路由目标</Label>
            <p className="text-xs text-muted-foreground">开启后，用户发送的消息可根据意图匹配路由到此团队</p>
          </div>
        </div>
        {form.dispatchEnabled && (
          <div className="space-y-2">
            <Label>路由分类</Label>
            <Select value={form.dispatchCategory || ''} onValueChange={v => onChange({ ...form, dispatchCategory: v })}>
              <SelectTrigger><SelectValue placeholder="选择匹配分类" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="data_analysis">数据分析</SelectItem>
                <SelectItem value="knowledge">知识问答</SelectItem>
                <SelectItem value="document">文档处理</SelectItem>
                <SelectItem value="customer_support">客户支持</SelectItem>
                <SelectItem value="it">IT 支持</SelectItem>
                <SelectItem value="hr">人力资源</SelectItem>
                <SelectItem value="sales">销售</SelectItem>
                <SelectItem value="marketing">市场</SelectItem>
                <SelectItem value="general">通用</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">意图识别匹配到此分类时，自动路由到该团队</p>
          </div>
        )}
      </div>

      {/* 团队专家列表（移到协作流程前面） */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>团队专家（{displayMembers.length}）</Label>
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setShowAddExpert(true)}>
            <PlusIcon className="w-3.5 h-3.5" />添加
          </Button>
        </div>
        {displayMembers.length > 0 ? (
          <div className="space-y-1">
            {displayMembers.map((dm, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-border/50 bg-card hover:border-border/80 transition-colors">
                <span className="text-[11px] text-muted-foreground w-4 shrink-0 text-right">#{i + 1}</span>
                <div className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                  {dm.position
                    ? renderPositionIcon(dm.position.icon, 'w-3.5 h-3.5 text-primary')
                    : <UserIcon className="w-3.5 h-3.5 text-primary" />
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium truncate">
                      {dm.position?.name || dm.member.role || `专家 ${dm.member.order}`}
                    </span>
                    {dm.employee && (
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5 shrink-0 whitespace-nowrap">
                        {dm.employee.name}
                      </Badge>
                    )}
                    {dm.member.agentId && !dm.employee && (
                      <Badge variant="outline" className="text-[10px] h-4 px-1.5 shrink-0 text-amber-500 border-amber-200">
                        员工 #{dm.member.agentId}
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {dm.member.role}
                    {dm.member.dependsOn?.length > 0 && (
                      <span className="ml-1.5">依赖: #{dm.member.dependsOn.join(', #')}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button type="button" className="w-5 h-5 flex items-center justify-center rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30" disabled={i === 0} onClick={() => moveMember(i, 'up')}>
                    <ChevronUpIcon className="w-3 h-3" />
                  </button>
                  <button type="button" className="w-5 h-5 flex items-center justify-center rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30" disabled={i === members.length - 1} onClick={() => moveMember(i, 'down')}>
                    <ChevronDownIcon className="w-3 h-3" />
                  </button>
                  <button type="button" className="w-5 h-5 flex items-center justify-center rounded hover:bg-accent text-destructive/60 hover:text-destructive transition-colors" onClick={() => removeMember(i)}>
                    <XIcon className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-muted-foreground py-3 px-3 rounded-md border border-dashed border-border/50 text-center">
            暂无专家，点击右上角「添加」按钮选择岗位或数字员工
          </div>
        )}
      </div>

      {/* 协作流程（在团队专家之后） */}
      {displayMembers.length > 0 && (
        <WorkflowDiagram displayMembers={displayMembers} executionMode={form.executionMode || 'serial'} />
      )}

      {/* 添加专家弹框 */}
      <AddExpertDialog
        open={showAddExpert}
        onOpenChange={setShowAddExpert}
        positions={availPositions}
        employees={employees.filter(e => !members.some(m => String(m.agentId) === String(e.id)))}
        onAddPosition={addPosition}
        onAddEmployee={addEmployeeMember}
      />
    </div>
  );
}
