import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  PlusIcon, SearchIcon, PuzzleIcon,
  ArchiveIcon, GlobeIcon, MoreHorizontalIcon,
  CheckCircle2Icon, ClockIcon, RefreshCwIcon,
  LayersIcon, HistoryIcon, TagIcon, Settings2Icon,
  DownloadIcon, Loader2Icon,
  InfoIcon, AlertCircleIcon,
  StarIcon, UploadIcon,
} from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter, DialogBody,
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
import { toast } from 'sonner';
import {
  listSkills, createSkill, updateSkill, deleteSkill,
  publishSkill, archiveSkill, markStaleSkill,
  getSkillTools, bindSkillTools, getSkillVersions, rollbackSkill,
  listMarketSkills, installMarketSkill,
  exportSkillPackage, importSkillPackage,
  type McpSkill, type McpSkillTool, type McpSkillVersion,
  type MarketSkill, type ValidationIssue,
} from '@/api/skills';
import { listMyTools, type McpMyTool } from '@/api/mcp';
const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const stateBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  draft: { label: '草稿', variant: 'secondary' },
  published: { label: '已发布', variant: 'default' },
  stale: { label: '过时', variant: 'outline' },
  archived: { label: '已归档', variant: 'destructive' },
};

const SKILL_CATEGORIES = [
  { value: '', label: '全部' },
  { value: 'productivity', label: '效率工具' },
  { value: 'communication', label: '沟通协作' },
  { value: 'knowledge', label: '知识管理' },
  { value: 'data', label: '数据处理' },
  { value: 'content', label: '内容创作' },
  { value: 'code', label: '代码开发' },
  { value: 'analysis', label: '分析决策' },
  { value: 'it', label: '运维' },
  { value: 'hr', label: '人力资源' },
  { value: 'marketing', label: '营销' },
  { value: 'design', label: '设计' },
];

const HUB_CATEGORIES = [
  { value: '', label: '全部' },
  { value: 'productivity', label: '效率工具' },
  { value: 'communication', label: '沟通协作' },
  { value: 'knowledge', label: '知识管理' },
  { value: 'data', label: '数据处理' },
  { value: 'content', label: '内容创作' },
  { value: 'code', label: '代码开发' },
  { value: 'analysis', label: '分析决策' },
];

const CATEGORY_ICON: Record<string, string> = {
  productivity: '⚡',
  communication: '💬',
  knowledge: '📚',
  data: '📊',
  content: '✍️',
  code: '💻',
  analysis: '📈',
};

function UploadImportDialog({ open, onOpenChange, onConfirm, loading }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onConfirm: (file: File) => void;
  loading: boolean;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setDragOver(true); };
  const handleDragLeave = () => setDragOver(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.zip')) {
      setSelectedFile(file);
    } else {
      toast.error('请上传 .zip 格式的文件');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setSelectedFile(file);
  };

  const handleConfirm = () => {
    if (selectedFile) {
      onConfirm(selectedFile);
      setSelectedFile(null);
    }
  };

  const handleClose = (v: boolean) => {
    if (!v) {
      setSelectedFile(null);
    }
    onOpenChange(v);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>导入技能</DialogTitle>
        </DialogHeader>

        <div
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
            dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
          }`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <UploadIcon className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {selectedFile ? selectedFile.name : '拖拽文件或点击上传'}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        <div>
          <p className="text-sm font-medium mb-2">文件要求</p>
          <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
            <li>包含根级 SKILL.md 文件的 zip 或 .skill 文件</li>
            <li>SKILL.md 包含以 YAML 格式编写的技能名称和描述</li>
          </ul>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleClose(false)} disabled={loading}>取消</Button>
          <Button onClick={handleConfirm} disabled={!selectedFile || loading}>
            {loading && <Loader2Icon className="w-4 h-4 animate-spin mr-2" />}
            确认导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function SkillsPage() {
  const [skills, setSkills] = useState<McpSkill[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [skillCategory, setSkillCategory] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState<McpSkill | null>(null);
  const [showTools, setShowTools] = useState<McpSkill | null>(null);
  const [showVersions, setShowVersions] = useState<McpSkill | null>(null);
  const [form, setForm] = useState<Partial<McpSkill>>({});

  // Import state
  const [showUploadImport, setShowUploadImport] = useState(false);
  const [importing, setImporting] = useState(false);

  // SkillHub state
  const [hubSkills, setHubSkills] = useState<MarketSkill[]>([]);
  const [hubLoading, setHubLoading] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [hubCategory, setHubCategory] = useState('');
  const [installing, setInstalling] = useState<string | null>(null);
  const [selectedHubSkill, setSelectedHubSkill] = useState<MarketSkill | null>(null);
  const [showHubDetail, setShowHubDetail] = useState(false);

  const pageSize = 20;

  const fetchSkills = async () => {
    setLoading(true);
    try {
      const res = await listSkills({ keyword, category: skillCategory || undefined, state: stateFilter || undefined, page, size: pageSize });
      setSkills(res.records);
      setTotal(res.total);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchSkills(); }, [page, stateFilter, skillCategory]);

  const handleSearch = () => { setPage(1); fetchSkills(); };

  const handleCreate = async () => {
    try {
      await createSkill(form);
      toast.success('创建成功');
      setShowCreate(false);
      setForm({});
      fetchSkills();
    } catch (e: any) { toast.error(e.message || '创建失败'); }
  };

  const handleUpdate = async () => {
    if (!showEdit) return;
    try {
      await updateSkill(showEdit.id!, form);
      toast.success('更新成功');
      setShowEdit(null);
      setForm({});
      fetchSkills();
    } catch (e: any) { toast.error(e.message || '更新失败'); }
  };

  const handlePublish = async (id: number) => {
    try {
      await publishSkill(id);
      toast.success('发布成功');
      fetchSkills();
    } catch (e: any) { toast.error(e.message || '发布失败'); }
  };

  const handleArchive = async (id: number) => {
    try {
      await archiveSkill(id);
      toast.success('已归档');
      fetchSkills();
    } catch (e: any) { toast.error(e.message || '归档失败'); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除此 Skill？')) return;
    try {
      await deleteSkill(id);
      toast.success('删除成功');
      fetchSkills();
    } catch (e: any) { toast.error(e.message || '删除失败'); }
  };

  const openCreate = () => {
    setForm({ name: '', displayName: '', description: '', category: '', icon: '', promptHint: '', executionRules: '', tags: '', categoryPath: '', state: 'draft' });
    setShowCreate(true);
  };

  const openEdit = (s: McpSkill) => {
    setForm({
      name: s.name,
      displayName: s.displayName,
      description: s.description,
      category: s.category,
      icon: s.icon,
      promptHint: s.promptHint,
      executionRules: s.executionRules,
      tags: s.tags,
      categoryPath: s.categoryPath,
      changelog: '',
    });
    setShowEdit(s);
  };

  const handleExport = async (skill: McpSkill) => {
    try {
      await exportSkillPackage(skill.id!);
      toast.success(`"${skill.displayName || skill.name}" 已导出`);
    } catch (e: any) {
      toast.error(e.message || '导出失败');
    }
  };

  const handleUploadConfirm = async (file: File) => {
    setImporting(true);
    try {
      const result = await importSkillPackage(file, 'skip');
      setShowUploadImport(false);
      if (result.success) {
        toast.success(result.message || '导入成功');
        fetchSkills();
      } else {
        toast.error(result.message || '导入失败');
      }
    } catch (err: any) {
      toast.error(err.message || '导入失败');
    } finally {
      setImporting(false);
    }
  };

  // SkillHub handlers
  const fetchHubSkills = async () => {
    setHubLoading(true);
    setHubError(null);
    try {
      const data = await listMarketSkills();
      setHubSkills(data);
    } catch (e: any) {
      setHubError('SkillHub 暂不可用');
      setHubSkills([]);
    } finally {
      setHubLoading(false);
    }
  };

  useEffect(() => {
    fetchHubSkills();
  }, []);

  const handleHubInstall = async (skill: MarketSkill) => {
    setInstalling(skill.id);
    try {
      await installMarketSkill(skill.id);
      toast.success(`"${skill.displayName || skill.name}" 安装成功`);
      fetchHubSkills();
    } catch (e: any) {
      toast.error(e.message || '安装失败');
    } finally {
      setInstalling(null);
    }
  };

  const handleViewHubDetail = (skill: MarketSkill) => {
    setSelectedHubSkill(skill);
    setShowHubDetail(true);
  };

  const parseTags = (tags?: string) => {
    if (!tags) return [];
    try {
      return JSON.parse(tags);
    } catch {
      return tags.split(',').map(t => t.trim()).filter(Boolean);
    }
  };

  const filteredHub = hubCategory
    ? hubSkills.filter(s => s.category === hubCategory)
    : hubSkills;

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.section variants={itemVariants}>
        <PageHeader
          title="Skill 管理"
          description="管理 Agent 的能力分组——定义工具集合、绑定 Agent、版本管理"
          icon={<LayersIcon className="w-6 h-6" />}
        />
      </motion.section>

      <Tabs defaultValue="my">
        <TabsList>
          <TabsTrigger value="my"><LayersIcon className="w-4 h-4 mr-2" />我的 Skill</TabsTrigger>
          <TabsTrigger value="hub"><GlobeIcon className="w-4 h-4 mr-2" />SkillHub</TabsTrigger>
        </TabsList>

        {/* ========== 我的 Skill ========== */}
        <TabsContent value="my">
          <section className="w-full space-y-6">
            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="搜索 Skill 名称或描述..."
                  value={keyword}
                  onChange={e => setKeyword(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSearch()}
                  className="pl-9 h-9"
                />
              </div>
              <Select value={stateFilter} onValueChange={v => { setStateFilter(v); setPage(1); }}>
                <SelectTrigger className="w-32 h-9">
                  <SelectValue placeholder="全部状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">全部状态</SelectItem>
                  <SelectItem value="draft">草稿</SelectItem>
                  <SelectItem value="published">已发布</SelectItem>
                  <SelectItem value="stale">过时</SelectItem>
                  <SelectItem value="archived">已归档</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => setShowUploadImport(true)}>
                <DownloadIcon className="w-4 h-4" />
                导入
              </Button>
              <Button variant="outline" size="sm" className="h-9 gap-1" onClick={fetchSkills}>
                <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
              <Button size="sm" className="h-9" onClick={openCreate}>
                <PlusIcon className="w-4 h-4 mr-1.5" />新建 Skill
              </Button>
            </div>

            {/* Category Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1">
              {SKILL_CATEGORIES.map(c => (
                <button
                  key={c.value}
                  onClick={() => { setSkillCategory(c.value); setPage(1); }}
                  className={`px-3 py-1.5 text-xs rounded-full border whitespace-nowrap transition-colors shrink-0 ${
                    skillCategory === c.value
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
              <div className="flex justify-center py-12">
                <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : skills.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
                  <LayersIcon className="w-8 h-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-medium mb-2">暂无 Skill</h3>
                <p className="text-sm text-muted-foreground">创建一个 Skill 来组织 Agent 的工具能力</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {skills.map(skill => (
                    <Card key={skill.id} className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                      <CardContent className="p-5">
                        <div className="flex items-start gap-3 mb-3">
                          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-base">
                            <LayersIcon className="w-4 h-4 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-medium truncate">{skill.displayName || skill.name}</h3>
                              <Badge variant={stateBadge[skill.state]?.variant || 'secondary'} className="text-[10px] h-4 px-1.5 shrink-0">
                                {stateBadge[skill.state]?.label || skill.state}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">v{skill.version}</p>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity -mr-1.5 -mt-1 w-7 h-7 shrink-0">
                                <MoreHorizontalIcon className="w-3.5 h-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleExport(skill)}>
                                <DownloadIcon className="w-4 h-4 mr-2" />导出
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openEdit(skill)}>编辑</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setShowTools(skill)}>工具关联</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setShowVersions(skill)}>版本历史</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {skill.state === 'draft' && (
                                <DropdownMenuItem onClick={() => handlePublish(skill.id!)}>
                                  <CheckCircle2Icon className="w-4 h-4 mr-2 text-green-500" />发布
                                </DropdownMenuItem>
                              )}
                              {skill.state !== 'archived' && (
                                <DropdownMenuItem onClick={() => handleArchive(skill.id!)}>
                                  <ArchiveIcon className="w-4 h-4 mr-2" />归档
                                </DropdownMenuItem>
                              )}
                              {skill.state === 'published' && (
                                <DropdownMenuItem onClick={() => markStaleSkill(skill.id!).then(fetchSkills)}>
                                  <ClockIcon className="w-4 h-4 mr-2" />标记过时
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(skill.id!)}>
                                删除
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>

                        <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">{skill.description || '暂无描述'}</p>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-2">
                          {skill.category && <Badge variant="outline" className="text-[10px]">{skill.category}</Badge>}
                          {parseTags(skill.tags).slice(0, 3).map((tag: string) => (
                            <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>使用 {skill.stats?.useCount ?? 0} 次</span>
                          {skill.stats?.successRate != null && (
                            <span>成功率 {skill.stats.successRate.toFixed(0)}%</span>
                          )}
                          {skill.updatedAt && (
                            <span className="ml-auto">{new Date(skill.updatedAt).toLocaleDateString('zh-CN')}</span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <div className="flex items-center justify-between mt-4 text-sm text-muted-foreground">
                  <span>共 {total} 条</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                      上一页
                    </Button>
                    <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>
                      下一页
                    </Button>
                  </div>
                </div>
              </>
            )}
          </section>
        </TabsContent>

        {/* ========== SkillHub ========== */}
        <TabsContent value="hub">
          <section className="w-full space-y-4">
            {/* 分类筛选 */}
            <div className="flex flex-wrap gap-2">
              {HUB_CATEGORIES.map(cat => (
                <button
                  key={cat.value}
                  onClick={() => setHubCategory(cat.value)}
                  className={`inline-flex items-center px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                    hubCategory === cat.value
                      ? 'bg-primary text-white shadow-sm shadow-primary/30'
                      : 'bg-white border border-border text-muted-foreground hover:border-primary/40 hover:text-primary hover:bg-primary/5'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* 加载中 */}
            {hubLoading && (
              <div className="flex items-center justify-center py-16">
                <Loader2Icon className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            )}

            {/* 错误提示 */}
            {hubError && !hubLoading && (
              <div className="text-center py-16">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
                  <AlertCircleIcon className="w-8 h-8 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground">{hubError}</p>
              </div>
            )}

            {/* SkillHub 卡片网格 */}
            {!hubLoading && !hubError && (
              <motion.div
                variants={containerVariants}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
              >
                {filteredHub.length === 0 ? (
                  <div className="col-span-full text-center py-16 text-muted-foreground">
                    <LayersIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>暂无可用 Skill</p>
                  </div>
                ) : (
                  filteredHub.map(skill => {
                    const isInstalling = installing === skill.id;
                    return (
                      <motion.div key={skill.id} variants={itemVariants}>
                        <Card className="group h-full hover:shadow-md transition-all duration-200 border-border/60">
                          <CardHeader className="pb-3">
                            <div className="flex items-start justify-between">
                              <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-xl">
                                  {skill.icon || CATEGORY_ICON[skill.category] || '🧩'}
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <CardTitle className="text-sm font-semibold">{skill.displayName || skill.name}</CardTitle>
                                    <Badge className={`text-[10px] px-1.5 py-0 border-0 ${
                                      skill.installed && skill.updateAvailable
                                        ? 'bg-amber-50 text-amber-600'
                                        : skill.installed
                                          ? 'bg-emerald-50 text-emerald-600'
                                          : 'bg-muted text-muted-foreground'
                                    }`}>
                                      {skill.installed && skill.updateAvailable ? '可更新' : skill.installed ? '已安装' : '未安装'}
                                    </Badge>
                                  </div>
                                  <CardDescription className="text-xs mt-0.5">
                                    {HUB_CATEGORIES.find(c => c.value === skill.category)?.label || skill.category}
                                  </CardDescription>
                                </div>
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="pt-0 space-y-3">
                            <p className="text-xs text-muted-foreground line-clamp-2">{skill.description}</p>

                            {skill.tags && skill.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {skill.tags.slice(0, 3).map(tag => (
                                  <Badge key={tag} variant="outline" className="text-[10px] h-5 px-1.5">{tag}</Badge>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span>v{skill.version}</span>
                              {skill.author && <span>{skill.author}</span>}
                            </div>

                            <div className="flex items-center justify-between pt-2">
                              <div className="flex gap-2">
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleViewHubDetail(skill)}>
                                  详情
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-7 text-xs gap-1"
                                  disabled={isInstalling || skill.installed}
                                  onClick={() => handleHubInstall(skill)}
                                >
                                  {isInstalling ? (
                                    <Loader2Icon className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <DownloadIcon className="w-3 h-3" />
                                  )}
                                  {isInstalling ? '安装中...' : skill.installed ? '已安装' : '安装'}
                                </Button>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </motion.div>
                    );
                  })
                )}
              </motion.div>
            )}

            {/* SkillHub 详情弹窗 */}
            <Dialog open={showHubDetail} onOpenChange={setShowHubDetail}>
              <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
                {selectedHubSkill && (
                  <>
                    {/* 顶部基本信息 */}
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-2xl shrink-0">
                        {selectedHubSkill.icon || CATEGORY_ICON[selectedHubSkill?.category || ''] || '🧩'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h2 className="text-base font-semibold leading-tight">{selectedHubSkill.displayName || selectedHubSkill.name}</h2>
                        <p className="text-xs text-muted-foreground mt-0.5 font-mono">{selectedHubSkill.name}</p>
                        <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                          <span>V {selectedHubSkill.version}</span>
                          {selectedHubSkill.author && <span>{selectedHubSkill.author}</span>}
                          {selectedHubSkill.category && (
                            <span>{HUB_CATEGORIES.find(c => c.value === selectedHubSkill.category)?.label || selectedHubSkill.category}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 描述 */}
                    {selectedHubSkill.description && (
                      <p className="text-sm text-muted-foreground leading-relaxed">{selectedHubSkill.description}</p>
                    )}

                    {/* 标签 */}
                    {selectedHubSkill.tags && selectedHubSkill.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedHubSkill.tags.map(tag => (
                          <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                        ))}
                      </div>
                    )}

                    {/* 蓝色提示条 */}
                    <div className="flex items-start gap-2 rounded-md bg-blue-50 border border-blue-200 px-3 py-2">
                      <InfoIcon className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                      <span className="text-xs text-blue-700">以下内容来自该技能的 SKILL.md 原文</span>
                    </div>

                    {/* SKILL.md 内容 */}
                    <div className="flex-1 overflow-y-auto min-h-0">
                      {selectedHubSkill.readme ? (
                        <div className="prose prose-sm max-w-none text-sm leading-relaxed whitespace-pre-wrap">
                          {selectedHubSkill.readme}
                        </div>
                      ) : (
                        <div className="text-sm text-muted-foreground py-4 text-center">暂无 SKILL.md 内容</div>
                      )}
                    </div>

                    {/* 底部操作 */}
                    <div className="flex justify-end pt-2 border-t mt-2">
                      <Button onClick={() => { setShowHubDetail(false); handleHubInstall(selectedHubSkill); }} disabled={selectedHubSkill.installed}>
                        <DownloadIcon className="w-4 h-4 mr-2" />
                        {selectedHubSkill.installed ? '已安装' : '安装'}
                      </Button>
                    </div>
                  </>
                )}
              </DialogContent>
            </Dialog>
          </section>
        </TabsContent>
      </Tabs>

      {/* 创建 Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>新建 Skill</DialogTitle>
            <DialogDescription>定义一个新的能力分组，填写 SKILL.md 规范中的各项信息</DialogDescription>
          </DialogHeader>
          <SkillForm form={form} onChange={setForm} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>取消</Button>
            <Button onClick={handleCreate}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑 Dialog */}
      <Dialog open={!!showEdit} onOpenChange={v => { if (!v) setShowEdit(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>编辑 Skill — {showEdit?.displayName || showEdit?.name}</DialogTitle>
            <DialogDescription>修改 Skill 定义，保存后将创建新版本</DialogDescription>
          </DialogHeader>
          <SkillForm form={form} onChange={setForm} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEdit(null)}>取消</Button>
            <Button onClick={handleUpdate}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 工具关联 Dialog */}
      <SkillToolsDialog skill={showTools} onClose={() => { setShowTools(null); fetchSkills(); }} />

      {/* 版本历史 Dialog */}
      <SkillVersionsDialog skill={showVersions} onClose={() => setShowVersions(null)} />

      {/* 上传导入 Dialog */}
      <UploadImportDialog
        open={showUploadImport}
        onOpenChange={setShowUploadImport}
        onConfirm={handleUploadConfirm}
        loading={importing}
      />
    </motion.div>
  );
}

function SkillForm({ form, onChange }: { form: Partial<McpSkill>; onChange: (f: Partial<McpSkill>) => void }) {
  const [tagsText, setTagsText] = useState(() => {
    if (!form.tags) return '';
    try {
      return JSON.parse(form.tags).join(', ');
    } catch {
      return form.tags;
    }
  });

  const updateTags = (text: string) => {
    setTagsText(text);
    const arr = text.split(/[,，\s]+/).filter(Boolean);
    onChange({ ...form, tags: JSON.stringify(arr) });
  };

  return (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>名称 *</Label>
          <Input value={form.name || ''} onChange={e => onChange({ ...form, name: e.target.value })} placeholder="如 document_processor（标识符）" />
        </div>
        <div className="space-y-2">
          <Label>展示名</Label>
          <Input value={form.displayName || ''} onChange={e => onChange({ ...form, displayName: e.target.value })} placeholder="如 文档处理" />
        </div>
        <div className="space-y-2">
          <Label>分类</Label>
          <Input value={form.category || ''} onChange={e => onChange({ ...form, category: e.target.value })} placeholder="如 document/knowledge/communication" />
        </div>
        <div className="space-y-2">
          <Label>分类路径</Label>
          <Input value={form.categoryPath || ''} onChange={e => onChange({ ...form, categoryPath: e.target.value })} placeholder="如 /productivity/document" />
        </div>
        <div className="space-y-2">
          <Label>图标</Label>
          <Input value={form.icon || ''} onChange={e => onChange({ ...form, icon: e.target.value })} placeholder="如 FileText 或 emoji" />
        </div>
        <div className="space-y-2">
          <Label>标签</Label>
          <Input value={tagsText} onChange={e => updateTags(e.target.value)} placeholder="逗号分隔：如 导出, 文档, 审批" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>描述（Description）</Label>
        <Textarea value={form.description || ''} onChange={e => onChange({ ...form, description: e.target.value })} placeholder="给 LLM 看的详细描述，Markdown 格式" rows={3} />
      </div>
      <div className="space-y-2">
        <Label>使用提示（Prompt Hint）</Label>
        <Textarea value={form.promptHint || ''} onChange={e => onChange({ ...form, promptHint: e.target.value })} placeholder="在什么场景下使用此 Skill，LLM 据此判断是否选用" rows={2} />
      </div>
      <div className="space-y-2">
        <Label>执行规则（Execution Rules JSON）</Label>
        <Textarea
          value={form.executionRules || ''}
          onChange={e => onChange({ ...form, executionRules: e.target.value })}
          placeholder={'{\n  "requires_approval": false,\n  "max_calls_per_session": 10,\n  "timeout_ms": 60000\n}'}
          rows={4}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">JSON 格式，支持 requires_approval、max_calls_per_session、timeout_ms 等规则</p>
      </div>
      {form.changelog !== undefined && (
        <div className="space-y-2">
          <Label>变更说明（Changelog）</Label>
          <Input value={form.changelog || ''} onChange={e => onChange({ ...form, changelog: e.target.value })} placeholder="此次更新的内容描述" />
        </div>
      )}
    </div>
  );
}

function SkillToolsDialog({ skill, onClose }: { skill: McpSkill | null; onClose: () => void }) {
  const [tools, setTools] = useState<McpSkillTool[]>([]);
  const [allTools, setAllTools] = useState<McpMyTool[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!skill) return;
    setLoading(true);
    Promise.all([
      getSkillTools(skill.id!),
      listMyTools({ page: 1, size: 999 }).catch(() => ({ records: [] })),
    ]).then(([bound, all]) => {
      setTools(bound);
      setSelectedIds(bound.map(t => t.toolId));
      setAllTools(all.records || []);
    }).finally(() => setLoading(false));
  }, [skill]);

  const handleSave = async () => {
    if (!skill) return;
    try {
      await bindSkillTools(skill.id!, selectedIds);
      toast.success('工具关联已更新');
      onClose();
    } catch (e: any) { toast.error(e.message || '保存失败'); }
  };

  const toggleTool = (toolId: number) => {
    setSelectedIds(prev =>
      prev.includes(toolId) ? prev.filter(id => id !== toolId) : [...prev, toolId]
    );
  };

  if (!skill) return null;

  return (
    <Dialog open={!!skill} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>工具关联 — {skill.displayName || skill.name}</DialogTitle>
          <DialogDescription>选择此 Skill 包含的工具</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2Icon className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto space-y-2">
            {allTools.length === 0 ? (
              <EmptyState icon={<PuzzleIcon className="w-8 h-8" />} title="暂无可用工具" description="请先在 MCP 插件中安装工具" />
            ) : (
              allTools.map(tool => (
                <div
                  key={tool.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedIds.includes(tool.id!) ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
                  }`}
                  onClick={() => toggleTool(tool.id!)}
                >
                  <input type="checkbox" className="w-4 h-4" checked={selectedIds.includes(tool.id!)} readOnly />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{tool.name}</div>
                    {tool.description && (
                      <div className="text-xs text-muted-foreground truncate">{tool.description}</div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={handleSave}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SkillVersionsDialog({ skill, onClose }: { skill: McpSkill | null; onClose: () => void }) {
  const [versions, setVersions] = useState<McpSkillVersion[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!skill) return;
    setLoading(true);
    getSkillVersions(skill.id!).then(setVersions).catch(() => {}).finally(() => setLoading(false));
  }, [skill]);

  const handleRollback = async (v: McpSkillVersion) => {
    if (!skill || !confirm(`确定回滚到 v${v.version}？`)) return;
    try {
      await rollbackSkill(skill.id!, v.version);
      toast.success(`已回滚到 v${v.version}`);
      onClose();
    } catch (e: any) { toast.error(e.message || '回滚失败'); }
  };

  if (!skill) return null;

  return (
    <Dialog open={!!skill} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>版本历史 — {skill.displayName || skill.name}</DialogTitle>
          <DialogDescription>当前版本 v{skill.version}</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2Icon className="w-6 h-6 animate-spin" />
          </div>
        ) : versions.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">暂无版本记录</div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {versions.map(v => (
              <div key={v.id} className="flex items-center justify-between p-3 rounded-lg border">
                <div>
                  <div className="font-medium text-sm">v{v.version}</div>
                  {v.changelog && <div className="text-xs text-muted-foreground">{v.changelog}</div>}
                  <div className="text-xs text-muted-foreground">{new Date(v.createdAt).toLocaleString()}</div>
                </div>
                <Button variant="outline" size="sm" onClick={() => handleRollback(v)}>
                  <HistoryIcon className="w-3 h-3 mr-1" />回滚
                </Button>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
