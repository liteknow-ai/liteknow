import React, { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DatabaseIcon,
  UploadIcon,
  PlusIcon,
  Trash2Icon,
  Edit3Icon,
  FileSpreadsheetIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  XCircleIcon,
  SearchIcon,
  FilterIcon,
  TagIcon,
  DownloadIcon,
  MoreVerticalIcon,
  SparklesIcon,
  ShieldCheckIcon,
  AlertOctagonIcon,
  Loader2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';

import { showConfirm } from '@/lib/confirm';
import {
  listDatasets,
  uploadDataset,
  validateDataset,
  deleteDataset,
  downloadDatasetTemplate,
  downloadDataset,
} from '@/api/finetune';
import type { FinetuneDataset, DatasetValidateResult } from '@/api/finetune';

// 样本数据类型
interface ISample {
  id: string;
  instruction: string;
  input: string;
  output: string;
  category: string;
  tags: string[];
  quality: 'excellent' | 'good' | 'poor';
  issues?: string[];
  createdAt: string;
  updatedAt: string;
}

// 数据集类型（适配后端 API）
interface IDataset {
  name: string;
  path: string;
  records: number;
  created_at: number;
  stats: {
    unique_questions: number;
    avg_instruction_length: number;
    avg_output_length: number;
    with_input_ratio: number;
  };
}

// 容器动画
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

// 格式化时间
const formatTime = (timestamp: number) => {
  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

export default function DatasetManageSection() {
  const { t } = useTranslation();
  const [datasets, setDatasets] = useState<IDataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDataset, setSelectedDataset] = useState<IDataset | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSamples, setSelectedSamples] = useState<string[]>([]);

  // 弹窗状态
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [isCheckDialogOpen, setIsCheckDialogOpen] = useState(false);

  // 导入状态
  const [importProgress, setImportProgress] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState('');

  // 质检状态
  const [checkProgress, setCheckProgress] = useState(0);
  const [isChecking, setIsChecking] = useState(false);
  const [checkResults, setCheckResults] = useState<DatasetValidateResult | null>(null);

  // 加载数据集列表
  useEffect(() => {
    fetchDatasets();
  }, []);

  const fetchDatasets = async () => {
    setLoading(true);
    try {
      const result = await listDatasets();
      setDatasets(result);
      if (result.length > 0 && !selectedDataset) {
        setSelectedDataset(result[0]);
      }
    } catch (error) {
      toast.error(t('training.fetchError') || '获取数据集列表失败');
    } finally {
      setLoading(false);
    }
  };

  // 导入数据集
  const handleImportDataset = async () => {
    if (!uploadFile) {
      toast.error('请选择文件');
      return;
    }

    setIsImporting(true);
    setImportProgress(0);

    try {
      // 模拟进度
      const progressInterval = setInterval(() => {
        setImportProgress((prev) => Math.min(prev + 20, 80));
      }, 200);

      const result = await uploadDataset(uploadFile, uploadName || undefined);

      clearInterval(progressInterval);
      setImportProgress(100);

      if (result.success) {
        toast.success(
          t('training.importedSuccess') || `成功导入 ${result.total_records} 条样本`
        );
        setIsImportDialogOpen(false);
        setUploadFile(null);
        setUploadName('');
        fetchDatasets();
      } else {
        toast.error(result.error || '导入失败');
      }
    } catch (error: any) {
      toast.error(error.message || '导入失败');
    } finally {
      setIsImporting(false);
      setImportProgress(0);
    }
  };

  // 质量检查
  const handleQualityCheck = async () => {
    if (!selectedDataset) return;

    setIsChecking(true);
    setCheckProgress(0);
    setCheckResults(null);

    try {
      // 模拟进度
      const progressInterval = setInterval(() => {
        setCheckProgress((prev) => Math.min(prev + 25, 75));
      }, 300);

      const result = await validateDataset(selectedDataset.name);

      clearInterval(progressInterval);
      setCheckProgress(100);

      if (result.success) {
        setCheckResults(result);
        toast.success('质量检查完成');
      } else {
        toast.error(result.error || '检查失败');
      }
    } catch (error: any) {
      toast.error(error.message || '检查失败');
    } finally {
      setIsChecking(false);
      setCheckProgress(0);
    }
  };

  // 删除数据集
  const handleDeleteDataset = async (datasetName: string) => {
    const confirmed = await showConfirm(`确定要删除数据集「${datasetName}」吗？删除后不可恢复。`);
    if (!confirmed) return;
    try {
      await deleteDataset(datasetName);
      toast.success(t('training.datasetDeleted') || '数据集已删除');
      if (selectedDataset?.name === datasetName) {
        setSelectedDataset(datasets.length > 1 ? datasets.find(d => d.name !== datasetName) || null : null);
      }
      fetchDatasets();
    } catch (error) {
      toast.error(t('training.deleteError') || '删除失败');
    }
  };

  // 下载模板
  const handleDownloadTemplate = async () => {
    try {
      await downloadDatasetTemplate();
      toast.success('模板已下载');
    } catch (error) {
      toast.error('下载模板失败');
    }
  };

  // 下载数据集
  const handleDownloadDataset = async (datasetName: string) => {
    try {
      await downloadDataset(datasetName);
      toast.success('数据集已下载');
    } catch (error) {
      toast.error('下载失败');
    }
  };

  // 获取质量徽章
  const getQualityBadge = (score: number) => {
    if (score >= 90) {
      return <Badge className="bg-success text-success-foreground">{t('training.excellent') || '优秀'}</Badge>;
    } else if (score >= 70) {
      return <Badge variant="secondary">{t('training.good') || '良好'}</Badge>;
    } else {
      return <Badge variant="destructive">{t('training.needsImprovement') || '待优化'}</Badge>;
    }
  };

  // 计算质量分数（从校验结果）
  const getQualityScore = () => {
    if (!checkResults || !checkResults.quality) return 0;
    return checkResults.quality.score;
  };

  return (
    <div className="w-full space-y-6">
      {/* 数据集概览卡片 */}
      <section className="w-full">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : datasets.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center">
              <DatabaseIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">{t('training.noDataset') || '暂无数据集'}</p>
              <Button
                variant="outline"
                className="mt-4 gap-2"
                onClick={() => setIsImportDialogOpen(true)}
              >
                <UploadIcon className="w-4 h-4" />
                {t('training.batchImport') || '导入数据集'}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            {datasets.map((dataset) => (
              <motion.div key={dataset.name} variants={itemVariants}>
                <Card
                  className={`cursor-pointer transition-all hover:shadow-md ${
                    selectedDataset?.name === dataset.name ? 'ring-2 ring-primary' : ''
                  }`}
                  onClick={() => setSelectedDataset(dataset)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <DatabaseIcon className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-sm">{dataset.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {dataset.records} 条样本 · {dataset.stats?.unique_questions || dataset.records} 个问题
                          </p>
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreVerticalIcon className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setSelectedDataset(dataset)}>
                            查看详情
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteDataset(dataset.name);
                            }}
                          >
                            <Trash2Icon className="w-4 h-4 mr-2" />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        )}
      </section>

      {/* 数据集详情区域 */}
      {selectedDataset && (
        <section className="w-full">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <CardTitle className="text-lg">{selectedDataset.name}</CardTitle>
                  <CardDescription>
                    {selectedDataset.records} 条样本 · 创建于 {formatTime(selectedDataset.created_at)}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsImportDialogOpen(true)}
                    className="gap-1"
                  >
                    <UploadIcon className="w-4 h-4" />
                    {t('training.batchImport') || '导入'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsCheckDialogOpen(true)}
                    className="gap-1"
                  >
                    <ShieldCheckIcon className="w-4 h-4" />
                    {t('training.qualityCheck') || '质量检查'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadTemplate}
                    className="gap-1"
                  >
                    <DownloadIcon className="w-4 h-4" />
                    下载模板
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* 统计信息 */}
              <div className="grid grid-cols-4 gap-4">
                <div className="p-3 bg-muted/50 rounded-lg">
                  <p className="text-2xl font-bold">{selectedDataset.records}</p>
                  <p className="text-xs text-muted-foreground">总样本数</p>
                </div>
                <div className="p-3 bg-muted/50 rounded-lg">
                  <p className="text-2xl font-bold">{selectedDataset.stats?.unique_questions || '-'}</p>
                  <p className="text-xs text-muted-foreground">唯一问题</p>
                </div>
                <div className="p-3 bg-muted/50 rounded-lg">
                  <p className="text-2xl font-bold">{selectedDataset.stats?.avg_output_length || '-'}</p>
                  <p className="text-xs text-muted-foreground">平均回答长度</p>
                </div>
                <div className="p-3 bg-muted/50 rounded-lg">
                  <p className="text-2xl font-bold">
                    {selectedDataset.stats?.with_input_ratio
                      ? `${(selectedDataset.stats.with_input_ratio * 100).toFixed(0)}%`
                      : '-'}
                  </p>
                  <p className="text-xs text-muted-foreground">有输入场景比例</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {/* 批量导入弹窗 */}
      <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('training.batchImportTitle') || '导入数据集'}</DialogTitle>
            <DialogDescription>
              {t('training.batchImportDescription') || '支持 Excel 或 JSON 格式批量导入'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div
              className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:border-primary transition-colors"
              onClick={() => document.getElementById('dataset-file-input')?.click()}
            >
              <input
                id="dataset-file-input"
                type="file"
                accept=".xlsx,.xls,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setUploadFile(file);
                }}
              />
              {uploadFile ? (
                <div className="flex items-center gap-3">
                  <FileSpreadsheetIcon className="w-12 h-12 text-primary" />
                  <div>
                    <p className="font-medium">{uploadFile.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {(uploadFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <UploadIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-sm font-medium mb-2">{t('training.uploadFile') || '点击上传文件'}</p>
                  <p className="text-xs text-muted-foreground">
                    支持 .xlsx, .xls, .json 格式
                  </p>
                </>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">数据集名称（可选）</label>
              <Input
                placeholder="不填写则使用文件名"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                {t('training.downloadTemplateTip') || '导入前请下载模板确保格式正确'}
              </span>
              <Button variant="ghost" size="sm" onClick={handleDownloadTemplate} className="gap-1">
                <DownloadIcon className="w-4 h-4" />
                {t('training.downloadTemplate') || '下载模板'}
              </Button>
            </div>

            {isImporting && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{t('training.importing') || '导入中...'}</span>
                  <span>{importProgress}%</span>
                </div>
                <Progress value={importProgress} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsImportDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleImportDataset} disabled={!uploadFile || isImporting}>
              {isImporting ? t('training.importing') || '导入中...' : t('training.startImport') || '开始导入'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 质量检查弹窗 */}
      <Dialog open={isCheckDialogOpen} onOpenChange={setIsCheckDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('training.qualityCheckTitle') || '数据质量检查'}</DialogTitle>
            <DialogDescription>
              {t('training.qualityCheckDescription') || '自动检测数据质量问题'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {isChecking ? (
              <div className="space-y-4 text-center py-8">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
                  <ShieldCheckIcon className="w-8 h-8 text-primary animate-pulse" />
                </div>
                <p className="text-sm text-muted-foreground">{t('training.checkingQuality') || '正在检查...'}</p>
                <Progress value={checkProgress} />
              </div>
            ) : checkResults ? (
              <div className="space-y-4">
                {/* 质量评分 */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-3 bg-success/10 rounded-lg">
                    <p className="text-2xl font-bold text-success">
                      {checkResults.quality?.score || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">质量评分</p>
                  </div>
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-2xl font-bold">{checkResults.total_records || 0}</p>
                    <p className="text-xs text-muted-foreground">总样本</p>
                  </div>
                  <div className="p-3 bg-warning/10 rounded-lg">
                    <p className="text-2xl font-bold text-warning">
                      {checkResults.duplicates?.count || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">重复样本</p>
                  </div>
                  <div className="p-3 bg-destructive/10 rounded-lg">
                    <p className="text-2xl font-bold text-destructive">
                      {checkResults.contradictions?.count || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">矛盾答案</p>
                  </div>
                </div>

                {/* 格式校验 */}
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">格式校验</h4>
                  <div className="flex items-center gap-2">
                    {checkResults.format?.valid ? (
                      <Badge className="bg-success gap-1">
                        <CheckCircleIcon className="w-3 h-3" />
                        格式正确
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <XCircleIcon className="w-3 h-3" />
                        格式错误
                      </Badge>
                    )}
                    {checkResults.format?.errors?.length > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {checkResults.format.errors.length} 个错误
                      </span>
                    )}
                  </div>
                  {checkResults.format?.errors?.length > 0 && (
                    <div className="p-3 bg-destructive/10 rounded-lg">
                      {checkResults.format.errors.slice(0, 5).map((err, i) => (
                        <p key={i} className="text-xs text-destructive">{err}</p>
                      ))}
                    </div>
                  )}
                </div>

                {/* 质量问题 */}
                {checkResults.quality?.issues?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium">质量问题</h4>
                    <div className="space-y-2">
                      {checkResults.quality.issues.slice(0, 5).map((issue: any, i) => (
                        <div key={i} className="flex items-center gap-2 p-2 border rounded">
                          <AlertTriangleIcon className="w-4 h-4 text-warning" />
                          <span className="text-sm">{issue.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 最终判定 */}
                <div className="p-4 rounded-lg border">
                  {checkResults.passed ? (
                    <div className="flex items-center gap-2 text-success">
                      <CheckCircleIcon className="w-5 h-5" />
                      <span className="font-medium">数据质量合格，可用于训练</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-destructive">
                      <XCircleIcon className="w-5 h-5" />
                      <span className="font-medium">数据存在问题，建议修复后再训练</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <ShieldCheckIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-sm text-muted-foreground">
                  {t('training.clickToStartCheck') || '点击开始检查'}
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCheckDialogOpen(false)}>
              {t('common.close') || '关闭'}
            </Button>
            {!checkResults && (
              <Button onClick={handleQualityCheck} disabled={isChecking}>
                {isChecking ? t('training.checking') || '检查中...' : t('training.startCheck') || '开始检查'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}