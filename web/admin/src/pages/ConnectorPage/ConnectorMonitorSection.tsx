import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ActivityIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertTriangleIcon,
  ClockIcon,
  RefreshCwIcon,
  DatabaseIcon,
  FileTextIcon,
  GlobeIcon,
  ServerIcon,
  BarChart3Icon,
  DownloadIcon,
  FilterIcon,
  SearchIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  RotateCwIcon,
  ZapIcon,
  AlertOctagonIcon,
  BellIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';

// 联接器连接状态类型
interface IConnectorStatus {
  id: string;
  name: string;
  type: 'api' | 'database' | 'file' | 'webpage';
  status: 'connected' | 'disconnected' | 'error' | 'warning';
  lastSyncAt: string;
  nextSyncAt: string;
  syncCount: number;
  errorCount: number;
  latency: number;
}

// 同步日志类型
interface ISyncLog {
  id: string;
  connectorId: string;
  connectorName: string;
  type: 'full' | 'incremental' | 'manual';
  status: 'success' | 'failed' | 'running';
  startAt: string;
  endAt?: string;
  duration?: number;
  recordsTotal: number;
  recordsSuccess: number;
  recordsFailed: number;
  errorMessage?: string;
}

// 告警记录类型
interface IAlert {
  id: string;
  level: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  connectorId?: string;
  connectorName?: string;
  createdAt: string;
  resolvedAt?: string;
  resolved: boolean;
}

// 模拟联接器状态数据
const mockConnectorStatuses: IConnectorStatus[] = [
  {
    id: 'conn-001',
    name: 'ERP系统API',
    type: 'api',
    status: 'connected',
    lastSyncAt: '2026-05-13 14:30:00',
    nextSyncAt: '2026-05-13 15:00:00',
    syncCount: 1523,
    errorCount: 2,
    latency: 45,
  },
  {
    id: 'conn-002',
    name: '财务数据库',
    type: 'database',
    status: 'connected',
    lastSyncAt: '2026-05-13 14:25:00',
    nextSyncAt: '2026-05-13 15:00:00',
    syncCount: 892,
    errorCount: 0,
    latency: 23,
  },
  {
    id: 'conn-003',
    name: '订单台账文件夹',
    type: 'file',
    status: 'warning',
    lastSyncAt: '2026-05-13 13:00:00',
    nextSyncAt: '2026-05-13 15:00:00',
    syncCount: 456,
    errorCount: 5,
    latency: 120,
  },
  {
    id: 'conn-004',
    name: '老旧OA系统',
    type: 'webpage',
    status: 'error',
    lastSyncAt: '2026-05-13 12:00:00',
    nextSyncAt: '2026-05-13 15:00:00',
    syncCount: 234,
    errorCount: 12,
    latency: 0,
  },
  {
    id: 'conn-005',
    name: 'CRM系统API',
    type: 'api',
    status: 'connected',
    lastSyncAt: '2026-05-13 14:35:00',
    nextSyncAt: '2026-05-13 15:00:00',
    syncCount: 678,
    errorCount: 1,
    latency: 67,
  },
];

// 模拟同步日志数据
const mockSyncLogs: ISyncLog[] = [
  {
    id: 'log-001',
    connectorId: 'conn-001',
    connectorName: 'ERP系统API',
    type: 'incremental',
    status: 'success',
    startAt: '2026-05-13 14:30:00',
    endAt: '2026-05-13 14:30:15',
    duration: 15,
    recordsTotal: 256,
    recordsSuccess: 256,
    recordsFailed: 0,
  },
  {
    id: 'log-002',
    connectorId: 'conn-002',
    connectorName: '财务数据库',
    type: 'full',
    status: 'success',
    startAt: '2026-05-13 14:25:00',
    endAt: '2026-05-13 14:26:30',
    duration: 90,
    recordsTotal: 1024,
    recordsSuccess: 1024,
    recordsFailed: 0,
  },
  {
    id: 'log-003',
    connectorId: 'conn-004',
    connectorName: '老旧OA系统',
    type: 'incremental',
    status: 'failed',
    startAt: '2026-05-13 12:00:00',
    endAt: '2026-05-13 12:00:05',
    duration: 5,
    recordsTotal: 100,
    recordsSuccess: 0,
    recordsFailed: 100,
    errorMessage: '连接超时，无法访问目标系统',
  },
  {
    id: 'log-004',
    connectorId: 'conn-003',
    connectorName: '订单台账文件夹',
    type: 'incremental',
    status: 'success',
    startAt: '2026-05-13 13:00:00',
    endAt: '2026-05-13 13:01:20',
    duration: 80,
    recordsTotal: 50,
    recordsSuccess: 48,
    recordsFailed: 2,
    errorMessage: '部分文件格式解析失败',
  },
  {
    id: 'log-005',
    connectorId: 'conn-005',
    connectorName: 'CRM系统API',
    type: 'manual',
    status: 'running',
    startAt: '2026-05-13 14:35:00',
    recordsTotal: 500,
    recordsSuccess: 320,
    recordsFailed: 0,
  },
];

// 模拟告警数据
const mockAlerts: IAlert[] = [
  {
    id: 'alert-001',
    level: 'error',
    title: '联接器连接失败',
    message: '老旧OA系统已连续3次同步失败，请检查系统状态',
    connectorId: 'conn-004',
    connectorName: '老旧OA系统',
    createdAt: '2026-05-13 12:00:05',
    resolved: false,
  },
  {
    id: 'alert-002',
    level: 'warning',
    title: '同步延迟过高',
    message: '订单台账文件夹同步延迟超过120秒，可能影响数据实时性',
    connectorId: 'conn-003',
    connectorName: '订单台账文件夹',
    createdAt: '2026-05-13 13:30:00',
    resolved: false,
  },
  {
    id: 'alert-003',
    level: 'info',
    title: '全量同步完成',
    message: '财务数据库全量同步已完成，共同步1024条记录',
    connectorId: 'conn-002',
    connectorName: '财务数据库',
    createdAt: '2026-05-13 14:26:30',
    resolved: true,
    resolvedAt: '2026-05-13 14:26:30',
  },
  {
    id: 'alert-004',
    level: 'warning',
    title: '部分数据解析失败',
    message: '订单台账文件夹中有2个文件格式解析失败，请检查文件格式',
    connectorId: 'conn-003',
    connectorName: '订单台账文件夹',
    createdAt: '2026-05-13 13:01:20',
    resolved: true,
    resolvedAt: '2026-05-13 13:15:00',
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

// 获取联接器类型图标
const getConnectorTypeIcon = (type: string) => {
  switch (type) {
    case 'api':
      return <GlobeIcon className="w-4 h-4" />;
    case 'database':
      return <DatabaseIcon className="w-4 h-4" />;
    case 'file':
      return <FileTextIcon className="w-4 h-4" />;
    case 'webpage':
      return <ServerIcon className="w-4 h-4" />;
    default:
      return <ServerIcon className="w-4 h-4" />;
  }
};

// 获取状态图标和颜色
const getStatusConfig = (status: string) => {
  switch (status) {
    case 'connected':
      return { icon: <CheckCircleIcon className="w-4 h-4" />, color: 'bg-emerald-500', label: '已连接' };
    case 'disconnected':
      return { icon: <XCircleIcon className="w-4 h-4" />, color: 'bg-muted', label: '未连接' };
    case 'error':
      return { icon: <XCircleIcon className="w-4 h-4" />, color: 'bg-red-500', label: '错误' };
    case 'warning':
      return { icon: <AlertTriangleIcon className="w-4 h-4" />, color: 'bg-amber-500', label: '警告' };
    default:
      return { icon: <ServerIcon className="w-4 h-4" />, color: 'bg-muted', label: '未知' };
  }
};

// 获取告警级别配置
const getAlertLevelConfig = (level: string) => {
  switch (level) {
    case 'error':
      return { color: 'bg-red-500', label: '错误', icon: <AlertOctagonIcon className="w-4 h-4" /> };
    case 'warning':
      return { color: 'bg-amber-500', label: '警告', icon: <AlertTriangleIcon className="w-4 h-4" /> };
    case 'info':
      return { color: 'bg-blue-500', label: '信息', icon: <BellIcon className="w-4 h-4" /> };
    default:
      return { color: 'bg-muted', label: '未知', icon: <BellIcon className="w-4 h-4" /> };
  }
};

export default function ConnectorMonitorSection() {
  const [connectorStatuses, setConnectorStatuses] = useState<IConnectorStatus[]>(mockConnectorStatuses);
  const [syncLogs, setSyncLogs] = useState<ISyncLog[]>(mockSyncLogs);
  const [alerts, setAlerts] = useState<IAlert[]>(mockAlerts);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [selectedLog, setSelectedLog] = useState<ISyncLog | null>(null);
  const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'logs' | 'alerts'>('overview');

  // 过滤联接器状态
  const filteredStatuses = connectorStatuses.filter((conn) => {
    const matchesSearch = conn.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || conn.status === statusFilter;
    const matchesType = typeFilter === 'all' || conn.type === typeFilter;
    return matchesSearch && matchesStatus && matchesType;
  });

  // 过滤同步日志
  const filteredLogs = syncLogs.filter((log) => {
    const matchesSearch = log.connectorName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || log.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // 过滤告警
  const filteredAlerts = alerts.filter((alert) => {
    const matchesSearch = alert.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      alert.message.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesLevel = statusFilter === 'all' || alert.level === statusFilter;
    return matchesSearch && matchesLevel;
  });

  // 统计信息
  const stats = {
    total: connectorStatuses.length,
    connected: connectorStatuses.filter(c => c.status === 'connected').length,
    warning: connectorStatuses.filter(c => c.status === 'warning').length,
    error: connectorStatuses.filter(c => c.status === 'error').length,
    running: syncLogs.filter(l => l.status === 'running').length,
    todaySyncs: syncLogs.filter(l => l.startAt.startsWith('2026-05-13')).length,
    unresolvedAlerts: alerts.filter(a => !a.resolved).length,
  };

  // 刷新状态
  const handleRefresh = () => {
    toast.success('状态已刷新');
  };

  // 切换行展开状态
  const toggleRowExpand = (logId: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(logId)) {
      newExpanded.delete(logId);
    } else {
      newExpanded.add(logId);
    }
    setExpandedRows(newExpanded);
  };

  // 查看日志详情
  const viewLogDetail = (log: ISyncLog) => {
    setSelectedLog(log);
    setIsLogDialogOpen(true);
  };

  // 解决告警
  const resolveAlert = (alertId: string) => {
    setAlerts(prev => prev.map(a => 
      a.id === alertId ? { ...a, resolved: true, resolvedAt: new Date().toISOString() } : a
    ));
    toast.success('告警已标记为已解决');
  };

  // 导出日志
  const handleExportLogs = () => {
    toast.success('日志导出成功');
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计概览卡片 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                  <CheckCircleIcon className="w-5 h-5 text-emerald-500" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">正常连接</p>
                  <p className="text-2xl font-bold">{stats.connected}/{stats.total}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  <ActivityIcon className="w-5 h-5 text-blue-500" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">同步进行中</p>
                  <p className="text-2xl font-bold">{stats.running}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                  <BarChart3Icon className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">今日同步</p>
                  <p className="text-2xl font-bold">{stats.todaySyncs}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-red-500/10 flex items-center justify-center">
                  <AlertOctagonIcon className="w-5 h-5 text-red-500" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">未处理告警</p>
                  <p className="text-2xl font-bold">{stats.unresolvedAlerts}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </motion.section>

      {/* Tab切换 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="flex items-center gap-2 border-b border-border">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'overview' 
                ? 'border-primary text-primary' 
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            连接状态
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'logs' 
                ? 'border-primary text-primary' 
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            同步日志
          </button>
          <button
            onClick={() => setActiveTab('alerts')}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'alerts' 
                ? 'border-primary text-primary' 
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            异常告警
            {stats.unresolvedAlerts > 0 && (
              <Badge variant="destructive" className="ml-2 text-xs">
                {stats.unresolvedAlerts}
              </Badge>
            )}
          </button>
        </div>
      </motion.section>

      {/* 搜索和过滤 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder={activeTab === 'alerts' ? '搜索告警标题或内容...' : '搜索联接器名称...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px] h-10">
                <FilterIcon className="w-4 h-4 mr-2" />
                <SelectValue placeholder="状态筛选" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {activeTab === 'alerts' ? (
                  <>
                    <SelectItem value="error">错误</SelectItem>
                    <SelectItem value="warning">警告</SelectItem>
                    <SelectItem value="info">信息</SelectItem>
                  </>
                ) : (
                  <>
                    <SelectItem value="connected">已连接</SelectItem>
                    <SelectItem value="disconnected">未连接</SelectItem>
                    <SelectItem value="warning">警告</SelectItem>
                    <SelectItem value="error">错误</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
            {activeTab === 'overview' && (
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[140px] h-10">
                  <SelectValue placeholder="类型筛选" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部类型</SelectItem>
                  <SelectItem value="api">API接口</SelectItem>
                  <SelectItem value="database">数据库</SelectItem>
                  <SelectItem value="file">文件监听</SelectItem>
                  <SelectItem value="webpage">页面抓取</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" size="icon" onClick={handleRefresh}>
              <RotateCwIcon className="w-4 h-4" />
            </Button>
            {activeTab === 'logs' && (
              <Button variant="outline" onClick={handleExportLogs}>
                <DownloadIcon className="w-4 h-4 mr-2" />
                导出
              </Button>
            )}
          </div>
        </div>
      </motion.section>

      {/* 连接状态列表 */}
      {activeTab === 'overview' && (
        <motion.section variants={itemVariants} className="w-full">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">联接器状态监控</CardTitle>
              <CardDescription>实时监控所有联接器的连接状态和同步情况</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {filteredStatuses.map((conn) => {
                  const statusConfig = getStatusConfig(conn.status);
                  return (
                    <div
                      key={conn.id}
                      className="flex items-center justify-between p-4 rounded-lg border hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-lg ${statusConfig.color}/10 flex items-center justify-center`}>
                          {getConnectorTypeIcon(conn.type)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{conn.name}</span>
                            <Badge variant={conn.status === 'connected' ? 'default' : conn.status === 'warning' ? 'secondary' : 'destructive'}>
                              {statusConfig.icon}
                              <span className="ml-1">{statusConfig.label}</span>
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                            <span className="flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              上次同步: {conn.lastSyncAt}
                            </span>
                            <span>下次同步: {conn.nextSyncAt}</span>
                            {conn.latency > 0 && (
                              <span className="flex items-center gap-1">
                                <ZapIcon className="w-3 h-3" />
                                延迟: {conn.latency}ms
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-6 text-sm">
                        <div className="text-right">
                          <p className="text-muted-foreground">总同步次数</p>
                          <p className="font-medium">{conn.syncCount}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-muted-foreground">错误次数</p>
                          <p className={`font-medium ${conn.errorCount > 0 ? 'text-red-500' : ''}`}>
                            {conn.errorCount}
                          </p>
                        </div>
                        <Button variant="ghost" size="sm" onClick={handleRefresh}>
                          <RefreshCwIcon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </motion.section>
      )}

      {/* 同步日志列表 */}
      {activeTab === 'logs' && (
        <motion.section variants={itemVariants} className="w-full">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">同步日志</CardTitle>
              <CardDescription>查看所有联接器的数据同步记录</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="border border-border rounded-lg overflow-hidden"
                  >
                    <div
                      className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/30 transition-colors"
                      onClick={() => toggleRowExpand(log.id)}
                    >
                      <div className="flex items-center gap-4">
                        {expandedRows.has(log.id) ? (
                          <ChevronDownIcon className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <ChevronRightIcon className="w-4 h-4 text-muted-foreground" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{log.connectorName}</span>
                            <Badge variant={log.status === 'success' ? 'default' : log.status === 'running' ? 'secondary' : 'destructive'}>
                              {log.status === 'success' ? '成功' : log.status === 'running' ? '进行中' : '失败'}
                            </Badge>
                            <Badge variant="outline">
                              {log.type === 'full' ? '全量' : log.type === 'incremental' ? '增量' : '手动'}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {log.startAt} {log.duration && `· 耗时 ${log.duration}秒`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right text-sm">
                          <p className="text-muted-foreground">数据记录</p>
                          <p className="font-medium">
                            <span className="text-emerald-500">{log.recordsSuccess}</span>
                            {log.recordsFailed > 0 && (
                              <span className="text-red-500"> / {log.recordsFailed}失败</span>
                            )}
                            <span className="text-muted-foreground"> / {log.recordsTotal}总计</span>
                          </p>
                        </div>
                        {log.status === 'running' && (
                          <div className="w-24">
                            <Progress value={(log.recordsSuccess / log.recordsTotal) * 100} className="h-2" />
                          </div>
                        )}
                        <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); viewLogDetail(log); }}>
                          详情
                        </Button>
                      </div>
                    </div>
                    <AnimatePresence>
                      {expandedRows.has(log.id) && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="border-t border-border bg-muted/30"
                        >
                          <div className="p-4 space-y-3">
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                              <div>
                                <p className="text-muted-foreground">开始时间</p>
                                <p className="font-medium">{log.startAt}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">结束时间</p>
                                <p className="font-medium">{log.endAt || '进行中'}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">同步类型</p>
                                <p className="font-medium">
                                  {log.type === 'full' ? '全量同步' : log.type === 'incremental' ? '增量同步' : '手动触发'}
                                </p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">耗时</p>
                                <p className="font-medium">{log.duration ? `${log.duration}秒` : '进行中'}</p>
                              </div>
                            </div>
                            {log.errorMessage && (
                              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                                <p className="text-sm text-red-600">
                                  <AlertOctagonIcon className="w-4 h-4 inline mr-1" />
                                  {log.errorMessage}
                                </p>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.section>
      )}

      {/* 告警列表 */}
      {activeTab === 'alerts' && (
        <motion.section variants={itemVariants} className="w-full">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">异常告警</CardTitle>
              <CardDescription>系统异常和告警信息汇总</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {filteredAlerts.map((alert) => {
                  const levelConfig = getAlertLevelConfig(alert.level);
                  return (
                    <div
                      key={alert.id}
                      className={`flex items-start gap-4 p-4 rounded-lg border ${
                        alert.resolved ? 'bg-muted/30 opacity-70' : 'bg-background'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-lg ${levelConfig.color}/10 flex items-center justify-center shrink-0`}>
                        <div className={levelConfig.color.replace('bg-', 'text-')}>
                          {levelConfig.icon}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{alert.title}</span>
                              <Badge variant={alert.level === 'error' ? 'destructive' : alert.level === 'warning' ? 'secondary' : 'default'}>
                                {levelConfig.label}
                              </Badge>
                              {alert.resolved && (
                                <Badge variant="outline">已解决</Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">{alert.message}</p>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2">
                              {alert.connectorName && (
                                <span>联接器: {alert.connectorName}</span>
                              )}
                              <span>时间: {alert.createdAt}</span>
                              {alert.resolvedAt && (
                                <span>解决时间: {alert.resolvedAt}</span>
                              )}
                            </div>
                          </div>
                          {!alert.resolved && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => resolveAlert(alert.id)}
                            >
                              标记已解决
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </motion.section>
      )}

      {/* 日志详情对话框 */}
      <Dialog open={isLogDialogOpen} onOpenChange={setIsLogDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>同步日志详情</DialogTitle>
            <DialogDescription>
              {selectedLog?.connectorName} - {selectedLog?.startAt}
            </DialogDescription>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">联接器</p>
                  <p className="font-medium">{selectedLog.connectorName}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">同步类型</p>
                  <p className="font-medium">
                    {selectedLog.type === 'full' ? '全量同步' : selectedLog.type === 'incremental' ? '增量同步' : '手动触发'}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">执行状态</p>
                  <Badge variant={selectedLog.status === 'success' ? 'default' : selectedLog.status === 'running' ? 'secondary' : 'destructive'}>
                    {selectedLog.status === 'success' ? '成功' : selectedLog.status === 'running' ? '进行中' : '失败'}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">执行耗时</p>
                  <p className="font-medium">{selectedLog.duration ? `${selectedLog.duration}秒` : '进行中'}</p>
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">数据同步统计</p>
                <div className="flex items-center gap-4 p-3 bg-muted rounded-lg">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-emerald-500">{selectedLog.recordsSuccess}</p>
                    <p className="text-xs text-muted-foreground">成功</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-red-500">{selectedLog.recordsFailed}</p>
                    <p className="text-xs text-muted-foreground">失败</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold">{selectedLog.recordsTotal}</p>
                    <p className="text-xs text-muted-foreground">总计</p>
                  </div>
                </div>
              </div>
              {selectedLog.errorMessage && (
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">错误信息</p>
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
                    {selectedLog.errorMessage}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
