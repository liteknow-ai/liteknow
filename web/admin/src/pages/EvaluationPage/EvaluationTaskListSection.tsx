import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  MoreVerticalIcon,
  SearchIcon,
  FilterIcon,
  PlusIcon,
  BarChart3Icon,
  ClockIcon,
  CheckCircle2Icon,
  XCircleIcon,
  Loader2Icon,
  ChevronRightIcon,
  Trash2Icon,
  Edit3Icon,
  FileTextIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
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
import { toast } from 'sonner';

import { showConfirm } from '@/lib/confirm';
import { listEvaluationTasks, deleteEvaluationTask, startEvaluationTask, type EvaluationTask } from '@/api/knowledge';

// 评测任务类型
interface IEvaluationTask {
  id: string;
  name: string;
  modelName: string;
  modelVersion: string;
  datasetName: string;
  datasetSize: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'paused';
  progress: number;
  metrics?: {
    accuracy?: number;
    f1Score?: number;
    precision?: number;
    recall?: number;
    bleu?: number;
    rouge?: number;
  };
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  createdBy: string;
  duration?: string;
}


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

export default function EvaluationTaskListSection() {
  const [tasks, setTasks] = React.useState<IEvaluationTask[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<string>('all');

  React.useEffect(() => {
    const loadTasks = async () => {
      try {
        setIsLoading(true);
        const result = await listEvaluationTasks(1, 100);
        const mapped: IEvaluationTask[] = (result.records || []).map((t: EvaluationTask) => ({
          id: t.id,
          name: t.name,
          modelName: t.model || t.description || '未知',
          modelVersion: '',
          datasetName: t.dataset || '未知',
          datasetSize: 0,
          status: t.status === 'failed' ? 'failed' : t.status,
          progress: t.progress,
          metrics: t.score !== undefined ? { accuracy: t.score } : undefined,
          createdAt: t.createdAt,
          completedAt: t.completedAt,
          createdBy: '系统',
          duration: undefined,
        }));
        setTasks(mapped);
      } catch (error) {
        console.error('加载评测任务失败:', error);
        setTasks([]);
      } finally {
        setIsLoading(false);
      }
    };
    loadTasks();
  }, []);

  const filteredTasks = tasks.filter((task) => {
    const matchSearch =
      task.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.modelName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.datasetName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || task.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleStartTask = async (taskId: string) => {
    try {
      await startEvaluationTask(taskId);
      setTasks((prev) => prev.map((t) =>
        t.id === taskId ? { ...t, status: 'running' as const } : t
      ));
      toast.success('评测任务已开始');
    } catch {
      toast.error('启动评测任务失败');
    }
  };

  const handlePauseTask = (taskId: string) => {
    // 后端可能不支持暂停，本地乐观更新
    setTasks((prev) => prev.map((t) =>
      t.id === taskId ? { ...t, status: 'paused' as const } : t
    ));
    toast.success('评测任务已暂停');
  };

  const handleDeleteTask = async (taskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    const confirmed = await showConfirm(`确定要删除评测任务「${task?.name || taskId}」吗？删除后不可恢复。`);
    if (!confirmed) return;
    try {
      await deleteEvaluationTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success('评测任务已删除');
    } catch {
      toast.error('删除评测任务失败');
    }
  };

  const getStatusBadge = (status: string) => {
    const configs: Record<string, { label: string; className: string; icon: React.ReactNode }> = {
      pending: {
        label: '待开始',
        className: 'bg-muted text-muted-foreground',
        icon: <ClockIcon className="w-3 h-3" />,
      },
      running: {
        label: '运行中',
        className: 'bg-primary/10 text-primary border-primary/20',
        icon: <Loader2Icon className="w-3 h-3 animate-spin" />,
      },
      completed: {
        label: '已完成',
        className: 'bg-success/10 text-success border-success/20',
        icon: <CheckCircle2Icon className="w-3 h-3" />,
      },
      failed: {
        label: '失败',
        className: 'bg-destructive/10 text-destructive border-destructive/20',
        icon: <XCircleIcon className="w-3 h-3" />,
      },
      paused: {
        label: '已暂停',
        className: 'bg-warning/10 text-warning border-warning/20',
        icon: <PauseIcon className="w-3 h-3" />,
      },
    };
    const config = configs[status] || configs.pending;
    return (
      <Badge variant="outline" className={`flex items-center gap-1 ${config.className}`}>
        {config.icon}
        {config.label}
      </Badge>
    );
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <motion.section
      className="w-full flex flex-col gap-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <BarChart3Icon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tasks.length}</p>
              <p className="text-xs text-muted-foreground">评测任务总数</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Loader2Icon className="w-5 h-5 text-primary animate-spin" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tasks.filter((t) => t.status === 'running').length}</p>
              <p className="text-xs text-muted-foreground">运行中</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center">
              <CheckCircle2Icon className="w-5 h-5 text-success" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tasks.filter((t) => t.status === 'completed').length}</p>
              <p className="text-xs text-muted-foreground">已完成</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
              <ClockIcon className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-2xl font-bold">{tasks.filter((t) => t.status === 'pending').length}</p>
              <p className="text-xs text-muted-foreground">待开始</p>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 筛选栏 */}
      <motion.div variants={itemVariants} className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索任务名称、模型或数据集..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] h-10">
              <FilterIcon className="w-4 h-4 mr-2" />
              <SelectValue placeholder="状态筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="pending">待开始</SelectItem>
              <SelectItem value="running">运行中</SelectItem>
              <SelectItem value="completed">已完成</SelectItem>
              <SelectItem value="failed">失败</SelectItem>
              <SelectItem value="paused">已暂停</SelectItem>
            </SelectContent>
          </Select>
          <Button className="h-10 gap-2">
            <PlusIcon className="w-4 h-4" />
            新建评测
          </Button>
        </div>
      </motion.div>

      {/* 任务列表 */}
      <AnimatePresence mode="popLayout">
        {filteredTasks.length === 0 ? (
          <motion.div
            variants={itemVariants}
            className="flex flex-col items-center justify-center py-16 text-muted-foreground"
          >
            <BarChart3Icon className="w-12 h-12 mb-4 opacity-50" />
            <p className="text-sm">{searchQuery ? '未找到匹配的评测任务' : '暂无评测任务'}</p>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredTasks.map((task) => (
              <motion.div
                key={task.id}
                variants={itemVariants}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
              >
                <Card className="group hover:shadow-md transition-all duration-200">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      {/* 左侧：任务信息 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="font-semibold text-foreground truncate">{task.name}</h3>
                          {getStatusBadge(task.status)}
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-4">
                          <div>
                            <p className="text-muted-foreground text-xs mb-1">评测模型</p>
                            <p className="font-medium truncate">{task.modelName}</p>
                            <p className="text-xs text-muted-foreground truncate">{task.modelVersion}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground text-xs mb-1">评测数据集</p>
                            <p className="font-medium truncate">{task.datasetName}</p>
                            <p className="text-xs text-muted-foreground">{task.datasetSize.toLocaleString()} 条</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground text-xs mb-1">创建信息</p>
                            <p className="font-medium">{task.createdBy}</p>
                            <p className="text-xs text-muted-foreground">{formatDate(task.createdAt)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground text-xs mb-1">执行信息</p>
                            <p className="font-medium">
                              {task.status === 'completed'
                                ? task.duration
                                : task.status === 'running'
                                  ? '进行中'
                                  : '-'}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {task.completedAt ? formatDate(task.completedAt) : '-'}
                            </p>
                          </div>
                        </div>

                        {/* 进度条 */}
                        {(task.status === 'running' || task.status === 'paused') && (
                          <div className="mb-4">
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="text-muted-foreground">评测进度</span>
                              <span className="font-medium">{task.progress}%</span>
                            </div>
                            <Progress value={task.progress} className="h-2" />
                          </div>
                        )}

                        {/* 评测指标 */}
                        {task.status === 'completed' && task.metrics && (
                          <div className="flex flex-wrap gap-2">
                            {task.metrics.accuracy !== undefined && (
                              <Badge variant="secondary" className="bg-success/10 text-success">
                                准确率 {(task.metrics.accuracy * 100).toFixed(1)}%
                              </Badge>
                            )}
                            {task.metrics.f1Score !== undefined && (
                              <Badge variant="secondary" className="bg-primary/10 text-primary">
                                F1 {(task.metrics.f1Score * 100).toFixed(1)}%
                              </Badge>
                            )}
                            {task.metrics.precision !== undefined && (
                              <Badge variant="secondary" className="bg-blue-50 text-blue-600">
                                精确率 {(task.metrics.precision * 100).toFixed(1)}%
                              </Badge>
                            )}
                            {task.metrics.recall !== undefined && (
                              <Badge variant="secondary" className="bg-purple-50 text-purple-600">
                                召回率 {(task.metrics.recall * 100).toFixed(1)}%
                              </Badge>
                            )}
                            {task.metrics.bleu !== undefined && (
                              <Badge variant="secondary" className="bg-orange-50 text-orange-600">
                                BLEU {(task.metrics.bleu * 100).toFixed(1)}%
                              </Badge>
                            )}
                            {task.metrics.rouge !== undefined && (
                              <Badge variant="secondary" className="bg-pink-50 text-pink-600">
                                ROUGE {(task.metrics.rouge * 100).toFixed(1)}%
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 右侧：操作按钮 */}
                      <div className="flex items-center gap-2 ml-4">
                        {task.status === 'pending' && (
                          <Button size="sm" onClick={() => handleStartTask(task.id)}>
                            <PlayIcon className="w-4 h-4 mr-1" />
                            开始
                          </Button>
                        )}
                        {task.status === 'running' && (
                          <Button size="sm" variant="outline" onClick={() => handlePauseTask(task.id)}>
                            <PauseIcon className="w-4 h-4 mr-1" />
                            暂停
                          </Button>
                        )}
                        {task.status === 'paused' && (
                          <Button size="sm" onClick={() => handleStartTask(task.id)}>
                            <PlayIcon className="w-4 h-4 mr-1" />
                            继续
                          </Button>
                        )}
                        {task.status === 'failed' && (
                          <Button size="sm" variant="outline" onClick={() => handleStartTask(task.id)}>
                            <RotateCcwIcon className="w-4 h-4 mr-1" />
                            重试
                          </Button>
                        )}
                        {task.status === 'completed' && (
                          <Button size="sm" variant="outline">
                            <FileTextIcon className="w-4 h-4 mr-1" />
                            报告
                          </Button>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <Edit3Icon className="w-4 h-4 mr-2" />
                              编辑任务
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                              <ChevronRightIcon className="w-4 h-4 mr-2" />
                              查看详情
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => handleDeleteTask(task.id)}
                            >
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              删除任务
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
