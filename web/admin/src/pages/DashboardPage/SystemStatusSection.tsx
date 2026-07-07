import React from 'react';
import { motion } from 'framer-motion';
import {
  ServerIcon,
  DatabaseIcon,
  CpuIcon,
  HardDriveIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ActivityIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { useTranslation } from '@/hooks/use-translation';

interface ISystemStatus {
  services: Array<{
    name: string;
    status: 'running' | 'warning' | 'error';
    uptime: string;
  }>;
  resources: {
    cpu: number;
    memory: number;
    storage: number;
  };
  lastCheck: string;
}

export default function SystemStatusSection() {
  const { t } = useTranslation();
  const [status] = React.useState<ISystemStatus>({
    services: [
      { name: t('dashboard.apiService') || 'API服务', status: 'running', uptime: '99.9%' },
      { name: t('dashboard.database') || '数据库', status: 'running', uptime: '99.9%' },
      { name: t('dashboard.messageQueue') || '消息队列', status: 'running', uptime: '99.8%' },
      { name: t('dashboard.fileStorage') || '文件存储', status: 'running', uptime: '99.9%' },
    ],
    resources: {
      cpu: 32,
      memory: 58,
      storage: 42,
    },
    lastCheck: t('dashboard.justNow') || '刚刚',
  });

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'running':
        return <CheckCircleIcon className="w-4 h-4 text-success" />;
      case 'warning':
        return <AlertCircleIcon className="w-4 h-4 text-warning" />;
      case 'error':
        return <AlertCircleIcon className="w-4 h-4 text-destructive" />;
      default:
        return <ActivityIcon className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'running':
        return (
          <Badge variant="outline" className="text-success border-success/30 bg-success/10 text-xs">
            {t('common.running') || '运行中'}
          </Badge>
        );
      case 'warning':
        return (
          <Badge variant="outline" className="text-warning border-warning/30 bg-warning/10 text-xs">
            {t('common.warning') || '警告'}
          </Badge>
        );
      case 'error':
        return (
          <Badge variant="outline" className="text-destructive border-destructive/30 bg-destructive/10 text-xs">
            {t('dashboard.errorStatus') || '异常'}
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-xs">
            {t('dashboard.unknown') || '未知'}
          </Badge>
        );
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.05,
        delayChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, x: -10 },
    visible: {
      opacity: 1,
      x: 0,
      transition: {
        type: 'spring',
        stiffness: 100,
        damping: 15,
      },
    },
  };

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-lg">
              <ServerIcon className="w-4 h-4 text-primary" />
            </div>
            <CardTitle className="text-base font-semibold">{t('dashboard.systemStatus') || '系统运行状态'}</CardTitle>
          </div>
          <span className="text-xs text-muted-foreground">{t('dashboard.updatedAt') || '更新于'} {status.lastCheck}</span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 服务状态列表 */}
        <motion.div
          className="space-y-2"
          variants={containerVariants}
          initial="hidden"
          animate="visible"
        >
          {status.services.map((service) => (
            <motion.div
              key={service.name}
              variants={itemVariants}
              className="flex items-center justify-between p-2.5 bg-muted/50 rounded-lg"
            >
              <div className="flex items-center gap-2">
                {getStatusIcon(service.status)}
                <span className="text-sm font-medium">{service.name}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">{t('dashboard.availabilityRate') || '可用率'} {service.uptime}</span>
                {getStatusBadge(service.status)}
              </div>
            </motion.div>
          ))}
        </motion.div>

        {/* 资源使用情况 */}
        <div className="space-y-3 pt-2">
          <h4 className="text-sm font-medium text-muted-foreground">{t('dashboard.resourceUsage') || '资源使用'}</h4>

          {/* CPU */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <CpuIcon className="w-3.5 h-3.5 text-blue-500" />
                <span>CPU</span>
              </div>
              <span className="text-muted-foreground">{status.resources.cpu}%</span>
            </div>
            <Progress value={status.resources.cpu} className="h-1.5" />
          </div>

          {/* 内存 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <DatabaseIcon className="w-3.5 h-3.5 text-purple-500" />
                <span>{t('dashboard.memory') || '内存'}</span>
              </div>
              <span className="text-muted-foreground">{status.resources.memory}%</span>
            </div>
            <Progress value={status.resources.memory} className="h-1.5" />
          </div>

          {/* 存储 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <HardDriveIcon className="w-3.5 h-3.5 text-green-500" />
                <span>{t('dashboard.storage') || '存储'}</span>
              </div>
              <span className="text-muted-foreground">{status.resources.storage}%</span>
            </div>
            <Progress value={status.resources.storage} className="h-1.5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
