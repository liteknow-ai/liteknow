import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  PlayIcon,
  Settings2Icon,
  DatabaseIcon,
  CpuIcon,
  ClockIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ChevronRightIcon,
  InfoIcon,
  SparklesIcon,
  LayersIcon,
  GaugeIcon,
  TerminalIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  listDatasets,
  startTrain,
  getTrainProgress,
  stopTrain,
  getTrainMethods,
  getBaseModels,
  FinetuneDataset,
  TrainProgress,
  TrainMethodsInfo,
} from '@/api/finetune';

interface ITrainingConfig {
  baseModel: string;
  datasetName: string;
  outputName: string;
  epochs: number;
  learningRate: number;
  batchSize: number;
  loraRank: number;
  loraAlpha: number;
  maxSeqLength: number;
  method: 'lora' | 'qlora_4bit' | 'qlora_8bit';
  gradientCheckpointing: boolean;
}

interface ITrainingStatus {
  status: 'idle' | 'preparing' | 'training' | 'completed' | 'failed' | 'stopped';
  progress: number;
  currentStep: number;
  totalSteps: number;
  currentEpoch: number;
  loss: number;
  learningRate: number;
  estimatedTimeRemaining: string;
  logMessages: string[];
  taskId: string;
  elapsedTime: number;
}

const baseModels = [
  { id: 'qwen2.5-7b', name: 'Qwen2.5-7B-Instruct', size: '7B', desc: '阿里通义千问，中文能力强' },
  { id: 'qwen2.5-14b', name: 'Qwen2.5-14B-Instruct', size: '14B', desc: '更大规模，推理能力更强' },
  { id: 'llama3-8b', name: 'Llama-3-8B-Instruct', size: '8B', desc: 'Meta开源，英文场景优异' },
  { id: 'glm4-9b', name: 'GLM-4-9B-Chat', size: '9B', desc: '智谱GLM，长文本支持好' },
  { id: 'baichuan2-7b', name: 'Baichuan2-7B-Chat', size: '7B', desc: '百川智能，中文场景优化' },
];

const presetConfigs = {
  fast: {
    epochs: 1,
    learningRate: 5e-4,
    batchSize: 8,
    loraRank: 32,
    loraAlpha: 64,
    maxSeqLength: 1024,
    method: 'qlora_4bit' as const,
    gradientCheckpointing: true,
  },
  balanced: {
    epochs: 3,
    learningRate: 2e-4,
    batchSize: 4,
    loraRank: 64,
    loraAlpha: 128,
    maxSeqLength: 2048,
    method: 'qlora_4bit' as const,
    gradientCheckpointing: true,
  },
  quality: {
    epochs: 5,
    learningRate: 1e-4,
    batchSize: 2,
    loraRank: 128,
    loraAlpha: 256,
    maxSeqLength: 4096,
    method: 'qlora_8bit' as const,
    gradientCheckpointing: true,
  },
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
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

export default function LoraTrainingSection() {
  const [datasets, setDatasets] = useState<FinetuneDataset[]>([]);
  const [trainMethods, setTrainMethods] = useState<TrainMethodsInfo | null>(null);
  const [loadedModel, setLoadedModel] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [config, setConfig] = useState<ITrainingConfig>({
    baseModel: 'qwen2.5-7b',
    datasetName: '',
    outputName: '',
    ...presetConfigs.balanced,
  });

  const [trainingStatus, setTrainingStatus] = useState<ITrainingStatus>({
    status: 'idle',
    progress: 0,
    currentStep: 0,
    totalSteps: 0,
    currentEpoch: 0,
    loss: 0,
    learningRate: 0,
    estimatedTimeRemaining: '--:--',
    logMessages: [],
    taskId: '',
    elapsedTime: 0,
  });

  const [showLogDialog, setShowLogDialog] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState('balanced');

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    fetchInitialData();
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  const fetchInitialData = async () => {
    try {
      setLoading(true);
      const [datasetsResult, methodsResult, modelStatus] = await Promise.all([
        listDatasets(),
        getTrainMethods(),
        getBaseModels(),
      ]);
      setDatasets(datasetsResult);
      setTrainMethods(methodsResult);
      if (modelStatus.model_path) {
        setLoadedModel(modelStatus.model_path);
      }
    } catch (error) {
      toast.error('加载初始数据失败');
    } finally {
      setLoading(false);
    }
  };

  const applyPreset = (preset: keyof typeof presetConfigs) => {
    setConfig({ ...config, ...presetConfigs[preset] });
    setSelectedPreset(preset);
    toast.success(`已应用${preset === 'balanced' ? '平衡' : preset === 'fast' ? '快速' : '高质量'}预设配置`);
  };

  const calculateResource = () => {
    const dataset = datasets.find((d) => d.name === config.datasetName);
    if (!dataset) return { vram: '--', time: '--', storage: '--' };

    const sampleCount = dataset.records;
    const epochs = config.epochs;
    const hwReqs = trainMethods?.hardware_requirements?.[config.method] || { min_vram: '8GB' };
    const vramNum = parseInt(hwReqs.min_vram) || 8;
    const estimatedVram = vramNum + config.loraRank * 0.05;
    const estimatedTime = Math.ceil((sampleCount * epochs * 2) / 60);
    const estimatedStorage = (config.loraRank * 2 + 50).toFixed(0);

    return {
      vram: `${estimatedVram.toFixed(1)} GB`,
      time: `约 ${estimatedTime} 小时`,
      storage: `${estimatedStorage} MB`,
    };
  };

  const startTraining = async () => {
    if (!config.datasetName) {
      toast.error('请选择训练数据集');
      return;
    }
    if (!config.outputName) {
      toast.error('请输入输出模型名称');
      return;
    }

    try {
      setTrainingStatus({
        status: 'preparing',
        progress: 0,
        currentStep: 0,
        totalSteps: 0,
        currentEpoch: 0,
        loss: 0,
        learningRate: config.learningRate,
        estimatedTimeRemaining: '计算中...',
        logMessages: ['[INFO] 正在启动训练任务...'],
        taskId: '',
        elapsedTime: 0,
      });

      const result = await startTrain({
        dataset_name: config.datasetName,
        output_name: config.outputName,
        method: config.method,
        learning_rate: config.learningRate,
        epochs: config.epochs,
        batch_size: config.batchSize,
        lora_rank: config.loraRank,
        lora_alpha: config.loraAlpha,
        max_seq_length: config.maxSeqLength,
      });

      if (!result.success || !result.task_id) {
        toast.error(result.error || '启动训练失败');
        setTrainingStatus(prev => ({ ...prev, status: 'failed' }));
        return;
      }

      setTrainingStatus(prev => ({
        ...prev,
        taskId: result.task_id!,
        logMessages: [...prev.logMessages, `[INFO] 任务已创建: ${result.task_id}`, '[INFO] 正在准备训练环境...'],
      }));

      toast.success('训练任务已启动');

      pollIntervalRef.current = setInterval(() => pollProgress(result.task_id!), 2000);

    } catch (error: any) {
      toast.error(error.message || '启动训练失败');
      setTrainingStatus(prev => ({ ...prev, status: 'failed' }));
    }
  };

  const pollProgress = async (taskId: string) => {
    try {
      const progress = await getTrainProgress(taskId);

      if (!progress.success) {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        setTrainingStatus(prev => ({
          ...prev,
          status: 'failed',
          logMessages: [...prev.logMessages, `[ERROR] ${progress.error || '获取进度失败'}`],
        }));
        return;
      }

      const newLogs = progress.logs || [];
      const elapsedMinutes = Math.floor((progress.elapsed_time || 0) / 60);
      const remainingSteps = (progress.total_steps || 0) - (progress.current_step || 0);
      const estimatedRemaining = remainingSteps > 0 ? `${Math.ceil(remainingSteps * elapsedMinutes / (progress.current_step || 1))} 分钟` : '--:--';

      setTrainingStatus(prev => ({
        ...prev,
        status: progress.status as any || 'training',
        progress: progress.progress || 0,
        currentStep: progress.current_step || 0,
        totalSteps: progress.total_steps || 0,
        currentEpoch: progress.current_epoch || 0,
        loss: progress.loss || prev.loss,
        learningRate: prev.learningRate,
        estimatedTimeRemaining: estimatedRemaining,
        elapsedTime: progress.elapsed_time || 0,
        logMessages: [...prev.logMessages, ...newLogs].slice(-100),
      }));

      if (progress.status === 'completed') {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        toast.success('训练完成！模型已保存到模型库');
      } else if (progress.status === 'failed' || progress.status === 'stopped') {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        if (progress.status === 'failed') {
          toast.error('训练失败');
        } else {
          toast.info('训练已停止');
        }
      }
    } catch (error) {
      console.error('轮询进度失败:', error);
    }
  };

  const stopTraining = async () => {
    if (!trainingStatus.taskId) return;

    try {
      const result = await stopTrain(trainingStatus.taskId);
      if (result.success && result.stopped) {
        if (pollIntervalRef.current) {
          clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
        }
        setTrainingStatus(prev => ({
          ...prev,
          status: 'stopped',
          logMessages: [...prev.logMessages, '[WARN] 训练已手动停止'],
        }));
        toast.info('训练已停止');
      }
    } catch (error: any) {
      toast.error(error.message || '停止训练失败');
    }
  };

  const resource = calculateResource();
  const isTraining = trainingStatus.status === 'training' || trainingStatus.status === 'preparing';

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="w-full space-y-6">
      <motion.div variants={itemVariants}>
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <SparklesIcon className="w-5 h-5 text-primary mt-0.5" />
              <div>
                <p className="font-medium text-sm">LoRA 轻量化微调</p>
                <p className="text-sm text-muted-foreground mt-1">
                  冻结基础模型参数，仅训练增量适配参数，训练资源消耗降低 90%，16GB 显存即可完成微调任务。
                  支持多次迭代微调，每次微调叠加优化效果。
                </p>
                {loadedModel && (
                  <p className="text-xs text-primary mt-2">
                    当前已加载模型: {loadedModel}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <motion.div variants={itemVariants} className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Settings2Icon className="w-5 h-5 text-primary" />
                训练配置
              </CardTitle>
              <CardDescription>选择基础模型和训练数据集</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <Label>配置预设</Label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { key: 'fast', label: '快速训练', desc: '1轮迭代，适合验证' },
                    { key: 'balanced', label: '平衡模式', desc: '3轮迭代，推荐配置' },
                    { key: 'quality', label: '高质量', desc: '5轮迭代，最佳效果' },
                  ].map((preset) => (
                    <button
                      key={preset.key}
                      onClick={() => applyPreset(preset.key as keyof typeof presetConfigs)}
                      className={`p-3 rounded-lg border border-border text-left transition-all ${
                        selectedPreset === preset.key
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:border-primary/50'
                      }`}
                    >
                      <p className="font-medium text-sm">{preset.label}</p>
                      <p className="text-xs text-muted-foreground mt-1">{preset.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>基础模型</Label>
                <Select value={config.baseModel} onValueChange={(v) => setConfig({ ...config, baseModel: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {baseModels.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        <div className="flex items-center justify-between w-full">
                          <span>{model.name}</span>
                          <div className="flex items-center gap-2 ml-4">
                            <Badge variant="secondary" className="text-xs">{model.size}</Badge>
                            <span className="text-xs text-muted-foreground">{model.desc}</span>
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>训练数据集</Label>
                <Select value={config.datasetName} onValueChange={(v) => setConfig({ ...config, datasetName: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder={loading ? "加载中..." : "选择数据集"} />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((ds) => (
                      <SelectItem key={ds.name} value={ds.name}>
                        <div className="flex items-center justify-between w-full">
                          <span>{ds.name}</span>
                          <div className="flex items-center gap-2 ml-4">
                            <Badge variant="secondary" className="text-xs">{ds.records} 条</Badge>
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {config.datasetName && (
                  <p className="text-xs text-muted-foreground">
                    已选择 {datasets.find((d) => d.name === config.datasetName)?.name}，
                    共 {datasets.find((d) => d.name === config.datasetName)?.records} 条样本
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="outputName">输出模型名称</Label>
                <Input
                  id="outputName"
                  placeholder="例如: customer-service-v1"
                  value={config.outputName}
                  onChange={(e) => setConfig({ ...config, outputName: e.target.value })}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <LayersIcon className="w-5 h-5 text-primary" />
                LoRA 参数
              </CardTitle>
              <CardDescription>配置 LoRA 低秩适配参数</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>LoRA Rank</Label>
                    <span className="text-sm font-mono">{config.loraRank}</span>
                  </div>
                  <Slider
                    value={[config.loraRank]}
                    onValueChange={([v]) => setConfig({ ...config, loraRank: v })}
                    min={8}
                    max={256}
                    step={8}
                  />
                  <p className="text-xs text-muted-foreground">低秩矩阵维度，越大表达能力越强</p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>LoRA Alpha</Label>
                    <span className="text-sm font-mono">{config.loraAlpha}</span>
                  </div>
                  <Slider
                    value={[config.loraAlpha]}
                    onValueChange={([v]) => setConfig({ ...config, loraAlpha: v })}
                    min={16}
                    max={512}
                    step={16}
                  />
                  <p className="text-xs text-muted-foreground">缩放系数，通常设为 Rank 的 2 倍</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>训练轮次 (Epochs)</Label>
                    <span className="text-sm font-mono">{config.epochs}</span>
                  </div>
                  <Slider
                    value={[config.epochs]}
                    onValueChange={([v]) => setConfig({ ...config, epochs: v })}
                    min={1}
                    max={10}
                    step={1}
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>学习率</Label>
                    <span className="text-sm font-mono">{config.learningRate.toExponential(1)}</span>
                  </div>
                  <Slider
                    value={[config.learningRate * 1e5]}
                    onValueChange={([v]) => setConfig({ ...config, learningRate: v * 1e-5 })}
                    min={1}
                    max={50}
                    step={1}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label>Batch Size</Label>
                  <Select
                    value={config.batchSize.toString()}
                    onValueChange={(v) => setConfig({ ...config, batchSize: parseInt(v) })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 4, 8, 16].map((v) => (
                        <SelectItem key={v} value={v.toString()}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>量化方式</Label>
                  <Select
                    value={config.method}
                    onValueChange={(v) => setConfig({ ...config, method: v as any })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="qlora_4bit">QLoRA 4-bit (推荐)</SelectItem>
                      <SelectItem value="qlora_8bit">QLoRA 8-bit</SelectItem>
                      <SelectItem value="lora">LoRA (FP16)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>最大序列长度</Label>
                <Select
                  value={config.maxSeqLength.toString()}
                  onValueChange={(v) => setConfig({ ...config, maxSeqLength: parseInt(v) })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="512">512 tokens</SelectItem>
                    <SelectItem value="1024">1024 tokens</SelectItem>
                    <SelectItem value="2048">2048 tokens (推荐)</SelectItem>
                    <SelectItem value="4096">4096 tokens</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div className="flex items-center gap-3">
                  <GaugeIcon className="w-5 h-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium text-sm">梯度检查点</p>
                    <p className="text-xs text-muted-foreground">降低显存占用，略微增加训练时间</p>
                  </div>
                </div>
                <Switch
                  checked={config.gradientCheckpointing}
                  onCheckedChange={(v) => setConfig({ ...config, gradientCheckpointing: v })}
                />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={itemVariants} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CpuIcon className="w-5 h-5 text-primary" />
                资源预估
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center p-3 bg-muted rounded-lg">
                  <p className="text-2xl font-semibold text-primary">{resource.vram}</p>
                  <p className="text-xs text-muted-foreground mt-1">显存需求</p>
                </div>
                <div className="text-center p-3 bg-muted rounded-lg">
                  <p className="text-2xl font-semibold text-primary">{resource.time}</p>
                  <p className="text-xs text-muted-foreground mt-1">预估时间</p>
                </div>
                <div className="text-center p-3 bg-muted rounded-lg">
                  <p className="text-2xl font-semibold text-primary">{resource.storage}</p>
                  <p className="text-xs text-muted-foreground mt-1">模型大小</p>
                </div>
              </div>
              {trainMethods?.hardware_requirements?.[config.method] && (
                <div className="p-3 bg-primary/5 rounded-lg border border-primary/20">
                  <div className="flex items-start gap-2">
                    <InfoIcon className="w-4 h-4 text-primary mt-0.5" />
                    <p className="text-xs text-muted-foreground">
                      推荐显卡: {trainMethods.hardware_requirements[config.method].recommend_gpu}
                      (最低显存: {trainMethods.hardware_requirements[config.method].min_vram})
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <PlayIcon className="w-5 h-5 text-primary" />
                训练控制
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {trainingStatus.status !== 'idle' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm">训练进度</span>
                    <span className="text-sm font-medium">{trainingStatus.progress.toFixed(1)}%</span>
                  </div>
                  <Progress value={trainingStatus.progress} className="h-2" />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">当前步数:</span>
                      <span className="font-mono">{trainingStatus.currentStep}/{trainingStatus.totalSteps}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">当前轮次:</span>
                      <span className="font-mono">{trainingStatus.currentEpoch}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Loss:</span>
                      <span className="font-mono">{trainingStatus.loss.toFixed(4)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">剩余时间:</span>
                      <span className="font-mono">{trainingStatus.estimatedTimeRemaining}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={trainingStatus.status === 'completed' ? 'default' : 'secondary'}
                      className={
                        trainingStatus.status === 'completed'
                          ? 'bg-success hover:bg-success'
                          : trainingStatus.status === 'failed'
                          ? 'bg-destructive hover:bg-destructive'
                          : ''
                      }
                    >
                      {trainingStatus.status === 'preparing' && '准备中'}
                      {trainingStatus.status === 'training' && '训练中'}
                      {trainingStatus.status === 'completed' && '已完成'}
                      {trainingStatus.status === 'failed' && '失败'}
                      {trainingStatus.status === 'stopped' && '已停止'}
                    </Badge>
                    {isTraining && (
                      <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {!isTraining ? (
                  <Button
                    onClick={startTraining}
                    disabled={!config.datasetName || !config.outputName}
                    className="w-full gap-2"
                  >
                    <PlayIcon className="w-4 h-4" />
                    开始训练
                  </Button>
                ) : (
                  <Button onClick={stopTraining} variant="destructive" className="w-full gap-2">
                    <AlertCircleIcon className="w-4 h-4" />
                    停止训练
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => setShowLogDialog(true)}
                  disabled={trainingStatus.logMessages.length === 0}
                  className="w-full gap-2"
                >
                  <TerminalIcon className="w-4 h-4" />
                  查看日志
                </Button>
              </div>

              {trainingStatus.status === 'completed' && (
                <div className="p-3 bg-success/10 rounded-lg border border-success/30">
                  <div className="flex items-center gap-2 text-success">
                    <CheckCircleIcon className="w-5 h-5" />
                    <span className="font-medium">训练完成</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    模型已保存为 {config.outputName}，可前往模型管理页面查看和部署
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">训练建议</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start gap-2 text-sm">
                <ChevronRightIcon className="w-4 h-4 text-primary mt-0.5" />
                <span className="text-muted-foreground">样本数量建议 100-1000 条，质量优于数量</span>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <ChevronRightIcon className="w-4 h-4 text-primary mt-0.5" />
                <span className="text-muted-foreground">Rank 值越大表达能力越强，但过拟合风险越高</span>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <ChevronRightIcon className="w-4 h-4 text-primary mt-0.5" />
                <span className="text-muted-foreground">建议先用快速模式验证，再使用平衡模式训练</span>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <ChevronRightIcon className="w-4 h-4 text-primary mt-0.5" />
                <span className="text-muted-foreground">训练过程中可随时查看日志监控进度</span>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      <Dialog open={showLogDialog} onOpenChange={setShowLogDialog}>
        <DialogContent className="max-w-2xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>训练日志</DialogTitle>
            <DialogDescription>实时训练日志输出</DialogDescription>
          </DialogHeader>
          <div className="bg-muted rounded-lg p-4 overflow-auto max-h-[60vh]">
            <pre className="text-xs font-mono space-y-1">
              {trainingStatus.logMessages.map((log, index) => (
                <div key={index} className={
                  log.includes('[WARN]') ? 'text-warning' :
                  log.includes('[ERROR]') || log.includes('Error') ? 'text-destructive' :
                  log.includes('Loss') ? 'text-primary' :
                  'text-foreground'
                }>
                  {log}
                </div>
              ))}
            </pre>
          </div>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}