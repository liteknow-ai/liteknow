import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ScrollTextIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  SearchIcon,
  FilterIcon,
  DownloadIcon,
  Trash2Icon,
  EyeIcon,
  TerminalIcon,
  ZapIcon,
  DatabaseIcon,
  MessageSquareIcon,
  GitBranchIcon,
  LayersIcon,
  Clock,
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
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';

// 执行状态类型
interface IExecutionLog {
  id: string;
  workflowId: string;
  workflowName: string;
  triggerType: 'manual' | 'scheduled' | 'file' | 'database' | 'api';
  status: 'running' | 'completed' | 'failed' | 'paused';
  startTime: string;
  endTime?: string;
  duration?: number;
  nodeCount: number;
  completedNodes: number;
  errorMessage?: string;
  nodes: INodeLog[];
}

// 节点日志类型
interface INodeLog {
  id: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  startTime?: string;
  endTime?: string;
  duration?: number;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  logs: string[];
  error?: string;
}

// 模拟执行日志数据
const mockExecutionLogs: IExecutionLog[] = [
  {
    id: 'exec-001',
    workflowId: 'wf-001',
    workflowName: '文档自动入库流程',
    triggerType: 'file',
    status: 'completed',
    startTime: '2026-05-13 14:30:25',
    endTime: '2026-05-13 14:30:42',
    duration: 17,
    nodeCount: 5,
    completedNodes: 5,
    nodes: [
      {
        id: 'node-1',
        nodeId: 'trigger-1',
        nodeName: '文件上传触发',
        nodeType: 'trigger',
        status: 'completed',
        startTime: '2026-05-13 14:30:25',
        endTime: '2026-05-13 14:30:25',
        duration: 0,
        output: { fileName: '销售数据.xlsx', size: '2.5MB' },
        logs: ['检测到文件上传: 销售数据.xlsx', '文件校验通过', '触发工作流执行'],
      },
      {
        id: 'node-2',
        nodeId: 'parser-1',
        nodeName: 'Excel解析',
        nodeType: 'parser',
        status: 'completed',
        startTime: '2026-05-13 14:30:26',
        endTime: '2026-05-13 14:30:28',
        duration: 2,
        input: { filePath: '/uploads/销售数据.xlsx' },
        output: { rows: 1250, columns: 8 },
        logs: ['开始解析Excel文件', '识别到8列数据', '成功解析1250行数据', '数据格式校验完成'],
      },
      {
        id: 'node-3',
        nodeId: 'ai-1',
        nodeName: '数据清洗',
        nodeType: 'ai',
        status: 'completed',
        startTime: '2026-05-13 14:30:29',
        endTime: '2026-05-13 14:30:35',
        duration: 6,
        input: { data: '1250行原始数据' },
        output: { cleanedRows: 1238, removedRows: 12 },
        logs: ['调用AI数据清洗模型', '识别到12行异常数据', '清洗规则应用完成', '生成清洗报告'],
      },
      {
        id: 'node-4',
        nodeId: 'kb-1',
        nodeName: '知识库入库',
        nodeType: 'knowledge',
        status: 'completed',
        startTime: '2026-05-13 14:30:36',
        endTime: '2026-05-13 14:30:41',
        duration: 5,
        input: { records: 1238 },
        output: { inserted: 1238, failed: 0 },
        logs: ['连接知识库', '开始批量插入', '插入进度: 50%', '插入进度: 100%', '1238条数据入库成功'],
      },
      {
        id: 'node-5',
        nodeId: 'notify-1',
        nodeName: '发送通知',
        nodeType: 'notification',
        status: 'completed',
        startTime: '2026-05-13 14:30:41',
        endTime: '2026-05-13 14:30:42',
        duration: 1,
        input: { result: 'success' },
        output: { notified: true },
        logs: ['准备发送通知', '通知发送成功'],
      },
    ],
  },
  {
    id: 'exec-002',
    workflowId: 'wf-002',
    workflowName: '售后问题自动分类',
    triggerType: 'manual',
    status: 'failed',
    startTime: '2026-05-13 14:25:10',
    endTime: '2026-05-13 14:25:18',
    duration: 8,
    nodeCount: 4,
    completedNodes: 2,
    errorMessage: 'AI推理节点调用失败：模型服务连接超时',
    nodes: [
      {
        id: 'node-1',
        nodeId: 'trigger-1',
        nodeName: '手动触发',
        nodeType: 'trigger',
        status: 'completed',
        startTime: '2026-05-13 14:25:10',
        endTime: '2026-05-13 14:25:10',
        duration: 0,
        logs: ['手动触发工作流', '参数校验通过'],
      },
      {
        id: 'node-2',
        nodeId: 'input-1',
        nodeName: '获取工单数据',
        nodeType: 'database',
        status: 'completed',
        startTime: '2026-05-13 14:25:11',
        endTime: '2026-05-13 14:25:12',
        duration: 1,
        output: { tickets: 25 },
        logs: ['查询数据库', '获取到25条待处理工单'],
      },
      {
        id: 'node-3',
        nodeId: 'ai-1',
        nodeName: 'AI问题分类',
        nodeType: 'ai',
        status: 'failed',
        startTime: '2026-05-13 14:25:13',
        endTime: '2026-05-13 14:25:18',
        duration: 5,
        input: { tickets: 25 },
        error: '模型服务连接超时，请检查模型服务状态',
        logs: ['调用分类模型', '连接模型服务...', '错误: 连接超时'],
      },
      {
        id: 'node-4',
        nodeId: 'update-1',
        nodeName: '更新工单状态',
        nodeType: 'database',
        status: 'skipped',
        startTime: '',
        endTime: '',
        logs: ['前置节点失败，跳过执行'],
      },
    ],
  },
  {
    id: 'exec-003',
    workflowId: 'wf-001',
    workflowName: '文档自动入库流程',
    triggerType: 'scheduled',
    status: 'running',
    startTime: '2026-05-13 14:20:00',
    nodeCount: 5,
    completedNodes: 3,
    nodes: [
      {
        id: 'node-1',
        nodeId: 'trigger-1',
        nodeName: '定时触发',
        nodeType: 'trigger',
        status: 'completed',
        startTime: '2026-05-13 14:20:00',
        endTime: '2026-05-13 14:20:00',
        duration: 0,
        logs: ['定时任务触发', '调度时间: 14:20:00'],
      },
      {
        id: 'node-2',
        nodeId: 'scan-1',
        nodeName: '扫描文件夹',
        nodeType: 'file',
        status: 'completed',
        startTime: '2026-05-13 14:20:01',
        endTime: '2026-05-13 14:20:03',
        duration: 2,
        output: { files: ['report1.pdf', 'report2.docx'] },
        logs: ['扫描指定文件夹', '发现2个新文件', '开始处理...'],
      },
      {
        id: 'node-3',
        nodeId: 'parser-1',
        nodeName: 'PDF解析',
        nodeType: 'parser',
        status: 'running',
        startTime: '2026-05-13 14:20:04',
        duration: 2,
        input: { file: 'report1.pdf' },
        logs: ['开始解析PDF文件', '提取文本内容...', '解析进度: 60%'],
      },
      {
        id: 'node-4',
        nodeId: 'kb-1',
        nodeName: '知识库入库',
        nodeType: 'knowledge',
        status: 'pending',
        logs: ['等待前置节点完成...'],
      },
      {
        id: 'node-5',
        nodeId: 'notify-1',
        nodeName: '发送通知',
        nodeType: 'notification',
        status: 'pending',
        logs: ['等待前置节点完成...'],
      },
    ],
  },
];

// 节点类型配置
const NODE_TYPE_CONFIG: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  trigger: { icon: <ZapIcon className="w-4 h-4" />, color: 'text-amber-500', label: '触发器' },
  parser: { icon: <LayersIcon className="w-4 h-4" />, color: 'text-blue-500', label: '解析器' },
  ai: { icon: <TerminalIcon className="w-4 h-4" />, color: 'text-purple-500', label: 'AI节点' },
  knowledge: { icon: <DatabaseIcon className="w-4 h-4" />, color: 'text-emerald-500', label: '知识库' },
  database: { icon: <DatabaseIcon className="w-4 h-4" />, color: 'text-cyan-500', label: '数据库' },
  notification: { icon: <MessageSquareIcon className="w-4 h-4" />, color: 'text-pink-500', label: '通知' },
  file: { icon: <LayersIcon className="w-4 h-4" />, color: 'text-orange-500', label: '文件' },
  condition: { icon: <GitBranchIcon className="w-4 h-4" />, color: 'text-indigo-500', label: '条件' },
};

// 状态徽章
const StatusBadge = ({ status }: { status: string }) => {
  switch (status) {
    case 'completed':
      return (
        <Badge className="bg-success text-success-foreground gap-1">
          <CheckCircleIcon className="w-3 h-3" />
          已完成
        </Badge>
      );
    case 'failed':
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircleIcon className="w-3 h-3" />
          失败
        </Badge>
      );
    case 'running':
      return (
        <Badge className="bg-primary text-primary-foreground gap-1">
          <div className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
          执行中
        </Badge>
      );
    case 'paused':
      return (
        <Badge variant="secondary" className="gap-1">
          <PauseIcon className="w-3 h-3" />
          已暂停
        </Badge>
      );
    case 'skipped':
      return (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <AlertCircleIcon className="w-3 h-3" />
          已跳过
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <ClockIcon className="w-3 h-3" />
          等待中
        </Badge>
      );
  }
};

// 触发类型标签
const TriggerBadge = ({ type }: { type: string }) => {
  const labels: Record<string, string> = {
    manual: '手动触发',
    scheduled: '定时触发',
    file: '文件触发',
    database: '数据库触发',
    api: 'API触发',
  };
  return <Badge variant="outline">{labels[type] || type}</Badge>;
};

// 格式化时长
const formatDuration = (seconds?: number): string => {
  if (!seconds) return '-';
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
};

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

export default function WorkflowLogsSection() {
  const [logs, setLogs] = useState<IExecutionLog[]>(mockExecutionLogs);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());
  const [selectedLog, setSelectedLog] = useState<IExecutionLog | null>(null);
  const [selectedNode, setSelectedNode] = useState<INodeLog | null>(null);

  // 过滤日志
  const filteredLogs = logs.filter((log) => {
    const matchSearch = log.workflowName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || log.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // 展开/收起日志详情
  const toggleExpand = (logId: string) => {
    setExpandedLogs((prev) => {
      const next = new Set(prev);
      if (next.has(logId)) {
        next.delete(logId);
      } else {
        next.add(logId);
      }
      return next;
    });
  };

  // 查看节点详情
  const viewNodeDetail = (node: INodeLog) => {
    setSelectedNode(node);
  };

  // 重试运行
  const handleRetry = (logId: string) => {
    toast.info('正在重新执行工作流...');
    setTimeout(() => {
      toast.success('工作流重新执行成功');
    }, 2000);
  };

  return (
    <div className="w-full space-y-6">
      {/* 统计卡片 */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-4 gap-4"
      >
        {[
          { label: '总执行次数', value: logs.length, icon: <ScrollTextIcon className="w-4 h-4" />, color: 'bg-blue-500' },
          { label: '执行成功', value: logs.filter(l => l.status === 'completed').length, icon: <CheckCircleIcon className="w-4 h-4" />, color: 'bg-success' },
          { label: '执行失败', value: logs.filter(l => l.status === 'failed').length, icon: <XCircleIcon className="w-4 h-4" />, color: 'bg-destructive' },
          { label: '执行中', value: logs.filter(l => l.status === 'running').length, icon: <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />, color: 'bg-primary' },
        ].map((stat, index) => (
          <motion.div key={index} variants={itemVariants}>
            <Card className="border-border/50">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold mt-1">{stat.value}</p>
                </div>
                <div className={`w-10 h-10 rounded-lg ${stat.color} flex items-center justify-center text-white`}>
                  {stat.icon}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </motion.div>

      {/* 过滤器 */}
      <motion.div variants={itemVariants} initial="hidden" animate="visible" className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索工作流名称或执行ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] h-10">
              <FilterIcon className="w-4 h-4 mr-2" />
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="running">执行中</SelectItem>
              <SelectItem value="completed">已完成</SelectItem>
              <SelectItem value="failed">失败</SelectItem>
              <SelectItem value="paused">已暂停</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => toast.info('导出日志功能开发中')}>
            <DownloadIcon className="w-4 h-4 mr-2" />
            导出
          </Button>
        </div>
      </motion.div>

      {/* 执行日志列表 */}
      <motion.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-4">
        {filteredLogs.length === 0 ? (
          <Card className="border-border/50">
            <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <ScrollTextIcon className="w-12 h-12 mb-3 text-muted" />
              <p>暂无执行日志</p>
            </CardContent>
          </Card>
        ) : (
          filteredLogs.map((log) => (
            <motion.div key={log.id} variants={itemVariants}>
              <Card className={`border-border/50 ${log.status === 'failed' ? 'border-destructive/30' : ''}`}>
                <CardContent className="p-4">
                  {/* 日志头部 */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <button
                        onClick={() => toggleExpand(log.id)}
                        className="mt-1 p-1 hover:bg-muted rounded transition-colors"
                      >
                        {expandedLogs.has(log.id) ? (
                          <ChevronDownIcon className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <ChevronRightIcon className="w-4 h-4 text-muted-foreground" />
                        )}
                      </button>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{log.workflowName}</h3>
                          <StatusBadge status={log.status} />
                          <TriggerBadge type={log.triggerType} />
                        </div>
                        <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                          <span>ID: {log.id}</span>
                          <span className="flex items-center gap-1">
                            <ClockIcon className="w-3 h-3" />
                            {log.startTime}
                          </span>
                          <span>耗时: {formatDuration(log.duration)}</span>
                          <span>节点: {log.completedNodes}/{log.nodeCount}</span>
                        </div>
                        {log.errorMessage && (
                          <p className="mt-2 text-sm text-destructive flex items-center gap-1">
                            <AlertCircleIcon className="w-4 h-4" />
                            {log.errorMessage}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {log.status === 'failed' && (
                        <Button variant="outline" size="sm" onClick={() => handleRetry(log.id)}>
                          <RotateCcwIcon className="w-4 h-4 mr-1" />
                          重试
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setSelectedLog(log)}>
                        <EyeIcon className="w-4 h-4 mr-1" />
                        详情
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <Trash2Icon className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem className="text-destructive">
                            删除日志
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {/* 节点执行链路 */}
                  <AnimatePresence>
                    {expandedLogs.has(log.id) && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <Separator className="my-4" />
                        <div className="space-y-3 pl-8">
                          {log.nodes.map((node, index) => {
                            const typeConfig = NODE_TYPE_CONFIG[node.nodeType] || NODE_TYPE_CONFIG.ai;
                            return (
                              <div
                                key={node.id}
                                className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors cursor-pointer"
                                onClick={() => viewNodeDetail(node)}
                              >
                                {/* 节点序号和连线 */}
                                <div className="flex flex-col items-center">
                                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium ${
                                    node.status === 'completed' ? 'bg-success text-success-foreground' :
                                    node.status === 'failed' ? 'bg-destructive text-destructive-foreground' :
                                    node.status === 'running' ? 'bg-primary text-primary-foreground animate-pulse' :
                                    'bg-muted text-muted-foreground'
                                  }`}>
                                    {index + 1}
                                  </div>
                                  {index < log.nodes.length - 1 && (
                                    <div className="w-0.5 h-8 bg-border mt-1" />
                                  )}
                                </div>

                                {/* 节点信息 */}
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className={typeConfig.color}>{typeConfig.icon}</span>
                                    <span className="font-medium">{node.nodeName}</span>
                                    <Badge variant="outline" className="text-xs">
                                      {typeConfig.label}
                                    </Badge>
                                    <StatusBadge status={node.status} />
                                  </div>
                                  <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                    <span>耗时: {formatDuration(node.duration)}</span>
                                    {node.output && (
                                      <span>输出: {JSON.stringify(node.output).slice(0, 50)}...</span>
                                    )}
                                    {node.error && (
                                      <span className="text-destructive">错误: {node.error}</span>
                                    )}
                                  </div>
                                </div>

                                {/* 查看详情按钮 */}
                                <Button variant="ghost" size="sm" className="h-7">
                                  <EyeIcon className="w-3 h-3 mr-1" />
                                  查看
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>
              </Card>
            </motion.div>
          ))
        )}
      </motion.div>

      {/* 执行详情弹窗 */}
      <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ScrollTextIcon className="w-5 h-5" />
              执行详情
            </DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <ScrollArea className="max-h-[70vh]">
              <div className="space-y-4">
                {/* 基本信息 */}
                <Card className="border-border/50">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">基本信息</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">工作流</span>
                      <span>{selectedLog.workflowName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">执行ID</span>
                      <span>{selectedLog.id}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">触发方式</span>
                      <TriggerBadge type={selectedLog.triggerType} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">状态</span>
                      <StatusBadge status={selectedLog.status} />
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">开始时间</span>
                      <span>{selectedLog.startTime}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">结束时间</span>
                      <span>{selectedLog.endTime || '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">总耗时</span>
                      <span>{formatDuration(selectedLog.duration)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">节点完成</span>
                      <span>{selectedLog.completedNodes}/{selectedLog.nodeCount}</span>
                    </div>
                  </CardContent>
                </Card>

                {/* 节点执行详情 */}
                <Card className="border-border/50">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">节点执行详情</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {selectedLog.nodes.map((node, index) => {
                      const typeConfig = NODE_TYPE_CONFIG[node.nodeType] || NODE_TYPE_CONFIG.ai;
                      return (
                        <div key={node.id} className="border border-border rounded-lg p-3">
                          <div className="flex items-center gap-2 mb-2">
                            <span className={typeConfig.color}>{typeConfig.icon}</span>
                            <span className="font-medium">{node.nodeName}</span>
                            <Badge variant="outline" className="text-xs">{typeConfig.label}</Badge>
                            <StatusBadge status={node.status} />
                          </div>
                          <div className="text-xs text-muted-foreground space-y-1">
                            <p>耗时: {formatDuration(node.duration)}</p>
                            {node.input && (
                              <div className="bg-muted/50 p-2 rounded">
                                <p className="font-medium text-foreground mb-1">输入:</p>
                                <pre className="whitespace-pre-wrap break-all">
                                  {JSON.stringify(node.input, null, 2)}
                                </pre>
                              </div>
                            )}
                            {node.output && (
                              <div className="bg-muted/50 p-2 rounded">
                                <p className="font-medium text-foreground mb-1">输出:</p>
                                <pre className="whitespace-pre-wrap break-all">
                                  {JSON.stringify(node.output, null, 2)}
                                </pre>
                              </div>
                            )}
                            {node.error && (
                              <div className="bg-destructive/10 text-destructive p-2 rounded">
                                <p className="font-medium mb-1">错误:</p>
                                <p>{node.error}</p>
                              </div>
                            )}
                            {node.logs.length > 0 && (
                              <div className="bg-muted/50 p-2 rounded">
                                <p className="font-medium text-foreground mb-1">执行日志:</p>
                                <ul className="space-y-1">
                                  {node.logs.map((log, i) => (
                                    <li key={i} className="flex items-start gap-2">
                                      <span className="text-muted-foreground">[{i + 1}]</span>
                                      <span>{log}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>

      {/* 节点详情弹窗 */}
      <Dialog open={!!selectedNode} onOpenChange={() => setSelectedNode(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TerminalIcon className="w-5 h-5" />
              节点详情
            </DialogTitle>
          </DialogHeader>
          {selectedNode && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="font-medium">{selectedNode.nodeName}</span>
                <StatusBadge status={selectedNode.status} />
              </div>
              {selectedNode.input && (
                <div className="bg-muted/50 p-3 rounded">
                  <p className="font-medium mb-2">输入数据:</p>
                  <pre className="text-sm whitespace-pre-wrap">
                    {JSON.stringify(selectedNode.input, null, 2)}
                  </pre>
                </div>
              )}
              {selectedNode.output && (
                <div className="bg-muted/50 p-3 rounded">
                  <p className="font-medium mb-2">输出数据:</p>
                  <pre className="text-sm whitespace-pre-wrap">
                    {JSON.stringify(selectedNode.output, null, 2)}
                  </pre>
                </div>
              )}
              {selectedNode.logs.length > 0 && (
                <div className="bg-muted/50 p-3 rounded">
                  <p className="font-medium mb-2">执行日志:</p>
                  <ul className="text-sm space-y-1">
                    {selectedNode.logs.map((log, i) => (
                      <li key={i} className="text-muted-foreground">
                        [{new Date().toLocaleTimeString()}] {log}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
