import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ListTodoIcon,
  Loader2Icon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  RefreshCwIcon,
  Trash2Icon,
  MoreVerticalIcon,
  FileTextIcon,
  CpuIcon,
  BarChart3Icon,
  DownloadIcon,
  PlayIcon,
  PauseIcon,
  AlertTriangleIcon,
  FilterIcon,
  DatabaseIcon,
  ZapIcon,
  BookOpenIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { PageHeader } from '@/components/shared';
import { CanEdit, GuestModeNotice } from '@/components/permission';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  listTasks,
  getTaskStats,
  retryTask,
  cancelTask,
  deleteTask,
} from '@/api/tasks';
import type { Task, TaskType, TaskStatus, TaskStats } from '@/api/tasks';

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

// 任务类型配置
const TASK_TYPE_CONFIG: Record<string, { name: string; icon: React.ElementType; color: string; bgColor: string }> = {
  document_job: {
    name: '文档处理',
    icon: FileTextIcon,
    color: 'text-blue-500',
    bgColor: 'bg-blue-500/10',
  },
  finetune: {
    name: '微调训练',
    icon: CpuIcon,
    color: 'text-purple-500',
    bgColor: 'bg-purple-500/10',
  },
  evaluation: {
    name: '知识库评估',
    icon: BarChart3Icon,
    color: 'text-green-500',
    bgColor: 'bg-green-500/10',
  },
  model_download: {
    name: '模型下载',
    icon: DownloadIcon,
    color: 'text-orange-500',
    bgColor: 'bg-orange-500/10',
  },
};

export default function TaskManagementPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<TaskStats>({ pending: 0, running: 0, completed: 0, failed: 0 });
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  // 加载任务列表
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [taskResult, statsResult] = await Promise.all([
        listTasks(filterType as TaskType, filterStatus, 1, 100),
        getTaskStats(),
      ]);
      setTasks(taskResult.records || []);
      setStats(statsResult);
    } catch (error) {
      console.error('加载任务数据失败:', error);
      toast.error('加载任务数据失败');
    } finally {
      setIsLoading(false);
    }
  }, [filterType, filterStatus]);

  useEffect(() => {
    loadData();
    // 设置轮询刷新（运行中的任务需要实时更新）
    const interval = setInterval(() => {
      if (stats.running > 0) {
        loadData();
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [loadData, stats.running]);

  // 获取状态徽章
  const getStatusBadge = (status: TaskStatus) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="outline" className="gap-1">
            <ClockIcon className="w-3 h-3" />
            等待中
          </Badge>
        );
      case 'running':
        return (
          <Badge variant="secondary" className="gap-1 bg-primary/10 text-primary">
            <Loader2Icon className="w-3 h-3 animate-spin" />
            运行中
          </Badge>
        );
      case 'completed':
        return (
          <Badge className="gap-1 bg-success text-success-foreground">
            <CheckCircleIcon className="w-3 h-3" />
            已完成
          </Badge>
        );
      case 'failed':
        return (
          <Badge variant="destructive" className="gap-1">
            <XCircleIcon className="w-3 h-3" />
            失败
          </Badge>
        );
      case 'stopped':
      case 'cancelled':
        return (
          <Badge variant="outline" className="gap-1 text-warning border-warning">
            <PauseIcon className="w-3 h-3" />
            已取消
          </Badge>
        );
      default:
        return <Badge variant="outline">未知</Badge>;
    }
  };

  // 操作处理
  const handleRetry = async (task: Task) => {
    try {
      await retryTask(task.type, task.id);
      toast.success('任务已重新启动');
      loadData();
    } catch (error) {
      console.error('重试失败:', error);
      toast.error('重试失败');
    }
  };

  const handleCancel = async (task: Task) => {
    try {
      await cancelTask(task.type, task.id);
      toast.success('任务已取消');
      loadData();
    } catch (error) {
      console.error('取消失败:', error);
      toast.error('取消失败');
    }
  };

  const handleDelete = async () => {
    if (!selectedTask) return;
    try {
      await deleteTask(selectedTask.type, selectedTask.id);
      toast.success('任务已删除');
      setDeleteDialogOpen(false);
      setSelectedTask(null);
      loadData();
    } catch (error: any) {
      console.error('删除失败:', error);
      toast.error(error?.message || '删除失败');
    }
  };

  const openDeleteDialog = (task: Task) => {
    setSelectedTask(task);
    setDeleteDialogOpen(true);
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="w-full space-y-6"
    >
      {/* 游客模式提示 */}
      <GuestModeNotice />

      {/* 页面头部 */}
      <section className="w-full">
        <PageHeader
          title="任务管理"
          description="管理文档处理、模型微调、知识库评估等后台任务"
          actions={
            <Button variant="outline" size="sm" className="gap-1.5" onClick={loadData}>
              <RefreshCwIcon className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
          }
        />
      </section>

      {/* 状态统计 */}
      <section className="w-full grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
              <ListTodoIcon className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.pending + stats.running + stats.completed + stats.failed}</p>
              <p className="text-xs text-muted-foreground">总任务数</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Loader2Icon className="w-5 h-5 text-primary animate-spin" />
            </div>
            <div>
              <p className="text-2xl font-bold text-primary">{stats.running}</p>
              <p className="text-xs text-muted-foreground">运行中</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center">
              <CheckCircleIcon className="w-5 h-5 text-success" />
            </div>
            <div>
              <p className="text-2xl font-bold text-success">{stats.completed}</p>
              <p className="text-xs text-muted-foreground">已完成</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-destructive/10 flex items-center justify-center">
              <XCircleIcon className="w-5 h-5 text-destructive" />
            </div>
            <div>
              <p className="text-2xl font-bold text-destructive">{stats.failed}</p>
              <p className="text-xs text-muted-foreground">失败</p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 任务列表 */}
      <section className="w-full">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">任务列表</CardTitle>
              <div className="flex items-center gap-2">
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="w-28 h-8">
                    <SelectValue placeholder="类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类型</SelectItem>
                    <SelectItem value="document_job">文档处理</SelectItem>
                    <SelectItem value="finetune">微调训练</SelectItem>
                    <SelectItem value="evaluation">知识库评估</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="w-28 h-8">
                    <SelectValue placeholder="状态" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="running">运行中</SelectItem>
                    <SelectItem value="pending">等待中</SelectItem>
                    <SelectItem value="completed">已完成</SelectItem>
                    <SelectItem value="failed">失败</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {isLoading ? (
              <div className="py-12 flex items-center justify-center">
                <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : tasks.length === 0 ? (
              <div className="py-12 flex flex-col items-center">
                <ListTodoIcon className="w-12 h-12 text-muted-foreground/50 mb-3" />
                <p className="text-muted-foreground">暂无任务</p>
              </div>
            ) : (
              <motion.div className="space-y-2" variants={containerVariants}>
                {tasks.map((task) => {
                  const typeConfig = TASK_TYPE_CONFIG[task.type] || {
                    name: task.typeName,
                    icon: DatabaseIcon,
                    color: 'text-gray-500',
                    bgColor: 'bg-gray-500/10',
                  };
                  const TypeIcon = typeConfig.icon;

                  return (
                    <motion.div key={`${task.type}-${task.id}`} variants={itemVariants}>
                      <div className="p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
                        <div className="flex items-center gap-3">
                          {/* 任务类型图标 */}
                          <div className={`w-10 h-10 rounded-lg ${typeConfig.bgColor} flex items-center justify-center`}>
                            <TypeIcon className={`w-5 h-5 ${typeConfig.color}`} />
                          </div>

                          {/* 任务信息 */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-medium truncate">{task.name}</p>
                              <Badge variant="outline" className="text-xs shrink-0">
                                {typeConfig.name}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                              <span>进度: {task.progress}%</span>
                              <span>{task.createdAt}</span>
                              {task.completedAt && task.status === 'completed' && (
                                <span>完成于 {task.completedAt}</span>
                              )}
                            </div>
                            {task.status === 'running' && (
                              <Progress value={task.progress} className="h-1.5 mt-2" />
                            )}
                          </div>

                          {/* 状态徽章 */}
                          {getStatusBadge(task.status)}

                          {/* 操作 */}
                          <CanEdit>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreVerticalIcon className="w-4 h-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {task.status === 'failed' && (
                                  <DropdownMenuItem onClick={() => handleRetry(task)}>
                                    <RefreshCwIcon className="w-4 h-4 mr-2" />
                                    重试
                                  </DropdownMenuItem>
                                )}
                                {(task.status === 'running' || task.status === 'pending') && (
                                  <DropdownMenuItem onClick={() => handleCancel(task)}>
                                    <PauseIcon className="w-4 h-4 mr-2" />
                                    取消
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-destructive" onClick={() => openDeleteDialog(task)}>
                                  <Trash2Icon className="w-4 h-4 mr-2" />
                                  删除
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </CanEdit>
                        </div>

                        {/* 错误信息 */}
                        {task.status === 'failed' && task.errorMessage && (
                          <div className="mt-2 px-3 py-2 bg-destructive/10 rounded text-sm text-destructive flex items-center gap-2">
                            <AlertTriangleIcon className="w-4 h-4" />
                            {task.errorMessage}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* 删除确认对话框 */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>删除任务</DialogTitle>
            <DialogDescription>
              确定要删除任务 "{selectedTask?.name}" 吗？此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          {selectedTask && (
            <div className="p-3 bg-muted/50 rounded-lg space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{TASK_TYPE_CONFIG[selectedTask.type]?.name || selectedTask.typeName}</Badge>
                {getStatusBadge(selectedTask.status)}
              </div>
              <p className="text-sm text-muted-foreground">创建时间: {selectedTask.createdAt}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}