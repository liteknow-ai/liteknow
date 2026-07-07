import React from 'react';
import { motion } from 'framer-motion';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from '@/hooks/use-translation';
import { toast } from 'sonner';
import {
  DatabaseIcon,
  FileTextIcon,
  LayersIcon,
  PlusIcon,
  MoreVerticalIcon,
  ClockIcon,
  CheckCircle2Icon,
  Loader2Icon,
  AlertCircleIcon,
  FlaskConicalIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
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
import PageHeader from '@/components/shared/PageHeader';
import { SearchBar } from '@/components/shared';
import { CanEdit, GuestModeNotice } from '@/components/permission';
import { IKnowledgeBase } from '@/data/mock-data';
import { listSpaces, createSpace, deleteSpace, updateSpace } from '@/api/knowledge';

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

const KnowledgeBasePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [knowledgeBases, setKnowledgeBases] = React.useState<IKnowledgeBase[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedCategory, setSelectedCategory] = React.useState('全部');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false);
  const [isRenameDialogOpen, setIsRenameDialogOpen] = React.useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = React.useState(false);
  const [editingKb, setEditingKb] = React.useState<IKnowledgeBase | null>(null);
  const [newKbName, setNewKbName] = React.useState('');
  const [newKbDescription, setNewKbDescription] = React.useState('');

  React.useEffect(() => {
    const fetchKnowledgeBases = async () => {
      try {
        setLoading(true);
        const res = await listSpaces(1, 100);
        // 响应拦截器已解包，res 直接是数据（数组或分页对象）
        const records = Array.isArray(res) ? res : (res.records || []);
        if (records.length >= 0) {
          const mappedData: IKnowledgeBase[] = records.map((space: any) => ({
            id: String(space.id),
            name: space.name,
            description: space.description || '',
            documentCount: space.docCount || 0,
            chunkCount: space.chunkCount || 0,
            category: '产品知识',
            status: space.status === 1 ? 'ready' : 'parsing',
            visibility: 'private' as const,
            members: [],
            ownerId: String(space.userId || space.creatorId || '0'),
            createdAt: space.createdAt || space.createTime || new Date().toISOString(),
            updatedAt: space.updatedAt || space.updateTime || new Date().toISOString(),
          }));
          setKnowledgeBases(mappedData);
        }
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
    const matchCategory = selectedCategory === '全部' || (kb as any).category === selectedCategory;
    return matchSearch && matchCategory;
  });

  const totalDocs = knowledgeBases.reduce((sum, kb) => sum + (kb.documentCount || 0), 0);
  const totalChunks = knowledgeBases.reduce((sum, kb) => sum + ((kb as any).chunkCount || 0), 0);

  const handleCreateKb = async () => {
    if (!newKbName.trim()) return;
    try {
      const res = await createSpace({
        name: newKbName,
        parentId: null,
        creatorId: 'user-001',
        permissionStrategy: 'private',
        status: 1,
      });
      // 响应拦截器已解包，res 直接是创建的知识库对象
      if (res && res.id) {
        const newKb: IKnowledgeBase = {
          id: res.id,
          name: res.name,
          description: newKbDescription,
          documentCount: 0,
          chunkCount: 0,
          category: selectedCategory === '全部' ? '产品知识' : selectedCategory,
          status: 'ready',
          visibility: 'private',
          members: [],
          ownerId: res.creatorId,
          createdAt: res.createTime,
          updatedAt: res.updateTime,
        };
        setKnowledgeBases([...knowledgeBases, newKb]);
        toast.success(t('knowledge.createSuccess') || '知识库创建成功');
      }
    } catch (error) {
      toast.error(t('knowledge.createError') || '创建知识库失败');
    }
    setNewKbName('');
    setNewKbDescription('');
    setIsCreateDialogOpen(false);
  };

  const handleDeleteKb = async () => {
    if (!editingKb) return;
    try {
      await deleteSpace(editingKb.id);
      setKnowledgeBases(knowledgeBases.filter((kb) => kb.id !== editingKb.id));
      toast.success(t('knowledge.deleteSuccess') || '知识库删除成功');
    } catch (error) {
      toast.error(t('knowledge.deleteError') || '删除知识库失败');
    }
    setEditingKb(null);
    setIsDeleteDialogOpen(false);
  };

  const handleRenameKb = async () => {
    if (!editingKb || !newKbName.trim()) return;
    try {
      await updateSpace(editingKb.id, { name: newKbName, description: newKbDescription } as any);
      setKnowledgeBases(knowledgeBases.map((kb) =>
        kb.id === editingKb.id ? { ...kb, name: newKbName, description: newKbDescription } : kb
      ));
      toast.success(t('knowledge.updateSuccess') || '修改成功');
    } catch (error) {
      toast.error(t('knowledge.updateError') || '修改失败');
    }
    setNewKbName('');
    setNewKbDescription('');
    setEditingKb(null);
    setIsRenameDialogOpen(false);
  };

  const openRenameDialog = (kb: IKnowledgeBase, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingKb(kb);
    setNewKbName(kb.name);
    setNewKbDescription(kb.description || '');
    setIsRenameDialogOpen(true);
  };

  const openDeleteDialog = (kb: IKnowledgeBase, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingKb(kb);
    setIsDeleteDialogOpen(true);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ready':
        return (
          <span className="flex items-center gap-1 text-xs text-success">
            <CheckCircle2Icon className="w-3.5 h-3.5" />
            {t('common.running') || '就绪'}
          </span>
        );
      case 'parsing':
        return (
          <span className="flex items-center gap-1 text-xs text-warning">
            <Loader2Icon className="w-3.5 h-3.5 animate-spin" />
            {t('knowledge.parsing') || '处理中'}
          </span>
        );
      case 'error':
        return (
          <span className="flex items-center gap-1 text-xs text-destructive">
            <AlertCircleIcon className="w-3.5 h-3.5" />
            {t('common.error') || '异常'}
          </span>
        );
      default:
        return null;
    }
  };

  const getCategoryColor = (category: string) => {
    const colors: Record<string, string> = {
      '产品知识': 'bg-blue-50 text-blue-600',
      '销售知识': 'bg-green-50 text-green-600',
      '客服知识': 'bg-purple-50 text-purple-600',
      '人事知识': 'bg-orange-50 text-orange-600',
      '财务知识': 'bg-pink-50 text-pink-600',
    };
    return colors[category] || 'bg-gray-50 text-gray-600';
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 游客模式提示 */}
      <GuestModeNotice />

      {/* 页面头部 */}
      <PageHeader
        title={t('knowledge.title') || '知识库管理'}
        description={t('knowledge.kbDocChunkSummary') || `共 ${knowledgeBases.length} 个知识库，${totalDocs} 个文档，${totalChunks} 个知识块`}
        icon={<DatabaseIcon className="w-6 h-6 text-primary-foreground" />}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => navigate('/recall-test')} className="gap-2">
              <FlaskConicalIcon className="w-4 h-4" />
              {t('knowledge.recallTest') || '召回测试'}
            </Button>
            <CanEdit>
              <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
                <PlusIcon className="w-4 h-4" />
                {t('knowledge.createKb') || '新建知识库'}
              </Button>
            </CanEdit>
          </div>
        }
      />

      {/* 搜索 */}
      <SearchBar
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={t('knowledge.searchKb') || '搜索知识库...'}
        className="max-w-md"
      />

      {/* 知识库卡片网格 */}
      {filteredKbs.length === 0 ? (
        <motion.div
          variants={itemVariants}
          className="flex flex-col items-center justify-center py-16 text-muted-foreground"
        >
          <DatabaseIcon className="w-12 h-12 mb-4 opacity-50" />
          <p className="text-sm">{searchQuery ? (t('knowledge.noMatchKb') || '未找到匹配的知识库') : (t('knowledge.noKb') || '暂无知识库')}</p>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredKbs.map((kb, index) => (
            <motion.div
              key={kb.id}
              variants={itemVariants}
              transition={{ delay: index * 0.05 }}
            >
              <Link to={`/knowledge/${kb.id}`} className="block">
                <Card className="group hover:shadow-md transition-all duration-200 border-border/50 hover:border-border cursor-pointer">
                  <CardContent className="p-5 overflow-hidden">
                  {/* 卡片头部 */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex-1 min-w-0 overflow-hidden">
                      <h3 className="font-medium text-foreground truncate">{kb.name}</h3>
                      {kb.description && (
                        <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
                          {kb.description}
                        </p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 ml-2 opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MoreVerticalIcon className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <CanEdit>
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); openRenameDialog(kb, e); }}>
                            {t('common.edit') || '重命名'}
                          </DropdownMenuItem>
                        </CanEdit>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); navigate(`/knowledge/${kb.id}?tab=settings`); }}>
                          {t('knowledge.permissionManage') || '权限管理'}
                        </DropdownMenuItem>
                        <CanEdit>
                          <DropdownMenuItem className="text-destructive" onClick={(e) => { e.stopPropagation(); openDeleteDialog(kb, e); }}>
                            {t('common.delete') || '删除'}
                          </DropdownMenuItem>
                        </CanEdit>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* 统计信息 */}
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <FileTextIcon className="w-4 h-4" />
                      {kb.documentCount || 0} {t('knowledge.documents') || '文档'}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <LayersIcon className="w-4 h-4" />
                      {(kb as any).chunkCount || 0} {t('knowledge.chunks') || '知识块'}
                    </span>
                  </div>

                  {/* 底部信息 */}
                  <div className="flex items-center justify-between pt-3 mt-3 border-t border-border/50">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ClockIcon className="w-3.5 h-3.5" />
                      {t('knowledge.updatedAt') || '更新于'} {kb.updatedAt ? formatDate(kb.updatedAt) : '-'}
                    </span>
                    {getStatusBadge((kb as any).status || 'ready')}
                  </div>

                  </CardContent>
                </Card>
              </Link>
            </motion.div>
          ))}
        </div>
      )}

      {/* 新建知识库对话框 */}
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

      {/* 编辑知识库对话框 */}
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

      {/* 删除知识库对话框 */}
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
    </motion.div>
  );
};

export default KnowledgeBasePage;
