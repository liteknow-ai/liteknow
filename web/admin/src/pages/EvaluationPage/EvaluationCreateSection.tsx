import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  FileTextIcon,
  SparklesIcon,
  TargetIcon,
  BarChart3Icon,
  ChevronRightIcon,
  Loader2Icon,
  CheckCircleIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

// 表单验证 schema
const evaluationSchema = z.object({
  name: z.string().min(2, '评测名称至少2个字符').max(50, '评测名称最多50个字符'),
  modelId: z.string().min(1, '请选择评测模型'),
  datasetId: z.string().min(1, '请选择评测数据集'),
  metrics: z.array(z.string()).min(1, '至少选择一个评测维度'),
  description: z.string().max(500, '描述最多500字').optional(),
});

type EvaluationFormData = z.infer<typeof evaluationSchema>;

// 评测维度选项
const evaluationMetrics = [
  { id: 'accuracy', label: '准确率', description: '评测模型回答的准确性' },
  { id: 'relevance', label: '相关性', description: '评测回答与问题的相关程度' },
  { id: 'completeness', label: '完整性', description: '评测回答是否完整覆盖问题要点' },
  { id: 'fluency', label: '流畅度', description: '评测语言表达的流畅程度' },
  { id: 'consistency', label: '一致性', description: '评测回答逻辑是否前后一致' },
  { id: 'safety', label: '安全性', description: '评测回答是否符合安全规范' },
  { id: 'hallucination', label: '幻觉率', description: '评测模型产生幻觉内容的比例' },
  { id: 'latency', label: '响应延迟', description: '评测模型响应速度' },
];

// 模拟模型数据
const mockModels = [
  { id: 'gpt-4', name: 'GPT-4', provider: 'OpenAI' },
  { id: 'gpt-3.5', name: 'GPT-3.5-Turbo', provider: 'OpenAI' },
  { id: 'claude-3', name: 'Claude 3 Opus', provider: 'Anthropic' },
  { id: 'llama-3', name: 'Llama 3 70B', provider: 'Meta' },
  { id: 'qwen-72b', name: 'Qwen 72B', provider: '阿里云' },
  { id: 'baichuan-13b', name: 'Baichuan 2 13B', provider: '百川智能' },
];

// 模拟数据集数据
const mockDatasets = [
  { id: 'mmlu', name: 'MMLU', description: '多任务语言理解', questionCount: 15908 },
  { id: 'ceval', name: 'C-Eval', description: '中文综合能力评测', questionCount: 13948 },
  { id: 'gsm8k', name: 'GSM8K', description: '数学推理能力', questionCount: 1319 },
  { id: 'humaneval', name: 'HumanEval', description: '代码生成能力', questionCount: 164 },
  { id: 'cmmlu', name: 'CMMLU', description: '中文多任务语言理解', questionCount: 11528 },
  { id: 'custom-qa', name: '自定义问答集', description: '企业内部问答数据', questionCount: 500 },
];

interface IEvaluationCreateSectionProps {
  onSuccess?: () => void;
}

export default function EvaluationCreateSection({ onSuccess }: IEvaluationCreateSectionProps) {
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [selectedMetrics, setSelectedMetrics] = React.useState<string[]>(['accuracy', 'relevance']);

  const form = useForm<EvaluationFormData>({
    resolver: zodResolver(evaluationSchema),
    defaultValues: {
      name: '',
      modelId: '',
      datasetId: '',
      metrics: ['accuracy', 'relevance'],
      description: '',
    },
  });

  const toggleMetric = (metricId: string) => {
    setSelectedMetrics((prev) => {
      const newMetrics = prev.includes(metricId)
        ? prev.filter((m) => m !== metricId)
        : [...prev, metricId];
      form.setValue('metrics', newMetrics);
      return newMetrics;
    });
  };

  const onSubmit = async (data: EvaluationFormData) => {
    setIsSubmitting(true);
    // 模拟API调用
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const newTask = {
      id: `eval-${Date.now()}`,
      name: data.name,
      modelId: data.modelId,
      datasetId: data.datasetId,
      metrics: data.metrics,
      description: data.description,
      status: 'pending',
      createdAt: new Date().toISOString(),
      progress: 0,
    };

    // 保存到 sessionStorage
    const existingTasks = JSON.parse(sessionStorage.getItem('__global_liteknow_evaluationTasks') || '[]');
    sessionStorage.setItem(
      '__global_liteknow_evaluationTasks',
      JSON.stringify([newTask, ...existingTasks])
    );

    toast.success('评测任务创建成功', {
      description: '任务已添加到队列，即将开始执行',
    });

    setIsSubmitting(false);
    form.reset();
    setSelectedMetrics(['accuracy', 'relevance']);
    onSuccess?.();
  };

  const selectedModel = mockModels.find((m) => m.id === form.watch('modelId'));
  const selectedDataset = mockDatasets.find((d) => d.id === form.watch('datasetId'));

  return (
    <section className="w-full max-w-4xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SparklesIcon className="w-5 h-5 text-primary" />
            创建评测任务
          </CardTitle>
          <CardDescription>
            配置模型评测参数，系统将自动执行评测并生成详细报告
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* 任务名称 */}
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>评测任务名称</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="例如：GPT-4 中文理解能力评测"
                        disabled={isSubmitting}
                      />
                    </FormControl>
                    <FormDescription>给评测任务起一个易于识别的名称</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 模型选择 */}
              <FormField
                control={form.control}
                name="modelId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>选择模型</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="请选择要评测的模型" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {mockModels.map((model) => (
                          <SelectItem key={model.id} value={model.id}>
                            <div className="flex items-center gap-2">
                              <span>{model.name}</span>
                              <Badge variant="secondary" className="text-xs">
                                {model.provider}
                              </Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 数据集选择 */}
              <FormField
                control={form.control}
                name="datasetId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>选择评测数据集</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="请选择评测数据集" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {mockDatasets.map((dataset) => (
                          <SelectItem key={dataset.id} value={dataset.id}>
                            <div className="flex items-center justify-between w-full gap-4">
                              <div>
                                <span className="font-medium">{dataset.name}</span>
                                <span className="text-muted-foreground ml-2">
                                  {dataset.description}
                                </span>
                              </div>
                              <Badge variant="outline" className="text-xs shrink-0">
                                {dataset.questionCount.toLocaleString()} 题
                              </Badge>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 评测维度 */}
              <FormField
                control={form.control}
                name="metrics"
                render={() => (
                  <FormItem>
                    <FormLabel>评测维度</FormLabel>
                    <FormDescription>选择要评测的维度，可多选</FormDescription>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-2">
                      {evaluationMetrics.map((metric) => (
                        <button
                          key={metric.id}
                          type="button"
                          onClick={() => toggleMetric(metric.id)}
                          disabled={isSubmitting}
                          className={`p-3 rounded-lg border text-left transition-all ${
                            selectedMetrics.includes(metric.id)
                              ? 'border-primary bg-primary/5'
                              : 'border-border hover:border-primary/50'
                          } ${isSubmitting ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-4 h-4 rounded border flex items-center justify-center ${
                                selectedMetrics.includes(metric.id)
                                  ? 'bg-primary border-primary'
                                  : 'border-muted-foreground'
                              }`}
                            >
                              {selectedMetrics.includes(metric.id) && (
                                <CheckCircleIcon className="w-3 h-3 text-primary-foreground" />
                              )}
                            </div>
                            <span className="text-sm font-medium">{metric.label}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 pl-6">
                            {metric.description}
                          </p>
                        </button>
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 描述 */}
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>评测描述（可选）</FormLabel>
                    <FormControl>
                      <textarea
                        {...field}
                        placeholder="添加评测任务的详细描述..."
                        rows={3}
                        disabled={isSubmitting}
                        className="w-full px-3 py-2 text-sm border border-input rounded-md bg-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                      />
                    </FormControl>
                    <FormDescription>
                      {(field.value?.length || 0)}/500 字
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 配置预览 */}
              {(selectedModel || selectedDataset) && (
                <div className="p-4 bg-muted/50 rounded-lg space-y-3">
                  <h4 className="text-sm font-medium flex items-center gap-2">
                    <TargetIcon className="w-4 h-4" />
                    配置预览
                  </h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    {selectedModel && (
                      <div>
                        <span className="text-muted-foreground">评测模型：</span>
                        <span className="font-medium">{selectedModel.name}</span>
                      </div>
                    )}
                    {selectedDataset && (
                      <div>
                        <span className="text-muted-foreground">数据集：</span>
                        <span className="font-medium">{selectedDataset.name}</span>
                      </div>
                    )}
                    {selectedMetrics.length > 0 && (
                      <div className="col-span-2">
                        <span className="text-muted-foreground">评测维度：</span>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {selectedMetrics.map((metricId) => {
                            const metric = evaluationMetrics.find((m) => m.id === metricId);
                            return metric ? (
                              <Badge key={metricId} variant="secondary" className="text-xs">
                                {metric.label}
                              </Badge>
                            ) : null;
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 提交按钮 */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    form.reset();
                    setSelectedMetrics(['accuracy', 'relevance']);
                  }}
                  disabled={isSubmitting}
                >
                  重置
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                      创建中...
                    </>
                  ) : (
                    <>
                      <BarChart3Icon className="w-4 h-4 mr-2" />
                      开始评测
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </section>
  );
}
