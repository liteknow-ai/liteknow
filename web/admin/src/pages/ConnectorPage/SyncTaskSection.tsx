import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  RefreshCwIcon,
  ClockIcon,
  PlayIcon,
  PauseIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  CalendarIcon,
  RepeatIcon,
  ArrowUpDownIcon,
  DatabaseIcon,
  FileTextIcon,
  PlusIcon,
  Trash2Icon,
  Edit3Icon,
  MoreVerticalIcon,
  SearchIcon,
  FilterIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SettingsIcon,
  HistoryIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

// 同步任务类型
interface ISyncTask {
  id: string;
  name: string;
  connectorId: string;
  connectorName: string;
  syncType: 'full' | 'incremental';
  scheduleType: 'manual' | 'cron' | 'realtime';
  cronExpression?: string;
  status: 'idle' | 'running' | 'paused' | 'failed' | 'completed';
  lastRunAt?: string;
  nextRunAt?: string;
  progress: number;
  recordsProcessed: number;
  recordsTotal: number;
  createdAt: string;
}

// 执行历史类型
interface ISyncHistory {
  id: string;
  taskId: string;
  taskName: string;
  status: 'success' | 'failed' | 'running';
  syncType: 'full' | 'incremental';
  recordsProcessed: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsFailed: number;
  startTime: string;
  endTime?: string;
  duration?: number;
  errorMessage?: string;
}

// 模拟同步任务数据
const mockSyncTasks: ISyncTask[] = [
  {
    id: 'task-001',
    name: 'ERP库存数据同步',
    connectorId: 'conn-001',
    connectorName: '金蝶ERP',
    syncType: 'incremental',
    scheduleType: 'cron',
    cronExpression: '0 */2 * * *',
    status: 'running',
    lastRunAt: '2026-05-13 14:00:00',
    nextRunAt: '2026-05-13 16:00:00',
    progress: 65,
    recordsProcessed: 3250,
    recordsTotal: 5000,
    createdAt: '2026-05-01',
  },
  {
    id: 'task-002',
    name: '客户台账全量同步',
    connectorId: 'conn-002',
    connectorName: '本地MySQL',
    syncType: 'full',
    scheduleType: 'manual',
    status: 'completed',
    lastRunAt: '2026-05-13 08:00:00',
    progress: 100,
    recordsProcessed: 15000,
    recordsTotal: 15000,
    createdAt: '2026-05-05',
  },
  {
    id: 'task-003',
    name: '订单数据实时同步',
    connectorId: 'conn-003',
    connectorName: '销售系统API',
    syncType: 'incremental',
    scheduleType: 'realtime',
    status: 'running',
    lastRunAt: '2026-05-13 15:30:00',
    progress: 45,
    recordsProcessed: 128,
    recordsTotal: 285,
    createdAt: '2026-05-08',
  },
  {
    id: 'task-004',
    name: '财务报表定时同步',
    connectorId: 'conn-004',
    connectorName: '用友财务',
    syncType: 'full',
    scheduleType: 'cron',
    cronExpression: '0 0 1 * *',
    status: 'paused',
    lastRunAt: '2026-04-30 00:00:00',
    nextRunAt: '2026-05-31 00:00:00',
    progress: 0,
    recordsProcessed: 0,
    recordsTotal: 0,
    createdAt: '2026-05-10',
  },
  {
    id: 'task-005',
    name: '设备日志监听同步',
    connectorId: 'conn-005',
    connectorName: '文件夹监听',
    syncType: 'incremental',
    scheduleType: 'realtime',
    status: 'failed',
    lastRunAt: '2026-05-13 15:00:00',
    progress: 30,
    recordsProcessed: 450,
    recordsTotal: 1500,
    createdAt: '2026-05-12',
  },
];

// 模拟执行历史数据
const mockSyncHistory: ISyncHistory[] = [
  {
    id: 'hist-001',
    taskId: 'task-001',
    taskName: 'ERP库存数据同步',
    status: 'success',
    syncType: 'incremental',
    recordsProcessed: 5000,
    recordsInserted: 120,
    recordsUpdated: 4800,
    recordsFailed: 80,
    startTime: '2026-05-13 14:00:00',
    endTime: '2026-05-13 14:15:30',
    duration: 930,
  },
  {
    id: 'hist-002',
    taskId: 'task-001',
    taskName: 'ERP库存数据同步',
    status: 'success',
    syncType: 'incremental',
    recordsProcessed: 4800,
    recordsInserted: 95,
    recordsUpdated: 4620,
    recordsFailed: 85,
    startTime: '2026-05-13 12:00:00',
    endTime: '2026-05-13 12:14:20',
    duration: 860,
  },
  {
    id: 'hist-003',
    taskId: 'task-002',
    taskName: '客户台账全量同步',
    status: 'success',
    syncType: 'full',
    recordsProcessed: 15000,
    recordsInserted: 15000,
    recordsUpdated: 0,
    recordsFailed: 0,
    startTime: '2026-05-13 08:00:00',
    endTime: '2026-05-13 08:45:00',
    duration: 2700,
  },
  {
    id: 'hist-004',
    taskId: 'task-005',
    taskName: '设备日志监听同步',
    status: 'failed',
    syncType: 'incremental',
    recordsProcessed: 450,
    recordsInserted: 0,
    recordsUpdated: 0,
    recordsFailed: 450,
    startTime: '2026-05-13 15:00:00',
    endTime: '2026-05-13 15:05:00',
    duration: 300,
    errorMessage: '连接超时，文件服务器无响应',
  },
];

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

// 格式化时长
const formatDuration = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0) {
    return `${mins}分${secs}秒`;
  }
  return `${secs}秒`;
};

// 格式化数字
const formatNumber = (num: number): string => {
  return num.toLocaleString('zh-CN');
};

export default function SyncTaskSection() {
  const [tasks, setTasks] = useState<ISyncTask[]>(mockSyncTasks);
  const [history, setHistory] = useState<ISyncHistory[]>(mockSyncHistory);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isHistoryDialogOpen, setIsHistoryDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<ISyncTask | null>(null);

  // 新建任务表单状态
  const [newTask, setNewTask] = useState<{
    name: string;
    connectorId: string;
    syncType: 'full' | 'incremental';
    scheduleType: 'manual' | 'cron' | 'realtime';
    cronExpression: string;
  }>({
    name: '',
    connectorId: '',
    syncType: 'incremental',
    scheduleType: 'manual',
    cronExpression: '',
  });

  // 过滤任务
  const filteredTasks = tasks.filter((task) => {
    const matchesSearch = task.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         task.connectorName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'all' || task.status === filterStatus;
    const matchesType = filterType === 'all' || task.syncType === filterType;
    return matchesSearch && matchesStatus && matchesType;
  });

  // 状态图标映射
  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'running':
        return <RefreshCwIcon className="w-4 h-4 animate-spin" />;
      case 'completed':
        return <CheckCircleIcon className="w-4 h-4" />;
      case 'failed':
        return <XCircleIcon className="w-4 h-4" />;
      case 'paused':
        return <PauseIcon className="w-4 h-4" />;
      default:
        return <ClockIcon className="w-4 h-4" />;
    }
  };

  // 状态标签映射
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'running':
        return <Badge className="bg-blue-500 text-white">运行中</Badge>;
      case 'completed':
        return <Badge className="bg-green-500 text-white">已完成</Badge>;
      case 'failed':
        return <Badge className="bg-red-500 text-white">失败</Badge>;
      case 'paused':
        return <Badge className="bg-amber-500 text-white">已暂停</Badge>;
      default:
        return <Badge variant="secondary">空闲</Badge>;
    }
  };

  // 同步类型标签
  const getSyncTypeBadge = (type: string) => {
    return type === 'full' 
      ? <Badge variant="outline" className="text-purple-600 border-purple-200">全量</Badge>
      : <Badge variant="outline" className="text-blue-600 border-blue-200">增量</Badge>;
  };

  // 调度类型标签
  const getScheduleBadge = (type: string) => {
    switch (type) {
      case 'manual':
        return <Badge variant="outline">手动</Badge>;
      case 'cron':
        return <Badge variant="outline" className="text-emerald-600 border-emerald-200">定时</Badge>;
      case 'realtime':
        return <Badge variant="outline" className="text-cyan-600 border-cyan-200">实时</Badge>;
      default:
        return <Badge variant="outline">手动</Badge>;
    }
  };

  // 执行操作
  const handleRunTask = (taskId: string) => {
    setTasks(tasks.map(t => 
      t.id === taskId 
        ? { ...t, status: 'running', progress: 0, recordsProcessed: 0 }
        : t
    ));
    toast.success('同步任务已启动');
  };

  // 暂停任务
  const handlePauseTask = (taskId: string) => {
    setTasks(tasks.map(t => 
      t.id === taskId ? { ...t, status: 'paused' } : t
    ));
    toast.success('同步任务已暂停');
  };

  // 恢复任务
  const handleResumeTask = (taskId: string) => {
    setTasks(tasks.map(t => 
      t.id === taskId ? { ...t, status: 'running' } : t
    ));
    toast.success('同步任务已恢复');
  };

  // 删除任务
  const handleDeleteTask = (taskId: string) => {
    setTasks(tasks.filter(t => t.id !== taskId));
    toast.success('同步任务已删除');
  };

  // 查看历史
  const handleViewHistory = (task: ISyncTask) => {
    setSelectedTask(task);
    setIsHistoryDialogOpen(true);
  };

  // 创建任务
  const handleCreateTask = () => {
    const task: ISyncTask = {
      id: `task-${Date.now()}`,
      name: newTask.name,
      connectorId: newTask.connectorId,
      connectorName: '新联接器',
      syncType: newTask.syncType,
      scheduleType: newTask.scheduleType,
      cronExpression: newTask.cronExpression,
      status: 'idle',
      progress: 0,
      recordsProcessed: 0,
      recordsTotal: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    setTasks([...tasks, task]);
    setIsCreateDialogOpen(false);
    setNewTask({
      name: '',
      connectorId: '',
      syncType: 'incremental',
      scheduleType: 'manual',
      cronExpression: '',
    });
    toast.success('同步任务创建成功');
  };

  // 统计信息
  const stats = {
    total: tasks.length,
    running: tasks.filter(t => t.status === 'running').length,
    completed: history.filter(h => h.status === 'success').length,
    failed: history.filter(h => h.status === 'failed').length,
  };

  // 获取任务的历史记录
  const getTaskHistory = (taskId: string) => {
    return history.filter(h => h.taskId === taskId).sort((a, b) => 
      new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">总任务数</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <RefreshCwIcon className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">运行中</p>
                <p className="text-2xl font-bold text-blue-600">{stats.running}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <PlayIcon className="w-5 h-5 text-blue-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">成功次数</p>
                <p className="text-2xl font-bold text-green-600">{stats.completed}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center">
                <CheckCircleIcon className="w-5 h-5 text-green-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">失败次数</p>
                <p className="text-2xl font-bold text-red-600">{stats.failed}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-red-500/10 flex items-center justify-center">
                <XCircleIcon className="w-5 h-5 text-red-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 搜索和筛选 */}
      <motion.div variants={itemVariants} className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索任务名称或联接器..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-[140px] h-10">
            <FilterIcon className="w-4 h-4 mr-2" />
            <SelectValue placeholder="状态筛选" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="running">运行中</SelectItem>
            <SelectItem value="idle">空闲</SelectItem>
            <SelectItem value="paused">已暂停</SelectItem>
            <SelectItem value="failed">失败</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-[140px] h-10">
            <ArrowUpDownIcon className="w-4 h-4 mr-2" />
            <SelectValue placeholder="同步类型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部类型</SelectItem>
            <SelectItem value="full">全量同步</SelectItem>
            <SelectItem value="incremental">增量同步</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
          <PlusIcon className="w-4 h-4" />
          新建任务
        </Button>
      </motion.div>

      {/* 任务列表 */}
      <motion.div variants={itemVariants} className="space-y-3">
        {filteredTasks.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <RefreshCwIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">暂无同步任务</p>
              <Button 
                variant="outline" 
                className="mt-4"
                onClick={() => setIsCreateDialogOpen(true)}
              >
                <PlusIcon className="w-4 h-4 mr-2" />
                创建第一个任务
              </Button>
            </CardContent>
          </Card>
        ) : (
          <AnimatePresence>
            {filteredTasks.map((task) => (
              <motion.div
                key={task.id}
                variants={itemVariants}
                layout
                className="group"
              >
                <Card className="hover:border-primary/30 transition-colors">
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {/* 状态图标 */}
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        task.status === 'running' ? 'bg-blue-500/10 text-blue-500' :
                        task.status === 'completed' ? 'bg-green-500/10 text-green-500' :
                        task.status === 'failed' ? 'bg-red-500/10 text-red-500' :
                        task.status === 'paused' ? 'bg-amber-500/10 text-amber-500' :
                        'bg-muted text-muted-foreground'
                      }`}>
                        {getStatusIcon(task.status)}
                      </div>

                      {/* 任务信息 */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold truncate">{task.name}</h3>
                          {getStatusBadge(task.status)}
                          {getSyncTypeBadge(task.syncType)}
                          {getScheduleBadge(task.scheduleType)}
                        </div>
                        <p className="text-sm text-muted-foreground mb-2">
                          联接器：{task.connectorName} · 创建时间：{task.createdAt}
                        </p>
                        
                        {/* 进度条 */}
                        {task.status === 'running' && (
                          <div className="space-y-1 mb-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-muted-foreground">
                                已处理 {formatNumber(task.recordsProcessed)} / {formatNumber(task.recordsTotal)} 条
                              </span>
                              <span className="font-medium">{task.progress}%</span>
                            </div>
                            <Progress value={task.progress} className="h-1.5" />
                          </div>
                        )}

                        {/* 时间信息 */}
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          {task.lastRunAt && (
                            <span className="flex items-center gap-1">
                              <HistoryIcon className="w-3 h-3" />
                              上次执行：{task.lastRunAt}
                            </span>
                          )}
                          {task.nextRunAt && (
                            <span className="flex items-center gap-1">
                              <CalendarIcon className="w-3 h-3" />
                              下次执行：{task.nextRunAt}
                            </span>
                          )}
                          {task.scheduleType === 'cron' && task.cronExpression && (
                            <span className="flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              {task.cronExpression}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 操作按钮 */}
                      <div className="flex items-center gap-2">
                        {task.status === 'running' ? (
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => handlePauseTask(task.id)}
                          >
                            <PauseIcon className="w-4 h-4 mr-1" />
                            暂停
                          </Button>
                        ) : task.status === 'paused' ? (
                          <Button 
                            size="sm"
                            onClick={() => handleResumeTask(task.id)}
                          >
                            <PlayIcon className="w-4 h-4 mr-1" />
                            恢复
                          </Button>
                        ) : (
                          <Button 
                            size="sm"
                            onClick={() => handleRunTask(task.id)}
                          >
                            <PlayIcon className="w-4 h-4 mr-1" />
                            执行
                          </Button>
                        )}
                        <Button 
                          variant="ghost" 
                          size="sm"
                          onClick={() => handleViewHistory(task)}
                        >
                          <HistoryIcon className="w-4 h-4 mr-1" />
                          历史
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <Edit3Icon className="w-4 h-4 mr-2" />
                              编辑
                            </DropdownMenuItem>
                            <DropdownMenuItem 
                              className="text-destructive"
                              onClick={() => handleDeleteTask(task.id)}
                            >
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </motion.div>

      {/* 新建任务对话框 */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>新建同步任务</DialogTitle>
            <DialogDescription>
              配置数据同步任务，支持全量/增量同步和多种调度方式
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>任务名称</Label>
              <Input
                placeholder="请输入任务名称"
                value={newTask.name}
                onChange={(e) => setNewTask({ ...newTask, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>选择联接器</Label>
              <Select 
                value={newTask.connectorId} 
                onValueChange={(value) => setNewTask({ ...newTask, connectorId: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="请选择联接器" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="conn-001">金蝶ERP</SelectItem>
                  <SelectItem value="conn-002">本地MySQL</SelectItem>
                  <SelectItem value="conn-003">销售系统API</SelectItem>
                  <SelectItem value="conn-004">用友财务</SelectItem>
                  <SelectItem value="conn-005">文件夹监听</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>同步类型</Label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="syncType"
                    value="full"
                    checked={newTask.syncType === 'full'}
                    onChange={(e) => setNewTask({ ...newTask, syncType: e.target.value as 'full' | 'incremental' })}
                  />
                  <span>全量同步</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="syncType"
                    value="incremental"
                    checked={newTask.syncType === 'incremental'}
                    onChange={(e) => setNewTask({ ...newTask, syncType: e.target.value as 'full' | 'incremental' })}
                  />
                  <span>增量同步</span>
                </label>
              </div>
            </div>
            <div className="space-y-2">
              <Label>调度方式</Label>
              <Select 
                value={newTask.scheduleType} 
                onValueChange={(value: 'manual' | 'cron' | 'realtime') => setNewTask({ ...newTask, scheduleType: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="请选择调度方式" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">手动执行</SelectItem>
                  <SelectItem value="cron">定时调度</SelectItem>
                  <SelectItem value="realtime">实时监听</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {newTask.scheduleType === 'cron' && (
              <div className="space-y-2">
                <Label>Cron表达式</Label>
                <Input
                  placeholder="如：0 */2 * * *（每2小时执行一次）"
                  value={newTask.cronExpression}
                  onChange={(e) => setNewTask({ ...newTask, cronExpression: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  支持标准Cron表达式，可配置秒级精度
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleCreateTask} disabled={!newTask.name || !newTask.connectorId}>
              创建任务
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 执行历史对话框 */}
      <Dialog open={isHistoryDialogOpen} onOpenChange={setIsHistoryDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>执行历史</DialogTitle>
            <DialogDescription>
              {selectedTask && `${selectedTask.name} 的历史执行记录`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {selectedTask && getTaskHistory(selectedTask.id).length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <HistoryIcon className="w-12 h-12 mx-auto mb-4" />
                <p>暂无执行记录</p>
              </div>
            ) : (
              selectedTask && getTaskHistory(selectedTask.id).map((record) => (
                <Card key={record.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          record.status === 'success' ? 'bg-green-500/10 text-green-500' :
                          record.status === 'failed' ? 'bg-red-500/10 text-red-500' :
                          'bg-blue-500/10 text-blue-500'
                        }`}>
                          {record.status === 'success' ? <CheckCircleIcon className="w-4 h-4" /> :
                           record.status === 'failed' ? <XCircleIcon className="w-4 h-4" /> :
                           <RefreshCwIcon className="w-4 h-4 animate-spin" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{record.taskName}</span>
                            <Badge variant={record.status === 'success' ? 'default' : record.status === 'failed' ? 'destructive' : 'secondary'}>
                              {record.status === 'success' ? '成功' : record.status === 'failed' ? '失败' : '运行中'}
                            </Badge>
                            <Badge variant="outline">
                              {record.syncType === 'full' ? '全量' : '增量'}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            开始：{record.startTime} · 耗时：{record.duration ? formatDuration(record.duration) : '-'}
                          </div>
                        </div>
                      </div>
                    </div>
                    
                    {/* 数据处理统计 */}
                    <div className="grid grid-cols-4 gap-4 mt-4 pt-4 border-t border-border">
                      <div>
                        <p className="text-xs text-muted-foreground">总处理</p>
                        <p className="text-lg font-semibold">{formatNumber(record.recordsProcessed)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-green-600">新增</p>
                        <p className="text-lg font-semibold text-green-600">{formatNumber(record.recordsInserted)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-blue-600">更新</p>
                        <p className="text-lg font-semibold text-blue-600">{formatNumber(record.recordsUpdated)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-red-600">失败</p>
                        <p className="text-lg font-semibold text-red-600">{formatNumber(record.recordsFailed)}</p>
                      </div>
                    </div>
                    
                    {/* 错误信息 */}
                    {record.errorMessage && (
                      <div className="mt-4 p-3 bg-destructive/10 rounded-lg">
                        <p className="text-sm text-destructive flex items-center gap-2">
                          <AlertCircleIcon className="w-4 h-4" />
                          {record.errorMessage}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
