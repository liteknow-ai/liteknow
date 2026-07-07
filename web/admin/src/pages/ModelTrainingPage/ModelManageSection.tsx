import React from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2Icon,
  XCircleIcon,
  ArchiveIcon,
  RocketIcon,
  DownloadIcon,
  MoreVerticalIcon,
  CpuIcon,
  TrendingUpIcon,
  ActivityIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import type { ITrainedModel } from '@/data/mock-data';

interface IModelManageSectionProps {
  models: ITrainedModel[];
  onDeploy: (modelId: string) => void;
  onUndeploy: (modelId: string) => void;
  onArchive: (modelId: string) => void;
}

const statusConfig = {
  deployed: {
    label: '已部署',
    icon: RocketIcon,
    variant: 'default' as const,
    color: 'text-success',
    bgColor: 'bg-success/10',
    badgeClass: 'bg-success/10 text-success border-success/20',
  },
  standby: {
    label: '待机',
    icon: CheckCircle2Icon,
    variant: 'secondary' as const,
    color: 'text-muted-foreground',
    bgColor: 'bg-muted',
    badgeClass: '',
  },
  archived: {
    label: '已归档',
    icon: ArchiveIcon,
    variant: 'outline' as const,
    color: 'text-muted-foreground',
    bgColor: 'bg-muted/50',
    badgeClass: '',
  },
};

const formatFileSize = (bytes: number): string => {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};

const formatDate = (dateString: string): string => {
  const date = new Date(dateString);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

const ModelManageSection: React.FC<IModelManageSectionProps> = ({
  models,
  onDeploy,
  onUndeploy,
  onArchive,
}) => {
  return (
    <section className="w-full">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-semibold">模型管理</h2>
          <p className="text-sm text-muted-foreground mt-1">
            管理已训练的模型，进行部署和下线操作
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-success" />
            <span>已部署 {models.filter((m) => m.status === 'deployed').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-muted-foreground" />
            <span>待机 {models.filter((m) => m.status === 'standby').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-border" />
            <span>已归档 {models.filter((m) => m.status === 'archived').length}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {models.map((model, index) => {
          const status = statusConfig[model.status];
          const StatusIcon = status.icon;

          return (
            <motion.div
              key={model.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
            >
              <Card className="group hover:shadow-md transition-shadow">
                <CardHeader className="pb-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                        <CpuIcon className="w-6 h-6 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-lg">{model.name}</CardTitle>
                        <p className="text-sm text-muted-foreground mt-1">
                          基础模型：{model.baseModel}
                        </p>
                        <div className="flex items-center gap-3 mt-2">
                          <Badge
                            variant={status.variant}
                            className={`flex items-center gap-1 ${status.badgeClass || ''}`}
                          >
                            <StatusIcon className="w-3 h-3" />
                            {status.label}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {formatFileSize(model.fileSize)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {formatDate(model.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreVerticalIcon className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem>
                          <DownloadIcon className="w-4 h-4 mr-2" />
                          下载模型
                        </DropdownMenuItem>
                        {model.status === 'standby' && (
                          <DropdownMenuItem onClick={() => onDeploy(model.id)}>
                            <RocketIcon className="w-4 h-4 mr-2" />
                            部署模型
                          </DropdownMenuItem>
                        )}
                        {model.status === 'deployed' && (
                          <DropdownMenuItem onClick={() => onUndeploy(model.id)}>
                            <XCircleIcon className="w-4 h-4 mr-2" />
                            下线模型
                          </DropdownMenuItem>
                        )}
                        {model.status !== 'archived' && (
                          <DropdownMenuItem onClick={() => onArchive(model.id)}>
                            <ArchiveIcon className="w-4 h-4 mr-2" />
                            归档模型
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="grid grid-cols-3 gap-4 py-4 border-t border-border">
                    <div className="text-center">
                      <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
                        <TrendingUpIcon className="w-4 h-4" />
                        <span className="text-xs">准确率</span>
                      </div>
                      <span className="text-lg font-semibold">
                        {(model.metrics.accuracy * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-center border-x border-border">
                      <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
                        <ActivityIcon className="w-4 h-4" />
                        <span className="text-xs">损失值</span>
                      </div>
                      <span className="text-lg font-semibold">
                        {model.metrics.loss.toFixed(3)}
                      </span>
                    </div>
                    <div className="text-center">
                      <div className="flex items-center justify-center gap-1 text-muted-foreground mb-1">
                        <CpuIcon className="w-4 h-4" />
                        <span className="text-xs">困惑度</span>
                      </div>
                      <span className="text-lg font-semibold">
                        {model.metrics.perplexity.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {model.status === 'standby' && (
                    <Button
                      className="w-full mt-2"
                      onClick={() => onDeploy(model.id)}
                    >
                      <RocketIcon className="w-4 h-4 mr-2" />
                      部署上线
                    </Button>
                  )}
                  {model.status === 'deployed' && (
                    <Button
                      variant="outline"
                      className="w-full mt-2"
                      onClick={() => onUndeploy(model.id)}
                    >
                      <XCircleIcon className="w-4 h-4 mr-2" />
                      下线模型
                    </Button>
                  )}
                  {model.status === 'archived' && (
                    <Button
                      variant="secondary"
                      className="w-full mt-2"
                      disabled
                    >
                      <ArchiveIcon className="w-4 h-4 mr-2" />
                      已归档
                    </Button>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {models.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4">
            <CpuIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无模型</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            还没有已训练的模型，请先创建训练任务并等待训练完成
          </p>
        </div>
      )}
    </section>
  );
};

export default ModelManageSection;
