import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeftIcon,
  FileTextIcon,
  UploadIcon,
  FolderIcon,
  SettingsIcon,
  LayersIcon,
  SearchIcon,
  PlusIcon,
  MoreVerticalIcon,
  Trash2Icon,
  RefreshCwIcon,
  DownloadIcon,
  EyeIcon,
  Edit3Icon,
  CheckCircleIcon,
  XCircleIcon,
  Loader2Icon,
  AlertCircleIcon,
  DatabaseIcon,
  ClockIcon,
  BarChart3Icon,
  GlobeIcon,
  BookOpenIcon,
  MessageCircleIcon,
  ChevronDownIcon,
  ListTodoIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { PageHeader, StatCard } from '@/components/shared';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { IKnowledgeBase } from '@/data/mock-data';
import { getSpace, listDocuments, batchImportDocument, deleteDocument as apiDeleteDocument, retryDocument } from '@/api/knowledge';
import type { KbDocument } from '@/api/knowledge';
import ChunkManageSection from './ChunkManageSection';
import KbSettingsSection from './KbSettingsSection';
import KnowledgeBaseTaskSection from './KnowledgeBaseTaskSection';

// 支持的文件格式
const SUPPORTED_FORMATS = [
  { ext: 'pdf', name: 'PDF', icon: '📄', color: 'text-red-500' },
  { ext: 'doc', name: 'Word', icon: '📝', color: 'text-blue-500' },
  { ext: 'docx', name: 'Word', icon: '📝', color: 'text-blue-500' },
  { ext: 'txt', name: 'TXT', icon: '📃', color: 'text-gray-500' },
  { ext: 'md', name: 'Markdown', icon: '📑', color: 'text-purple-500' },
  { ext: 'xls', name: 'Excel', icon: '📊', color: 'text-green-500' },
  { ext: 'xlsx', name: 'Excel', icon: '📊', color: 'text-green-500' },
  { ext: 'ppt', name: 'PPT', icon: '📽️', color: 'text-orange-500' },
  { ext: 'pptx', name: 'PPT', icon: '📽️', color: 'text-orange-500' },
  { ext: 'csv', name: 'CSV', icon: '📋', color: 'text-teal-500' },
  { ext: 'html', name: 'HTML', icon: '🌐', color: 'text-indigo-500' },
  { ext: 'jpg', name: '图片', icon: '🖼️', color: 'text-purple-500' },
  { ext: 'jpeg', name: '图片', icon: '🖼️', color: 'text-purple-500' },
  { ext: 'png', name: '图片', icon: '🖼️', color: 'text-purple-500' },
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

// 文档类型映射
interface IDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  status: 'pending' | 'parsing' | 'completed' | 'failed';
  parseStatus: number;  // 后端返回的原始状态值
  progress?: number;
  chunkCount?: number;
  createdAt: string;
}

// 格式化文件大小
const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

// 获取文件图标
const getFileIcon = (type: string) => {
  const format = SUPPORTED_FORMATS.find((f) => f.ext === type.toLowerCase());
  return format ? format.icon : '📄';
};

// 获取文件颜色
const getFileColor = (type: string) => {
  const format = SUPPORTED_FORMATS.find((f) => f.ext === type.toLowerCase());
  return format ? format.color : 'text-gray-500';
};

// 状态徽章
const getStatusBadge = (status: string, progress?: number) => {
  switch (status) {
    case 'pending':
      return (
        <Badge variant="outline" className="text-xs flex items-center gap-1">
          <ClockIcon className="w-3 h-3" />
          等待处理
        </Badge>
      );
    case 'parsing':
      return (
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs flex items-center gap-1">
            <Loader2Icon className="w-3 h-3 animate-spin" />
            处理中
          </Badge>
          {progress !== undefined && (
            <span className="text-xs text-muted-foreground">{progress}%</span>
          )}
        </div>
      );
    case 'completed':
      return (
        <Badge variant="default" className="text-xs bg-success hover:bg-success flex items-center gap-1">
          <CheckCircleIcon className="w-3 h-3" />
          已完成
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="destructive" className="text-xs flex items-center gap-1">
          <XCircleIcon className="w-3 h-3" />
          失败
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-xs">
          等待中
        </Badge>
      );
  }
};

export default function KnowledgeBaseDetailPage() {
  const { kbId } = useParams<{ kbId: string }>();
  const navigate = useNavigate();
  const [knowledgeBase, setKnowledgeBase] = useState<IKnowledgeBase | null>(null);
  const [documents, setDocuments] = useState<IDocument[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  // 新增数据源对话框状态
  const [isWikiDialogOpen, setIsWikiDialogOpen] = useState(false);
  const [isWebCrawlDialogOpen, setIsWebCrawlDialogOpen] = useState(false);
  const [isImDocDialogOpen, setIsImDocDialogOpen] = useState(false);

  // Wiki同步状态
  const [wikiUrl, setWikiUrl] = useState('');
  const [wikiToken, setWikiToken] = useState('');
  const [isWikiSyncing, setIsWikiSyncing] = useState(false);

  // 网站抓取状态
  const [crawlUrl, setCrawlUrl] = useState('');
  const [crawlDepth, setCrawlDepth] = useState('1');
  const [isCrawling, setIsCrawling] = useState(false);

  // IM文档同步状态
  const [imPlatform, setImPlatform] = useState<'feishu' | 'wechat' | 'dingtalk'>('feishu');
  const [imToken, setImToken] = useState('');
  const [isImSyncing, setIsImSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState('documents');

  useEffect(() => {
    const fetchData = async () => {
      if (!kbId) return;

      try {
        // 加载知识库详情
        const space = await getSpace(kbId);
        setKnowledgeBase({
          id: String(space.id),
          name: space.name,
          description: (space as any).description || '',
          documentCount: (space as any).docCount || 0,
          createdAt: space.createdAt || new Date().toISOString(),
          updatedAt: space.updatedAt || new Date().toISOString(),
          visibility: 'private',
          members: [],
          ownerId: String(space.userId || (space as any).creatorId || '0'),
          folders: [],
        });

        // 加载文档列表
        const docResult = await listDocuments(kbId, 1, 100);
        const docs: IDocument[] = (docResult.records || []).map((doc: KbDocument) => {
          // parseStatus: 0=未处理, 1=等待处理, 2=已完成, 3=失败
          const parseStatus = doc.parseStatus ?? 0;
          let status: IDocument['status'];
          let progress: number;
          switch (parseStatus) {
            case 0: status = 'pending'; progress = 0; break;
            case 1: status = 'parsing'; progress = 50; break;
            case 2: status = 'completed'; progress = 100; break;
            case 3: status = 'failed'; progress = 0; break;
            default: status = 'pending'; progress = 0;
          }
          return {
            id: doc.id,
            name: doc.name,
            size: doc.fileSize ?? doc.size,
            type: doc.type,
            status,
            parseStatus,
            progress,
            chunkCount: doc.chunkCount,
            createdAt: doc.createdAt,
          };
        });
        setDocuments(docs);
      } catch (error) {
        console.error('加载知识库数据失败:', error);
        toast.error('加载知识库数据失败');
      }
    };
    fetchData();
  }, [kbId]);

  const filteredDocuments = documents.filter((doc) =>
    doc.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const stats = {
    total: documents.length,
    completed: documents.filter((d) => d.status === 'completed').length,
    parsing: documents.filter((d) => d.status === 'parsing').length,
    pending: documents.filter((d) => d.status === 'pending').length,
    failed: documents.filter((d) => d.status === 'failed').length,
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setUploadFiles(Array.from(e.target.files));
    }
  };

  const handleUpload = async () => {
    if (uploadFiles.length === 0 || !kbId) return;
    setIsUploading(true);
    try {
      const result = await batchImportDocument(uploadFiles, kbId);
      toast.success(`成功上传 ${result.successCount} 个文件${result.failCount > 0 ? `，${result.failCount} 个失败` : ''}`);
      // 刷新文档列表
      const docResult = await listDocuments(kbId, 1, 100);
      const docs: IDocument[] = (docResult.records || []).map((doc: KbDocument) => {
        const parseStatus = doc.parseStatus ?? 0;
        let status: IDocument['status'];
        let progress: number;
        switch (parseStatus) {
          case 0: status = 'pending'; progress = 0; break;
          case 1: status = 'parsing'; progress = 50; break;
          case 2: status = 'completed'; progress = 100; break;
          case 3: status = 'failed'; progress = 0; break;
          default: status = 'pending'; progress = 0;
        }
        return {
          id: doc.id,
          name: doc.name,
          size: doc.fileSize ?? doc.size,
          type: doc.type,
          status,
          parseStatus,
          progress,
          chunkCount: doc.chunkCount,
          createdAt: doc.createdAt,
        };
      });
      setDocuments(docs);
      setUploadFiles([]);
      setIsUploadDialogOpen(false);
    } catch (error) {
      toast.error('上传失败，请重试');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (docId: string) => {
    try {
      await apiDeleteDocument(docId);
      setDocuments((prev) => prev.filter((doc) => doc.id !== docId));
      toast.success('文档已删除');
    } catch (error) {
      toast.error('删除失败');
    }
  };

  const handleRetry = async (docId: string) => {
    try {
      await retryDocument(docId);
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === docId ? { ...doc, status: 'parsing' as const, progress: 0 } : doc
        )
      );
      toast.info('重新解析中...');
    } catch (error) {
      toast.error('重试失败');
    }
  };

  if (!knowledgeBase) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <AlertCircleIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-lg font-medium text-foreground">知识库不存在</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate('/knowledge')}>
            返回知识库列表
          </Button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="w-full space-y-6"
    >
      {/* 页面头部 */}
      <section className="w-full">
        <PageHeader
          title={knowledgeBase.name}
          description={`${knowledgeBase.description || '暂无描述'} · ${knowledgeBase.documentCount || 0} 个文档 · 创建于 ${new Date(knowledgeBase.createdAt).toLocaleDateString('zh-CN')}`}
          onBack={() => navigate('/knowledge')}
          actions={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={async () => {
                if (!kbId) return;
                try {
                  const docResult = await listDocuments(kbId, 1, 100);
                  const docs: IDocument[] = (docResult.records || []).map((doc: KbDocument) => {
                    const parseStatus = doc.parseStatus ?? 0;
                    let status: IDocument['status'];
                    let progress: number;
                    switch (parseStatus) {
                      case 0: status = 'pending'; progress = 0; break;
                      case 1: status = 'parsing'; progress = 50; break;
                      case 2: status = 'completed'; progress = 100; break;
                      case 3: status = 'failed'; progress = 0; break;
                      default: status = 'pending'; progress = 0;
                    }
                    return {
                      id: doc.id,
                      name: doc.name,
                      size: doc.fileSize ?? doc.size,
                      type: doc.type,
                      status,
                      parseStatus,
                      progress,
                      chunkCount: doc.chunkCount,
                      createdAt: doc.createdAt,
                    };
                  });
                  setDocuments(docs);
                  toast.success('文档列表已刷新');
                } catch (error) {
                  toast.error('刷新失败');
                }
              }} title="刷新状态">
                <RefreshCwIcon className="w-4 h-4" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button className="gap-2">
                    <PlusIcon className="w-4 h-4" />
                    导入文档
                    <ChevronDownIcon className="w-3 h-3 ml-1" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setIsUploadDialogOpen(true)}>
                  <UploadIcon className="w-4 h-4 mr-2" />
                  本地上传
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsWikiDialogOpen(true)}>
                  <BookOpenIcon className="w-4 h-4 mr-2" />
                  从Wiki同步
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsWebCrawlDialogOpen(true)}>
                  <GlobeIcon className="w-4 h-4 mr-2" />
                  抓取网站数据
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsImDocDialogOpen(true)}>
                  <MessageCircleIcon className="w-4 h-4 mr-2" />
                  同步IM文档
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" size="icon" onClick={() => setActiveTab('settings')}>
              <SettingsIcon className="w-4 h-4" />
            </Button>
            </div>
          }
        />
      </section>

      {/* 文档统计 - 紧凑一行 */}
      <section className="w-full flex items-center gap-4">
        <div className="flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg">
          <FileTextIcon className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">{stats.total}</span>
          <span className="text-xs text-muted-foreground">文档</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 bg-success/10 rounded-lg">
          <CheckCircleIcon className="w-4 h-4 text-success" />
          <span className="text-sm font-medium text-success">{stats.completed}</span>
          <span className="text-xs text-muted-foreground">完成</span>
        </div>
        {stats.parsing > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 bg-warning/10 rounded-lg">
            <Loader2Icon className="w-4 h-4 text-warning animate-spin" />
            <span className="text-sm font-medium text-warning">{stats.parsing}</span>
            <span className="text-xs text-muted-foreground">处理中</span>
          </div>
        )}
        {stats.pending > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 bg-muted/30 rounded-lg">
            <ClockIcon className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">{stats.pending}</span>
            <span className="text-xs text-muted-foreground">等待</span>
          </div>
        )}
        {stats.failed > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 bg-destructive/10 rounded-lg">
            <XCircleIcon className="w-4 h-4 text-destructive" />
            <span className="text-sm font-medium text-destructive">{stats.failed}</span>
            <span className="text-xs text-muted-foreground">失败</span>
          </div>
        )}
      </section>

      {/* 主内容区 */}
      <section className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex items-center justify-between mb-4">
            <TabsList>
              <TabsTrigger value="documents" className="gap-2">
                <FileTextIcon className="w-4 h-4" />
                文档管理
              </TabsTrigger>
              <TabsTrigger value="tasks" className="gap-2">
                <ListTodoIcon className="w-4 h-4" />
                任务
              </TabsTrigger>
              <TabsTrigger value="chunks" className="gap-2">
                <LayersIcon className="w-4 h-4" />
                切片管理
              </TabsTrigger>
              <TabsTrigger value="settings" className="gap-2">
                <SettingsIcon className="w-4 h-4" />
                知识库设置
              </TabsTrigger>
            </TabsList>

            {/* 搜索框 */}
            <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="搜索文档..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 w-64"
            />
          </div>
        </div>

        {/* 文档管理 */}
          <TabsContent value="documents" className="mt-0">
            <Card>
              <CardContent className="pt-6">
                {filteredDocuments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <FolderIcon className="w-12 h-12 mb-3 text-muted" />
                    <p className="text-sm">暂无文档</p>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" className="mt-4 gap-2">
                          <PlusIcon className="w-4 h-4" />
                          导入文档
                          <ChevronDownIcon className="w-3 h-3 ml-1" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="center" className="w-48">
                        <DropdownMenuItem onClick={() => setIsUploadDialogOpen(true)}>
                          <UploadIcon className="w-4 h-4 mr-2" />
                          本地上传
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setIsWikiDialogOpen(true)}>
                          <BookOpenIcon className="w-4 h-4 mr-2" />
                          从Wiki同步
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setIsWebCrawlDialogOpen(true)}>
                          <GlobeIcon className="w-4 h-4 mr-2" />
                          抓取网站数据
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setIsImDocDialogOpen(true)}>
                          <MessageCircleIcon className="w-4 h-4 mr-2" />
                          同步IM文档
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ) : (
                  <motion.div
                    className="space-y-3"
                    variants={containerVariants}
                    initial="hidden"
                    animate="visible"
                  >
                    {filteredDocuments.map((doc) => (
                      <motion.div
                        key={doc.id}
                        variants={itemVariants}
                        className="group flex items-center gap-4 p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors border border-transparent hover:border-border"
                      >
                        {/* 文件图标 */}
                        <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-background border flex items-center justify-center text-2xl">
                          {getFileIcon(doc.type)}
                        </div>

                        {/* 文件信息 */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-foreground truncate">{doc.name}</p>
                            <Badge variant="outline" className="text-xs">
                              {doc.type.toUpperCase()}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                            <span>{formatFileSize(doc.size)}</span>
                            {doc.chunkCount && <span>{doc.chunkCount} 切片</span>}
                            <span>{new Date(doc.createdAt).toLocaleDateString('zh-CN')}</span>
                          </div>
                          {(doc.status === 'pending' || doc.status === 'parsing') && (
                            <div className="mt-2">
                              <Progress value={doc.progress || 0} className="h-1.5" />
                            </div>
                          )}
                        </div>

                        {/* 状态 */}
                        <div className="flex-shrink-0">
                          {getStatusBadge(doc.status, doc.progress)}
                        </div>

                        {/* 操作 */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 transition-opacity">
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <EyeIcon className="w-4 h-4 mr-2" />
                              查看详情
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                              <DownloadIcon className="w-4 h-4 mr-2" />
                              下载原文
                            </DropdownMenuItem>
                            {doc.status === 'failed' && (
                              <DropdownMenuItem onClick={() => handleRetry(doc.id)}>
                                <RefreshCwIcon className="w-4 h-4 mr-2" />
                                重新解析
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(doc.id)}>
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 任务管理 */}
          <TabsContent value="tasks" className="mt-0">
            <KnowledgeBaseTaskSection knowledgeBaseId={kbId!} />
          </TabsContent>

          {/* 切片管理 */}
          <TabsContent value="chunks" className="mt-0">
            <ChunkManageSection knowledgeBaseId={kbId!} />
          </TabsContent>

          {/* 知识库设置 */}
          <TabsContent value="settings" className="mt-0">
            <KbSettingsSection knowledgeBaseId={kbId!} />
          </TabsContent>
        </Tabs>
      </section>

      {/* 上传对话框 */}
      <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>上传文档</DialogTitle>
            <DialogDescription>
              支持 Word、PDF、TXT、Markdown、Excel、PPT、HTML、图片等格式，单个文件不超过 50MB
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div
              className="border-2 border-dashed border-border rounded-lg p-8 text-center hover:border-primary transition-colors cursor-pointer"
              onClick={() => document.getElementById('file-upload')?.click()}
            >
              <UploadIcon className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium text-foreground">点击或拖拽文件上传</p>
              <p className="text-xs text-muted-foreground mt-1">
                支持 PDF、Word、TXT、Markdown、Excel、PPT、HTML、图片等格式
              </p>
              <input
                id="file-upload"
                type="file"
                multiple
                className="hidden"
                onChange={handleFileSelect}
                accept=".pdf,.doc,.docx,.txt,.md,.xls,.xlsx,.ppt,.pptx,.csv,.html,.htm,.jpg,.jpeg,.png,.gif,.webp"
              />
            </div>

            {uploadFiles.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  已选择 {uploadFiles.length} 个文件
                </p>
                {uploadFiles.map((file, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between p-2 rounded bg-muted/50 text-sm"
                  >
                    <span className="truncate flex-1">{file.name}</span>
                    <span className="text-muted-foreground ml-2">
                      {formatFileSize(file.size)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsUploadDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={handleUpload}
              disabled={uploadFiles.length === 0 || isUploading}
            >
              {isUploading ? (
                <>
                  <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                  上传中...
                </>
              ) : (
                '开始上传'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Wiki同步对话框 */}
      <Dialog open={isWikiDialogOpen} onOpenChange={setIsWikiDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>从Wiki同步</DialogTitle>
            <DialogDescription>
              支持 Confluence、MediaWiki、GitBook 等主流Wiki平台
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Wiki地址</label>
              <Input
                placeholder="https://wiki.example.com"
                value={wikiUrl}
                onChange={(e) => setWikiUrl(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">访问令牌</label>
              <Input
                type="password"
                placeholder="输入Wiki API访问令牌"
                value={wikiToken}
                onChange={(e) => setWikiToken(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                用于访问Wiki内容的API Token，请确保具有读取权限
              </p>
            </div>
            <div className="p-3 bg-muted/50 rounded-lg">
              <p className="text-sm font-medium mb-2">支持的平台</p>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">Confluence</Badge>
                <Badge variant="outline">MediaWiki</Badge>
                <Badge variant="outline">GitBook</Badge>
                <Badge variant="outline">Notion</Badge>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsWikiDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => {
                setIsWikiSyncing(true);
                setTimeout(() => {
                  setIsWikiSyncing(false);
                  setIsWikiDialogOpen(false);
                  toast.success('Wiki同步任务已创建');
                }, 1500);
              }}
              disabled={!wikiUrl || !wikiToken || isWikiSyncing}
            >
              {isWikiSyncing ? (
                <>
                  <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                  同步中...
                </>
              ) : (
                '开始同步'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 网站抓取对话框 */}
      <Dialog open={isWebCrawlDialogOpen} onOpenChange={setIsWebCrawlDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>抓取网站数据</DialogTitle>
            <DialogDescription>
              从指定网站抓取页面内容，支持自动解析和结构化存储
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">目标网址</label>
              <Input
                placeholder="https://example.com/docs"
                value={crawlUrl}
                onChange={(e) => setCrawlUrl(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">抓取深度</label>
              <div className="flex gap-2">
                {['1', '2', '3'].map((depth) => (
                  <Button
                    key={depth}
                    variant={crawlDepth === depth ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setCrawlDepth(depth)}
                  >
                    {depth}层
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                抓取深度表示从起始页面开始，最多跟随链接抓取的层级数
              </p>
            </div>
            <div className="p-3 bg-muted/50 rounded-lg space-y-2">
              <p className="text-sm font-medium">功能说明</p>
              <ul className="text-xs text-muted-foreground space-y-1">
                <li>• 自动识别页面正文内容，过滤导航和广告</li>
                <li>• 支持自动分块和向量化处理</li>
                <li>• 可设置定时自动同步更新</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsWebCrawlDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => {
                setIsCrawling(true);
                setTimeout(() => {
                  setIsCrawling(false);
                  setIsWebCrawlDialogOpen(false);
                  toast.success('网站抓取任务已创建');
                }, 1500);
              }}
              disabled={!crawlUrl || isCrawling}
            >
              {isCrawling ? (
                <>
                  <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                  抓取中...
                </>
              ) : (
                '开始抓取'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* IM文档同步对话框 */}
      <Dialog open={isImDocDialogOpen} onOpenChange={setIsImDocDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>同步IM文档</DialogTitle>
            <DialogDescription>
              同步企业微信、飞书、钉钉等平台的文档到知识库
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">选择平台</label>
              <div className="flex gap-2">
                {[
                  { key: 'feishu', label: '飞书' },
                  { key: 'wechat', label: '企业微信' },
                  { key: 'dingtalk', label: '钉钉' },
                ].map((platform) => (
                  <Button
                    key={platform.key}
                    variant={imPlatform === platform.key ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setImPlatform(platform.key as typeof imPlatform)}
                  >
                    {platform.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">应用凭证</label>
              <Input
                type="password"
                placeholder={`输入${imPlatform === 'feishu' ? '飞书' : imPlatform === 'wechat' ? '企业微信' : '钉钉'}应用Token`}
                value={imToken}
                onChange={(e) => setImToken(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                需要在对应平台创建企业应用并获取应用凭证
              </p>
            </div>
            <div className="p-3 bg-muted/50 rounded-lg space-y-2">
              <p className="text-sm font-medium">同步范围</p>
              <ul className="text-xs text-muted-foreground space-y-1">
                <li>• 云文档（文档、表格、幻灯片）</li>
                <li>• 知识库/ Wiki 页面</li>
                <li>• 支持按部门或成员筛选</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsImDocDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => {
                setIsImSyncing(true);
                setTimeout(() => {
                  setIsImSyncing(false);
                  setIsImDocDialogOpen(false);
                  toast.success('IM文档同步任务已创建');
                }, 1500);
              }}
              disabled={!imToken || isImSyncing}
            >
              {isImSyncing ? (
                <>
                  <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                  同步中...
                </>
              ) : (
                '开始同步'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
