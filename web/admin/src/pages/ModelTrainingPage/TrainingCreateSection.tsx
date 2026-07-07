import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  UploadIcon,
  FileJsonIcon,
  XIcon,
  InfoIcon,
  CheckCircle2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import logger from '@/lib/logger';

interface ITrainingFormData {
  taskName: string;
  baseModel: string;
  loraRank: number;
  learningRate: string;
  epochs: number;
  batchSize: number;
}

const TrainingCreateSection: React.FC = () => {
  const [formData, setFormData] = useState<ITrainingFormData>({
    taskName: '',
    baseModel: '',
    loraRank: 8,
    learningRate: '5e-5',
    epochs: 3,
    batchSize: 4,
  });

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewData, setPreviewData] = useState<any[]>([]);

  const handleInputChange = (field: keyof ITrainingFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  }, []);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
  };

  const handleFileUpload = (file: File) => {
    if (!file.name.endsWith('.jsonl')) {
      return;
    }
    setUploadedFile(file);

    // 模拟数据预览
    const mockPreview = [
      {
        instruction: '请总结以下文档的主要内容',
        input: '这是一份关于人工智能技术发展历史的文档...',
        output: '本文档概述了人工智能从1950年代至今的发展历程...',
      },
      {
        instruction: '将以下内容翻译成英文',
        input: '欢迎使LiteKnow企业级AI工作台',
        output: 'Welcome to LiteKnow AI Platform',
      },
      {
        instruction: '回答以下问题',
        input: '什么是机器学习？',
        output: '机器学习是人工智能的一个分支，它使计算机能够从数据中学习...',
      },
      {
        instruction: '分析以下数据并给出建议',
        input: 'Q1销售额100万，Q2销售额120万，Q3销售额90万...',
        output: '根据数据分析，Q3销售额有所下滑，建议加强市场推广...',
      },
      {
        instruction: '编写一段Python代码',
        input: '实现一个计算斐波那契数列的函数',
        output: 'def fibonacci(n):\n    if n <= 1:\n        return n\n    return fibonacci(n-1) + fibonacci(n-2)',
      },
    ];
    setPreviewData(mockPreview);
  };

  const removeFile = () => {
    setUploadedFile(null);
    setPreviewData([]);
  };

  const handleSubmit = () => {
    logger.info('提交训练任务:', String({ ...formData, file: uploadedFile }));
  };

  const isFormValid =
    formData.taskName &&
    formData.baseModel &&
    uploadedFile &&
    formData.epochs > 0;

  return (
    <section className="w-full max-w-5xl mx-auto space-y-6">
      {/* 基础配置 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">基础配置</CardTitle>
            <CardDescription>配置训练任务的基本信息</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="taskName">
                  任务名称 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="taskName"
                  placeholder="请输入训练任务名称"
                  value={formData.taskName}
                  onChange={(e) => handleInputChange('taskName', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="baseModel">
                  基础模型 <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.baseModel}
                  onValueChange={(value) => handleInputChange('baseModel', value)}
                >
                  <SelectTrigger id="baseModel">
                    <SelectValue placeholder="选择基础模型" />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      { id: 'qwen-7b', name: 'Qwen2.5-7B-Instruct', description: '阿里云通义千问7B模型，适合通用对话场景' },
                      { id: 'qwen-14b', name: 'Qwen2.5-14B-Instruct', description: '阿里云通义千问14B模型，更强的推理能力' },
                      { id: 'llama-8b', name: 'Llama-3-8B', description: 'Meta Llama3 8B模型，英文能力优秀' },
                      { id: 'glm-9b', name: 'GLM-4-9B-Chat', description: '智谱GLM4 9B模型，中文理解能力强' },
                    ].map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        <div className="flex flex-col items-start">
                          <span className="font-medium">{model.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {model.description}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 训练数据上传 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">训练数据</CardTitle>
            <CardDescription>上传JSONL格式的训练数据文件</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!uploadedFile ? (
              <div
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50'
                }`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <div className="flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                    <UploadIcon className="w-6 h-6 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">
                      点击或拖拽文件到此处上传
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      支持 JSONL 格式，文件大小不超过 500MB
                    </p>
                  </div>
                  <Button variant="outline" size="sm" className="mt-2">
                    <label className="cursor-pointer flex items-center gap-2">
                      <FileJsonIcon className="w-4 h-4" />
                      选择文件
                      <input
                        type="file"
                        accept=".jsonl"
                        className="hidden"
                        onChange={handleFileInput}
                      />
                    </label>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="border border-border rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded bg-primary/10 flex items-center justify-center">
                      <FileJsonIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{uploadedFile.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {(uploadedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={removeFile}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <XIcon className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}

            <Alert variant="default" className="bg-muted/50">
              <InfoIcon className="w-4 h-4" />
              <AlertDescription className="text-xs">
                数据格式要求：每行一个JSON对象，包含 instruction、input、output
                字段。建议数据量不少于1000条以获得较好的训练效果。
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </motion.div>

      {/* 训练参数配置 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">训练参数</CardTitle>
            <CardDescription>配置模型训练的详细参数</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* LoRA Rank */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>LoRA Rank</Label>
                  <span className="text-sm font-medium px-2 py-1 bg-primary/10 rounded">
                    {formData.loraRank}
                  </span>
                </div>
                <Slider
                  value={[formData.loraRank]}
                  onValueChange={([value]) => handleInputChange('loraRank', value)}
                  min={1}
                  max={64}
                  step={1}
                />
                <p className="text-xs text-muted-foreground">
                  推荐值：8（通用场景）或 16（复杂任务）。Rank越高，可训练参数越多，训练时间和显存消耗也越大。
                </p>
              </div>

              {/* 学习率 */}
              <div className="space-y-2">
                <Label htmlFor="learningRate">学习率</Label>
                <Input
                  id="learningRate"
                  value={formData.learningRate}
                  onChange={(e) => handleInputChange('learningRate', e.target.value)}
                  placeholder="如: 5e-5"
                />
                <p className="text-xs text-muted-foreground">
                  推荐范围：1e-5 ~ 1e-4。较大的学习率训练更快但可能不稳定。
                </p>
              </div>

              {/* 训练轮数 */}
              <div className="space-y-2">
                <Label htmlFor="epochs">训练轮数 (Epochs)</Label>
                <Input
                  id="epochs"
                  type="number"
                  min={1}
                  max={20}
                  value={formData.epochs}
                  onChange={(e) =>
                    handleInputChange('epochs', parseInt(e.target.value) || 1)
                  }
                />
                <p className="text-xs text-muted-foreground">
                  推荐值：3-5。轮数越多模型拟合越好，但可能过拟合。
                </p>
              </div>

              {/* Batch Size */}
              <div className="space-y-2">
                <Label htmlFor="batchSize">Batch Size</Label>
                <Select
                  value={formData.batchSize.toString()}
                  onValueChange={(value) =>
                    handleInputChange('batchSize', parseInt(value))
                  }
                >
                  <SelectTrigger id="batchSize">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1</SelectItem>
                    <SelectItem value="2">2</SelectItem>
                    <SelectItem value="4">4</SelectItem>
                    <SelectItem value="8">8</SelectItem>
                    <SelectItem value="16">16</SelectItem>
                    <SelectItem value="32">32</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  推荐值：4或8。较大的Batch Size训练更稳定，但显存需求更高。
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 数据预览 */}
      {previewData.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
        >
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">数据预览</CardTitle>
              <CardDescription>前5条训练数据示例</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {previewData.map((item, index) => (
                  <div
                    key={index}
                    className="border border-border rounded-lg p-4 space-y-2 bg-muted/30"
                  >
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="px-2 py-0.5 bg-primary/10 rounded">
                        示例 {index + 1}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium">指令：</p>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {item.instruction}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium">输入：</p>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {item.input}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium">输出：</p>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {item.output}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* 提交按钮 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.4 }}
        className="flex justify-end gap-4"
      >
        <Button variant="outline">取消</Button>
        <Button onClick={handleSubmit} disabled={!isFormValid}>
          {isFormValid && <CheckCircle2Icon className="w-4 h-4 mr-2" />}
          开始训练
        </Button>
      </motion.div>
    </section>
  );
};

export default TrainingCreateSection;
