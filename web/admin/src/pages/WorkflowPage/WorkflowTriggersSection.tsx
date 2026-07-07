import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ClockIcon,
  MousePointerClickIcon,
  FolderIcon,
  DatabaseIcon,
  WebhookIcon,
  BotIcon,
  PlusIcon,
  Edit3Icon,
  Trash2Icon,
  PlayIcon,
  PauseIcon,
  MoreVerticalIcon,
  CalendarIcon,
  FileUpIcon,
  ZapIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';

// 触发器类型
interface ITrigger {
  id: string;
  name: string;
  type: 'schedule' | 'manual' | 'file' | 'database' | 'webhook' | 'mcp' | 'agent';
  workflowId: string;
  workflowName: string;
  status: 'active' | 'paused' | 'error';
  config: Record<string, any>;
  lastRun?: string;
  nextRun?: string;
  runCount: number;
  createdAt: string;
}

// 触发器类型配置
const TRIGGER_TYPES = [
  {
    type: 'schedule',
    name: '定时触发',
    icon: <ClockIcon className="w-4 h-4" />,
    color: 'bg-blue-500',
    description: '按设定的时间周期自动执行',
  },
  {
    type: 'manual',
    name: '手动触发',
    icon: <MousePointerClickIcon className="w-4 h-4" />,
    color: 'bg-purple-500',
    description: '用户手动点击触发执行',
  },
  {
    type: 'file',
    name: '文件触发',
    icon: <FolderIcon className="w-4 h-4" />,
    color: 'bg-amber-500',
    description: '文件上传或文件夹变更时触发',
  },
  {
    type: 'database',
    name: '数据库触发',
    icon: <DatabaseIcon className="w-4 h-4" />,
    color: 'bg-emerald-500',
    description: '数据库数据变更时触发',
  },
  {
    type: 'webhook',
    name: 'Webhook触发',
    icon: <WebhookIcon className="w-4 h-4" />,
    color: 'bg-pink-500',
    description: '第三方系统事件回调触发',
  },
  {
    type: 'mcp',
    name: 'MCP工具触发',
    icon: <ZapIcon className="w-4 h-4" />,
    color: 'bg-cyan-500',
    description: 'MCP工具执行完成时触发',
  },
  {
    type: 'agent',
    name: '智能体触发',
    icon: <BotIcon className="w-4 h-4" />,
    color: 'bg-violet-500',
    description: '智能体任务完成时触发',
  },
];

// 模拟触发器数据
const mockTriggers: ITrigger[] = [
  {
    id: 'trg-001',
    name: '每日数据同步',
    type: 'schedule',
    workflowId: 'wf-001',
    workflowName: '销售数据自动汇总',
    status: 'active',
    config: { cron: '0 2 * * *', timezone: 'Asia/Shanghai' },
    lastRun: '2026-05-12 02:00:00',
    nextRun: '2026-05-13 02:00:00',
    runCount: 45,
    createdAt: '2026-04-01',
  },
  {
    id: 'trg-002',
    name: '文档入库触发',
    type: 'file',
    workflowId: 'wf-002',
    workflowName: '文档智能解析入库',
    status: 'active',
    config: { path: '/uploads/documents', events: ['create', 'modify'] },
    lastRun: '2026-05-13 09:30:00',
    runCount: 128,
    createdAt: '2026-04-05',
  },
  {
    id: 'trg-003',
    name: '订单状态变更',
    type: 'database',
    workflowId: 'wf-003',
    workflowName: '订单状态自动通知',
    status: 'paused',
    config: { table: 'orders', field: 'status', operations: ['update'] },
    lastRun: '2026-05-10 15:20:00',
    runCount: 256,
    createdAt: '2026-04-10',
  },
  {
    id: 'trg-004',
    name: 'ERP数据推送',
    type: 'webhook',
    workflowId: 'wf-004',
    workflowName: 'ERP库存同步',
    status: 'active',
    config: { method: 'POST', secret: '***' },
    lastRun: '2026-05-13 10:15:00',
    runCount: 89,
    createdAt: '2026-04-15',
  },
  {
    id: 'trg-005',
    name: '质检结果处理',
    type: 'mcp',
    workflowId: 'wf-005',
    workflowName: '质检报告自动生成',
    status: 'error',
    config: { toolId: 'mcp-001', toolName: '质检系统查询' },
    lastRun: '2026-05-12 16:00:00',
    runCount: 34,
    createdAt: '2026-04-20',
  },
  {
    id: 'trg-006',
    name: '客服对话总结',
    type: 'agent',
    workflowId: 'wf-006',
    workflowName: '客服会话自动归档',
    status: 'active',
    config: { agentId: 'agent-001', event: 'session_end' },
    lastRun: '2026-05-13 11:00:00',
    runCount: 67,
    createdAt: '2026-04-25',
  },
];

// 模拟工作流列表
const mockWorkflows = [
  { id: 'wf-001', name: '销售数据自动汇总' },
  { id: 'wf-002', name: '文档智能解析入库' },
  { id: 'wf-003', name: '订单状态自动通知' },
  { id: 'wf-004', name: 'ERP库存同步' },
  { id: 'wf-005', name: '质检报告自动生成' },
  { id: 'wf-006', name: '客服会话自动归档' },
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

// 获取触发器类型配置
const getTriggerTypeConfig = (type: string) => {
  return TRIGGER_TYPES.find((t) => t.type === type) || TRIGGER_TYPES[0];
};

// 获取状态徽章
const getStatusBadge = (status: string) => {
  switch (status) {
    case 'active':
      return (
        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 gap-1">
          <CheckCircleIcon className="w-3 h-3" />
          运行中
        </Badge>
      );
    case 'paused':
      return (
        <Badge variant="secondary" className="gap-1">
          <PauseIcon className="w-3 h-3" />
          已暂停
        </Badge>
      );
    case 'error':
      return (
        <Badge variant="destructive" className="gap-1">
          <AlertCircleIcon className="w-3 h-3" />
          异常
        </Badge>
      );
    default:
      return null;
  }
};

export default function WorkflowTriggersSection() {
  const [triggers, setTriggers] = useState<ITrigger[]>(mockTriggers);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [createTab, setCreateTab] = useState('schedule');
  const [newTriggerName, setNewTriggerName] = useState('');
  const [selectedWorkflow, setSelectedWorkflow] = useState('');

  // 筛选触发器
  const filteredTriggers = triggers.filter((trigger) => {
    const matchSearch = trigger.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                       trigger.workflowName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchType = selectedType === 'all' || trigger.type === selectedType;
    return matchSearch && matchType;
  });

  // 统计
  const stats = {
    total: triggers.length,
    active: triggers.filter((t) => t.status === 'active').length,
    paused: triggers.filter((t) => t.status === 'paused').length,
    error: triggers.filter((t) => t.status === 'error').length,
  };

  // 切换状态
  const toggleStatus = (triggerId: string) => {
    setTriggers((prev) =>
      prev.map((t) =>
        t.id === triggerId
          ? { ...t, status: t.status === 'active' ? 'paused' : 'active' as 'active' | 'paused' }
          : t
      )
    );
    toast.success('触发器状态已更新');
  };

  // 删除触发器
  const handleDelete = (triggerId: string) => {
    setTriggers((prev) => prev.filter((t) => t.id !== triggerId));
    toast.success('触发器已删除');
  };

  // 创建触发器
  const handleCreate = () => {
    if (!newTriggerName || !selectedWorkflow) {
      toast.error('请填写完整信息');
      return;
    }
    const workflow = mockWorkflows.find((w) => w.id === selectedWorkflow);
    const newTrigger: ITrigger = {
      id: `trg-${Date.now()}`,
      name: newTriggerName,
      type: createTab as ITrigger['type'],
      workflowId: selectedWorkflow,
      workflowName: workflow?.name || '',
      status: 'active',
      config: {},
      runCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    setTriggers((prev) => [...prev, newTrigger]);
    setNewTriggerName('');
    setSelectedWorkflow('');
    setIsCreateDialogOpen(false);
    toast.success('触发器创建成功');
  };

  // 手动触发
  const handleManualTrigger = (triggerId: string) => {
    toast.success('已手动触发工作流执行');
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">触发器总数</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <ZapIcon className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">运行中</p>
                <p className="text-2xl font-bold text-emerald-600">{stats.active}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center">
                <PlayIcon className="w-5 h-5 text-emerald-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">已暂停</p>
                <p className="text-2xl font-bold text-amber-600">{stats.paused}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                <PauseIcon className="w-5 h-5 text-amber-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">异常</p>
                <p className="text-2xl font-bold text-red-600">{stats.error}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center">
                <AlertCircleIcon className="w-5 h-5 text-red-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 筛选和创建 */}
      <motion.div variants={itemVariants} className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 flex gap-2">
          <div className="relative flex-1 max-w-md">
            <Input
              placeholder="搜索触发器或工作流..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select value={selectedType} onValueChange={setSelectedType}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="触发类型" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              {TRIGGER_TYPES.map((type) => (
                <SelectItem key={type.type} value={type.type}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
          <PlusIcon className="w-4 h-4" />
          新建触发器
        </Button>
      </motion.div>

      {/* 触发器类型说明 */}
      <motion.div variants={itemVariants}>
        <Card className="bg-muted/30 border-dashed border-border">
          <CardContent className="p-4">
            <div className="flex flex-wrap gap-3">
              {TRIGGER_TYPES.map((type) => (
                <div
                  key={type.type}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-background border text-sm"
                >
                  <div className={`w-6 h-6 rounded-full ${type.color} flex items-center justify-center text-white`}>
                    {type.icon}
                  </div>
                  <span className="font-medium">{type.name}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 触发器列表 */}
      <motion.div variants={itemVariants} className="space-y-3">
        {filteredTriggers.map((trigger) => {
          const typeConfig = getTriggerTypeConfig(trigger.type);
          return (
            <motion.div
              key={trigger.id}
              variants={itemVariants}
              className="group flex items-center gap-4 p-4 rounded-lg border border-border bg-card hover:shadow-sm transition-shadow"
            >
              {/* 类型图标 */}
              <div className={`w-10 h-10 rounded-lg ${typeConfig.color} flex items-center justify-center text-white shrink-0`}>
                {typeConfig.icon}
              </div>

              {/* 信息 */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="font-medium truncate">{trigger.name}</h4>
                  {getStatusBadge(trigger.status)}
                </div>
                <p className="text-sm text-muted-foreground truncate">
                  关联工作流：{trigger.workflowName}
                </p>
              </div>

              {/* 运行统计 */}
              <div className="hidden md:flex items-center gap-6 text-sm">
                <div className="text-center">
                  <p className="text-muted-foreground text-xs">执行次数</p>
                  <p className="font-medium">{trigger.runCount}</p>
                </div>
                {trigger.lastRun && (
                  <div className="text-center">
                    <p className="text-muted-foreground text-xs">上次执行</p>
                    <p className="font-medium">{trigger.lastRun}</p>
                  </div>
                )}
                {trigger.nextRun && (
                  <div className="text-center">
                    <p className="text-muted-foreground text-xs">下次执行</p>
                    <p className="font-medium text-emerald-600">{trigger.nextRun}</p>
                  </div>
                )}
              </div>

              {/* 操作 */}
              <div className="flex items-center gap-2">
                <Switch
                  checked={trigger.status === 'active'}
                  onCheckedChange={() => toggleStatus(trigger.id)}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => handleManualTrigger(trigger.id)}
                >
                  <PlayIcon className="w-4 h-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                      <MoreVerticalIcon className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="gap-2">
                      <Edit3Icon className="w-4 h-4" />
                      编辑配置
                    </DropdownMenuItem>
                    <DropdownMenuItem className="gap-2 text-destructive" onClick={() => handleDelete(trigger.id)}>
                      <Trash2Icon className="w-4 h-4" />
                      删除触发器
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      {/* 新建触发器对话框 */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>新建触发器</DialogTitle>
            <DialogDescription>选择触发类型并配置关联工作流</DialogDescription>
          </DialogHeader>

          <Tabs value={createTab} onValueChange={setCreateTab} className="w-full">
            <TabsList className="grid grid-cols-4 lg:grid-cols-7 h-auto">
              {TRIGGER_TYPES.slice(0, 4).map((type) => (
                <TabsTrigger key={type.type} value={type.type} className="gap-1 text-xs py-2">
                  {type.icon}
                  <span className="hidden lg:inline">{type.name}</span>
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsList className="grid grid-cols-3 lg:grid-cols-7 h-auto mt-1">
              {TRIGGER_TYPES.slice(4).map((type) => (
                <TabsTrigger key={type.type} value={type.type} className="gap-1 text-xs py-2">
                  {type.icon}
                  <span className="hidden lg:inline">{type.name}</span>
                </TabsTrigger>
              ))}
            </TabsList>

            {TRIGGER_TYPES.map((type) => (
              <TabsContent key={type.type} value={type.type} className="m-0 mt-4 space-y-4">
                <div className="flex items-center gap-3 p-3 rounded-lg bg-muted">
                  <div className={`w-10 h-10 rounded-lg ${type.color} flex items-center justify-center text-white`}>
                    {type.icon}
                  </div>
                  <div>
                    <h4 className="font-medium">{type.name}</h4>
                    <p className="text-sm text-muted-foreground">{type.description}</p>
                  </div>
                </div>

                {/* 定时触发配置 */}
                {type.type === 'schedule' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-sm font-medium">执行周期</label>
                        <Select defaultValue="daily">
                          <SelectTrigger className="mt-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="hourly">每小时</SelectItem>
                            <SelectItem value="daily">每天</SelectItem>
                            <SelectItem value="weekly">每周</SelectItem>
                            <SelectItem value="monthly">每月</SelectItem>
                            <SelectItem value="custom">自定义Cron</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <label className="text-sm font-medium">执行时间</label>
                        <Input type="time" defaultValue="02:00" className="mt-1" />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium">时区</label>
                      <Select defaultValue="Asia/Shanghai">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Asia/Shanghai">Asia/Shanghai</SelectItem>
                          <SelectItem value="UTC">UTC</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {/* 文件触发配置 */}
                {type.type === 'file' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm font-medium">监控路径</label>
                      <Input placeholder="/uploads/documents" className="mt-1" />
                    </div>
                    <div>
                      <label className="text-sm font-medium">触发事件</label>
                      <div className="flex gap-4 mt-2">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" defaultChecked className="rounded" />
                          <span className="text-sm">文件创建</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" defaultChecked className="rounded" />
                          <span className="text-sm">文件修改</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" className="rounded" />
                          <span className="text-sm">文件删除</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* 数据库触发配置 */}
                {type.type === 'database' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm font-medium">数据表</label>
                      <Select>
                        <SelectTrigger className="mt-1">
                          <SelectValue placeholder="选择数据表" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="orders">orders</SelectItem>
                          <SelectItem value="users">users</SelectItem>
                          <SelectItem value="products">products</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-sm font-medium">监控字段</label>
                      <Input placeholder="status" className="mt-1" />
                    </div>
                    <div>
                      <label className="text-sm font-medium">操作类型</label>
                      <div className="flex gap-4 mt-2">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" className="rounded" />
                          <span className="text-sm">INSERT</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" defaultChecked className="rounded" />
                          <span className="text-sm">UPDATE</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" className="rounded" />
                          <span className="text-sm">DELETE</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Webhook触发配置 */}
                {type.type === 'webhook' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm font-medium">请求方法</label>
                      <Select defaultValue="POST">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="POST">POST</SelectItem>
                          <SelectItem value="GET">GET</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-sm font-medium">密钥令牌</label>
                      <Input type="password" placeholder="用于验证请求来源" className="mt-1" />
                    </div>
                    <div className="p-3 rounded-lg bg-muted">
                      <p className="text-xs text-muted-foreground">Webhook URL（创建后生成）</p>
                      <p className="text-sm font-mono mt-1">https://api.liteknow.local/webhook/...</p>
                    </div>
                  </div>
                )}

                {/* MCP触发配置 */}
                {type.type === 'mcp' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm font-medium">MCP工具</label>
                      <Select>
                        <SelectTrigger className="mt-1">
                          <SelectValue placeholder="选择MCP工具" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="mcp-001">ERP数据查询</SelectItem>
                          <SelectItem value="mcp-002">库存系统查询</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-sm font-medium">触发条件</label>
                      <Select defaultValue="success">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="success">执行成功</SelectItem>
                          <SelectItem value="complete">执行完成（无论成败）</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}

                {/* 智能体触发配置 */}
                {type.type === 'agent' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm font-medium">智能体</label>
                      <Select>
                        <SelectTrigger className="mt-1">
                          <SelectValue placeholder="选择智能体" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="agent-001">客服助手</SelectItem>
                          <SelectItem value="agent-002">销售助手</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-sm font-medium">触发事件</label>
                      <Select defaultValue="session_end">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="session_end">会话结束</SelectItem>
                          <SelectItem value="task_complete">任务完成</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>

          <div className="space-y-3 mt-4 pt-4 border-t border-border">
            <div>
              <label className="text-sm font-medium">触发器名称</label>
              <Input
                placeholder="输入触发器名称"
                value={newTriggerName}
                onChange={(e) => setNewTriggerName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium">关联工作流</label>
              <Select value={selectedWorkflow} onValueChange={setSelectedWorkflow}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="选择要关联的工作流" />
                </SelectTrigger>
                <SelectContent>
                  {mockWorkflows.map((wf) => (
                    <SelectItem key={wf.id} value={wf.id}>
                      {wf.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="mt-6">
            <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleCreate}>创建触发器</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
