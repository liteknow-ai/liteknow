import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  FileTextIcon,
  MoreVerticalIcon,
  Trash2Icon,
  RefreshCwIcon,
  CheckCircleIcon,
  XCircleIcon,
  Loader2Icon,
  UploadIcon,
  FolderIcon,
  GlobeIcon,
  BookOpenIcon,
  PlusIcon,
  XIcon,
  LinkIcon,
  RefreshCcwIcon,
  CloudIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IDocument, IKnowledgeBase } from '@/data/mock-data';
import { listSpaces } from '@/api/knowledge';

interface IDocumentListSectionProps {
  selectedKbId: string | null;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 24,
    },
  },
};

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

const getFileIcon = (type: string) => {
  switch (type.toLowerCase()) {
    case 'pdf':
      return <FileTextIcon className="w-5 h-5 text-red-500" />;
    case 'docx':
    case 'doc':
      return <FileTextIcon className="w-5 h-5 text-blue-500" />;
    case 'pptx':
    case 'ppt':
      return <FileTextIcon className="w-5 h-5 text-orange-500" />;
    case 'xlsx':
    case 'xls':
      return <FileTextIcon className="w-5 h-5 text-green-500" />;
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'gif':
    case 'webp':
      return <FileTextIcon className="w-5 h-5 text-purple-500" />;
    case 'txt':
      return <FileTextIcon className="w-5 h-5 text-gray-500" />;
    default:
      return <FileTextIcon className="w-5 h-5 text-gray-500" />;
  }
};

const getStatusBadge = (status: string) => {
  switch (status) {
    case 'parsing':
      return (
        <Badge variant="secondary" className="text-xs flex items-center gap-1">
          <Loader2Icon className="w-3 h-3 animate-spin" />
          {t('knowledge.parsing') || '解析中'}
        </Badge>
      );
    case 'completed':
      return (
        <Badge variant="default" className="text-xs bg-success hover:bg-success flex items-center gap-1">
          <CheckCircleIcon className="w-3 h-3" />
          {t('knowledge.completed') || '已完成'}
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="destructive" className="text-xs flex items-center gap-1">
          <XCircleIcon className="w-3 h-3" />
          {t('common.error') || '失败'}
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-xs">
          {t('common.waiting') || '等待中'}
        </Badge>
      );
  }
};

const getSourceBadge = (source?: string) => {
  if (!source || source === 'local') return null;
  switch (source) {
    case 'web':
      return (
        <Badge variant="outline" className="text-xs gap-1">
          <GlobeIcon className="w-3 h-3" />
          {t('knowledge.webCrawl') || '网页抓取'}
        </Badge>
      );
    case 'confluence':
      return (
        <Badge variant="outline" className="text-xs gap-1">
          <BookOpenIcon className="w-3 h-3" />
          Confluence
        </Badge>
      );
    default:
      return null;
  }
};

const DocumentListSection: React.FC<IDocumentListSectionProps> = ({ selectedKbId }) => {
  const { t } = useTranslation();
  const [knowledgeBases, setKnowledgeBases] = React.useState<IKnowledgeBase[]>([]);
  const [selectedKb, setSelectedKb] = React.useState<IKnowledgeBase | null>(null);
  const [isImportDialogOpen, setIsImportDialogOpen] = React.useState(false);
  const [importTab, setImportTab] = React.useState('local');

  // 本地上传状态
  const [uploadFiles, setUploadFiles] = React.useState<File[]>([]);
  const [isUploading, setIsUploading] = React.useState(false);

  // 网页抓取状态
  const [webUrl, setWebUrl] = React.useState('');
  const [webDepth, setWebDepth] = React.useState('1');
  const [isCrawling, setIsCrawling] = React.useState(false);

  // Confluence 状态
  const [confluenceUrl, setConfluenceUrl] = React.useState('');
  const [confluenceSpace, setConfluenceSpace] = React.useState('');
  const [confluenceToken, setConfluenceToken] = React.useState('');
  const [isSyncing, setIsSyncing] = React.useState(false);

  // 从 API 获取知识库列表，不再使用 sessionStorage mock 数据
  React.useEffect(() => {
    const fetchKnowledgeBases = async () => {
      try {
        const res = await listSpaces(1, 100);
        const records = Array.isArray(res) ? res : (res.records || []);
        const mappedData: IKnowledgeBase[] = records.map((space: any) => ({
          id: String(space.id),  // 确保ID为字符串
          name: space.name,
          description: space.description || '',
          documentCount: space.docCount || 0,
          createdAt: space.createdAt || space.createTime || new Date().toISOString(),
          updatedAt: space.updatedAt || space.updateTime || new Date().toISOString(),
          visibility: 'private' as const,
          members: [],
          ownerId: String(space.userId || space.creatorId || '0'),
          folders: [],
        }));
        setKnowledgeBases(mappedData);
      } catch (error) {
        console.error('获取知识库列表失败:', error);
      }
    };
    fetchKnowledgeBases();
  }, []);

  React.useEffect(() => {
    if (selectedKbId && knowledgeBases.length > 0) {
      const kb = knowledgeBases.find((k) => k.id === selectedKbId);
      setSelectedKb(kb || null);
    } else {
      setSelectedKb(null);
    }
  }, [selectedKbId, knowledgeBases]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setUploadFiles(Array.from(e.target.files));
    }
  };

  const handleLocalUpload = () => {
    if (uploadFiles.length === 0) return;
    setIsUploading(true);
    setTimeout(() => {
      setIsUploading(false);
      setUploadFiles([]);
      setIsImportDialogOpen(false);
    }, 2000);
  };

  const handleWebCrawl = () => {
    if (!webUrl) return;
    setIsCrawling(true);
    setTimeout(() => {
      setIsCrawling(false);
      setWebUrl('');
      setIsImportDialogOpen(false);
    }, 3000);
  };

  const handleConfluenceSync = () => {
    if (!confluenceUrl || !confluenceSpace) return;
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      setConfluenceUrl('');
      setConfluenceSpace('');
      setIsImportDialogOpen(false);
    }, 3000);
  };

  const handleDelete = (docId: string) => {
    if (!selectedKb) return;

    const updatedKb = {
      ...selectedKb,
      folders: selectedKb.folders?.map((folder) => ({
        ...folder,
        documents: folder.documents.filter((doc) => doc.id !== docId),
      })),
    };

    setSelectedKb(updatedKb);

    const updatedKbs = knowledgeBases.map((kb) =>
      kb.id === selectedKb.id ? updatedKb : kb
    );
    setKnowledgeBases(updatedKbs);
    // 已移除 sessionStorage 写入，数据仅从 API 获取
  };

  const handleRetry = (docId: string) => {
    if (!selectedKb) return;

    const updatedKb: IKnowledgeBase = {
      ...selectedKb,
      folders: selectedKb.folders?.map((folder) => ({
        ...folder,
        documents: folder.documents.map((doc) =>
          doc.id === docId ? { ...doc, status: 'parsing' as const, progress: 0 } : doc
        ),
      })),
    };

    setSelectedKb(updatedKb);
  };

  const allDocuments = React.useMemo(() => {
    if (!selectedKb?.folders) return [];
    return selectedKb.folders.flatMap((folder) =>
      folder.documents.map((doc) => ({ ...doc, folderName: folder.name }))
    );
  }, [selectedKb]);

  const openImportDialog = (tab: string) => {
    setImportTab(tab);
    setIsImportDialogOpen(true);
  };

  if (!selectedKb) {
    return (
      <Card className="h-full">
        <CardContent className="flex flex-col items-center justify-center h-[400px] text-muted-foreground">
          <FolderIcon className="w-16 h-16 mb-4 text-muted" />
          <p className="text-lg font-medium">{t('knowledge.selectKb') || '请选择一个知识库'}</p>
          <p className="text-sm">{t('knowledge.selectKbHint') || '从左侧选择知识库查看文档列表'}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="h-full">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-semibold">{selectedKb.name}</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                {allDocuments.length} {t('knowledge.documents') || '个文档'} · {selectedKb.folders?.length || 0} {t('knowledge.folders') || '个文件夹'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => openImportDialog('local')} className="gap-2">
                <UploadIcon className="w-4 h-4" />
                {t('knowledge.localUpload') || '本地上传'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => openImportDialog('web')} className="gap-2">
                <GlobeIcon className="w-4 h-4" />
                {t('knowledge.webCrawl') || '网页抓取'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => openImportDialog('confluence')} className="gap-2">
                <BookOpenIcon className="w-4 h-4" />
                Confluence
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {allDocuments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <FileTextIcon className="w-12 h-12 mb-3 text-muted" />
              <p className="text-sm">{t('knowledge.noDocuments') || '暂无文档'}</p>
              <div className="flex gap-2 mt-4">
                <Button variant="outline" size="sm" onClick={() => openImportDialog('local')}>
                  <UploadIcon className="w-4 h-4 mr-2" />
                  {t('knowledge.uploadDocument') || '上传文档'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => openImportDialog('web')}>
                  <GlobeIcon className="w-4 h-4 mr-2" />
                  {t('knowledge.webCrawl') || '网页抓取'}
                </Button>
              </div>
            </div>
          ) : (
            <motion.div
              className="space-y-3"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {allDocuments.map((doc) => (
                <motion.div
                  key={doc.id}
                  variants={itemVariants}
                  className="group flex items-start gap-3 p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors border border-transparent hover:border-border"
                >
                  {/* 文件图标 */}
                  <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-background border flex items-center justify-center">
                    {getFileIcon(doc.type)}
                  </div>

                  {/* 文档信息 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-foreground truncate" title={doc.name}>
                            {doc.name}
                          </p>
                          {getSourceBadge((doc as any).source)}
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span>{formatFileSize(doc.size)}</span>
                          <span>·</span>
                          <span>{doc.folderName}</span>
                          <span>·</span>
                          <span>{new Date(doc.createdAt).toLocaleDateString('zh-CN')}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(doc.status)}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity">
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {(doc as any).source === 'confluence' && (
                              <DropdownMenuItem>
                                <RefreshCcwIcon className="w-4 h-4 mr-2" />
                                {t('knowledge.syncUpdate') || '同步更新'}
                              </DropdownMenuItem>
                            )}
                            {doc.status === 'failed' && (
                              <DropdownMenuItem onClick={() => handleRetry(doc.id)}>
                                <RefreshCwIcon className="w-4 h-4 mr-2" />
                                {t('knowledge.retryParse') || '重新解析'}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => handleDelete(doc.id)} className="text-destructive">
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              {t('knowledge.deleteDocument') || '删除文档'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {/* 进度条 - 仅解析中显示 */}
                    {doc.status === 'parsing' && (
                      <div className="mt-3 space-y-1.5">
                        <Progress value={doc.progress || 0} className="h-1.5" />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Loader2Icon className="w-3 h-3 animate-spin" />
                            {t('knowledge.parsingContent') || '正在解析文档内容...'}
                          </span>
                          <span>{doc.progress || 0}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </CardContent>
      </Card>

      {/* 导入文档对话框 */}
      <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CloudIcon className="w-5 h-5 text-primary" />
              {t('knowledge.importToKb') || '导入文档到知识库'}
            </DialogTitle>
            <DialogDescription>
              {t('knowledge.importToKbDesc') || '选择文档来源，将文档添加到当前知识库中'}
            </DialogDescription>
          </DialogHeader>

          <Tabs value={importTab} onValueChange={setImportTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="local" className="gap-2">
                <UploadIcon className="w-4 h-4" />
                {t('knowledge.localUpload') || '本地上传'}
              </TabsTrigger>
              <TabsTrigger value="web" className="gap-2">
                <GlobeIcon className="w-4 h-4" />
                {t('knowledge.webCrawl') || '网页抓取'}
              </TabsTrigger>
              <TabsTrigger value="confluence" className="gap-2">
                <BookOpenIcon className="w-4 h-4" />
                Confluence
              </TabsTrigger>
            </TabsList>

            {/* 本地上传 */}
            <TabsContent value="local" className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label>{t('knowledge.selectFile') || '选择文件'}</Label>
                <div className="border-2 border-dashed border-border rounded-lg p-8 text-center hover:border-primary/50 transition-colors">
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.txt,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.webp"
                    onChange={handleFileSelect}
                    className="hidden"
                    id="file-upload"
                  />
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <UploadIcon className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      {t('knowledge.dragOrClick') || '点击或拖拽文件到此处上传'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {t('knowledge.supportedFormats') || '支持 PDF、Word、PPT、Excel、TXT、图片等格式'}
                    </p>
                  </label>
                </div>
                {uploadFiles.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">{t('knowledge.selectedFiles') || '已选择'} {uploadFiles.length} {t('knowledge.files') || '个文件'}：</p>
                    {uploadFiles.map((file, index) => (
                      <div key={index} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                        <span className="truncate">{file.name}</span>
                        <span className="text-muted-foreground">{formatFileSize(file.size)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsImportDialogOpen(false)}>
                  {t('common.cancel') || '取消'}
                </Button>
                <Button onClick={handleLocalUpload} disabled={isUploading || uploadFiles.length === 0} className="gap-2">
                  {isUploading ? (
                    <>
                      <Loader2Icon className="w-4 h-4 animate-spin" />
                      {t('common.uploading') || '上传中...'}
                    </>
                  ) : (
                    <>
                      <UploadIcon className="w-4 h-4" />
                      {t('knowledge.startUpload') || '开始上传'}
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* 网页抓取 */}
            <TabsContent value="web" className="mt-6 space-y-4">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('knowledge.targetUrl') || '目标网址'}</Label>
                  <Input
                    placeholder="https://example.com/article"
                    value={webUrl}
                    onChange={(e) => setWebUrl(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('knowledge.targetUrlDesc') || '输入要抓取的网页 URL，系统将自动提取页面内容'}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>{t('knowledge.crawlDepth') || '抓取深度'}</Label>
                  <Select value={webDepth} onValueChange={setWebDepth}>
                    <SelectTrigger>
                      <SelectValue placeholder={t('knowledge.selectDepth') || '选择抓取深度'} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">{t('knowledge.currentPageOnly') || '仅当前页面'}</SelectItem>
                      <SelectItem value="2">{t('knowledge.currentPlusOne') || '当前页面 + 一级链接'}</SelectItem>
                      <SelectItem value="3">{t('knowledge.currentPlusTwo') || '当前页面 + 二级链接'}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="bg-info/10 border border-info/20 rounded-lg p-4">
                  <div className="flex items-start gap-2">
                    <GlobeIcon className="w-4 h-4 text-info mt-0.5" />
                    <div className="text-sm">
                      <p className="font-medium text-info">{t('knowledge.webCrawlDesc') || '网页抓取说明'}</p>
                      <p className="text-muted-foreground mt-1">
                        {t('knowledge.webCrawlDescText') || '系统会自动解析网页内容，提取文本、图片和结构化数据，生成知识库文档。'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsImportDialogOpen(false)}>
                  {t('common.cancel') || '取消'}
                </Button>
                <Button onClick={handleWebCrawl} disabled={isCrawling || !webUrl} className="gap-2">
                  {isCrawling ? (
                    <>
                      <Loader2Icon className="w-4 h-4 animate-spin" />
                      {t('common.crawling') || '抓取中...'}
                    </>
                  ) : (
                    <>
                      <GlobeIcon className="w-4 h-4" />
                      {t('knowledge.startCrawl') || '开始抓取'}
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>

            {/* Confluence */}
            <TabsContent value="confluence" className="mt-6 space-y-4">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('knowledge.confluenceUrl') || 'Confluence 地址'}</Label>
                  <Input
                    placeholder="https://your-domain.atlassian.net/wiki"
                    value={confluenceUrl}
                    onChange={(e) => setConfluenceUrl(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t('knowledge.spaceKey') || '空间标识 (Space Key)'}</Label>
                  <Input
                    placeholder={t('knowledge.spaceKeyPlaceholder') || '例如：DEV, DOC, KB'}
                    value={confluenceSpace}
                    onChange={(e) => setConfluenceSpace(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t('knowledge.apiToken') || '访问令牌 (API Token)'}</Label>
                  <Input
                    type="password"
                    placeholder={t('knowledge.apiTokenPlaceholder') || '输入您的 Confluence API Token'}
                    value={confluenceToken}
                    onChange={(e) => setConfluenceToken(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('knowledge.apiTokenDesc') || '在 Atlassian 账户设置中生成 API Token'}
                  </p>
                </div>
                <div className="bg-info/10 border border-info/20 rounded-lg p-4">
                  <div className="flex items-start gap-2">
                    <BookOpenIcon className="w-4 h-4 text-info mt-0.5" />
                    <div className="text-sm">
                      <p className="font-medium text-info">{t('knowledge.confluenceSyncDesc') || 'Confluence 同步说明'}</p>
                      <p className="text-muted-foreground mt-1">
                        {t('knowledge.confluenceSyncDescText') || '系统将抓取指定空间的所有页面内容，支持增量更新。已导入的文档可在操作菜单中选择"同步更新"。'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsImportDialogOpen(false)}>
                  {t('common.cancel') || '取消'}
                </Button>
                <Button onClick={handleConfluenceSync} disabled={isSyncing || !confluenceUrl || !confluenceSpace} className="gap-2">
                  {isSyncing ? (
                    <>
                      <Loader2Icon className="w-4 h-4 animate-spin" />
                      {t('common.syncing') || '同步中...'}
                    </>
                  ) : (
                    <>
                      <BookOpenIcon className="w-4 h-4" />
                      {t('knowledge.startSync') || '开始同步'}
                    </>
                  )}
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default DocumentListSection;
