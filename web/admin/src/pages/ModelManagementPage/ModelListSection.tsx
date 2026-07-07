import { motion } from 'framer-motion';
import {
  CloudIcon,
  CpuIcon,
  StarIcon,
  ZapIcon,
  PlayIcon,
  PauseIcon,
  Edit3Icon,
  Trash2Icon,
  CheckCircleIcon,
  XCircleIcon,
  Loader2Icon,
  MoreVerticalIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { containerVariants, itemVariants } from './constants';
import type { ModelConfig, Provider } from '@/api/models';

interface ModelListSectionProps {
  models: ModelConfig[];
  providers: Provider[];
  isLoading: boolean;
  onEdit: (model: ModelConfig) => void;
  onDelete: (id: string) => void;
  onTest: (id: string) => void;
  onToggleEnable: (id: string, enabled: boolean) => void;
  onSetDefault: (id: string) => void;
}

export default function ModelListSection({
  models,
  providers,
  isLoading,
  onEdit,
  onDelete,
  onTest,
  onToggleEnable,
  onSetDefault,
}: ModelListSectionProps) {
  const getProviderName = (providerId: string) => {
    return providers.find((p) => p.id === providerId)?.name || providerId;
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-12 flex items-center justify-center">
          <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (models.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 flex flex-col items-center">
          <CloudIcon className="w-12 h-12 text-muted-foreground/50 mb-3" />
          <p className="text-muted-foreground">暂无模型配置</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <motion.div className="space-y-3" variants={containerVariants}>
      {models.map((model) => (
        <motion.div key={model.id} variants={itemVariants}>
          <Card className="hover:shadow-sm transition-shadow">
            <CardContent className="p-4">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  {model.type === 'api' ? (
                    <CloudIcon className="w-5 h-5 text-primary" />
                  ) : (
                    <CpuIcon className="w-5 h-5 text-primary" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{model.name}</p>
                    {model.isDefault && (
                      <Badge className="bg-primary/10 text-primary">
                        <StarIcon className="w-3 h-3 mr-1" />
                        默认
                      </Badge>
                    )}
                    <Badge variant="outline">{getProviderName(model.provider)}</Badge>
                    {model.type === 'api' ? (
                      <Badge className="bg-blue-50 text-blue-600 border-0">API</Badge>
                    ) : (
                      <Badge className="bg-emerald-50 text-emerald-600 border-0">本地</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                    {model.type === 'api' && model.modelName && <span>{model.modelName}</span>}
                    {model.type === 'local' && model.modelPath && <span>{model.modelPath}</span>}
                    <span>最大 {model.maxTokens} tokens</span>
                    <span>温度 {model.temperature}</span>
                  </div>
                </div>

                <Badge variant={model.enabled ? 'default' : 'outline'}>
                  {model.enabled ? (
                    <>
                      <CheckCircleIcon className="w-3 h-3 mr-1" />
                      已启用
                    </>
                  ) : (
                    <>
                      <XCircleIcon className="w-3 h-3 mr-1" />
                      未启用
                    </>
                  )}
                </Badge>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                      <MoreVerticalIcon className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onTest(model.id)}>
                      <ZapIcon className="w-4 h-4 mr-2" />
                      测试连接
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onToggleEnable(model.id, model.enabled)}>
                      {model.enabled ? (
                        <>
                          <PauseIcon className="w-4 h-4 mr-2" />
                          禁用
                        </>
                      ) : (
                        <>
                          <PlayIcon className="w-4 h-4 mr-2" />
                          启用
                        </>
                      )}
                    </DropdownMenuItem>
                    {model.enabled && !model.isDefault && (
                      <DropdownMenuItem onClick={() => onSetDefault(model.id)}>
                        <StarIcon className="w-4 h-4 mr-2" />
                        设为默认
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onEdit(model)}>
                      <Edit3Icon className="w-4 h-4 mr-2" />
                      编辑配置
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onClick={() => onDelete(model.id)}>
                      <Trash2Icon className="w-4 h-4 mr-2" />
                      删除
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      ))}
    </motion.div>
  );
}
