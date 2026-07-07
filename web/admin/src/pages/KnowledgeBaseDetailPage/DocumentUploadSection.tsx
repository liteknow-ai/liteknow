import React, { useState, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  UploadIcon,
  XIcon,
  FileTextIcon,
  FileImageIcon,
  FileSpreadsheetIcon,
  FileIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  Loader2Icon,
  Trash2Icon,
  RefreshCwIcon,
  FileTypeIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { batchImportDocument } from '@/api/knowledge';

// 支持的文件类型
const SUPPORTED_TYPES: Record<string, string> = {
  // Word 文档
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/msword': 'Word',
  // PDF
  'application/pdf': 'PDF',
  // TXT
  'text/plain': 'TXT',
  // JSON
  'application/json': 'JSON',
  'text/json': 'JSON',
  // Excel
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'application/vnd.ms-excel': 'Excel',
  // PowerPoint
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPT',
  'application/vnd.ms-powerpoint': 'PPT',
  // Markdown
  'text/markdown': 'MD',
  // CSV
  'text/csv': 'CSV',
  // HTML
  'text/html': 'HTML',
  // RTF
  'application/rtf': 'RTF',
  // 图片
  'image/jpeg': '图片',
  'image/png': '图片',
  'image/gif': '图片',
  'image/webp': '图片',
  'image/bmp': '图片',
  'image/tiff': '图片',
};

const SUPPORTED_EXTENSIONS = ['.doc', '.docx', '.pdf', '.txt', '.json', '.xls', '.xlsx', '.ppt', '.pptx', '.md', '.csv', '.html', '.htm', '.rtf', '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tiff'];

// 文件类型配置
interface IFileTypeConfig {
  icon: React.ReactNode;
  color: string;
  bgColor: string;
}

const FILE_TYPE_CONFIG: Record<string, IFileTypeConfig> = {
  Word: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
  },
  PDF: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-red-600',
    bgColor: 'bg-red-50',
  },
  TXT: {
    icon: <FileTypeIcon className="w-5 h-5" />,
    color: 'text-gray-600',
    bgColor: 'bg-gray-50',
  },
  Excel: {
    icon: <FileSpreadsheetIcon className="w-5 h-5" />,
    color: 'text-green-600',
    bgColor: 'bg-green-50',
  },
  PPT: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
  },
  MD: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
  },
  CSV: {
    icon: <FileSpreadsheetIcon className="w-5 h-5" />,
    color: 'text-teal-600',
    bgColor: 'bg-teal-50',
  },
  JSON: {
    icon: <FileSpreadsheetIcon className="w-5 h-5" />,
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
  },
  HTML: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50',
  },
  RTF: {
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
  },
  图片: {
    icon: <FileImageIcon className="w-5 h-5" />,
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
  },
  未知: {
    icon: <FileIcon className="w-5 h-5" />,
    color: 'text-gray-600',
    bgColor: 'bg-gray-50',
  },
};

// 上传文件类型
interface IUploadFile {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  fileType: string;
  status: 'pending' | 'uploading' | 'parsing' | 'completed' | 'failed';
  progress: number;
  error?: string;
  chunkCount?: number;
}

interface IDocumentUploadSectionProps {
  knowledgeBaseId: string;
  onUploadComplete?: () => void;
}

// 格式化文件大小
const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// 获取文件类型
const getFileType = (file: File): string => {
  const mimeType = file.type;
  if (SUPPORTED_TYPES[mimeType]) {
    return SUPPORTED_TYPES[mimeType];
  }
  // 根据扩展名判断
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'doc' || ext === 'docx') return 'Word';
  if (ext === 'pdf') return 'PDF';
  if (ext === 'txt') return 'TXT';
  if (ext === 'json') return 'JSON';
  if (ext === 'xls' || ext === 'xlsx') return 'Excel';
  if (ext === 'ppt' || ext === 'pptx') return 'PPT';
  if (ext === 'md') return 'MD';
  if (ext === 'csv') return 'CSV';
  if (ext === 'html' || ext === 'htm') return 'HTML';
  if (ext === 'rtf') return 'RTF';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff'].includes(ext || '')) return '图片';
  return '未知';
};

// 检查文件是否支持
const isFileSupported = (file: File): boolean => {
  if (SUPPORTED_TYPES[file.type]) return true;
  const ext = '.' + file.name.split('.').pop()?.toLowerCase();
  return SUPPORTED_EXTENSIONS.includes(ext);
};

// 获取文件配置
const getFileConfig = (fileType: string): IFileTypeConfig => {
  return FILE_TYPE_CONFIG[fileType] || FILE_TYPE_CONFIG.未知;
};

export default function DocumentUploadSection({ knowledgeBaseId, onUploadComplete }: IDocumentUploadSectionProps) {
  const [uploadFiles, setUploadFiles] = useState<IUploadFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 处理文件选择
  const handleFileSelect = useCallback((files: FileList | null) => {
    if (!files) return;

    const newFiles: IUploadFile[] = [];
    const existingIds = new Set(uploadFiles.map(f => f.id));

    Array.from(files).forEach((file) => {
      if (!isFileSupported(file)) {
        toast.error(`不支持的文件格式: ${file.name}`, {
          description: '支持的格式：Word、PDF、TXT、Excel、PPT、Markdown、CSV、JSON、图片',
        });
        return;
      }

      // 检查文件大小（最大 200MB）
      if (file.size > 200 * 1024 * 1024) {
        toast.error(`文件过大: ${file.name}`, {
          description: '单个文件大小不能超过 200MB',
        });
        return;
      }

      const id = `${file.name}-${file.size}-${Date.now()}`;
      if (!existingIds.has(id)) {
        newFiles.push({
          id,
          file,
          name: file.name,
          size: file.size,
          type: file.type,
          fileType: getFileType(file),
          status: 'pending',
          progress: 0,
        });
      }
    });

    if (newFiles.length > 0) {
      setUploadFiles(prev => [...prev, ...newFiles]);
      // 自动开始上传 - 通过真实API
      realUpload(newFiles);
    }
  }, [uploadFiles, knowledgeBaseId, onUploadComplete]);

  // 通过真实API上传文件
  const realUpload = async (filesToUpload: IUploadFile[]) => {
    if (filesToUpload.length === 0) return;

    // 标记为上传中
    setUploadFiles(prev =>
      prev.map(f =>
        filesToUpload.some(fu => fu.id === f.id)
          ? { ...f, status: 'uploading', progress: 50 }
          : f
      )
    );

    try {
      const result = await batchImportDocument(
        filesToUpload.map(f => f.file),
        knowledgeBaseId
      );

      // 标记为已完成
      setUploadFiles(prev =>
        prev.map(f =>
          filesToUpload.some(fu => fu.id === f.id)
            ? { ...f, status: 'completed', progress: 100 }
            : f
        )
      );

      if (result.failCount > 0) {
        toast.warning(`上传完成: ${result.successCount} 个成功, ${result.failCount} 个失败`);
      } else {
        toast.success(`成功上传 ${result.successCount} 个文件`);
      }
      onUploadComplete?.();
    } catch (error) {
      // 标记为失败
      setUploadFiles(prev =>
        prev.map(f =>
          filesToUpload.some(fu => fu.id === f.id)
            ? { ...f, status: 'failed', error: '上传请求失败，请重试' }
            : f
        )
      );
      toast.error('上传失败，请检查网络后重试');
    }
  };

  // 拖拽事件处理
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
    handleFileSelect(e.dataTransfer.files);
  };

  // 删除文件
  const handleRemoveFile = (fileId: string) => {
    setUploadFiles(prev => prev.filter(f => f.id !== fileId));
  };

  // 重试上传
  const handleRetry = (fileId: string) => {
    const failedFile = uploadFiles.find(f => f.id === fileId);
    if (failedFile) {
      setUploadFiles(prev =>
        prev.map(f =>
          f.id === fileId
            ? { ...f, status: 'pending', progress: 0, error: undefined }
            : f
        )
      );
      realUpload([failedFile]);
    }
  };

  // 清空所有
  const handleClearAll = () => {
    setUploadFiles([]);
  };

  // 获取状态展示
  const getStatusDisplay = (file: IUploadFile) => {
    switch (file.status) {
      case 'uploading':
        return (
          <Badge variant="secondary" className="text-xs gap-1">
            <Loader2Icon className="w-3 h-3 animate-spin" />
            上传中 {file.progress}%
          </Badge>
        );
      case 'parsing':
        return (
          <Badge variant="secondary" className="text-xs gap-1">
            <Loader2Icon className="w-3 h-3 animate-spin" />
            解析中
          </Badge>
        );
      case 'completed':
        return (
          <Badge variant="default" className="text-xs gap-1 bg-success hover:bg-success">
            <CheckCircleIcon className="w-3 h-3" />
            已完成
          </Badge>
        );
      case 'failed':
        return (
          <Badge variant="destructive" className="text-xs gap-1">
            <AlertCircleIcon className="w-3 h-3" />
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

  const uploadingCount = uploadFiles.filter(f => f.status === 'uploading' || f.status === 'parsing').length;
  const completedCount = uploadFiles.filter(f => f.status === 'completed').length;
  const failedCount = uploadFiles.filter(f => f.status === 'failed').length;

  return (
    <Card className="w-full">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">文档上传</CardTitle>
          {uploadFiles.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">
                共 {uploadFiles.length} 个文件
                {completedCount > 0 && ` · ${completedCount} 个完成`}
                {failedCount > 0 && ` · ${failedCount} 个失败`}
              </span>
              <Button variant="ghost" size="sm" onClick={handleClearAll}>
                清空全部
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 拖拽上传区域 */}
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all duration-200 ${
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border hover:border-primary/50 hover:bg-muted/50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".doc,.docx,.pdf,.txt,.json,.xls,.xlsx,.ppt,.pptx,.md,.csv,.html,.htm,.rtf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tiff"
            onChange={(e) => handleFileSelect(e.target.files)}
            className="hidden"
          />
          <div className="flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <UploadIcon className="w-6 h-6 text-primary" />
            </div>
            <div>
              <p className="text-sm font-medium">点击或拖拽文件至此处上传</p>
              <p className="text-xs text-muted-foreground mt-1">
                支持 Word、PDF、TXT、Excel、PPT、Markdown、CSV、JSON、HTML、图片等格式，单个文件最大 200MB
              </p>
            </div>
            {/* 支持的文件类型图标 */}
            <div className="flex items-center gap-2 mt-2">
              {Object.entries(FILE_TYPE_CONFIG).filter(([key]) => key !== '未知').map(([key, config]) => (
                <div
                  key={key}
                  className={`w-8 h-8 rounded-lg ${config.bgColor} ${config.color} flex items-center justify-center`}
                  title={key}
                >
                  {config.icon}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 上传进度总览 */}
        {uploadingCount > 0 && (
          <div className="p-3 bg-primary/5 rounded-lg">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <Loader2Icon className="w-4 h-4 animate-spin text-primary" />
                正在处理 {uploadingCount} 个文件...
              </span>
            </div>
          </div>
        )}

        {/* 文件列表 */}
        {uploadFiles.length > 0 && (
          <div className="space-y-2 max-h-[400px] overflow-y-auto">
            <AnimatePresence mode="popLayout">
              {uploadFiles.map((file) => {
                const config = getFileConfig(file.fileType);
                return (
                  <motion.div
                    key={file.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-center gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                  >
                    {/* 文件图标 */}
                    <div className={`w-10 h-10 rounded-lg ${config.bgColor} ${config.color} flex items-center justify-center shrink-0`}>
                      {config.icon}
                    </div>

                    {/* 文件信息 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium truncate" title={file.name}>
                          {file.name}
                        </p>
                        <Badge variant="outline" className="text-xs shrink-0">
                          {file.fileType}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                        <span>{formatFileSize(file.size)}</span>
                        {file.chunkCount && (
                          <>
                            <span>·</span>
                            <span>{file.chunkCount} 个切片</span>
                          </>
                        )}
                      </div>
                      {/* 上传进度条 */}
                      {(file.status === 'uploading' || file.status === 'parsing') && (
                        <div className="mt-2">
                          <Progress value={file.progress} />
                        </div>
                      )}
                      {file.error && (
                        <p className="text-xs text-destructive mt-1">{file.error}</p>
                      )}
                    </div>

                    {/* 状态和操作 */}
                    <div className="flex items-center gap-2 shrink-0">
                      {getStatusDisplay(file)}
                      {file.status === 'failed' && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="w-7 h-7"
                          onClick={() => handleRetry(file.id)}
                          title="重试"
                        >
                          <RefreshCwIcon className="w-4 h-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="w-7 h-7 text-muted-foreground hover:text-destructive"
                        onClick={() => handleRemoveFile(file.id)}
                        title="删除"
                      >
                        <Trash2Icon className="w-4 h-4" />
                      </Button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
