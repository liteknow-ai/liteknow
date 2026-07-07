import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  PlusIcon,
  DatabaseIcon,
  FileSpreadsheetIcon,
  GlobeIcon,
  CodeIcon,
  MonitorIcon,
  SearchIcon,
  MoreVerticalIcon,
  Edit3Icon,
  Trash2Icon,
  PlayIcon,
  PauseIcon,
  RefreshCwIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  LinkIcon,
  SettingsIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

// 联接器类型
interface IConnector {
  id: string;
  name: string;
  type: 'api' | 'database' | 'file' | 'webhook' | 'script';
  status: 'active' | 'inactive' | 'error';
  sourceSystem: string;
  targetModule: string;
  lastSyncAt: string;
  syncMode: 'realtime' | 'scheduled' | 'manual';
  syncCount: number;
  errorCount: number;
  createdAt: string;
}

// 联接器类型配置
const CONNECTOR_TYPES: Record<string, { label: string; icon: React.ReactNode; color: string; bgColor: string }> = {
  api: {
    label: 'API对接',
    icon: <GlobeIcon className="w-4 h-4" />,
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
  },
  database: {
    label: '数据库直连',
    icon: <DatabaseIcon className="w-4 h-4" />,
    color: 'text-emerald-600',
    bgColor: 'bg-emerald-50',
  },
  file: {
    label: '文件监听',
    icon: <FileSpreadsheetIcon className="w-4 h-4" />,
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
  },
  webhook: {
    label: '页面抓取',
    icon: <MonitorIcon className="w-4 h-4" />,
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
  },
  script: {
    label: '自定义脚本',
    icon: <CodeIcon className="w-4 h-4" />,
    color: 'text-muted-foreground',
    bgColor: 'bg-muted/50',
  },
};

// 状态配置
const STATUS_CONFIG: Record<string, { label: string; icon: React.ReactNode; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  active: { label: '运行中', icon: <CheckCircleIcon className="w-3 h-3" />, variant: 'default' },
  inactive: { label: '已停用', icon: <PauseIcon className="w-3 h-3" />, variant: 'secondary' },
  error: { label: '异常', icon: <AlertCircleIcon className="w-3 h-3" />, variant: 'destructive' },
};

// 同步模式配置
const SYNC_MODE_LABELS: Record<string, string> = {
  realtime: '实时同步',
  scheduled: '定时同步',
  manual: '手动同步',
};

// 模拟联接器数据
const mockConnectors: IConnector[] = [
  {
    id: 'conn-001',
    name: '金蝶K3财务系统对接',
    type: 'database',
    status: 'active',
    sourceSystem: '金蝶K3 ERP',
    targetModule: '知识库 / 财务数据',
    lastSyncAt: '2026-05-13 14:30:00',
    syncMode: 'scheduled',
    syncCount: 1256,
    errorCount: 2,
    createdAt: '2026-04-01',
  },
  {
    id: 'conn-002',
    name: '用友U8库存同步',
    type: 'api',
    status: 'active',
    sourceSystem: '用友U8',
    targetModule: 'MCP工具 / 库存查询',
    lastSyncAt: '2026-05-13 15:00:00',
    syncMode: 'realtime',
    syncCount: 3421,
    errorCount: 0,
    createdAt: '2026-04-05',
  },
  {
    id: 'conn-003',
    name: '销售台账Excel导入',
    type: 'file',
    status: 'active',
    sourceSystem: '本地文件夹 / 销售部',
    targetModule: '知识库 / 销售数据',
    lastSyncAt: '2026-05-13 09:15:00',
    syncMode: 'scheduled',
    syncCount: 89,
    errorCount: 5,
    createdAt: '2026-04-10',
  },
  {
    id: 'conn-004',
    name: '旧版OA数据抓取',
    type: 'webhook',
    status: 'error',
    sourceSystem: '旧版OA系统',
    targetModule: '工作流 / 审批数据',
    lastSyncAt: '2026-05-12 18:00:00',
    syncMode: 'scheduled',
    syncCount: 567,
    errorCount: 23,
    createdAt: '2026-04-15',
  },
  {
    id: 'conn-005',
    name: '设备日志解析',
    type: 'script',
    status: 'inactive',
    sourceSystem: '工控设备 / 车间A',
    targetModule: '智能体 / 设备监控',
    lastSyncAt: '2026-05-10 08:00:00',
    syncMode: 'manual',
    syncCount: 45,
    errorCount: 0,
    createdAt: '2026-04-20',
  },
  {
    id: 'conn-006',
    name: 'CRM客户数据同步',
    type: 'api',
    status: 'active',
    sourceSystem: 'Salesforce CRM',
    targetModule: '知识库 / 客户资料',
    lastSyncAt: '2026-05-13 16:45:00',
    syncMode: 'realtime',
    syncCount: 2103,
    errorCount: 1,
    createdAt: '2026-04-25',
  },
];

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

export default function ConnectorListSection() {
  const [connectors, setConnectors] = useState<IConnector[]>(mockConnectors);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [selectedConnector, setSelectedConnector] = useState<IConnector | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // 创建新联接器表单状态
  const [newConnector, setNewConnector] = useState({
    name: '',
    type: 'api' as IConnector['type'],
    sourceSystem: '',
    targetModule: '',
    syncMode: 'scheduled' as IConnector['syncMode'],
  });

  // 过滤联接器
  const filteredConnectors = connectors.filter((conn) => {
    const matchesSearch = conn.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      conn.sourceSystem.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = typeFilter === 'all' || conn.type === typeFilter;
    const matchesStatus = statusFilter === 'all' || conn.status === statusFilter;
    return matchesSearch && matchesType && matchesStatus;
  });

  // 统计
  const stats = {
    total: connectors.length,
    active: connectors.filter((c) => c.status === 'active').length,
    error: connectors.filter((c) => c.status === 'error').length,
    totalSync: connectors.reduce((sum, c) => sum + c.syncCount, 0),
  };

  // 切换状态
  const toggleStatus = (id: string) => {
    setConnectors((prev) =>
      prev.map((conn) =>
        conn.id === id
          ? { ...conn, status: conn.status === 'active' ? 'inactive' : 'active' as IConnector['status'] }
          : conn
      )
    );
    toast.success('状态已更新');
  };

  // 手动同步
  const manualSync = (id: string) => {
    toast.info('开始手动同步...');
    setTimeout(() => {
      setConnectors((prev) =>
        prev.map((conn) =>
          conn.id === id
            ? { ...conn, lastSyncAt: new Date().toISOString().slice(0, 19).replace('T', ' '), syncCount: conn.syncCount + 1 }
            : conn
        )
      );
      toast.success('同步完成');
    }, 2000);
  };

  // 删除联接器
  const handleDelete = () => {
    if (!selectedConnector) return;
    setConnectors((prev) => prev.filter((conn) => conn.id !== selectedConnector.id));
    setIsDeleteDialogOpen(false);
    setSelectedConnector(null);
    toast.success('联接器已删除');
  };

  // 创建联接器
  const handleCreate = () => {
    if (!newConnector.name || !newConnector.sourceSystem) {
      toast.error('请填写完整信息');
      return;
    }
    const connector: IConnector = {
      id: `conn-${Date.now()}`,
      ...newConnector,
      status: 'active',
      lastSyncAt: '-',
      syncCount: 0,
      errorCount: 0,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setConnectors((prev) => [connector, ...prev]);
    setIsCreateDialogOpen(false);
    setNewConnector({
      name: '',
      type: 'api',
      sourceSystem: '',
      targetModule: '',
      syncMode: 'scheduled',
    });
    toast.success('联接器创建成功');
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      {/* 统计卡片 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">联接器总数</p>
                  <p className="text-2xl font-bold mt-1">{stats.total}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <LinkIcon className="w-5 h-5 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">运行中</p>
                  <p className="text-2xl font-bold mt-1 text-emerald-600">{stats.active}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
                  <CheckCircleIcon className="w-5 h-5 text-emerald-600" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">异常</p>
                  <p className="text-2xl font-bold mt-1 text-destructive">{stats.error}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                  <AlertCircleIcon className="w-5 h-5 text-destructive" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">累计同步</p>
                  <p className="text-2xl font-bold mt-1">{stats.totalSync.toLocaleString()}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
                  <RefreshCwIcon className="w-5 h-5 text-amber-600" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </motion.section>

      {/* 筛选和操作栏 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
          <div className="flex flex-wrap gap-3">
            <div className="relative">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="搜索联接器名称或源系统..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 w-[280px]"
              />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                <SelectItem value="api">API对接</SelectItem>
                <SelectItem value="database">数据库直连</SelectItem>
                <SelectItem value="file">文件监听</SelectItem>
                <SelectItem value="webhook">页面抓取</SelectItem>
                <SelectItem value="script">自定义脚本</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[120px] h-10">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="active">运行中</SelectItem>
                <SelectItem value="inactive">已停用</SelectItem>
                <SelectItem value="error">异常</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
            <PlusIcon className="w-4 h-4" />
            新建联接器
          </Button>
        </div>
      </motion.section>

      {/* 联接器列表 */}
      <motion.section variants={itemVariants} className="w-full">
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-medium">联接器列表</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {filteredConnectors.map((connector) => {
                const typeConfig = CONNECTOR_TYPES[connector.type];
                const statusConfig = STATUS_CONFIG[connector.status];
                return (
                  <motion.div
                    key={connector.id}
                    variants={itemVariants}
                    className="group flex items-center gap-4 p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                  >
                    {/* 类型图标 */}
                    <div className={`w-10 h-10 rounded-lg ${typeConfig.bgColor} flex items-center justify-center shrink-0`}>
                      <div className={typeConfig.color}>{typeConfig.icon}</div>
                    </div>

                    {/* 联接器信息 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium truncate">{connector.name}</h4>
                        <Badge variant={statusConfig.variant} className="gap-1 text-xs">
                          {statusConfig.icon}
                          {statusConfig.label}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                        <span className="flex items-center gap-1">
                          <DatabaseIcon className="w-3.5 h-3.5" />
                          源: {connector.sourceSystem}
                        </span>
                        <span className="flex items-center gap-1">
                          <LinkIcon className="w-3.5 h-3.5" />
                          目标: {connector.targetModule}
                        </span>
                        <span className="flex items-center gap-1">
                          <ClockIcon className="w-3.5 h-3.5" />
                          {SYNC_MODE_LABELS[connector.syncMode]}
                        </span>
                      </div>
                    </div>

                    {/* 统计 */}
                    <div className="hidden md:flex items-center gap-6 text-sm">
                      <div className="text-center">
                        <p className="text-muted-foreground text-xs">同步次数</p>
                        <p className="font-medium">{connector.syncCount.toLocaleString()}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-muted-foreground text-xs">错误</p>
                        <p className={`font-medium ${connector.errorCount > 0 ? 'text-destructive' : ''}`}>
                          {connector.errorCount}
                        </p>
                      </div>
                      <div className="text-center">
                        <p className="text-muted-foreground text-xs">最后同步</p>
                        <p className="font-medium">{connector.lastSyncAt}</p>
                      </div>
                    </div>

                    {/* 操作按钮 */}
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => manualSync(connector.id)}
                        disabled={connector.status !== 'active'}
                      >
                        <RefreshCwIcon className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toggleStatus(connector.id)}
                      >
                        {connector.status === 'active' ? (
                          <PauseIcon className="w-4 h-4" />
                        ) : (
                          <PlayIcon className="w-4 h-4" />
                        )}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVerticalIcon className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem>
                            <SettingsIcon className="w-4 h-4 mr-2" />
                            配置
                          </DropdownMenuItem>
                          <DropdownMenuItem>
                            <Edit3Icon className="w-4 h-4 mr-2" />
                            编辑
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => {
                              setSelectedConnector(connector);
                              setIsDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2Icon className="w-4 h-4 mr-2" />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </motion.div>
                );
              })}
              {filteredConnectors.length === 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  <LinkIcon className="w-12 h-12 mx-auto mb-3 text-muted" />
                  <p>暂无联接器</p>
                  <p className="text-sm">点击"新建联接器"开始集成您的业务系统</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.section>

      {/* 创建联接器对话框 */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>新建联接器</DialogTitle>
            <DialogDescription>配置与企业系统的对接方式</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>联接器名称</Label>
              <Input
                placeholder="例如：金蝶ERP数据同步"
                value={newConnector.name}
                onChange={(e) => setNewConnector((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>对接类型</Label>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(CONNECTOR_TYPES).map(([key, config]) => (
                  <button
                    key={key}
                    onClick={() => setNewConnector((prev) => ({ ...prev, type: key as IConnector['type'] }))}
                    className={`flex flex-col items-center gap-2 p-3 rounded-lg border transition-colors ${
                      newConnector.type === key
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:bg-muted/50'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg ${config.bgColor} flex items-center justify-center`}>
                      <div className={config.color}>{config.icon}</div>
                    </div>
                    <span className="text-xs">{config.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>源系统</Label>
              <Input
                placeholder="例如：金蝶K3 ERP、用友U8、本地数据库等"
                value={newConnector.sourceSystem}
                onChange={(e) => setNewConnector((prev) => ({ ...prev, sourceSystem: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>目标模块</Label>
              <Input
                placeholder="例如：知识库 / 财务数据"
                value={newConnector.targetModule}
                onChange={(e) => setNewConnector((prev) => ({ ...prev, targetModule: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>同步模式</Label>
              <div className="flex gap-2">
                {Object.entries(SYNC_MODE_LABELS).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setNewConnector((prev) => ({ ...prev, syncMode: key as IConnector['syncMode'] }))}
                    className={`flex-1 py-2 px-3 rounded-lg border text-sm transition-colors ${
                      newConnector.syncMode === key
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-border hover:bg-muted/50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleCreate}>创建联接器</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认对话框 */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>
              确定要删除联接器 "{selectedConnector?.name}" 吗？此操作不可恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
