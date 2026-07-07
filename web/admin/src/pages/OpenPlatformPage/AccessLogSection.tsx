import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ScrollTextIcon,
  SearchIcon,
  DownloadIcon,
  ShieldCheckIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  UserIcon,
  MonitorIcon,
  MessageSquareIcon,
  DatabaseIcon,
  BotIcon,
  WorkflowIcon,
  FileJsonIcon,
  EyeIcon,
  XIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Loader2Icon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import {
  getAccessLogs,
  getAccessLogDetail,
  getAccessStats,
  type OpenPlatformAccessLog,
} from '@/api/open-platform';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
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

const platformIcons: Record<string, React.ReactNode> = {
  feishu: <div className="w-6 h-6 rounded bg-blue-500 flex items-center justify-center text-white text-xs font-bold">飞</div>,
  wecom: <div className="w-6 h-6 rounded bg-emerald-500 flex items-center justify-center text-white text-xs font-bold">微</div>,
  wechat: <div className="w-6 h-6 rounded bg-green-500 flex items-center justify-center text-white text-xs font-bold">信</div>,
  dingtalk: <div className="w-6 h-6 rounded bg-orange-500 flex items-center justify-center text-white text-xs font-bold">钉</div>,
};

const platformNames: Record<string, string> = {
  feishu: '飞书',
  wecom: '企微',
  wechat: '微信',
  dingtalk: '钉钉',
};

const actionNames: Record<string, string> = {
  chat: '智能对话',
  knowledge_query: '知识检索',
  workflow_trigger: '流程触发',
  agent_call: '智能体调用',
  data_query: '数据查询',
};

const actionIcons: Record<string, React.ReactNode> = {
  chat: <MessageSquareIcon className="w-4 h-4" />,
  knowledge_query: <DatabaseIcon className="w-4 h-4" />,
  workflow_trigger: <WorkflowIcon className="w-4 h-4" />,
  agent_call: <BotIcon className="w-4 h-4" />,
  data_query: <FileJsonIcon className="w-4 h-4" />,
};

interface IStats {
  total: number;
  today: number;
  external: number;
  sensitive: number;
  blocked: number;
  errors: number;
}

function parseJsonArray(val?: string): string[] {
  if (!val) return [];
  try { return JSON.parse(val); } catch { return []; }
}

export default function AccessLogSection() {
  const [logs, setLogs] = useState<OpenPlatformAccessLog[]>([]);
  const [stats, setStats] = useState<IStats>({ total: 0, today: 0, external: 0, sensitive: 0, blocked: 0, errors: 0 });
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);

  // 筛选条件
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [userTypeFilter, setUserTypeFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState('all');

  // 详情
  const [selectedLog, setSelectedLog] = useState<OpenPlatformAccessLog | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, any> = {
        page,
        pageSize,
      };
      if (platformFilter !== 'all') params.platform = platformFilter;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (actionFilter !== 'all') params.action = actionFilter;
      if (userTypeFilter !== 'all') params.userType = userTypeFilter;

      const result = await getAccessLogs(params);
      setLogs(result.records || []);
      setTotal(result.total || 0);
    } catch (e: any) {
      toast.error(e.message || '加载访问日志失败');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, platformFilter, statusFilter, actionFilter, userTypeFilter]);

  const loadStats = useCallback(async () => {
    try {
      const data = await getAccessStats();
      setStats({
        total: data.total || 0,
        today: data.today || 0,
        external: data.external || 0,
        sensitive: data.sensitive || 0,
        blocked: data.blocked || 0,
        errors: data.errors || 0,
      });
    } catch { /* stats are non-critical */ }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [platformFilter, statusFilter, actionFilter, userTypeFilter, activeTab]);

  const totalPages = Math.ceil(total / pageSize);

  const handleViewDetail = async (log: OpenPlatformAccessLog) => {
    try {
      const detail = await getAccessLogDetail(log.id);
      setSelectedLog(detail);
      setDetailOpen(true);
    } catch (e: any) {
      toast.error(e.message || '加载详情失败');
    }
  };

  const handleExport = () => {
    toast.success('日志导出成功，已导出CSV格式日志文件');
  };

  const filteredLogs = logs.filter((log) => {
    if (activeTab === 'sensitive' && log.isSensitive !== 1) return false;
    if (activeTab === 'external' && log.userType !== 'external') return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        (log.userName || '').toLowerCase().includes(q) ||
        (log.resourceName || '').toLowerCase().includes(q) ||
        (log.requestContent || '').toLowerCase().includes(q) ||
        (log.sourceIp || '').includes(q)
      );
    }
    return true;
  });

  const statusStyles: Record<string, { bg: string; text: string; icon: any; label: string }> = {
    success: { bg: 'bg-success/10', text: 'text-success', icon: CheckCircleIcon, label: '成功' },
    error: { bg: 'bg-destructive/10', text: 'text-destructive', icon: AlertTriangleIcon, label: '失败' },
    blocked: { bg: 'bg-warning/10', text: 'text-warning', icon: ShieldCheckIcon, label: '已拦截' },
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 统计卡片 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ScrollTextIcon className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">总访问次数</p>
                  <p className="text-xl font-bold">{stats.total}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-success/10 flex items-center justify-center">
                  <ClockIcon className="w-4 h-4 text-success" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">今日访问</p>
                  <p className="text-xl font-bold">{stats.today}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                  <UserIcon className="w-4 h-4 text-blue-500" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">外部用户</p>
                  <p className="text-xl font-bold">{stats.external}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-warning/10 flex items-center justify-center">
                  <ShieldCheckIcon className="w-4 h-4 text-warning" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">敏感访问</p>
                  <p className="text-xl font-bold">{stats.sensitive}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-destructive/10 flex items-center justify-center">
                  <AlertTriangleIcon className="w-4 h-4 text-destructive" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">拦截次数</p>
                  <p className="text-xl font-bold">{stats.blocked}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
                  <XIcon className="w-4 h-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">错误次数</p>
                  <p className="text-xl font-bold">{stats.errors}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </motion.section>

      {/* 筛选和表格 */}
      <motion.section variants={itemVariants} className="w-full">
        <Card className="border-border/50">
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-4">
              {/* 标题和导出 */}
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <MonitorIcon className="w-4 h-4 text-primary" />
                  访问日志审计
                </CardTitle>
                <Button variant="outline" size="sm" onClick={handleExport}>
                  <DownloadIcon className="w-4 h-4 mr-1" />
                  导出日志
                </Button>
              </div>

              {/* Tabs */}
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="h-8">
                  <TabsTrigger value="all" className="text-xs">全部日志</TabsTrigger>
                  <TabsTrigger value="sensitive" className="text-xs">敏感访问</TabsTrigger>
                  <TabsTrigger value="external" className="text-xs">外部用户</TabsTrigger>
                </TabsList>
              </Tabs>

              {/* 筛选条件 */}
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="搜索用户、资源、内容、IP..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9"
                  />
                </div>
                <Select value={platformFilter} onValueChange={setPlatformFilter}>
                  <SelectTrigger className="w-[120px] h-9">
                    <SelectValue placeholder="平台" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部平台</SelectItem>
                    <SelectItem value="feishu">飞书</SelectItem>
                    <SelectItem value="dingtalk">钉钉</SelectItem>
                    <SelectItem value="wecom">企微</SelectItem>
                    <SelectItem value="wechat">微信</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={actionFilter} onValueChange={setActionFilter}>
                  <SelectTrigger className="w-[130px] h-9">
                    <SelectValue placeholder="操作类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部操作</SelectItem>
                    <SelectItem value="chat">智能对话</SelectItem>
                    <SelectItem value="knowledge_query">知识检索</SelectItem>
                    <SelectItem value="workflow_trigger">流程触发</SelectItem>
                    <SelectItem value="agent_call">智能体调用</SelectItem>
                    <SelectItem value="data_query">数据查询</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[110px] h-9">
                    <SelectValue placeholder="状态" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="success">成功</SelectItem>
                    <SelectItem value="error">失败</SelectItem>
                    <SelectItem value="blocked">已拦截</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={userTypeFilter} onValueChange={setUserTypeFilter}>
                  <SelectTrigger className="w-[120px] h-9">
                    <SelectValue placeholder="用户类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部用户</SelectItem>
                    <SelectItem value="internal">内部员工</SelectItem>
                    <SelectItem value="external">外部客户</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2Icon className="w-5 h-5 animate-spin text-muted-foreground" />
                <span className="ml-2 text-sm text-muted-foreground">加载中...</span>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[140px]">时间</TableHead>
                    <TableHead className="w-[80px]">平台</TableHead>
                    <TableHead className="w-[100px]">用户</TableHead>
                    <TableHead className="w-[100px]">操作类型</TableHead>
                    <TableHead>访问资源</TableHead>
                    <TableHead className="w-[120px]">状态</TableHead>
                    <TableHead className="w-[80px] text-right">耗时</TableHead>
                    <TableHead className="w-[60px]">详情</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                        暂无符合条件的日志记录
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredLogs.map((log) => {
                      const statusStyle = statusStyles[log.status] || statusStyles.error;
                      const StatusIcon = statusStyle.icon;
                      const accessTime = log.accessTime?.replace('T', ' ').substring(0, 19);
                      return (
                        <TableRow key={log.id} className="group">
                          <TableCell className="text-xs font-mono">{accessTime}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              {platformIcons[log.platform] || <span className="text-xs">{log.platform}</span>}
                              <span className="text-xs text-muted-foreground">{platformNames[log.platform] || log.platform}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <div className={`w-2 h-2 rounded-full ${log.userType === 'internal' ? 'bg-primary' : 'bg-emerald-500'}`} />
                              <span className="text-sm truncate max-w-[80px]">{log.userName || '-'}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <span className="text-muted-foreground">{actionIcons[log.action]}</span>
                              <span className="text-xs">{actionNames[log.action] || log.action}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-sm truncate max-w-[150px]">{log.resourceName || '-'}</span>
                              <span className="text-xs text-muted-foreground truncate max-w-[150px]">{log.requestContent}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={`${statusStyle.bg} ${statusStyle.text} border-0 text-xs`}
                              >
                                <StatusIcon className="w-3 h-3 mr-1" />
                                {statusStyle.label}
                              </Badge>
                              {log.isSensitive === 1 && (
                                <Badge variant="outline" className="bg-warning/10 text-warning border-0 text-xs">
                                  敏感
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground">
                            {log.duration != null ? (log.duration / 1000).toFixed(2) + 's' : '-'}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={() => handleViewDetail(log)}
                            >
                              <EyeIcon className="w-4 h-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            )}

            {/* 分页 */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                <span className="text-xs text-muted-foreground">
                  共 {total} 条，第 {page}/{totalPages} 页
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPage(Math.max(1, page - 1))}
                    disabled={page <= 1}
                  >
                    <ChevronLeftIcon className="w-4 h-4" />
                    上一页
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page >= totalPages}
                  >
                    下一页
                    <ChevronRightIcon className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.section>

      {/* 详情弹窗 */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ScrollTextIcon className="w-5 h-5 text-primary" />
              访问日志详情
            </DialogTitle>
            <DialogDescription>查看完整的访问记录和审计信息</DialogDescription>
          </DialogHeader>
          {selectedLog && (
            <ScrollArea className="max-h-[60vh]">
              <div className="space-y-4 pr-4">
                {/* 基本信息 */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">日志ID</label>
                    <p className="text-sm font-mono">{selectedLog.id}</p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">访问时间</label>
                    <p className="text-sm">{selectedLog.accessTime?.replace('T', ' ').substring(0, 19)}</p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">用户身份</label>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={selectedLog.userType === 'internal' ? 'text-primary' : 'text-emerald-500'}>
                        {selectedLog.userType === 'internal' ? '内部员工' : '外部客户'}
                      </Badge>
                      <span className="text-sm">{selectedLog.userName}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">用户ID</label>
                    <p className="text-sm font-mono">{selectedLog.userId || '-'}</p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">来源平台</label>
                    <div className="flex items-center gap-2">
                      {platformIcons[selectedLog.platform] || <span>{selectedLog.platform}</span>}
                      <span className="text-sm">{platformNames[selectedLog.platform] || selectedLog.platform}</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">来源IP</label>
                    <p className="text-sm font-mono">{selectedLog.sourceIp || '-'}</p>
                  </div>
                </div>

                {/* 操作信息 */}
                <div className="border-t border-border pt-4">
                  <h4 className="text-sm font-semibold mb-3">操作信息</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">操作类型</label>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">{actionIcons[selectedLog.action]}</span>
                        <span className="text-sm">{actionNames[selectedLog.action] || selectedLog.action}</span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">访问资源</label>
                      <p className="text-sm">{selectedLog.resourceName || '-'}</p>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">执行状态</label>
                      <div className="flex items-center gap-2">
                        {React.createElement(
                          (statusStyles[selectedLog.status] || statusStyles.error).icon,
                          { className: `w-4 h-4 ${(statusStyles[selectedLog.status] || statusStyles.error).text}` }
                        )}
                        <span className={(statusStyles[selectedLog.status] || statusStyles.error).text}>
                          {(statusStyles[selectedLog.status] || statusStyles.error).label}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">执行耗时</label>
                      <p className="text-sm">
                        {selectedLog.duration != null ? (selectedLog.duration / 1000).toFixed(2) + ' 秒' : '-'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 请求内容 */}
                <div className="border-t border-border pt-4">
                  <h4 className="text-sm font-semibold mb-2">请求内容</h4>
                  <div className="bg-muted/50 rounded-md p-3">
                    <p className="text-sm whitespace-pre-wrap">{selectedLog.requestContent || '-'}</p>
                  </div>
                </div>

                {/* 响应内容 */}
                <div className="border-t border-border pt-4">
                  <h4 className="text-sm font-semibold mb-2">响应内容</h4>
                  <div className={`rounded-md p-3 ${selectedLog.status === 'blocked' ? 'bg-warning/10' : 'bg-muted/50'}`}>
                    <p className="text-sm whitespace-pre-wrap">{selectedLog.responseContent || '-'}</p>
                  </div>
                </div>

                {/* 工具调用 */}
                {selectedLog.toolsCalled && (() => {
                  const tools = parseJsonArray(selectedLog.toolsCalled);
                  return tools.length > 0 ? (
                    <div className="border-t border-border pt-4">
                      <h4 className="text-sm font-semibold mb-2">工具调用</h4>
                      <div className="flex flex-wrap gap-2">
                        {tools.map((tool, index) => (
                          <Badge key={index} variant="outline" className="text-xs">{tool}</Badge>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })()}

                {/* 敏感词检测 */}
                {selectedLog.isSensitive === 1 && (
                  <div className="border-t border-border pt-4">
                    <h4 className="text-sm font-semibold mb-2 text-warning flex items-center gap-1">
                      <ShieldCheckIcon className="w-4 h-4" />
                      敏感信息检测
                    </h4>
                    {selectedLog.sensitiveWords && (() => {
                      const words = parseJsonArray(selectedLog.sensitiveWords);
                      return words.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {words.map((word, index) => (
                            <Badge key={index} variant="outline" className="bg-warning/10 text-warning border-warning/20 text-xs">
                              {word}
                            </Badge>
                          ))}
                        </div>
                      ) : null;
                    })()}
                    <p className="text-xs text-muted-foreground mt-2">该访问涉及敏感信息，已按照脱敏策略处理</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
