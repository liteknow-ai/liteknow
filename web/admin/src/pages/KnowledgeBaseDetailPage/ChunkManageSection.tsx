import React from 'react';
import { motion } from 'framer-motion';
import {
  LayersIcon,
  Edit3Icon,
  Trash2Icon,
  RefreshCwIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  SearchIcon,
  FileTextIcon,
  ClockIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  Settings2Icon,
  SaveIcon,
  XIcon,
  HashIcon,
  BarChart3Icon,
  FilterIcon,
  Loader2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { showConfirm } from '@/lib/confirm';
import { listChunks, updateChunk, deleteChunkApi, batchDeleteChunksApi, listDocuments } from '@/api/knowledge';
import type { KbChunkItem } from '@/api/knowledge';
import type { KbDocument } from '@/api/knowledge';

// 切片数据类型
interface IChunk {
  id: string;
  documentId: string;
  documentName: string;
  content: string;
  index: number;
  tokenCount: number;
  charCount: number;
  status: 'active' | 'disabled' | 'error';
  createdAt: string;
  updatedAt: string;
  keywords: string[];
  score?: number;
}

// 文档类型
interface IDocument {
  id: string;
  name: string;
  type: string;
  chunkCount: number;
}

interface Props {
  knowledgeBaseId: string;
}

export default function ChunkManageSection({ knowledgeBaseId }: Props) {
  const [chunks, setChunks] = React.useState<IChunk[]>([]);
  const [documents, setDocuments] = React.useState<IDocument[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = React.useState<string>('all');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [expandedChunks, setExpandedChunks] = React.useState<Set<string>>(new Set());
  const [editingChunk, setEditingChunk] = React.useState<IChunk | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = React.useState(false);
  const [selectedChunks, setSelectedChunks] = React.useState<Set<string>>(new Set());
  const [chunkTotal, setChunkTotal] = React.useState(0);
  const [page] = React.useState(1);

  const fetchChunks = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listChunks(knowledgeBaseId, {
        page,
        size: 50,
        documentId: selectedDocId === 'all' ? undefined : selectedDocId,
        keyword: searchQuery || undefined,
      });
      const mapped: IChunk[] = (result.records || []).map((item: KbChunkItem) => ({
        id: item.id,
        documentId: item.documentId,
        documentName: item.documentName,
        content: item.content,
        index: item.chunkIndex,
        tokenCount: item.tokenCount,
        charCount: item.charCount,
        status: (item.status === 'active' ? 'active' : item.status === 'disabled' ? 'disabled' : 'error') as IChunk['status'],
        createdAt: item.createdAt,
        updatedAt: item.createdAt,
        keywords: [],
        score: undefined,
      }));
      setChunks(mapped);
      setChunkTotal(result.total);
    } catch (err) {
      console.error('加载切片失败:', err);
      setError('加载切片数据失败');
      setChunks([]);
    } finally {
      setLoading(false);
    }
  }, [knowledgeBaseId, page, selectedDocId, searchQuery]);

  const fetchDocuments = React.useCallback(async () => {
    try {
      const result = await listDocuments(knowledgeBaseId, 1, 100);
      const mapped: IDocument[] = (result.records || []).map((doc: KbDocument) => ({
        id: doc.id,
        name: doc.name,
        type: doc.type,
        chunkCount: 0,
      }));
      setDocuments(mapped);
    } catch {
      // 文档列表加载失败不影响核心功能
    }
  }, [knowledgeBaseId]);

  React.useEffect(() => {
    fetchChunks();
  }, [fetchChunks]);

  React.useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // 过滤切片
  const filteredChunks = chunks.filter((chunk) => {
    const matchDoc = selectedDocId === 'all' || chunk.documentId === selectedDocId;
    const matchSearch =
      searchQuery === '' ||
      chunk.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      chunk.keywords.some((k) => k.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchDoc && matchSearch;
  });

  // 统计数据
  const stats = {
    totalChunks: chunkTotal || chunks.length,
    totalTokens: chunks.reduce((sum, c) => sum + c.tokenCount, 0),
    avgTokens: Math.round(chunks.reduce((sum, c) => sum + c.tokenCount, 0) / (chunks.length || 1)),
    activeChunks: chunks.filter((c) => c.status === 'active').length,
    errorChunks: chunks.filter((c) => c.status === 'error').length,
  };

  // 切换展开状态
  const toggleExpand = (chunkId: string) => {
    const newSet = new Set(expandedChunks);
    if (newSet.has(chunkId)) {
      newSet.delete(chunkId);
    } else {
      newSet.add(chunkId);
    }
    setExpandedChunks(newSet);
  };

  // 保存编辑
  const handleSaveEdit = async () => {
    if (!editingChunk) return;
    try {
      await updateChunk(editingChunk.id, {
        content: editingChunk.content,
        status: editingChunk.status,
        keywords: editingChunk.keywords,
      });
      setChunks((prev) =>
        prev.map((c) =>
          c.id === editingChunk.id
            ? { ...editingChunk, updatedAt: new Date().toISOString() }
            : c
        )
      );
      setIsEditDialogOpen(false);
      setEditingChunk(null);
      toast.success('切片内容已更新');
    } catch {
      toast.error('更新切片失败');
    }
  };

  // 删除切片
  const handleDeleteChunk = async (chunkId: string) => {
    if (await showConfirm('确定要删除这个切片吗？删除后不可恢复。')) {
      try {
        await deleteChunkApi(chunkId);
        setChunks((prev) => prev.filter((c) => c.id !== chunkId));
        toast.success('切片已删除');
      } catch {
        toast.error('删除切片失败');
      }
    }
  };

  // 批量删除
  const handleBatchDelete = async () => {
    if (selectedChunks.size === 0) return;
    if (await showConfirm(`确定要删除选中的 ${selectedChunks.size} 个切片吗？`)) {
      try {
        await batchDeleteChunksApi(Array.from(selectedChunks));
        setChunks((prev) => prev.filter((c) => !selectedChunks.has(c.id)));
        setSelectedChunks(new Set());
        toast.success(`已删除 ${selectedChunks.size} 个切片`);
      } catch {
        toast.error('批量删除失败');
      }
    }
  };

  // 切换切片状态
  const toggleChunkStatus = async (chunkId: string) => {
    const chunk = chunks.find((c) => c.id === chunkId);
    if (!chunk) return;
    const newStatus = chunk.status === 'active' ? 'disabled' : 'active';
    try {
      await updateChunk(chunkId, { status: newStatus });
      setChunks((prev) =>
        prev.map((c) =>
          c.id === chunkId ? { ...c, status: newStatus as IChunk['status'] } : c
        )
      );
      toast.success('切片状态已更新');
    } catch {
      toast.error('更新切片状态失败');
    }
  };

  // 重新解析
  const handleReparse = (_chunkId: string) => {
    toast.info('重新解析功能暂未实现');
  };

  // 切换选择
  const toggleSelect = (chunkId: string) => {
    const newSet = new Set(selectedChunks);
    if (newSet.has(chunkId)) {
      newSet.delete(chunkId);
    } else {
      newSet.add(chunkId);
    }
    setSelectedChunks(newSet);
  };

  // 全选/取消全选
  const toggleSelectAll = () => {
    if (selectedChunks.size === filteredChunks.length) {
      setSelectedChunks(new Set());
    } else {
      setSelectedChunks(new Set(filteredChunks.map((c) => c.id)));
    }
  };

  // 获取状态徽章
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return <Badge variant="default" className="bg-success hover:bg-success gap-1"><CheckCircleIcon className="w-3 h-3" />生效</Badge>;
      case 'disabled':
        return <Badge variant="secondary" className="gap-1"><XIcon className="w-3 h-3" />禁用</Badge>;
      case 'error':
        return <Badge variant="destructive" className="gap-1"><AlertCircleIcon className="w-3 h-3" />错误</Badge>;
      default:
        return <Badge variant="outline">未知</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* 统计卡片 */}
      <div className="grid grid-cols-4 gap-4">
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <LayersIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-semibold">{stats.totalChunks}</p>
                <p className="text-xs text-muted-foreground">总切片数</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
                <HashIcon className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-semibold">{stats.totalTokens.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">总Token数</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
                <BarChart3Icon className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-semibold">{stats.avgTokens}</p>
                <p className="text-xs text-muted-foreground">平均Token数</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-orange-50 flex items-center justify-center">
                <AlertCircleIcon className="w-5 h-5 text-orange-600" />
              </div>
              <div>
                <p className="text-2xl font-semibold">{stats.errorChunks}</p>
                <p className="text-xs text-muted-foreground">异常切片</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 切片列表 */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">切片列表 {chunkTotal > 0 && <span className="text-muted-foreground font-normal">({chunkTotal})</span>}</CardTitle>
            <div className="flex items-center gap-2">
              {selectedChunks.size > 0 && (
                <Button variant="destructive" size="sm" onClick={handleBatchDelete}>
                  <Trash2Icon className="w-4 h-4 mr-2" />
                  删除选中 ({selectedChunks.size})
                </Button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 mt-4">
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="搜索切片内容或关键词..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={selectedDocId} onValueChange={setSelectedDocId}>
              <SelectTrigger className="w-48">
                <FilterIcon className="w-4 h-4 mr-2" />
                <SelectValue placeholder="选择文档" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部文档</SelectItem>
                {documents.map((doc) => (
                  <SelectItem key={doc.id} value={doc.id}>
                    {doc.name} ({doc.chunkCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={toggleSelectAll}>
              {selectedChunks.size === filteredChunks.length && filteredChunks.length > 0 ? '取消全选' : '全选'}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {loading ? (
              <div className="text-center py-12 text-muted-foreground">
                <Loader2Icon className="w-8 h-8 mx-auto mb-3 animate-spin" />
                <p>加载切片数据...</p>
              </div>
            ) : error ? (
              <div className="text-center py-12 text-muted-foreground">
                <AlertCircleIcon className="w-12 h-12 mx-auto mb-3 text-destructive" />
                <p className="text-destructive mb-2">{error}</p>
                <Button variant="outline" size="sm" onClick={fetchChunks}>
                  重新加载
                </Button>
              </div>
            ) : filteredChunks.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <LayersIcon className="w-12 h-12 mx-auto mb-3 text-muted" />
                <p>暂无切片数据</p>
              </div>
            ) : (
              filteredChunks.map((chunk) => (
                <motion.div
                  key={chunk.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="group border border-border rounded-lg p-4 hover:border-primary/50 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedChunks.has(chunk.id)}
                      onChange={() => toggleSelect(chunk.id)}
                      className="mt-1 w-4 h-4 rounded border-input"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <FileTextIcon className="w-4 h-4 text-muted-foreground" />
                          <span className="text-sm font-medium">{chunk.documentName}</span>
                          <span className="text-xs text-muted-foreground">· 切片 #{chunk.index}</span>
                          {getStatusBadge(chunk.status)}
                          {chunk.score && (
                            <Badge variant="outline" className="text-xs gap-1">
                              <PercentIcon className="w-3 h-3" />
                              {(chunk.score * 100).toFixed(0)}%
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => toggleExpand(chunk.id)}
                          >
                            {expandedChunks.has(chunk.id) ? (
                              <ChevronDownIcon className="w-4 h-4" />
                            ) : (
                              <ChevronRightIcon className="w-4 h-4" />
                            )}
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <Settings2Icon className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditingChunk(chunk);
                                  setIsEditDialogOpen(true);
                                }}
                              >
                                <Edit3Icon className="w-4 h-4 mr-2" />
                                编辑内容
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => toggleChunkStatus(chunk.id)}>
                                {chunk.status === 'active' ? (
                                  <><XIcon className="w-4 h-4 mr-2" />禁用切片</>
                                ) : (
                                  <><CheckCircleIcon className="w-4 h-4 mr-2" />启用切片</>
                                )}
                              </DropdownMenuItem>
                              {chunk.status === 'error' && (
                                <DropdownMenuItem onClick={() => handleReparse(chunk.id)}>
                                  <RefreshCwIcon className="w-4 h-4 mr-2" />
                                  重新解析
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => handleDeleteChunk(chunk.id)}
                              >
                                <Trash2Icon className="w-4 h-4 mr-2" />
                                删除切片
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      <p className={`text-sm text-muted-foreground ${expandedChunks.has(chunk.id) ? '' : 'line-clamp-2'}`}>
                        {chunk.content}
                      </p>
                      {expandedChunks.has(chunk.id) && (
                        <div className="mt-3 pt-3 border-t border-border space-y-2">
                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <HashIcon className="w-3 h-3" />
                              {chunk.tokenCount} tokens
                            </span>
                            <span className="flex items-center gap-1">
                              <FileTextIcon className="w-3 h-3" />
                              {chunk.charCount} 字符
                            </span>
                            <span className="flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              {new Date(chunk.updatedAt).toLocaleString()}
                            </span>
                          </div>
                          {chunk.keywords.length > 0 && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-muted-foreground">关键词：</span>
                              {chunk.keywords.map((kw) => (
                                <Badge key={kw} variant="secondary" className="text-xs">
                                  {kw}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* 编辑切片对话框 */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>编辑切片内容</DialogTitle>
            <DialogDescription>
              {editingChunk && `${editingChunk.documentName} - 切片 #${editingChunk.index}`}
            </DialogDescription>
          </DialogHeader>
          {editingChunk && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>切片内容</Label>
                <Textarea
                  value={editingChunk.content}
                  onChange={(e) => setEditingChunk({ ...editingChunk, content: e.target.value })}
                  rows={10}
                  className="resize-none"
                />
              </div>
              <div className="space-y-2">
                <Label>关键词（用逗号分隔）</Label>
                <Input
                  value={editingChunk.keywords.join(', ')}
                  onChange={(e) =>
                    setEditingChunk({
                      ...editingChunk,
                      keywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean),
                    })
                  }
                  placeholder="输入关键词，用逗号分隔"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSaveEdit}>
              <SaveIcon className="w-4 h-4 mr-2" />
              保存修改
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
