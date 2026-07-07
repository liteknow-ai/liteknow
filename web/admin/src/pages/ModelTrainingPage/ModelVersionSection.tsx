import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GitBranchIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  RotateCcwIcon,
  GitCompareIcon,
  ChevronDownIcon,
  MoreVerticalIcon,
  TagIcon,
  UserIcon,
  BarChart3Icon,
  PlayIcon,
  PauseIcon,
  ArchiveIcon,
  AlertTriangleIcon,
  TrashIcon,
  EditIcon,
  DownloadIcon,
  MergeIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import {
  listVersions,
  getVersion,
  loadVersion,
  unloadVersion,
  deleteVersion,
  renameVersion,
  mergeVersion,
  compareVersions,
  LoRAVersion,
} from '@/api/finetune';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 },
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

export default function ModelVersionSection() {
  const [versions, setVersions] = useState<LoRAVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedVersionName, setLoadedVersionName] = useState<string>('');
  const [selectedVersions, setSelectedVersions] = useState<string[]>([]);
  const [compareDialogOpen, setCompareDialogOpen] = useState(false);
  const [rollbackDialogOpen, setRollbackDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [compareResultDialogOpen, setCompareResultDialogOpen] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<LoRAVersion | null>(null);
  const [expandedVersions, setExpandedVersions] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [mergeOutputName, setMergeOutputName] = useState('');
  const [compareQuestions, setCompareQuestions] = useState<string[]>([]);
  const [compareResult, setCompareResult] = useState<any>(null);
  const [testQuestionInput, setTestQuestionInput] = useState('');

  useEffect(() => {
    fetchVersions();
  }, []);

  const fetchVersions = async () => {
    try {
      setLoading(true);
      const result = await listVersions();
      setVersions(result);
    } catch (error) {
      toast.error('加载版本列表失败');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (version: LoRAVersion) => {
    if (version.name === loadedVersionName) {
      return (
        <Badge className="bg-success text-success-foreground gap-1">
          <CheckCircleIcon className="w-3 h-3" />
          当前启用
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" className="gap-1">
        <PauseIcon className="w-3 h-3" />
        未启用
      </Badge>
    );
  };

  const handleVersionSelect = (versionName: string) => {
    setSelectedVersions((prev) => {
      if (prev.includes(versionName)) {
        return prev.filter((id) => id !== versionName);
      }
      if (prev.length >= 2) {
        return [prev[1], versionName];
      }
      return [...prev, versionName];
    });
  };

  const toggleExpand = (versionName: string) => {
    setExpandedVersions((prev) =>
      prev.includes(versionName)
        ? prev.filter((id) => id !== versionName)
        : [...prev, versionName]
    );
  };

  const handleLoadVersion = async (version: LoRAVersion) => {
    try {
      const result = await loadVersion(version.name);
      if (result.success) {
        setLoadedVersionName(version.name);
        toast.success(`版本 ${version.name} 已加载启用`);
        fetchVersions();
      } else {
        toast.error(result.error || '加载版本失败');
      }
    } catch (error: any) {
      toast.error(error.message || '加载版本失败');
    }
  };

  const handleUnloadVersion = async () => {
    try {
      const result = await unloadVersion();
      if (result.success) {
        setLoadedVersionName('');
        toast.success('已卸载当前版本，恢复为基座模型');
        fetchVersions();
      } else {
        toast.error(result.message || '卸载失败');
      }
    } catch (error: any) {
      toast.error(error.message || '卸载失败');
    }
  };

  const handleRollback = (version: LoRAVersion) => {
    setSelectedVersion(version);
    setRollbackDialogOpen(true);
  };

  const confirmRollback = async () => {
    if (!selectedVersion) return;
    await handleLoadVersion(selectedVersion);
    setRollbackDialogOpen(false);
  };

  const handleDelete = (version: LoRAVersion) => {
    setSelectedVersion(version);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!selectedVersion) return;
    try {
      await deleteVersion(selectedVersion.name);
      toast.success(`版本 ${selectedVersion.name} 已删除`);
      fetchVersions();
      setDeleteDialogOpen(false);
    } catch (error: any) {
      toast.error(error.message || '删除失败');
    }
  };

  const handleRename = (version: LoRAVersion) => {
    setSelectedVersion(version);
    setNewName(version.name);
    setRenameDialogOpen(true);
  };

  const confirmRename = async () => {
    if (!selectedVersion || !newName || newName === selectedVersion.name) return;
    try {
      const result = await renameVersion(selectedVersion.name, newName);
      if (result.success) {
        toast.success(`版本已重命名为 ${newName}`);
        fetchVersions();
        setRenameDialogOpen(false);
      }
    } catch (error: any) {
      toast.error(error.message || '重命名失败');
    }
  };

  const handleMerge = (version: LoRAVersion) => {
    setSelectedVersion(version);
    setMergeOutputName(`${version.name}-merged`);
    setMergeDialogOpen(true);
  };

  const confirmMerge = async () => {
    if (!selectedVersion) return;
    try {
      const result = await mergeVersion(selectedVersion.name, mergeOutputName);
      if (result.success) {
        toast.success(`已合并导出模型 ${result.output_name}`);
        setMergeDialogOpen(false);
      } else {
        toast.error(result.error || '合并失败');
      }
    } catch (error: any) {
      toast.error(error.message || '合并失败');
    }
  };

  const openCompareDialog = () => {
    if (selectedVersions.length !== 2) {
      toast.error('请选择两个版本进行对比');
      return;
    }
    setCompareQuestions([]);
    setTestQuestionInput('');
    setCompareDialogOpen(true);
  };

  const addTestQuestion = () => {
    if (!testQuestionInput.trim()) return;
    setCompareQuestions(prev => [...prev, testQuestionInput.trim()]);
    setTestQuestionInput('');
  };

  const runCompare = async () => {
    if (selectedVersions.length !== 2) {
      toast.error('请选择两个版本');
      return;
    }
    if (compareQuestions.length === 0) {
      toast.error('请至少添加一个测试问题');
      return;
    }

    try {
      const result = await compareVersions(selectedVersions, compareQuestions);
      if (result.success) {
        setCompareResult(result);
        setCompareDialogOpen(false);
        setCompareResultDialogOpen(true);
      } else {
        toast.error(result.error || '对比失败');
      }
    } catch (error: any) {
      toast.error(error.message || '对比失败');
    }
  };

  const formatSize = (mb: number) => {
    if (mb < 1) return `${(mb * 1024).toFixed(1)} KB`;
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${mb.toFixed(1)} MB`;
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp * 1000);
    return date.toLocaleString('zh-CN');
  };

  return (
    <div className="w-full space-y-4">
      {/* 紧凑状态栏 + 操作区 */}
      <section className="w-full flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* 紧凑统计 */}
          <Badge variant="outline" className="gap-1.5">
            <GitBranchIcon className="w-3 h-3" />
            {versions.length} 版本
          </Badge>
          {loadedVersionName && (
            <Badge variant="outline" className="gap-1.5 text-success border-success/30">
              <CheckCircleIcon className="w-3 h-3" />
              {loadedVersionName}
            </Badge>
          )}
          <Badge variant="outline" className="gap-1.5">
            <ArchiveIcon className="w-3 h-3" />
            {formatSize(versions.reduce((acc, v) => acc + v.size_mb, 0))}
          </Badge>
          {versions.length > 0 && (
            <Badge variant="outline" className="gap-1.5">
              <BarChart3Icon className="w-3 h-3" />
              Rank {Math.round(versions.reduce((acc, v) => acc + v.lora_rank, 0) / versions.length)}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* 已选择版本对比 */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              已选 {selectedVersions.length}/2
            </span>
            {selectedVersions.length > 0 && (
              <div className="flex gap-1">
                {selectedVersions.map((name) => (
                  <Badge key={name} variant="secondary" className="gap-1 text-xs">
                    {name}
                    <button onClick={() => handleVersionSelect(name)} className="hover:text-destructive">
                      <XCircleIcon className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {loadedVersionName && (
            <Button variant="outline" size="sm" onClick={handleUnloadVersion} className="gap-1.5 h-8">
              <PauseIcon className="w-3.5 h-3.5" />
              卸载
            </Button>
          )}
          <Button
            onClick={openCompareDialog}
            disabled={selectedVersions.length !== 2}
            size="sm"
            className="gap-1.5 h-8"
          >
            <GitCompareIcon className="w-3.5 h-3.5" />
            对比
          </Button>
        </div>
      </section>

      <section className="w-full">
        {loading ? (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">加载中...</p>
            </CardContent>
          </Card>
        ) : versions.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">暂无训练版本，请先完成模型训练</p>
            </CardContent>
          </Card>
        ) : (
          <AnimatePresence mode="wait">
            {versions.map((version, index) => (
              <motion.div
                key={version.name}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ delay: index * 0.05 }}
              >
                <Card className={`mb-4 ${version.name === loadedVersionName ? 'border-success border-2' : ''}`}>
                  <CardContent className="p-0">
                    <div className="p-4 flex items-start gap-4">
                      <div className="pt-1">
                        <button
                          onClick={() => handleVersionSelect(version.name)}
                          className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                            selectedVersions.includes(version.name)
                              ? 'bg-primary border-primary'
                              : 'border-muted-foreground/30 hover:border-primary'
                          }`}
                        >
                          {selectedVersions.includes(version.name) && (
                            <CheckCircleIcon className="w-3.5 h-3.5 text-primary-foreground" />
                          )}
                        </button>
                      </div>

                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="font-semibold text-lg">{version.name}</h3>
                          {getStatusBadge(version)}
                          <div className="flex gap-1">
                            {version.target_modules.map((mod) => (
                              <Badge key={mod} variant="outline" className="text-xs">
                                {mod}
                              </Badge>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <ClockIcon className="w-4 h-4" />
                            {formatDate(version.created_at)}
                          </span>
                          <span className="flex items-center gap-1">
                            <ArchiveIcon className="w-4 h-4" />
                            {formatSize(version.size_mb)}
                          </span>
                          <span className="flex items-center gap-1">
                            <BarChart3Icon className="w-4 h-4" />
                            Rank: {version.lora_rank}
                          </span>
                          <span className="flex items-center gap-1">
                            Alpha: {version.lora_alpha}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {version.name !== loadedVersionName && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleLoadVersion(version)}
                            className="gap-1"
                          >
                            <PlayIcon className="w-4 h-4" />
                            启用
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => toggleExpand(version.name)}>
                              查看详情
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleRename(version)}>
                              <EditIcon className="w-4 h-4 mr-2" />
                              重命名
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleMerge(version)}>
                              <MergeIcon className="w-4 h-4 mr-2" />
                              合并导出
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => handleDelete(version)}
                              className="text-destructive"
                            >
                              <TrashIcon className="w-4 h-4 mr-2" />
                              删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => toggleExpand(version.name)}
                        >
                          <motion.div
                            animate={{ rotate: expandedVersions.includes(version.name) ? 180 : 0 }}
                            transition={{ duration: 0.2 }}
                          >
                            <ChevronDownIcon className="w-4 h-4" />
                          </motion.div>
                        </Button>
                      </div>
                    </div>

                    <AnimatePresence>
                      {expandedVersions.includes(version.name) && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.3 }}
                          className="border-t border-border"
                        >
                          <div className="p-4 bg-muted/30">
                            <Tabs defaultValue="config" className="w-full">
                              <TabsList>
                                <TabsTrigger value="config">适配器配置</TabsTrigger>
                                <TabsTrigger value="metadata">元数据</TabsTrigger>
                                <TabsTrigger value="train">训练记录</TabsTrigger>
                              </TabsList>
                              <TabsContent value="config" className="mt-4">
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                  <div>
                                    <p className="text-sm text-muted-foreground">LoRA Rank</p>
                                    <p className="font-medium">{version.lora_rank}</p>
                                  </div>
                                  <div>
                                    <p className="text-sm text-muted-foreground">LoRA Alpha</p>
                                    <p className="font-medium">{version.lora_alpha}</p>
                                  </div>
                                  <div>
                                    <p className="text-sm text-muted-foreground">目标模块</p>
                                    <p className="font-medium">{version.target_modules.join(', ')}</p>
                                  </div>
                                  <div>
                                    <p className="text-sm text-muted-foreground">文件大小</p>
                                    <p className="font-medium">{formatSize(version.size_mb)}</p>
                                  </div>
                                </div>
                                {version.adapter_config && (
                                  <div className="mt-4 p-3 bg-muted rounded-lg">
                                    <p className="text-sm text-muted-foreground mb-2">适配器配置</p>
                                    <pre className="text-xs font-mono overflow-auto">
                                      {JSON.stringify(version.adapter_config, null, 2)}
                                    </pre>
                                  </div>
                                )}
                              </TabsContent>
                              <TabsContent value="metadata" className="mt-4">
                                {version.metadata ? (
                                  <div className="p-3 bg-muted rounded-lg">
                                    <pre className="text-xs font-mono overflow-auto">
                                      {JSON.stringify(version.metadata, null, 2)}
                                    </pre>
                                  </div>
                                ) : (
                                  <p className="text-muted-foreground">暂无元数据</p>
                                )}
                              </TabsContent>
                              <TabsContent value="train" className="mt-4">
                                {version.train_log ? (
                                  <div className="p-3 bg-muted rounded-lg">
                                    <pre className="text-xs font-mono overflow-auto max-h-48">
                                      {JSON.stringify(version.train_log, null, 2)}
                                    </pre>
                                  </div>
                                ) : (
                                  <p className="text-muted-foreground">暂无训练日志</p>
                                )}
                              </TabsContent>
                            </Tabs>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </section>

      <Dialog open={compareDialogOpen} onOpenChange={setCompareDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitCompareIcon className="w-5 h-5" />
              版本对比
            </DialogTitle>
            <DialogDescription>
              添加测试问题，对比两个版本的输出效果
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="flex gap-2">
              {selectedVersions.map((name) => (
                <Badge key={name} variant="outline">{name}</Badge>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="输入测试问题"
                value={testQuestionInput}
                onChange={(e) => setTestQuestionInput(e.target.value)}
              />
              <Button onClick={addTestQuestion} variant="outline">添加</Button>
            </div>
            {compareQuestions.length > 0 && (
              <div className="space-y-2">
                <Label>测试问题列表</Label>
                {compareQuestions.map((q, i) => (
                  <div key={i} className="flex items-center gap-2 p-2 bg-muted rounded">
                    <span className="text-sm">{q}</span>
                    <button
                      onClick={() => setCompareQuestions(prev => prev.filter((_, idx) => idx !== i))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <XCircleIcon className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompareDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={runCompare} disabled={compareQuestions.length === 0}>
              开始对比
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={compareResultDialogOpen} onOpenChange={setCompareResultDialogOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitCompareIcon className="w-5 h-5" />
              对比结果
            </DialogTitle>
            <DialogDescription>
              各版本对测试问题的输出对比
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 overflow-auto max-h-[60vh]">
            {compareResult && (
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b">
                    <th className="p-2 text-left">测试问题</th>
                    {compareResult.versions.map((v: string) => (
                      <th key={v} className="p-2 text-left">{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {compareResult.test_questions.map((q: string, i: number) => (
                    <tr key={i} className="border-b">
                      <td className="p-2 text-sm">{q}</td>
                      {compareResult.versions.map((v: string) => (
                        <td key={v} className="p-2 text-sm">
                          <div className="p-2 bg-muted rounded max-w-xs overflow-auto">
                            {compareResult.results[v]?.[q] || '-'}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompareResultDialogOpen(false)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rollbackDialogOpen} onOpenChange={setRollbackDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <AlertTriangleIcon className="w-5 h-5" />
              确认切换版本
            </DialogTitle>
            <DialogDescription>
              确定要切换到版本 {selectedVersion?.name} 吗？当前模型将被替换。
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 bg-muted/50 rounded-lg p-4">
            <p className="font-medium">{selectedVersion?.name}</p>
            <p className="text-sm text-muted-foreground">
              Rank: {selectedVersion?.lora_rank}, Alpha: {selectedVersion?.lora_alpha}
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              创建时间: {selectedVersion && formatDate(selectedVersion.created_at)}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRollbackDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={confirmRollback} className="gap-2">
              <RotateCcwIcon className="w-4 h-4" />
              确认切换
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <TrashIcon className="w-5 h-5" />
              确认删除
            </DialogTitle>
            <DialogDescription>
              删除版本 {selectedVersion?.name} 后无法恢复，确定要删除吗？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={renameDialogOpen} onOpenChange={setRenameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重命名版本</DialogTitle>
            <DialogDescription>为版本 {selectedVersion?.name} 设置新名称</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label htmlFor="newName">新名称</Label>
            <Input
              id="newName"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-2"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={confirmRename} disabled={!newName || newName === selectedVersion?.name}>
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MergeIcon className="w-5 h-5" />
              合并导出
            </DialogTitle>
            <DialogDescription>
              将 LoRA 适配器参数合并到基座模型，导出完整模型
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <p className="text-sm text-muted-foreground">
              版本: {selectedVersion?.name} (Rank: {selectedVersion?.lora_rank})
            </p>
            <div>
              <Label htmlFor="mergeOutputName">导出模型名称</Label>
              <Input
                id="mergeOutputName"
                value={mergeOutputName}
                onChange={(e) => setMergeOutputName(e.target.value)}
                className="mt-2"
              />
            </div>
            <div className="p-3 bg-warning/10 rounded-lg border border-warning/30">
              <p className="text-sm text-warning">
                合并后的模型可独立使用，无需加载 LoRA adapter，但文件体积会显著增大。
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMergeDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={confirmMerge} disabled={!mergeOutputName}>
              开始合并
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}