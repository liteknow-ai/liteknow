import React from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  BarChart3Icon,
  CheckCircle2Icon,
  XCircleIcon,
  ClockIcon,
  TrendingUpIcon,
  TargetIcon,
  FileTextIcon,
  DownloadIcon,
  EyeIcon,
  ChevronRightIcon,
} from 'lucide-react';

// 评测结果类型定义
interface IEvaluationMetric {
  name: string;
  value: number;
  maxValue: number;
  unit?: string;
}

interface IEvaluationResult {
  id: string;
  name: string;
  modelName: string;
  modelVersion: string;
  status: 'completed' | 'running' | 'failed' | 'pending';
  createdAt: string;
  completedAt?: string;
  duration?: string;
  metrics: IEvaluationMetric[];
  totalSamples: number;
  passedSamples: number;
  failedSamples: number;
  description?: string;
}

// 模拟评测数据
const mockEvaluationResults: IEvaluationResult[] = [
  {
    id: 'eval-001',
    name: 'GPT-4 中文问答评测',
    modelName: 'GPT-4',
    modelVersion: 'gpt-4-0125-preview',
    status: 'completed',
    createdAt: '2024-03-20 10:00:00',
    completedAt: '2024-03-20 10:15:30',
    duration: '15分30秒',
    totalSamples: 1000,
    passedSamples: 892,
    failedSamples: 108,
    description: '针对中文问答场景的综合性评测，包含知识问答、推理能力、文本生成等多个维度',
    metrics: [
      { name: '准确率', value: 89.2, maxValue: 100, unit: '%' },
      { name: 'F1分数', value: 88.5, maxValue: 100, unit: '%' },
      { name: 'BLEU', value: 72.3, maxValue: 100, unit: '%' },
      { name: 'ROUGE-L', value: 76.8, maxValue: 100, unit: '%' },
    ],
  },
  {
    id: 'eval-002',
    name: 'Claude-3 多轮对话评测',
    modelName: 'Claude-3',
    modelVersion: 'claude-3-opus-20240229',
    status: 'completed',
    createdAt: '2024-03-19 14:30:00',
    completedAt: '2024-03-19 14:52:15',
    duration: '22分15秒',
    totalSamples: 800,
    passedSamples: 756,
    failedSamples: 44,
    description: '多轮对话场景评测，测试模型的上下文理解和连贯性',
    metrics: [
      { name: '准确率', value: 94.5, maxValue: 100, unit: '%' },
      { name: 'F1分数', value: 93.8, maxValue: 100, unit: '%' },
      { name: 'BLEU', value: 78.6, maxValue: 100, unit: '%' },
      { name: 'ROUGE-L', value: 81.2, maxValue: 100, unit: '%' },
    ],
  },
  {
    id: 'eval-003',
    name: 'Llama-2 代码生成评测',
    modelName: 'Llama-2',
    modelVersion: 'llama-2-70b-chat',
    status: 'running',
    createdAt: '2024-03-20 11:00:00',
    totalSamples: 500,
    passedSamples: 0,
    failedSamples: 0,
    description: '代码生成能力评测，包含Python、JavaScript、Go等多种编程语言',
    metrics: [
      { name: '准确率', value: 0, maxValue: 100, unit: '%' },
      { name: 'F1分数', value: 0, maxValue: 100, unit: '%' },
      { name: 'BLEU', value: 0, maxValue: 100, unit: '%' },
      { name: 'ROUGE-L', value: 0, maxValue: 100, unit: '%' },
    ],
  },
  {
    id: 'eval-004',
    name: '文心一言 RAG 评测',
    modelName: '文心一言',
    modelVersion: 'ERNIE-Bot-4',
    status: 'failed',
    createdAt: '2024-03-18 09:00:00',
    completedAt: '2024-03-18 09:05:20',
    duration: '5分20秒',
    totalSamples: 600,
    passedSamples: 0,
    failedSamples: 0,
    description: 'RAG（检索增强生成）能力评测，测试知识库检索和生成的准确性',
    metrics: [
      { name: '准确率', value: 0, maxValue: 100, unit: '%' },
      { name: 'F1分数', value: 0, maxValue: 100, unit: '%' },
      { name: 'BLEU', value: 0, maxValue: 100, unit: '%' },
      { name: 'ROUGE-L', value: 0, maxValue: 100, unit: '%' },
    ],
  },
];

// 获取状态配置
const getStatusConfig = (status: string) => {
  const configs: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
    completed: {
      label: '已完成',
      color: 'bg-green-50 text-green-600 border-green-200',
      icon: <CheckCircle2Icon className="w-4 h-4" />,
    },
    running: {
      label: '运行中',
      color: 'bg-blue-50 text-blue-600 border-blue-200',
      icon: <ClockIcon className="w-4 h-4 animate-pulse" />,
    },
    failed: {
      label: '失败',
      color: 'bg-red-50 text-red-600 border-red-200',
      icon: <XCircleIcon className="w-4 h-4" />,
    },
    pending: {
      label: '等待中',
      color: 'bg-yellow-50 text-yellow-600 border-yellow-200',
      icon: <ClockIcon className="w-4 h-4" />,
    },
  };
  return configs[status] || configs.pending;
};

// 指标卡片组件
const MetricCard: React.FC<{ metric: IEvaluationMetric }> = ({ metric }) => {
  const percentage = (metric.value / metric.maxValue) * 100;
  let colorClass = 'text-muted-foreground';
  let barColor = 'bg-muted';

  if (percentage >= 90) {
    colorClass = 'text-green-600';
    barColor = 'bg-green-500';
  } else if (percentage >= 70) {
    colorClass = 'text-blue-600';
    barColor = 'bg-blue-500';
  } else if (percentage >= 50) {
    colorClass = 'text-yellow-600';
    barColor = 'bg-yellow-500';
  } else {
    colorClass = 'text-red-600';
    barColor = 'bg-red-500';
  }

  return (
    <div className="p-3 bg-muted/50 rounded-lg">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-muted-foreground">{metric.name}</span>
        <span className={`text-lg font-semibold ${colorClass}`}>
          {metric.value.toFixed(1)}{metric.unit}
        </span>
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} transition-all duration-500`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

// 评测结果卡片组件
const EvaluationCard: React.FC<{ result: IEvaluationResult }> = ({ result }) => {
  const statusConfig = getStatusConfig(result.status);
  const passRate = result.totalSamples > 0
    ? ((result.passedSamples / result.totalSamples) * 100).toFixed(1)
    : '0.0';

  return (
    <Card className="group hover:shadow-md transition-all duration-200">
      <CardContent className="p-5">
        {/* 头部信息 */}
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <BarChart3Icon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-foreground">{result.name}</h3>
              <p className="text-xs text-muted-foreground">
                {result.modelName} · {result.modelVersion}
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={`flex items-center gap-1 ${statusConfig.color}`}
          >
            {statusConfig.icon}
            {statusConfig.label}
          </Badge>
        </div>

        {/* 描述 */}
        {result.description && (
          <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
            {result.description}
          </p>
        )}

        {/* 指标展示 */}
        {result.status === 'completed' && (
          <div className="grid grid-cols-2 gap-3 mb-4">
            {result.metrics.map((metric) => (
              <MetricCard key={metric.name} metric={metric} />
            ))}
          </div>
        )}

        {/* 进度条（运行中） */}
        {result.status === 'running' && (
          <div className="mb-4">
            <div className="flex items-center justify-between text-sm mb-2">
              <span className="text-muted-foreground">评测进度</span>
              <span className="text-primary font-medium">45%</span>
            </div>
            <Progress value={45} className="h-2" />
          </div>
        )}

        {/* 失败原因 */}
        {result.status === 'failed' && (
          <div className="p-3 bg-red-50 rounded-lg mb-4">
            <p className="text-sm text-red-600">
              评测失败：模型API调用超时，请检查模型配置和网络连接
            </p>
          </div>
        )}

        {/* 统计信息 */}
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4 pt-3 border-t border-border">
          <span className="flex items-center gap-1.5">
            <FileTextIcon className="w-4 h-4" />
            {result.totalSamples} 样本
          </span>
          {result.status === 'completed' && (
            <>
              <span className="flex items-center gap-1.5">
                <CheckCircle2Icon className="w-4 h-4 text-green-500" />
                {result.passedSamples} 通过
              </span>
              <span className="flex items-center gap-1.5">
                <XCircleIcon className="w-4 h-4 text-red-500" />
                {result.failedSamples} 失败
              </span>
              <span className="flex items-center gap-1.5 ml-auto">
                <TargetIcon className="w-4 h-4" />
                通过率 {passRate}%
              </span>
            </>
          )}
        </div>

        {/* 时间和操作 */}
        <div className="flex items-center justify-between pt-3 border-t border-border">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <ClockIcon className="w-3.5 h-3.5" />
              {result.createdAt}
            </span>
            {result.duration && (
              <span>耗时 {result.duration}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {result.status === 'completed' && (
              <>
                <Button variant="ghost" size="sm" className="h-8 px-2">
                  <DownloadIcon className="w-4 h-4 mr-1" />
                  导出
                </Button>
                <Button variant="ghost" size="sm" className="h-8 px-2">
                  <EyeIcon className="w-4 h-4 mr-1" />
                  详情
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <ChevronRightIcon className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// 主组件
export default function EvaluationResultSection() {
  const [results] = React.useState<IEvaluationResult[]>(mockEvaluationResults);
  const [filter, setFilter] = React.useState<'all' | 'completed' | 'running' | 'failed'>('all');

  const filteredResults = React.useMemo(() => {
    if (filter === 'all') return results;
    return results.filter((r) => r.status === filter);
  }, [results, filter]);

  const stats = React.useMemo(() => {
    const completed = results.filter((r) => r.status === 'completed').length;
    const running = results.filter((r) => r.status === 'running').length;
    const failed = results.filter((r) => r.status === 'failed').length;
    const totalPassed = results
      .filter((r) => r.status === 'completed')
      .reduce((sum, r) => sum + r.passedSamples, 0);
    const totalSamples = results
      .filter((r) => r.status === 'completed')
      .reduce((sum, r) => sum + r.totalSamples, 0);
    const avgPassRate = totalSamples > 0 ? ((totalPassed / totalSamples) * 100).toFixed(1) : '0.0';

    return { completed, running, failed, avgPassRate };
  }, [results]);

  return (
    <section className="w-full space-y-6">
      {/* 统计概览 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <BarChart3Icon className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{results.length}</p>
              <p className="text-xs text-muted-foreground">评测总数</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
              <CheckCircle2Icon className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.completed}</p>
              <p className="text-xs text-muted-foreground">已完成</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-yellow-50 flex items-center justify-center">
              <ClockIcon className="w-5 h-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.running}</p>
              <p className="text-xs text-muted-foreground">运行中</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center">
              <TrendingUpIcon className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.avgPassRate}%</p>
              <p className="text-xs text-muted-foreground">平均通过率</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 筛选器 */}
      <div className="flex items-center gap-2">
        <Button
          variant={filter === 'all' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('all')}
        >
          全部
        </Button>
        <Button
          variant={filter === 'completed' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('completed')}
        >
          已完成
        </Button>
        <Button
          variant={filter === 'running' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('running')}
        >
          运行中
        </Button>
        <Button
          variant={filter === 'failed' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('failed')}
        >
          失败
        </Button>
      </div>

      {/* 评测结果列表 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredResults.map((result) => (
          <EvaluationCard key={result.id} result={result} />
        ))}
      </div>

      {/* 空状态 */}
      {filteredResults.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <BarChart3Icon className="w-12 h-12 mb-4 opacity-50" />
          <p className="text-sm">暂无评测结果</p>
        </div>
      )}
    </section>
  );
}
