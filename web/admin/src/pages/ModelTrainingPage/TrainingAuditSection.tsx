import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  HistoryIcon,
  FileTextIcon,
  PlayIcon,
  RotateCcwIcon,
  Trash2Icon,
  DatabaseIcon,
  LayersIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  UserIcon,
  CalendarIcon,
  FilterIcon,
  DownloadIcon,
  SearchIcon,
  ShieldIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';

// 审计日志类型
interface IAuditLog {
  id: string;
  operation: string;
  operationType: 'create' | 'update' | 'delete' | 'train' | 'deploy' | 'rollback' | 'sample';
  targetName: string;
  targetType: 'dataset' | 'task' | 'model' | 'version';
  operator: {
    id: string;
    name: string;
    role: string;
  };
  timestamp: string;
  ip: string;
  status: 'success' | 'failed' | 'warning';
  details?: string;
}

// 模拟审计日志数据
const mockAuditLogs: IAuditLog[] = [
  {
    id: 'audit-001',
    operation: '创建训练任务',
    operationType: 'create',
    targetName: '产品FAQ微调任务',
    targetType: 'task',
    operator: { id: 'user-001', name: '张管理员', role: '管理员' },
    timestamp: '2026-05-13 14:32:18',
    ip: '192.168.1.100',
    status: 'success',
    details: '任务ID: ft-001, 基础模型: Qwen-7B, LoRA rank: 16',
  },
  {
    id: 'audit-002',
    operation: '启动训练',
    operationType: 'train',
    targetName: '产品FAQ微调任务',
    targetType: 'task',
    operator: { id: 'user-001', name: '张管理员', role: '管理员' },
    timestamp: '2026-05-13 14:35:22',
    ip: '192.168.1.100',
    status: 'success',
    details: '训练轮次: 3, 学习率: 2e-4',
  },
  {
    id: 'audit-003',
    operation: '导入样本数据',
    operationType: 'sample',
    targetName: '客服问答数据集',
    targetType: 'dataset',
    operator: { id: 'user-002', name: '李运维', role: '运维' },
    timestamp: '2026-05-13 11:20:45',
    ip: '192.168.1.101',
    status: 'success',
    details: '导入样本: 256条, 来源: 客服系统导出.xlsx',
  },
  {
    id: 'audit-004',
    operation: '部署模型版本',
    operationType: 'deploy',
    targetName: 'v1.2.0-产品FAQ模型',
    targetType: 'model',
    operator: { id: 'user-001', name: '张管理员', role: '管理员' },
    timestamp: '2026-05-12 16:45:30',
    ip: '192.168.1.100',
    status: 'success',
    details: '版本: v1.2.0, 部署环境: 生产环境',
  },
  {
    id: 'audit-005',
    operation: '版本回滚',
    operationType: 'rollback',
    targetName: 'v1.1.8-产品FAQ模型',
    targetType: 'model',
    operator: { id: 'user-001', name: '张管理员', role: '管理员' },
    timestamp: '2026-05-12 10:15:12',
    ip: '192.168.1.100',
    status: 'warning',
    details: '回滚原因: v1.2.0输出格式异常，回滚至v1.1.8',
  },
  {
    id: 'audit-006',
    operation: '删除样本',
    operationType: 'delete',
    targetName: '无效问答对-测试数据',
    targetType: 'dataset',
    operator: { id: 'user-002', name: '李运维', role: '运维' },
    timestamp: '2026-05-11 09:30:00',
    ip: '192.168.1.101',
    status: 'success',
    details: '删除样本: 12条, 原因: 数据重复',
  },
  {
    id: 'audit-007',
    operation: '更新训练配置',
    operationType: 'update',
    targetName: '销售话术微调任务',
    targetType: 'task',
    operator: { id: 'user-003', name: '王工程师', role: '算法工程师' },
    timestamp: '2026-05-10 15:22:18',
    ip: '192.168.1.102',
    status: 'success',
    details: '修改学习率: 5e-4 → 2e-4, 增加早停机制',
  },
  {
    id: 'audit-008',
    operation: '训练中断',
    operationType: 'train',
    targetName: '技术文档生成任务',
    targetType: 'task',
    operator: { id: 'system', name: '系统', role: '系统' },
    timestamp: '2026-05-09 22:10:05',
    ip: '127.0.0.1',
    status: 'failed',
    details: '中断原因: 服务器内存不足(16G/16G)',
  },
];

// 操作类型配置
const operationTypeConfig: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  create: { icon: <FileTextIcon className="w-4 h-4" />, color: 'bg-blue-100 text-blue-700', label: '创建' },
  update: { icon: <RotateCcwIcon className="w-4 h-4" />, color: 'bg-amber-100 text-amber-700', label: '更新' },
  delete: { icon: <Trash2Icon className="w-4 h-4" />, color: 'bg-red-100 text-red-700', label: '删除' },
  train: { icon: <PlayIcon className="w-4 h-4" />, color: 'bg-violet-100 text-violet-700', label: '训练' },
  deploy: { icon: <LayersIcon className="w-4 h-4" />, color: 'bg-green-100 text-green-700', label: '部署' },
  rollback: { icon: <RotateCcwIcon className="w-4 h-4" />, color: 'bg-orange-100 text-orange-700', label: '回滚' },
  sample: { icon: <DatabaseIcon className="w-4 h-4" />, color: 'bg-cyan-100 text-cyan-700', label: '样本' },
};

// 状态配置
const statusConfig: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  success: { icon: <CheckCircleIcon className="w-4 h-4" />, color: 'bg-success/10 text-success', label: '成功' },
  failed: { icon: <XCircleIcon className="w-4 h-4" />, color: 'bg-destructive/10 text-destructive', label: '失败' },
  warning: { icon: <AlertCircleIcon className="w-4 h-4" />, color: 'bg-warning/10 text-warning', label: '警告' },
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.03 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 5 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 24 },
  },
};

export default function TrainingAuditSection() {
  const [logs] = useState<IAuditLog[]>(mockAuditLogs);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const filteredLogs = logs.filter((log) => {
    const matchSearch =
      log.operation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.targetName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.operator.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchType = filterType === 'all' || log.operationType === filterType;
    const matchStatus = filterStatus === 'all' || log.status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  // 统计
  const stats = {
    total: logs.length,
    today: logs.filter((l) => l.timestamp.startsWith('2026-05-13')).length,
    admin: logs.filter((l) => l.operator.role === '管理员').length,
    system: logs.filter((l) => l.operator.name === '系统').length,
  };

  return (
    <div className="w-full space-y-6">
      {/* 统计卡片 */}
      <section className="w-full grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">总操作数</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <HistoryIcon className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">今日操作</p>
                <p className="text-2xl font-bold">{stats.today}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center">
                <CalendarIcon className="w-5 h-5 text-success" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">管理员操作</p>
                <p className="text-2xl font-bold">{stats.admin}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-violet-100 flex items-center justify-center">
                <ShieldIcon className="w-5 h-5 text-violet-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">系统事件</p>
                <p className="text-2xl font-bold">{stats.system}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                <DatabaseIcon className="w-5 h-5 text-muted-foreground" />
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 审计日志列表 */}
      <Card className="w-full">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <HistoryIcon className="w-5 h-5 text-primary" />
                操作审计日志
              </CardTitle>
              <CardDescription>
                记录样本管理、训练任务、模型版本的全部操作，支持合规溯源
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="gap-2">
                <DownloadIcon className="w-4 h-4" />
                导出日志
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {/* 筛选栏 */}
          <div className="w-full flex flex-col sm:flex-row gap-3 px-4 pt-4 pb-3 bg-muted/20 border-b border-border">
            <div className="relative flex-1">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="搜索操作、目标或操作人..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            <div className="flex gap-2">
              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="w-[140px] h-9">
                  <FilterIcon className="w-4 h-4 mr-2" />
                  <SelectValue placeholder="操作类型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部类型</SelectItem>
                  <SelectItem value="create">创建</SelectItem>
                  <SelectItem value="update">更新</SelectItem>
                  <SelectItem value="delete">删除</SelectItem>
                  <SelectItem value="train">训练</SelectItem>
                  <SelectItem value="deploy">部署</SelectItem>
                  <SelectItem value="rollback">回滚</SelectItem>
                  <SelectItem value="sample">样本</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[120px] h-9">
                  <SelectValue placeholder="状态" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  <SelectItem value="success">成功</SelectItem>
                  <SelectItem value="failed">失败</SelectItem>
                  <SelectItem value="warning">警告</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 日志表格 */}
          {filteredLogs.length === 0 ? (
            <div className="w-full flex flex-col items-center justify-center py-12 text-muted-foreground">
              <HistoryIcon className="w-12 h-12 mb-3 text-muted" />
              <p className="text-sm">暂无匹配的审计日志</p>
            </div>
          ) : (
            <Table className="divide-y divide-border/50">
              <TableHeader className="bg-muted/50/80 sticky top-0">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[100px] font-semibold text-muted-foreground">操作类型</TableHead>
                  <TableHead className="font-semibold text-muted-foreground">操作内容</TableHead>
                  <TableHead className="font-semibold text-muted-foreground">目标对象</TableHead>
                  <TableHead className="font-semibold text-muted-foreground">操作人</TableHead>
                  <TableHead className="font-semibold text-muted-foreground">操作时间</TableHead>
                  <TableHead className="font-semibold text-muted-foreground">IP地址</TableHead>
                  <TableHead className="w-[80px] font-semibold text-muted-foreground">状态</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((log) => {
                  const opConfig = operationTypeConfig[log.operationType];
                  const statusCfg = statusConfig[log.status];
                  return (
                    <motion.tr
                      key={log.id}
                      variants={itemVariants}
                      className="group border-b border-border/50 transition-all duration-200 hover:bg-muted hover:shadow-sm"
                    >
                      <TableCell className="py-3">
                        <Badge
                          variant="secondary"
                          className={`${opConfig.color} gap-1 px-2.5`}
                        >
                          {opConfig.icon}
                          {opConfig.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3">
                        <div className="font-medium text-foreground">{log.operation}</div>
                        {log.details && (
                          <div className="text-xs text-muted-foreground mt-1 max-w-[250px] line-clamp-2">
                            {log.details}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-3">
                        <div className="flex items-center gap-2">
                          {log.targetType === 'dataset' && (
                            <DatabaseIcon className="w-4 h-4 text-muted-foreground" />
                          )}
                          {log.targetType === 'task' && (
                            <PlayIcon className="w-4 h-4 text-muted-foreground" />
                          )}
                          {log.targetType === 'model' && (
                            <LayersIcon className="w-4 h-4 text-muted-foreground" />
                          )}
                          {log.targetType === 'version' && (
                            <HistoryIcon className="w-4 h-4 text-muted-foreground" />
                          )}
                          <span className="text-sm text-foreground">{log.targetName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center">
                            <UserIcon className="w-3.5 h-3.5 text-primary" />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-foreground">{log.operator.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {log.operator.role}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-3 text-sm text-muted-foreground font-medium">
                        {log.timestamp}
                      </TableCell>
                      <TableCell className="py-3 text-sm font-mono text-muted-foreground">
                        {log.ip}
                      </TableCell>
                      <TableCell className="py-3">
                        <Badge
                          variant="secondary"
                          className={`${statusCfg.color} gap-1 px-2.5`}
                        >
                          {statusCfg.icon}
                          {statusCfg.label}
                        </Badge>
                      </TableCell>
                    </motion.tr>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {/* 分页 */}
          <div className="w-full flex items-center justify-between px-4 py-4 border-t border-border bg-muted/30">
            <p className="text-sm text-muted-foreground">
              共 {filteredLogs.length} 条记录
            </p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" disabled className="h-8 w-8">
                <ChevronLeftIcon className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="icon" disabled className="h-8 w-8">
                <ChevronRightIcon className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 安全说明 */}
      <Card className="w-full border-l-4 border-l-success">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <ShieldIcon className="w-5 h-5 text-success mt-0.5" />
            <div>
              <p className="font-medium">全私有化审计</p>
              <p className="text-sm text-muted-foreground">
                所有操作日志存储于内网服务器，数据零外泄，满足涉密企业合规要求。
                日志保留期限：默认 365 天，支持配置自动归档策略。
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
