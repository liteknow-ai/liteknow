import React from 'react';
import { motion } from 'framer-motion';
import {
  PlayIcon,
  PauseIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  MoreHorizontalIcon,
  Loader2Icon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ITrainingTask, TrainingStatus } from '@/data/mock-data';

interface TrainingTaskListSectionProps {
  tasks?: ITrainingTask[];
  onViewDetail?: (taskId: string) => void;
  onCancel?: (taskId: string) => void;
  onRetry?: (taskId: string) => void;
}

const statusConfig: Record<TrainingStatus, { label: string; color: string; icon: React.ReactNode }> = {
  queued: {
    label: '排队中',
    color: 'bg-muted/500',
    icon: <ClockIcon className="w-4 h-4" />,
  },
  training: {
    label: '训练中',
    color: 'bg-blue-500',
    icon: <Loader2Icon className="w-4 h-4 animate-spin" />,
  },
  completed: {
    label: '已完成',
    color: 'bg-green-500',
    icon: <CheckCircleIcon className="w-4 h-4" />,
  },
  failed: {
    label: '失败',
    color: 'bg-red-500',
    icon: <XCircleIcon className="w-4 h-4" />,
  },
};

const formatDate = (dateString?: string): string => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatDuration = (seconds: number): string => {
  if (seconds < 60) return `${seconds}秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分钟`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}小时${minutes}分钟`;
};

const TrainingTaskListSection: React.FC<TrainingTaskListSectionProps> = ({
  tasks = [],
  onViewDetail,
  onCancel,
  onRetry,
}) => {
  const getStorageData = (): ITrainingTask[] => {
    const stored = sessionStorage.getItem('__global_liteknow_trainingTasks');
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return tasks;
      }
    }
    return tasks;
  };

  const [taskList, setTaskList] = React.useState<ITrainingTask[]>(getStorageData);

  React.useEffect(() => {
    const stored = sessionStorage.getItem('__global_liteknow_trainingTasks');
    if (stored) {
      try {
        setTaskList(JSON.parse(stored));
      } catch {
        setTaskList(tasks);
      }
    }
  }, [tasks]);

  const handleCancel = (taskId: string) => {
    if (onCancel) {
      onCancel(taskId);
    }
  };

  const handleRetry = (taskId: string) => {
    if (onRetry) {
      onRetry(taskId);
    }
  };

  const handleViewDetail = (taskId: string) => {
    if (onViewDetail) {
      onViewDetail(taskId);
    }
  };

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-lg font-semibold">训练任务</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            共 {taskList.length} 个训练任务
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {taskList.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <ClockIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>暂无训练任务</p>
              <p className="text-sm mt-1">点击上方按钮创建新的训练任务</p>
            </div>
          ) : (
            taskList.map((task, index) => {
              const status = statusConfig[task.status];
              const isRunning = task.status === 'training';
              const isFailed = task.status === 'failed';
              const isCompleted = task.status === 'completed';

              return (
                <motion.div
                  key={task.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: index * 0.05 }}
                  className="border border-border rounded-lg p-4 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="font-semibold text-foreground truncate">
                          {task.name}
                        </h3>
                        <Badge
                          variant="outline"
                          className={`flex items-center gap-1 ${
                            task.status === 'training'
                              ? 'border-blue-500 text-blue-600'
                              : task.status === 'completed'
                              ? 'border-green-500 text-green-600'
                              : task.status === 'failed'
                              ? 'border-red-500 text-red-600'
                              : 'border-border text-muted-foreground'
                          }`}
                        >
                          {status.icon}
                          <span className="text-xs">{status.label}</span>
                        </Badge>
                      </div>

                      <div className="flex items-center gap-4 text-sm text-muted-foreground mb-3">
                        <span>基础模型: {task.baseModel}</span>
                        <span className="w-px h-4 bg-border" />
                        <span>LoRA Rank: {task.loraRank}</span>
                        <span className="w-px h-4 bg-border" />
                        <span>学习率: {task.learningRate}</span>
                      </div>

                      {isRunning && (
                        <div className="space-y-2 mb-3">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">训练进度</span>
                            <span className="font-medium">{task.progress}%</span>
                          </div>
                          <Progress value={task.progress} className="h-2" />
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>开始时间: {formatDate(task.startedAt)}</span>
                            <span>预计完成: {formatDate(task.estimatedCompletionAt)}</span>
                          </div>
                        </div>
                      )}

                      {isCompleted && (
                        <div className="flex items-center gap-6 text-sm mb-3">
                          <div>
                            <span className="text-muted-foreground">训练时长: </span>
                            <span className="font-medium">
                              {task.startedAt && task.completedAt
                                ? formatDuration(
                                    (new Date(task.completedAt).getTime() - new Date(task.startedAt).getTime()) / 1000
                                  )
                                : '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">最终Loss: </span>
                            <span className="font-medium text-green-600">{task.loss?.toFixed(4)}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">准确率: </span>
                            <span className="font-medium text-green-600">{(task.accuracy! * 100).toFixed(1)}%</span>
                          </div>
                        </div>
                      )}

                      {isFailed && (
                        <div className="flex items-center gap-4 text-sm text-red-600 mb-3">
                          <span>开始时间: {formatDate(task.startedAt)}</span>
                          <span>失败时间: {formatDate(task.completedAt)}</span>
                          <span>进度: {task.progress}%</span>
                        </div>
                      )}

                      {task.status === 'queued' && (
                        <div className="text-sm text-muted-foreground">
                          <span>预计开始: {formatDate(task.estimatedCompletionAt)}</span>
                        </div>
                      )}
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="ml-2">
                          <MoreHorizontalIcon className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleViewDetail(task.id)}>
                          查看详情
                        </DropdownMenuItem>
                        {isRunning && (
                          <DropdownMenuItem onClick={() => handleCancel(task.id)} className="text-orange-600">
                            <PauseIcon className="w-4 h-4 mr-2" />
                            暂停训练
                          </DropdownMenuItem>
                        )}
                        {isFailed && (
                          <DropdownMenuItem onClick={() => handleRetry(task.id)} className="text-blue-600">
                            <PlayIcon className="w-4 h-4 mr-2" />
                            重新训练
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default TrainingTaskListSection;
