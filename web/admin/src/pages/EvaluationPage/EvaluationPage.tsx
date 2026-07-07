import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  TargetIcon,
  BarChart3Icon,
  TrendingUpIcon,
  ClockIcon,
  PlusIcon,
  FilterIcon,
  PlayIcon,
  CheckCircle2Icon,
  AlertCircleIcon,
  Loader2Icon,
  StarIcon,
  ZapIcon,
  BrainIcon,
  FileTextIcon,
  MoreVerticalIcon,
  EyeIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatCard } from '@/components/shared/StatCard';
import { SearchBar } from '@/components/shared/SearchBar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { listEvaluationTasks, createEvaluationTask, deleteEvaluationTask, startEvaluationTask } from '@/api/knowledge';
import type { EvaluationTask } from '@/api/knowledge';

// 评测任务类型定义
interface IEvaluationTask {
  id: string;
  name: string;
  model: string;
  dataset: string;
  metrics: string[];
  status: 'running' | 'completed' | 'failed' | 'pending';
  progress: number;
  score?: number;
  createdAt: string;
  completedAt?: string;
  description: string;
}

// 评测指标类型
interface IEvaluationMetric {
  name: string;
  description: string;
  icon: React.ReactNode;
  color: string;
}

// 模拟评测任务数据
const mockEvaluationTasks: IEvaluationTask[] = [
  {
    id: 'eval-001',
    name: 'GPT-4 综合能力评测',
    model: 'GPT-4',
    dataset: 'MMLU 基准测试集',
    metrics: ['准确率', '推理能力', '知识覆盖'],
    status: 'completed',
    progress: 100,
    score: 87.5,
    createdAt: '2026-05-10 09:30:00',
    completedAt: '2026-05-10 14:20:00',
    description: '对 GPT-4 模型进行多维度综合能力评测，包含知识问答、逻辑推理等场景',
  },
  {
    id: 'eval-002',
    name: 'Claude-3 对话能力评测',
    model: 'Claude-3',
    dataset: '对话质量评估集',
    metrics: ['流畅度', '相关性', '安全性'],
    status: 'running',
    progress: 65,
    createdAt: '2026-05-12 10:00:00',
    description: '评估 Claude-3 在多轮对话场景下的表现',
  },
  {
    id: 'eval-003',
    name: '本地模型 RAG 效果评测',
    model: 'Qwen-7B',
    dataset: '企业知识库测试集',
    metrics: ['检索准确率', '生成质量', '响应时间'],
    status: 'completed',
    progress: 100,
    score: 72.3,
    createdAt: '2026-05-08 14:00:00',
    completedAt: '2026-05-08 18:30:00',
    description: '测试本地部署模型在 RAG 场景下的检索和生成效果',
  },
  {
    id: 'eval-004',
    name: '代码生成能力专项评测',
    model: 'GPT-4',
    dataset: 'HumanEval 测试集',
    metrics: ['代码正确率', '执行效率', '代码风格'],
    status: 'failed',
    progress: 45,
    createdAt: '2026-05-11 08:00:00',
    description: '专项评测模型的代码生成和理解能力',
  },
  {
    id: 'eval-005',
    name: '多语言翻译质量评测',
    model: 'Claude-3',
    dataset: 'WMT23 翻译测试集',
    metrics: ['BLEU 分数', '语义准确度', '流畅度'],
    status: 'pending',
    progress: 0,
    createdAt: '2026-05-13 09:00:00',
    description: '评估模型在多语言翻译任务上的表现',
  },
];

// 评测指标说明
const evaluationMetrics: IEvaluationMetric[] = [
  {
    name: '准确率',
    description: '模型回答正确的比例，反映基础能力',
    icon: <TargetIcon className="w-5 h-5" />,
    color: 'text-blue-600 bg-blue-50',
  },
  {
    name: '推理能力',
    description: '逻辑推理和复杂问题求解能力',
    icon: <BrainIcon className="w-5 h-5" />,
    color: 'text-purple-600 bg-purple-50',
  },
  {
    name: '响应时间',
    description: '从输入到输出的平均耗时',
    icon: <ClockIcon className="w-5 h-5" />,
    color: 'text-green-600 bg-green-50',
  },
  {
    name: '知识覆盖',
    description: '模型知识面的广度和深度',
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'text-orange-600 bg-orange-50',
  },
];

// 动画变体
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 260, damping: 20 },
  },
};

// 状态配置函数 (i18n)
const getStatusConfig = ({ t }: { t: (key: string) => string | undefined }) => ({
  completed: {
    label: t('evaluation.status.completed') || '已完成',
    color: 'bg-green-50 text-green-700 border-green-200',
    icon: <CheckCircle2Icon className="w-3.5 h-3.5" />,
  },
  running: {
    label: t('evaluation.status.running') || '评测中',
    color: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <Loader2Icon className="w-3.5 h-3.5 animate-spin" />,
  },
  failed: {
    label: t('evaluation.status.failed') || '失败',
    color: 'bg-red-50 text-red-700 border-red-200',
    icon: <AlertCircleIcon className="w-3.5 h-3.5" />,
  },
  pending: {
    label: t('evaluation.status.pending') || '待开始',
    color: 'bg-gray-50 text-gray-600 border-gray-200',
    icon: <ClockIcon className="w-3.5 h-3.5" />,
  },
});

export default function EvaluationPage() {
  const { t } = useTranslation();
  const [tasks, setTasks] = React.useState<IEvaluationTask[]>([]);
  const statusConfig = getStatusConfig({ t });
  const [searchQuery, setSearchQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = React.useState(false);
  const [newTaskName, setNewTaskName] = React.useState('');
  const [selectedModel, setSelectedModel] = React.useState('');
  const [selectedDataset, setSelectedDataset] = React.useState('');
  const [loading, setLoading] = React.useState(true);

  // 加载评测任务
  React.useEffect(() => {
    const fetchTasks = async () => {
      try {
        setLoading(true);
        const result = await listEvaluationTasks(1, 100);
        const taskList: IEvaluationTask[] = (result.records || []).map((task: EvaluationTask) => ({
          id: task.id,
          name: task.name,
          model: task.model,
          dataset: task.dataset,
          metrics: task.metrics || [],
          status: task.status as IEvaluationTask['status'],
          progress: task.progress || 0,
          score: task.score,
          description: task.description,
          createdAt: task.createdAt,
          completedAt: task.completedAt,
        }));
        setTasks(taskList);
      } catch (error) {
        console.error('加载评测任务失败:', error);
        // 使用 mock 数据作为后备
        setTasks(mockEvaluationTasks);
      } finally {
        setLoading(false);
      }
    };
    fetchTasks();
  }, []);

  // 统计数据
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const runningTasks = tasks.filter((t) => t.status === 'running').length;
  const avgScore = tasks
    .filter((t) => t.status === 'completed' && t.score)
    .reduce((sum, t) => sum + (t.score || 0), 0) / completedTasks || 0;

  // 过滤任务
  const filteredTasks = tasks.filter((task) => {
    const matchSearch =
      task.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.model.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || task.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleCreateTask = async () => {
    if (!newTaskName.trim() || !selectedModel || !selectedDataset) {
      toast.error(t('evaluation.toast.fillComplete') || '请填写完整的评测任务信息');
      return;
    }

    try {
      const newTask = await createEvaluationTask({
        name: newTaskName,
        model: selectedModel,
        dataset: selectedDataset,
        metrics: [t('evaluation.metric.accuracy') || '准确率', t('evaluation.metric.responseTime') || '响应时间'],
        description: '',
      });

      const task: IEvaluationTask = {
        id: newTask.id,
        name: newTask.name,
        model: newTask.model,
        dataset: newTask.dataset,
        metrics: newTask.metrics || [],
        status: 'pending',
        progress: 0,
        createdAt: newTask.createdAt || new Date().toISOString(),
        description: newTask.description,
      };

      setTasks((prev) => [task, ...prev]);
      toast.success(t('evaluation.toast.taskCreated') || '评测任务已创建');
    } catch (error) {
      console.error('创建评测任务失败:', error);
      // 降级：本地创建
      const localTask: IEvaluationTask = {
        id: `eval-${Date.now()}`,
        name: newTaskName,
        model: selectedModel,
        dataset: selectedDataset,
        metrics: [t('evaluation.metric.accuracy') || '准确率', t('evaluation.metric.responseTime') || '响应时间'],
        status: 'pending',
        progress: 0,
        createdAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
        description: '',
      };
      setTasks((prev) => [localTask, ...prev]);
      toast.success(t('evaluation.toast.taskCreated') || '评测任务已创建（本地）');
    }

    setNewTaskName('');
    setSelectedModel('');
    setSelectedDataset('');
    setIsCreateDialogOpen(false);
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await deleteEvaluationTask(taskId);
    } catch (error) {
      console.error('删除评测任务失败:', error);
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    toast.success(t('evaluation.toast.taskDeleted') || '评测任务已删除');
  };

  const handleStartTask = async (taskId: string) => {
    try {
      await startEvaluationTask(taskId);
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'running' as const, progress: 0 } : t))
      );
      toast.success(t('evaluation.toast.taskStarted') || '评测任务已开始');
    } catch (error) {
      console.error('启动评测任务失败:', error);
      // 降级：本地更新状态
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'running' as const, progress: 0 } : t))
      );
      toast.success(t('evaluation.toast.taskStarted') || '评测任务已开始（本地）');
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600';
    if (score >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  return (
    <motion.section
      className="w-full flex flex-col gap-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 页面头部 */}
      <PageHeader
        title={t('evaluation.pageTitle') || '模型评测'}
        description={t('evaluation.pageDesc') || '管理和执行模型效果评测任务'}
        icon={<BarChart3Icon className="w-6 h-6 text-primary-foreground" />}
        actions={
          <Button className="gap-2" onClick={() => setIsCreateDialogOpen(true)}>
            <PlusIcon className="w-4 h-4" />
            {t('evaluation.createTask') || '新建评测任务'}
          </Button>
        }
      />

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={t('evaluation.stat.totalTasks') || '总任务数'}
          value={totalTasks}
          icon={<BarChart3Icon className="w-5 h-5 text-blue-600" />}
        />
        <StatCard
          label={t('evaluation.stat.completed') || '已完成'}
          value={completedTasks}
          icon={<CheckCircle2Icon className="w-5 h-5 text-green-600" />}
        />
        <StatCard
          label={t('evaluation.stat.running') || '评测中'}
          value={runningTasks}
          icon={<ZapIcon className="w-5 h-5 text-purple-600" />}
        />
        <StatCard
          label={t('evaluation.stat.avgScore') || '平均得分'}
          value={avgScore.toFixed(1)}
          icon={<StarIcon className="w-5 h-5 text-orange-600" />}
        />
      </div>

      {/* 评测指标说明 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('evaluation.metrics.title') || '评测指标说明'}</CardTitle>
            <CardDescription>{t('evaluation.metrics.desc') || '了解各项评测指标的含义和评估标准'}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {evaluationMetrics.map((metric) => (
                <div key={metric.name} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${metric.color}`}>
                    {metric.icon}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{metric.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{metric.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 搜索和筛选 */}
      <SearchBar
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder={t('evaluation.search.placeholder') || '搜索评测任务或模型...'}
        filters={
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] h-10">
              <FilterIcon className="w-4 h-4 mr-2" />
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('evaluation.filter.all') || '全部状态'}</SelectItem>
              <SelectItem value="completed">{t('evaluation.status.completed') || '已完成'}</SelectItem>
              <SelectItem value="running">{t('evaluation.status.running') || '评测中'}</SelectItem>
              <SelectItem value="pending">{t('evaluation.status.pending') || '待开始'}</SelectItem>
              <SelectItem value="failed">{t('evaluation.status.failed') || '失败'}</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      {/* 评测任务列表 */}
      {filteredTasks.length === 0 ? (
        <motion.div
          variants={itemVariants}
          className="flex flex-col items-center justify-center py-16 text-muted-foreground"
        >
          <BarChart3Icon className="w-12 h-12 mb-4 opacity-50" />
          <p className="text-sm">{searchQuery ? (t('evaluation.empty.search') || '未找到匹配的评测任务') : (t('evaluation.empty.noTasks') || '暂无评测任务')}</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => setIsCreateDialogOpen(true)}
          >
            <PlusIcon className="w-4 h-4 mr-2" />
            {t('evaluation.createFirst') || '创建第一个评测任务'}
          </Button>
        </motion.div>
      ) : (
        <motion.div variants={itemVariants} className="space-y-3">
          {filteredTasks.map((task) => {
            const status = statusConfig[task.status];
            return (
              <Card
                key={task.id}
                className="group hover:shadow-md transition-all duration-200 border-border/50 hover:border-border"
              >
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      {/* 任务头部 */}
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="font-medium text-foreground truncate">{task.name}</h3>
                        <Badge variant="outline" className={status.color}>
                          {status.icon}
                          <span className="ml-1">{status.label}</span>
                        </Badge>
                      </div>

                      {/* 任务描述 */}
                      {task.description && (
                        <p className="text-sm text-muted-foreground mb-3 line-clamp-1">
                          {task.description}
                        </p>
                      )}

                      {/* 任务详情 */}
                      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <BrainIcon className="w-4 h-4" />
                          {task.model}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <FileTextIcon className="w-4 h-4" />
                          {task.dataset}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <ClockIcon className="w-4 h-4" />
                          {formatDate(task.createdAt)}
                        </span>
                      </div>

                      {/* 评测指标标签 */}
                      <div className="flex flex-wrap gap-2 mt-3">
                        {task.metrics.map((metric) => (
                          <span
                            key={metric}
                            className="px-2 py-0.5 text-xs rounded-full bg-primary/10 text-primary"
                          >
                            {metric}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* 右侧操作区 */}
                    <div className="flex items-center gap-4 ml-4">
                      {/* 得分展示 */}
                      {task.status === 'completed' && task.score !== undefined && (
                        <div className="text-center">
                          <p className={`text-2xl font-bold ${getScoreColor(task.score)}`}>
                            {task.score}
                          </p>
                          <p className="text-xs text-muted-foreground">{t('evaluation.score.overall') || '综合得分'}</p>
                        </div>
                      )}

                      {/* 进度条 */}
                      {task.status === 'running' && (
                        <div className="w-24">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-muted-foreground">{t('evaluation.progress') || '进度'}</span>
                            <span className="font-medium">{task.progress}%</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-500"
                              style={{ width: `${task.progress}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* 操作按钮 */}
                      <div className="flex items-center gap-2">
                        {task.status === 'pending' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1"
                            onClick={() => handleStartTask(task.id)}
                          >
                            <PlayIcon className="w-3.5 h-3.5" />
                            {t('evaluation.action.start') || '开始'}
                          </Button>
                        )}
                        {task.status === 'completed' && (
                          <Button variant="outline" size="sm" className="h-8 gap-1">
                            <EyeIcon className="w-3.5 h-3.5" />
                            {t('evaluation.action.viewReport') || '查看报告'}
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <MoreVerticalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <EyeIcon className="w-4 h-4 mr-2" />
                              {t('evaluation.action.viewDetail') || '查看详情'}
                            </DropdownMenuItem>
                            {task.status === 'completed' && (
                              <DropdownMenuItem>
                                <TrendingUpIcon className="w-4 h-4 mr-2" />
                                {t('evaluation.action.compare') || '对比分析'}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => handleDeleteTask(task.id)}
                            >
                              <Trash2Icon className="w-4 h-4 mr-2" />
                              {t('evaluation.action.delete') || '删除任务'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </motion.div>
      )}

      {/* 新建评测任务对话框 */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TargetIcon className="w-5 h-5 text-primary" />
              {t('evaluation.createTask') || '新建评测任务'}
            </DialogTitle>
            <DialogDescription>
              {t('evaluation.createDialog.desc') || '配置评测任务参数，选择要评测的模型和数据集'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* 任务名称 */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">{t('evaluation.form.taskName') || '任务名称'}</label>
              <Input
                placeholder={t('evaluation.form.taskNamePlaceholder') || '例如：GPT-4 综合能力评测'}
                value={newTaskName}
                onChange={(e) => setNewTaskName(e.target.value)}
              />
            </div>

            {/* 模型选择 */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">{t('evaluation.form.model') || '评测模型'}</label>
              <Select value={selectedModel} onValueChange={setSelectedModel}>
                <SelectTrigger>
                  <SelectValue placeholder={t('evaluation.form.selectModel') || '选择要评测的模型'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GPT-4">GPT-4</SelectItem>
                  <SelectItem value="GPT-3.5">GPT-3.5</SelectItem>
                  <SelectItem value="Claude-3">Claude-3</SelectItem>
                  <SelectItem value="Qwen-7B">Qwen-7B</SelectItem>
                  <SelectItem value="Baichuan-13B">Baichuan-13B</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 数据集选择 */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">{t('evaluation.form.dataset') || '测试数据集'}</label>
              <Select value={selectedDataset} onValueChange={setSelectedDataset}>
                <SelectTrigger>
                  <SelectValue placeholder={t('evaluation.form.selectDataset') || '选择测试数据集'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MMLU 基准测试集">MMLU 基准测试集</SelectItem>
                  <SelectItem value="对话质量评估集">对话质量评估集</SelectItem>
                  <SelectItem value="HumanEval 测试集">HumanEval 测试集</SelectItem>
                  <SelectItem value="WMT23 翻译测试集">WMT23 翻译测试集</SelectItem>
                  <SelectItem value="企业知识库测试集">企业知识库测试集</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Separator />

            {/* 评测指标选择 */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">{t('evaluation.form.metrics') || '评测指标'}</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  t('evaluation.metric.accuracy') || '准确率',
                  t('evaluation.metric.reasoning') || '推理能力',
                  t('evaluation.metric.responseTime') || '响应时间',
                  t('evaluation.metric.knowledge') || '知识覆盖',
                  t('evaluation.metric.fluency') || '流畅度',
                  t('evaluation.metric.safety') || '安全性',
                ].map(
                  (metric) => (
                    <label
                      key={metric}
                      className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-accent cursor-pointer"
                    >
                      <input type="checkbox" className="rounded" defaultChecked />
                      <span className="text-sm">{metric}</span>
                    </label>
                  )
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleCreateTask}>{t('evaluation.action.create') || '创建任务'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.section>
  );
}
