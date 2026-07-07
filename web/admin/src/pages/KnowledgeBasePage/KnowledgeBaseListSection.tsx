import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import { toast } from 'sonner';
import {
  PlusIcon,
  SearchIcon,
  MoreVerticalIcon,
  Edit3Icon,
  Trash2Icon,
  DatabaseIcon,
  ShieldIcon,
  FileTextIcon,
  LayersIcon,
  ClockIcon,
  CheckCircle2Icon,
  Loader2Icon,
  AlertCircleIcon,
  ArrowRightIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { IKnowledgeBase } from '@/data/mock-data';
import { listSpaces, createSpace, updateSpace, deleteSpace } from '@/api/knowledge';

// 扩展知识库类型
type ExtendedKnowledgeBase = IKnowledgeBase & {
  category?: string;
  chunkCount?: number;
  status?: 'ready' | 'processing' | 'error';
};

interface IKnowledgeBaseListSectionProps {
  selectedKbId: string | null;
  onSelectKb: (id: string) => void;
  onOpenPermission?: () => void;
}

const categoryColors: Record<string, { bg: string; text: string; border: string }> = {
  产品知识: { bg: 'bg-blue-50', text: 'text-blue-600', border: 'border-blue-200' },
  销售知识: { bg: 'bg-green-50', text: 'text-green-600', border: 'border-green-200' },
  客服知识: { bg: 'bg-purple-50', text: 'text-purple-600', border: 'border-purple-200' },
  人事知识: { bg: 'bg-orange-50', text: 'text-orange-600', border: 'border-orange-200' },
  财务知识: { bg: 'bg-pink-50', text: 'text-pink-600', border: 'border-pink-200' },
};

const getCategoryStyle = (category: string) => {
  return categoryColors[category] || { bg: 'bg-muted/50', text: 'text-muted-foreground', border: 'border-border' };
};

export default function KnowledgeBaseListSection({
  selectedKbId,
  onSelectKb,
  onOpenPermission,
}: IKnowledgeBaseListSectionProps) {
  const { t } = useTranslation();
  const [knowledgeBases, setKnowledgeBases] = React.useState<ExtendedKnowledgeBase[]>([]);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState('全部');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false);
  const [isRenameDialogOpen, setIsRenameDialogOpen] = React.useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false);
  const [newKbName, setNewKbName] = React.useState('');
  const [newKbDescription, setNewKbDescription] = React.useState('');
  const [editingKb, setEditingKb] = React.useState<IKnowledgeBase | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const fetchKnowledgeBases = async () => {
      try {
        setLoading(true);
        const data = await listSpaces(1, 100);
        // 后端返回 IPage 结构：{ records: [], total, size, current, pages }
        // 或直接返回数组（通过 axios 拦截器解包 Result）
        const spaces = data && (data as any).records ? (data as any).records : (Array.isArray(data) ? data : []);
        const mappedData: ExtendedKnowledgeBase[] = spaces.map((space: any) => ({
          id: String(space.id),
          name: space.name,
          description: space.description || '',
          documentCount: space.docCount || 0,
          chunkCount: space.chunkCount || 0,
          category: space.category || '产品知识',
          status: space.status === 1 ? 'ready' : 'processing' as const,
          visibility: 'private' as const,
          members: [],
          ownerId: String(space.userId || space.creatorId),
          createdAt: space.createdAt || space.createTime || new Date().toISOString(),
          updatedAt: space.updatedAt || space.updateTime || new Date().toISOString(),
        }));
        setKnowledgeBases(mappedData);
      } catch (error) {
        toast.error(t('knowledge.fetchError') || '获取知识库列表失败');
      } finally {
        setLoading(false);
      }
    };
    fetchKnowledgeBases();
  }, []);

  const categories = ['全部', '产品知识', '销售知识', '客服知识', '人事知识', '财务知识'];

  const filteredKbs = knowledgeBases.filter((kb) => {
    const matchSearch = kb.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchCategory = selectedCategory === '全部' || kb.category === selectedCategory;
    return matchSearch && matchCategory;
  });

  const totalDocs = knowledgeBases.reduce((sum, kb) => sum + (kb.documentCount || 0), 0);
  const totalChunks = knowledgeBases.reduce((sum, kb) => sum + (kb.chunkCount || 0), 0);

  const handleCreateKb = async () => {
    if (!newKbName.trim()) return;
    try {
      const res = await createSpace({
        name: newKbName,
        description: newKbDescription,
        parentId: null,
        creatorId: '0',
        permissionStrategy: 'private',
        status: 1,
      } as any);
      const newKb: ExtendedKnowledgeBase = {
        id: String(res.id),
        name: res.name,
        description: res.description || newKbDescription,
        documentCount: 0,
        chunkCount: 0,
        category: '产品知识',
        createdAt: res.createdAt || new Date().toISOString(),
        updatedAt: res.updatedAt || new Date().toISOString(),
        visibility: 'private',
        ownerId: String(res.userId || res.creatorId || '0'),
        members: [],
        folders: [],
        status: 'ready',
      };
      setKnowledgeBases([...knowledgeBases, newKb]);
      toast.success(t('knowledge.createSuccess') || '知识库创建成功');
    } catch (error) {
      toast.error(t('knowledge.createError') || '创建知识库失败');
    }
    setNewKbName('');
    setNewKbDescription('');
    setIsCreateDialogOpen(false);
  };

  const handleRenameKb = async () => {
    if (!editingKb || !newKbName.trim()) return;
    try {
      await updateSpace(editingKb.id, { name: newKbName, description: newKbDescription });
      const updated = knowledgeBases.map((kb) =>
        kb.id === editingKb.id ? { ...kb, name: newKbName, description: newKbDescription, updatedAt: new Date().toISOString() } : kb
      );
      setKnowledgeBases(updated);
      toast.success(t('knowledge.updateSuccess') || '修改成功');
    } catch (error) {
      toast.error(t('knowledge.updateError') || '修改知识库失败');
    }
    setNewKbName('');
    setNewKbDescription('');
    setEditingKb(null);
    setIsRenameDialogOpen(false);
  };

  const handleDeleteKb = async () => {
    if (!editingKb) return;
    try {
      await deleteSpace(editingKb.id);
      const updated = knowledgeBases.filter((kb) => kb.id !== editingKb.id);
      setKnowledgeBases(updated);
      if (selectedKbId === editingKb.id) {
        onSelectKb('');
      }
      toast.success(t('knowledge.deleteSuccess') || '知识库删除成功');
    } catch (error) {
      toast.error(t('knowledge.deleteError') || '删除知识库失败');
    }
    setEditingKb(null);
    setIsDeleteDialogOpen(false);
  };

  const openRenameDialog = (kb: ExtendedKnowledgeBase) => {
    setEditingKb(kb);
    setNewKbName(kb.name);
    setNewKbDescription(kb.description || '');
    setIsRenameDialogOpen(true);
  };

  const openDeleteDialog = (kb: ExtendedKnowledgeBase) => {
    setEditingKb(kb);
    setIsDeleteDialogOpen(true);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'ready':
        return <CheckCircle2Icon className="w-3.5 h-3.5 text-success" />;
      case 'processing':
        return <Loader2Icon className="w-3.5 h-3.5 text-warning animate-spin" />;
      case 'error':
        return <AlertCircleIcon className="w-3.5 h-3.5 text-destructive" />;
      default:
        return <CheckCircle2Icon className="w-3.5 h-3.5 text-success" />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'ready':
        return t('common.running') || '就绪';
      case 'processing':
        return t('knowledge.parsing') || '处理中';
      case 'error':
        return t('common.error') || '异常';
      default:
        return t('common.running') || '就绪';
    }
  };

  const getStatusTextColor = (status: string) => {
    switch (status) {
      case 'ready':
        return 'text-success';
      case 'processing':
        return 'text-warning';
      case 'error':
        return 'text-destructive';
      default:
        return 'text-success';
    }
  };

  return (
    <section className="w-full">
      {/* 页面头部 */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{t('knowledge.title') || '知识库管理'}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t('knowledge.kbDocChunkSummary') || `共 ${knowledgeBases.length} 个知识库，${totalDocs} 个文档，${totalChunks} 个知识块`}
          </p>
        </div>
        <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
          <PlusIcon className="w-4 h-4" />
          {t('knowledge.createKb') || '新建知识库'}
        </Button>
      </div>

      {/* 搜索和筛选 */}
      <div className="flex items-center gap-4 mb-6">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t('knowledge.searchKb') || '搜索知识库...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {categories.map((category) => (
            <Button
              key={category}
              variant={selectedCategory === category ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSelectedCategory(category)}
              className={`h-8 px-3 ${
                selectedCategory === category
                  ? ''
                  : 'border-border hover:bg-accent'
              }`}
            >
              {category}
            </Button>
          ))}
        </div>
      </div>

      {/* 卡片网格 */}
      <AnimatePresence mode="popLayout">
        {filteredKbs.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center py-16 text-muted-foreground"
          >
            <DatabaseIcon className="w-12 h-12 mb-4 opacity-30" />
            <p className="text-sm">{searchQuery ? (t('knowledge.noMatchKb') || '未找到匹配的知识库') : (t('knowledge.noKb') || '暂无知识库')}</p>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(filteredKbs as ExtendedKnowledgeBase[]).map((kb, index) => {
              const categoryStyle = getCategoryStyle(kb.category || '');
              return (
                <motion.div
                  key={kb.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: index * 0.05 }}
                >
                  <Card
                    className={`group cursor-pointer transition-all hover:shadow-md ${
                      selectedKbId === kb.id ? 'ring-2 ring-primary ring-offset-2' : ''
                    }`}
                    onClick={() => onSelectKb(kb.id)}
                  >
                    <CardContent className="p-5">
                      {/* 卡片头部 */}
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                            <DatabaseIcon className="w-5 h-5 text-primary" />
                          </div>
                          <div>
                            <h3 className="font-semibold text-foreground">{kb.name}</h3>
                            {kb.category && (
                              <Badge
                                variant="outline"
                                className={`mt-1 text-xs ${categoryStyle.bg} ${categoryStyle.text} ${categoryStyle.border}`}
                              >
                                {kb.category}
                              </Badge>
                            )}
                          </div>
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openRenameDialog(kb)}>
                          <Edit3Icon className="w-4 h-4 mr-2" />
                          {t('common.edit') || '重命名'}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            onSelectKb(kb.id);
                            onOpenPermission?.();
                          }}
                        >
                          <ShieldIcon className="w-4 h-4 mr-2" />
                          {t('knowledge.permissionManage') || '权限管理'}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => openDeleteDialog(kb)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2Icon className="w-4 h-4 mr-2" />
                          {t('common.delete') || '删除'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* 描述 */}
                      {kb.description && (
                        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                          {kb.description}
                        </p>
                      )}

                      {/* 统计信息 */}
                      <div className="flex items-center gap-4 mb-4 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <FileTextIcon className="w-4 h-4" />
                          <span>{kb.documentCount || 0} {t('knowledge.documents') || '文档'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <LayersIcon className="w-4 h-4" />
                          <span>{kb.chunkCount || 0} {t('knowledge.chunks') || '块'}</span>
                        </div>
                      </div>

                      {/* 底部信息 */}
                      <div className="flex items-center justify-between pt-3 border-t border-border">
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <ClockIcon className="w-3.5 h-3.5" />
                          <span>{t('knowledge.updatedAt') || '更新于'} {formatDate(kb.updatedAt)}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {getStatusIcon(kb.status || 'ready')}
                          <span className={`text-xs ${getStatusTextColor(kb.status || 'ready')}`}>
                            {getStatusText(kb.status || 'ready')}
                          </span>
                        </div>
                      </div>

                      {/* 管理链接 */}
                      <div className="mt-3 pt-3 border-t border-border">
                        <button
                          className="flex items-center gap-1 text-sm text-primary hover:text-primary/80 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectKb(kb.id);
                          }}
                        >
                          {t('knowledge.manageKb') || '管理知识库'}
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </AnimatePresence>

      {/* Create Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('knowledge.createKb') || '新建知识库'}</DialogTitle>
            <DialogDescription>{t('knowledge.enterKbNameDesc') || '请输入知识库名称和描述'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('knowledge.kbName') || '知识库名称'}</label>
              <Input
                placeholder={t('knowledge.enterKbName') || '请输入知识库名称'}
                value={newKbName}
                onChange={(e) => setNewKbName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('knowledge.kbDescription') || '知识库描述'}</label>
              <Textarea
                placeholder={t('knowledge.enterKbDesc') || '请输入知识库描述（选填）'}
                value={newKbDescription}
                onChange={(e) => setNewKbDescription(e.target.value)}
                rows={3}
                className="resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleCreateKb} disabled={!newKbName.trim()}>
              {t('common.create') || '创建'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isRenameDialogOpen} onOpenChange={setIsRenameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('knowledge.editKb') || '编辑知识库'}</DialogTitle>
            <DialogDescription>{t('knowledge.editKbDesc') || '修改知识库名称和描述'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('knowledge.kbName') || '知识库名称'}</label>
              <Input
                placeholder={t('knowledge.enterKbName') || '请输入知识库名称'}
                value={newKbName}
                onChange={(e) => setNewKbName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('knowledge.kbDescription') || '知识库描述'}</label>
              <Textarea
                placeholder={t('knowledge.enterKbDesc') || '请输入知识库描述（选填）'}
                value={newKbDescription}
                onChange={(e) => setNewKbDescription(e.target.value)}
                rows={3}
                className="resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRenameDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleRenameKb} disabled={!newKbName.trim()}>
              {t('common.confirm') || '确认'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('knowledge.deleteKb') || '删除知识库'}</DialogTitle>
            <DialogDescription>
              {t('knowledge.confirmDeleteKb') || `确定要删除知识库「${editingKb?.name}」吗？此操作不可恢复。`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button variant="destructive" onClick={handleDeleteKb}>
              {t('common.delete') || '删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
