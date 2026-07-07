import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  UploadIcon,
  GlobeIcon,
  FileTextIcon,
  XIcon,
  FileIcon,
  ImageIcon,
  FileTypeIcon,
  FileType2Icon,
  Loader2Icon,
  CheckIcon,
  LinkIcon,
  RefreshCwIcon,
  ExternalLinkIcon,
  AlertCircleIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface IDocumentImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kbId: string;
}

// 支持上传的文件类型
const supportedFileTypes = [
  { type: 'PDF', icon: FileTextIcon, ext: '.pdf', color: 'text-red-500' },
  { type: 'Word', icon: FileTypeIcon, ext: '.doc,.docx', color: 'text-blue-500' },
  { type: 'Excel', icon: FileType2Icon, ext: '.xls,.xlsx', color: 'text-green-500' },
  { type: 'PPT', icon: FileIcon, ext: '.ppt,.pptx', color: 'text-orange-500' },
  { type: 'TXT', icon: FileTextIcon, ext: '.txt', color: 'text-gray-500' },
  { type: '图片', icon: ImageIcon, ext: '.jpg,.jpeg,.png,.gif,.webp', color: 'text-purple-500' },
  { type: 'Markdown', icon: FileTextIcon, ext: '.md', color: 'text-muted-foreground' },
];

// 模拟上传文件
interface IUploadFile {
  id: string;
  name: string;
  size: number;
  type: string;
  progress: number;
  status: 'uploading' | 'success' | 'error';
}

const DocumentImportDialog: React.FC<IDocumentImportDialogProps> = ({
  open,
  onOpenChange,
  kbId,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = React.useState('local');
  const [uploadFiles, setUploadFiles] = React.useState<IUploadFile[]>([]);
  const [isDragging, setIsDragging] = React.useState(false);
  
  // 互联网爬取状态
  const [crawlUrl, setCrawlUrl] = React.useState('');
  const [crawlDepth, setCrawlDepth] = React.useState('2');
  const [crawlStatus, setCrawlStatus] = React.useState<'idle' | 'crawling' | 'success' | 'error'>('idle');
  const [crawlProgress, setCrawlProgress] = React.useState(0);
  
  // Confluence状态
  const [confluenceUrl, setConfluenceUrl] = React.useState('');
  const [confluenceSpace, setConfluenceSpace] = React.useState('');
  const [confluenceUsername, setConfluenceUsername] = React.useState('');
  const [confluenceToken, setConfluenceToken] = React.useState('');
  const [confluenceStatus, setConfluenceStatus] = React.useState<'idle' | 'connecting' | 'syncing' | 'success' | 'error'>('idle');
  const [syncMode, setSyncMode] = React.useState<'full' | 'incremental'>('incremental');

  // 处理文件拖拽
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    handleFiles(files);
  };

  const handleFiles = (files: File[]) => {
    const newFiles: IUploadFile[] = files.map((file) => ({
      id: Math.random().toString(36).substr(2, 9),
      name: file.name,
      size: file.size,
      type: file.name.split('.').pop() || 'unknown',
      progress: 0,
      status: 'uploading',
    }));

    setUploadFiles((prev) => [...prev, ...newFiles]);

    // 模拟上传进度
    newFiles.forEach((file) => {
      let progress = 0;
      const interval = setInterval(() => {
        progress += Math.random() * 20;
        if (progress >= 100) {
          progress = 100;
          clearInterval(interval);
          setUploadFiles((prev) =>
            prev.map((f) =>
              f.id === file.id ? { ...f, progress: 100, status: 'success' } : f
            )
          );
        } else {
          setUploadFiles((prev) =>
            prev.map((f) => (f.id === file.id ? { ...f, progress } : f))
          );
        }
      }, 300);
    });
  };

  const removeFile = (id: string) => {
    setUploadFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // 开始爬取
  const handleStartCrawl = () => {
    if (!crawlUrl) return;
    setCrawlStatus('crawling');
    setCrawlProgress(0);

    // 模拟爬取进度
    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 10;
      if (progress >= 100) {
        progress = 100;
        clearInterval(interval);
        setCrawlStatus('success');
      }
      setCrawlProgress(progress);
    }, 500);
  };

  // Confluence同步
  const handleConfluenceSync = () => {
    if (!confluenceUrl || !confluenceSpace) return;
    setConfluenceStatus('connecting');

    setTimeout(() => {
      setConfluenceStatus('syncing');
      
      // 模拟同步进度
      let progress = 0;
      const interval = setInterval(() => {
        progress += Math.random() * 15;
        if (progress >= 100) {
          progress = 100;
          clearInterval(interval);
          setConfluenceStatus('success');
        }
      }, 400);
    }, 1500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UploadIcon className="w-5 h-5 text-primary" />
            导入文档
          </DialogTitle>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="local" className="gap-2">
              <UploadIcon className="w-4 h-4" />
              {t('knowledge.localUpload') || '本地上传'}
            </TabsTrigger>
            <TabsTrigger value="web" className="gap-2">
              <GlobeIcon className="w-4 h-4" />
              {t('knowledge.internetCrawl') || '互联网爬取'}
            </TabsTrigger>
            <TabsTrigger value="confluence" className="gap-2">
              <FileTextIcon className="w-4 h-4" />
              Confluence
            </TabsTrigger>
          </TabsList>

          {/* 本地上传 */}
          <TabsContent value="local" className="space-y-4 mt-4">
            {/* 拖拽区域 */}
            <motion.div
              className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                isDragging
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              }`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              whileHover={{ scale: 1.01 }}
              transition={{ duration: 0.2 }}
            >
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <UploadIcon className="w-8 h-8 text-primary" />
              </div>
              <p className="text-lg font-medium text-foreground mb-2">
                {t('knowledge.dragOrClick') || '拖拽文件到此处上传'}
              </p>
              <p className="text-sm text-muted-foreground mb-4">
                {t('knowledge.supportedFormats') || '支持 PDF、Word、Excel、PPT、TXT、图片、Markdown 等格式'}
              </p>
              <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground mb-4">
                <span className="w-20 h-px bg-border" />
                <span>{t('common.or') || '或'}</span>
                <span className="w-20 h-px bg-border" />
              </div>
              <Button asChild>
                <label className="cursor-pointer">
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileSelect}
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.jpg,.jpeg,.png,.gif,.webp"
                  />
                  {t('knowledge.selectFile') || '选择文件'}
                </label>
              </Button>
            </motion.div>

            {/* 支持格式 */}
            <div className="flex flex-wrap gap-2 justify-center">
              {supportedFileTypes.map((fileType) => {
                const Icon = fileType.icon;
                return (
                  <Badge key={fileType.type} variant="outline" className="gap-1.5 py-1.5">
                    <Icon className={`w-3.5 h-3.5 ${fileType.color}`} />
                    {fileType.type}
                  </Badge>
                );
              })}
            </div>

            {/* 上传文件列表 */}
            <AnimatePresence>
              {uploadFiles.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-2"
                >
                  <h4 className="text-sm font-medium text-foreground">{t('knowledge.uploadProgress') || '上传进度'}</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {uploadFiles.map((file) => (
                      <motion.div
                        key={file.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border"
                      >
                        <div className="w-10 h-10 rounded-lg bg-background flex items-center justify-center">
                          <FileTextIcon className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium truncate">{file.name}</p>
                            <span className="text-xs text-muted-foreground">
                              {formatFileSize(file.size)}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <Progress value={file.progress} className="h-1.5 flex-1" />
                            {file.status === 'success' ? (
                              <CheckIcon className="w-4 h-4 text-success" />
                            ) : (
                              <span className="text-xs text-muted-foreground w-10 text-right">
                                {Math.round(file.progress)}%
                              </span>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={() => removeFile(file.id)}
                        >
                          <XIcon className="w-4 h-4" />
                        </Button>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 操作按钮 */}
            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.cancel') || '取消'}
              </Button>
              <Button
                disabled={uploadFiles.length === 0 || uploadFiles.some((f) => f.status === 'uploading')}
                onClick={() => onOpenChange(false)}
              >
                {uploadFiles.some((f) => f.status === 'uploading') ? (
                  <>
                    <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                    {t('common.uploading') || '上传中...'}
                  </>
                ) : (
                  <>
                    <CheckIcon className="w-4 h-4 mr-2" />
                    {t('common.complete') || '完成'}
                  </>
                )}
              </Button>
            </div>
          </TabsContent>

          {/* 互联网爬取 */}
          <TabsContent value="web" className="space-y-4 mt-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="crawl-url">
                  {t('knowledge.targetUrl') || '目标网址'} <span className="text-destructive">*</span>
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="crawl-url"
                    placeholder="https://example.com"
                    value={crawlUrl}
                    onChange={(e) => setCrawlUrl(e.target.value)}
                    className="flex-1"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('knowledge.targetUrlDesc') || '支持爬取网站的文章、文档等内容，构建行业知识库'}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="crawl-depth">{t('knowledge.crawlDepth') || '爬取深度'}</Label>
                <div className="flex gap-4 items-center">
                  <Input
                    id="crawl-depth"
                    type="number"
                    min={1}
                    max={5}
                    value={crawlDepth}
                    onChange={(e) => setCrawlDepth(e.target.value)}
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground">
                    {t('knowledge.depthDesc') || '深度越大，爬取范围越广（建议 1-3 层）'}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t('knowledge.crawlScope') || '爬取范围'}</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked className="rounded" />
                    <span className="text-sm">{t('knowledge.mainContent') || '正文内容'}</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked className="rounded" />
                    <span className="text-sm">{t('knowledge.imageResources') || '图片资源'}</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="rounded" />
                    <span className="text-sm">PDF{t('knowledge.documents') || '文档'}</span>
                  </label>
                </div>
              </div>

              {/* 行业知识库模板 */}
              <div className="space-y-2">
                <Label>{t('knowledge.quickSelectTemplate') || '快速选择行业模板'}</Label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { name: 'AI技术', icon: '🤖', desc: '人工智能相关技术文档' },
                    { name: '金融科技', icon: '💰', desc: '金融、支付、区块链' },
                    { name: '医疗健康', icon: '🏥', desc: '医疗、健康、医药' },
                    { name: '教育培训', icon: '📚', desc: '在线教育、培训资源' },
                  ].map((tpl) => (
                    <Button
                      key={tpl.name}
                      variant="outline"
                      className="h-auto py-3 justify-start gap-3"
                      onClick={() => setCrawlUrl(`https://example.com/${tpl.name}`)}
                    >
                      <span className="text-2xl">{tpl.icon}</span>
                      <div className="text-left">
                        <p className="text-sm font-medium">{tpl.name}</p>
                        <p className="text-xs text-muted-foreground">{tpl.desc}</p>
                      </div>
                    </Button>
                  ))}
                </div>
              </div>

              {/* 爬取进度 */}
              {crawlStatus !== 'idle' && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-4 rounded-lg bg-muted/50 border"
                >
                  <div className="flex items-center gap-3 mb-3">
                    {crawlStatus === 'crawling' ? (
                      <Loader2Icon className="w-5 h-5 text-primary animate-spin" />
                    ) : crawlStatus === 'success' ? (
                      <CheckIcon className="w-5 h-5 text-success" />
                    ) : (
                      <AlertCircleIcon className="w-5 h-5 text-destructive" />
                    )}
                    <span className="text-sm font-medium">
                      {crawlStatus === 'crawling'
                        ? t('knowledge.crawlingContent') || '正在爬取网站内容...'
                        : crawlStatus === 'success'
                        ? `${t('knowledge.crawlComplete') || '爬取完成！已获取'} 128 ${t('knowledge.documents') || '篇文档'}`
                        : t('knowledge.crawlFailed') || '爬取失败'}
                    </span>
                  </div>
                  <Progress value={crawlProgress} className="h-2" />
                  <p className="text-xs text-muted-foreground mt-2">
                    {Math.round(crawlProgress)}% - {t('knowledge.crawled') || '已爬取'} {Math.round(crawlProgress * 1.28)} {t('knowledge.pages') || '个页面'}
                  </p>
                </motion.div>
              )}

              {/* 操作按钮 */}
              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  {t('common.cancel') || '取消'}
                </Button>
                <Button
                  disabled={!crawlUrl || crawlStatus === 'crawling'}
                  onClick={handleStartCrawl}
                >
                  {crawlStatus === 'crawling' ? (
                    <>
                      <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                      {t('common.crawling') || '爬取中...'}
                    </>
                  ) : (
                    <>
                      <GlobeIcon className="w-4 h-4 mr-2" />
                      {t('knowledge.startCrawl') || '开始爬取'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* Confluence */}
          <TabsContent value="confluence" className="space-y-4 mt-4">
            <div className="space-y-4">
              <Alert className="bg-info/10 border-info/20">
                <FileTextIcon className="w-4 h-4 text-info" />
                <AlertDescription>
                  {t('knowledge.confluenceWikiDesc') || '连接 Confluence Wiki，自动同步文档到知识库。支持全量同步和增量更新。'}
                </AlertDescription>
              </Alert>

              <div className="space-y-2">
                <Label htmlFor="confluence-url">
                  {t('knowledge.confluenceUrl') || 'Confluence 地址'} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="confluence-url"
                  placeholder="https://your-domain.atlassian.net/wiki"
                  value={confluenceUrl}
                  onChange={(e) => setConfluenceUrl(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confluence-space">
                  {t('knowledge.spaceKey') || 'Space 标识'} <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="confluence-space"
                  placeholder="SPACE"
                  value={confluenceSpace}
                  onChange={(e) => setConfluenceSpace(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {t('knowledge.spaceKeyDesc') || '要同步的 Confluence Space Key，如：DEV、PRODUCT、DOCS'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="confluence-username">{t('common.username') || '用户名 / 邮箱'}</Label>
                  <Input
                    id="confluence-username"
                    placeholder="user@example.com"
                    value={confluenceUsername}
                    onChange={(e) => setConfluenceUsername(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confluence-token">API Token</Label>
                  <Input
                    id="confluence-token"
                    type="password"
                    placeholder="••••••••••••"
                    value={confluenceToken}
                    onChange={(e) => setConfluenceToken(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t('knowledge.syncMode') || '同步模式'}</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="syncMode"
                      checked={syncMode === 'incremental'}
                      onChange={() => setSyncMode('incremental')}
                      className="rounded"
                    />
                    <span className="text-sm">{t('knowledge.incrementalSync') || '增量更新（推荐）'}</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="syncMode"
                      checked={syncMode === 'full'}
                      onChange={() => setSyncMode('full')}
                      className="rounded"
                    />
                    <span className="text-sm">{t('knowledge.fullSync') || '全量同步'}</span>
                  </label>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('knowledge.incrementalSyncDesc') || '增量更新只同步新增和修改的文档，速度更快'}
                </p>
              </div>

              {/* 同步状态 */}
              {confluenceStatus !== 'idle' && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`p-4 rounded-lg border ${
                    confluenceStatus === 'success'
                      ? 'bg-success/10 border-success/20'
                      : confluenceStatus === 'error'
                      ? 'bg-destructive/10 border-destructive/20'
                      : 'bg-muted/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {confluenceStatus === 'connecting' || confluenceStatus === 'syncing' ? (
                      <Loader2Icon className="w-5 h-5 text-primary animate-spin" />
                    ) : confluenceStatus === 'success' ? (
                      <CheckIcon className="w-5 h-5 text-success" />
                    ) : (
                      <AlertCircleIcon className="w-5 h-5 text-destructive" />
                    )}
                    <div className="flex-1">
                      <p className="text-sm font-medium">
                        {confluenceStatus === 'connecting'
                          ? t('knowledge.connectingConfluence') || '正在连接 Confluence...'
                          : confluenceStatus === 'syncing'
                          ? t('knowledge.syncingDocuments') || '正在同步文档...'
                          : confluenceStatus === 'success'
                          ? `${t('knowledge.syncSuccess') || '同步成功！已导入'} 45 ${t('knowledge.documents') || '篇文档'}`
                          : t('knowledge.connectionFailed') || '连接失败，请检查配置'}
                      </p>
                      {(confluenceStatus === 'connecting' || confluenceStatus === 'syncing') && (
                        <Progress value={confluenceStatus === 'connecting' ? 30 : 70} className="h-1.5 mt-2" />
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* 已连接的 Confluence 列表（模拟） */}
              <div className="space-y-2">
                <Label>{t('knowledge.configuredSources') || '已配置的 Confluence 源'}</Label>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <FileTextIcon className="w-5 h-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{t('knowledge.productDocs') || '产品研发文档'}</p>
                        <p className="text-xs text-muted-foreground">PRD Space · {t('knowledge.lastSync') || '上次同步'}：2{t('common.hoursAgo') || '小时前'}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" className="gap-1">
                        <RefreshCwIcon className="w-4 h-4" />
                        {t('common.update') || '更新'}
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <ExternalLinkIcon className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  取消
                </Button>
                <Button
                  disabled={!confluenceUrl || !confluenceSpace || confluenceStatus === 'connecting' || confluenceStatus === 'syncing'}
                  onClick={handleConfluenceSync}
                >
                  {confluenceStatus === 'connecting' || confluenceStatus === 'syncing' ? (
                    <>
                      <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                      同步中...
                    </>
                  ) : (
                    <>
                      <RefreshCwIcon className="w-4 h-4 mr-2" />
                      开始同步
                    </>
                  )}
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};

export default DocumentImportDialog;
