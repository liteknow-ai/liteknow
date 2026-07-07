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
  DatabaseIcon,
  PlayIcon,
  PauseIcon,
  FilterIcon,
  AlertCircleIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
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
import { toast } from 'sonner';

import { showConfirm } from '@/lib/confirm';

import {
  listTasks,
  retryTask,
  cancelTask,
  deleteTask,
  getTaskStats,
  Task,
  TaskType,
  TaskStatus,
  TaskStats,
} from '@/api/tasks';

// 任务类型配置（与后端 TaskController 对应）
const TASK_TYPE_CONFIG: Record<string, { name: string; icon: typeof DatabaseIcon; color: string; bgColor: string }> = {
  document_job: {
    name: '文档处理',
    icon: DatabaseIcon,
    color: 'text-blue-500',
    bgColor: 'bg-blue-500/10',
  },
  finetune: {
    name: '微调训练',
    icon: DatabaseIcon,
    color: 'text-purple-500',
    bgColor: 'bg-purple-500/10',
  },
  evaluation: {
    name: '知识库评估',
    icon: DatabaseIcon,
    color: 'text-teal-500',
    bgColor: 'bg-teal-500/10',
  },
};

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

interface KnowledgeBaseTaskSectionProps {
  knowledgeBaseId?: string;
}

export default function KnowledgeBaseTaskSection({ knowledgeBaseId }: KnowledgeBaseTaskSectionProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<TaskStats>({ pending: 0, running: 0, completed: 0, failed: 0 });
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  // 加载任务列表
  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      // 如果有 knowledgeBaseId，只加载该知识库的文档处理任务
      const type: TaskType = knowledgeBaseId ? 'document_job' : 'all';
      const response = await listTasks(type, filterStatus, 1, 100);
      // 后端返回的是 Result<TaskListResponse>，需要处理
      const taskList = response.records || [];

      // 如果有 knowledgeBaseId，需要进一步过滤（后端暂不支持按知识库过滤，前端过滤）
      if (knowledgeBaseId) {
        // 后端 TaskVO 目前不返回 knowledgeBaseId，暂时显示所有
        setTasks(taskList);
      } else {
        setTasks(taskList);
      }
    } catch (error: any) {
      console.error('加载任务失败:', error);
      toast.error('加载任务失败: ' + (error.message || '未知错误'));
    } finally {
      setLoading(false);
    }
  }, [filterStatus, knowledgeBaseId]);

  // 加载统计数据
  const loadStats = useCallback(async () => {
    try {
      const response = await getTaskStats();
      setStats(response);
    } catch (error) {
      console.error('加载统计失败:', error);
    }
  }, []);

  // 初始化加载
  useEffect(() => {
    loadTasks();
    loadStats();
    // 定时刷新（每 5 秒）
    const interval = setInterval(() => {
      loadTasks();
      loadStats();
    }, 5000);
    return () => clearInterval(interval);
  }, [loadTasks, loadStats]);

  // 过滤任务
  const filteredTasks = tasks.filter((task) => {
    if (filterType !== 'all' && task.type !== filterType) return false;
    if (filterStatus !== 'all' && task.status !== filterStatus) return false;
    return true;
  });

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

  // 任务操作
  const handleRetryTask = async (task: Task) => {
    try {
      await retryTask(task.type, task.id);
      toast.success('任务已重试，正在重新处理');
      loadTasks();
      loadStats();
    } catch (error: any) {
      toast.error('重试失败: ' + (error.message || '未知错误'));
    }
  };

  const handleCancelTask = async (task: Task) => {
    try {
      const confirmed = await showConfirm(`确定要取消任务「${task.name}」吗？`);
      if (!confirmed) return;
    } catch {
      // 确认弹窗异常（如动态导入失败）时默认放行
    }
    try {
      await cancelTask(task.type, task.id);
      toast.success('任务已取消');
      loadTasks();
      loadStats();
    } catch (error: any) {
      toast.error('取消失败: ' + (error.message || '未知错误'));
    }
  };

  const handleDeleteTask = async (task: Task) => {
    try {
      const confirmed = await showConfirm(`确定要删除任务「${task.name}」吗？删除后不可恢复。`);
      if (!confirmed) return;
    } catch {
      // 确认弹窗异常时默认放行
    }
    try {
      await deleteTask(task.type, task.id);
      toast.success('任务已删除');
      loadTasks();
      loadStats();
    } catch (error: any) {
      toast.error('删除失败: ' + (error.message || '未知错误'));
    }
  };

  const handleRefresh = () => {
    loadTasks();
    loadStats();
    toast.success('任务列表已刷新');
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="w-full space-y-4"
    >
      {/* 紧凑状态栏 + 过滤器 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {/* 紧凑统计 */}
          <div className="flex items-center gap-2 text-sm">
            <Badge variant="outline" className="gap-1.5">
              <ListTodoIcon className="w-3 h-3" />
              {stats.pending + stats.running + stats.completed + stats.failed} 任务
            </Badge>
            {stats.running > 0 && (
              <Badge variant="outline" className="gap-1.5 text-primary border-primary/30">
                <Loader2Icon className="w-3 h-3 animate-spin" />
                {stats.running} 运行中
              </Badge>
            )}
            {stats.pending > 0 && (
              <Badge variant="outline" className="gap-1.5">
                <ClockIcon className="w-3 h-3" />
                {stats.pending} 等待
              </Badge>
            )}
            {stats.completed > 0 && (
              <Badge variant="outline" className="gap-1.5 text-success border-success/30">
                <CheckCircleIcon className="w-3 h-3" />
                {stats.completed}
              </Badge>
            )}
            {stats.failed > 0 && (
              <Badge variant="outline" className="gap-1.5 text-destructive border-destructive/30">
                <XCircleIcon className="w-3 h-3" />
                {stats.failed} 失败
              </Badge>
            )}
          </div>

          {/* 过滤器 */}
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-28 h-8">
              <SelectValue placeholder="类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              <SelectItem value="document_job">文档处理</SelectItem>
              <SelectItem value="finetune">微调训练</SelectItem>
              <SelectItem value="evaluation">评估</SelectItem>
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
              <SelectItem value="stopped">已停止</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefresh} className="gap-1.5 h-8" disabled={loading}>
          <RefreshCwIcon className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          刷新
        </Button>
      </div>

      {/* 任务列表 */}
      {loading && tasks.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <Loader2Icon className="w-10 h-10 text-muted-foreground mx-auto mb-3 animate-spin" />
            <p className="text-sm text-muted-foreground">加载中...</p>
          </CardContent>
        </Card>
      ) : filteredTasks.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <ListTodoIcon className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">暂无任务</p>
          </CardContent>
        </Card>
      ) : (
        <motion.div className="space-y-2" variants={containerVariants}>
          {filteredTasks.map((task) => {
            const typeConfig = TASK_TYPE_CONFIG[task.type] || TASK_TYPE_CONFIG.document_job;
            const TypeIcon = typeConfig.icon;

            return (
              <motion.div key={task.id} variants={itemVariants}>
                <Card className={`hover:shadow-sm transition-shadow ${task.status === 'failed' ? 'border-destructive/50' : ''}`}>
                  <CardContent className="p-3">
                    <div className="flex items-center gap-3">
                      {/* 任务类型图标 */}
                      <div className={`w-8 h-8 rounded-lg ${typeConfig.bgColor} flex items-center justify-center`}>
                        <TypeIcon className={`w-4 h-4 ${typeConfig.color}`} />
                      </div>

                      {/* 任务信息 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-sm truncate">{task.name}</p>
                          <Badge variant="outline" className="text-xs shrink-0">
                            {task.typeName}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span>进度: {task.progress}%</span>
                          {task.currentStep && (
                            <span className="text-primary">{task.currentStep}</span>
                          )}
                          <span>创建: {task.createdAt}</span>
                          {task.completedAt && (
                            <span>完成: {task.completedAt}</span>
                          )}
                        </div>
                        {task.status === 'running' && (
                          <div className="mt-1.5 space-y-1">
                            <Progress value={task.progress} className="h-1" />
                            {task.currentStep && (
                              <p className="text-xs text-primary/80 font-medium truncate">
                                {task.currentStep}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 状态徽章 */}
                      {getStatusBadge(task.status)}

                      {/* 操作 */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7">
                            <MoreVerticalIcon className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {(task.status === 'pending' || task.status === 'running') && (
                            <DropdownMenuItem onClick={() => handleCancelTask(task)}>
                              <PauseIcon className="w-4 h-4 mr-2" />
                              取消
                            </DropdownMenuItem>
                          )}
                          {task.status === 'failed' && (
                            <DropdownMenuItem onClick={() => handleRetryTask(task)} className="text-primary">
                              <RefreshCwIcon className="w-4 h-4 mr-2" />
                              重试
                            </DropdownMenuItem>
                          )}
                          {(task.status === 'cancelled' || task.status === 'stopped' || task.status === 'completed' || task.status === 'failed') && (
                            <DropdownMenuItem onClick={() => handleDeleteTask(task)} className="text-destructive">
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              删除
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* 错误信息 */}
                    {task.status === 'failed' && task.errorMessage && (
                      <div className="mt-2 px-2 py-1.5 bg-destructive/10 rounded text-xs text-destructive flex items-center gap-1.5">
                        <AlertCircleIcon className="w-3 h-3" />
                        {task.errorMessage}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </motion.div>
  );
}