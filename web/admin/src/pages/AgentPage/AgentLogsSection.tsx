import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ScrollTextIcon,
  SearchIcon,
  FilterIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  CpuIcon,
  DatabaseIcon,
  LayersIcon,
  MessageSquareIcon,
  FileTextIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  ShieldCheckIcon,
  ServerIcon,
  LockIcon,
  EyeIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';

// 日志类型
interface IAgentLog {
  id: string;
  agentId: string;
  agentName: string;
  sessionId: string;
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error';
  action: string;
  category: 'thinking' | 'knowledge' | 'mcp' | 'response' | 'system';
  details: {
    input?: string;
    output?: string;
    duration?: number;
    tools?: string[];
    knowledgeBases?: string[];
    reasoning?: string;
    error?: string;
  };
  userId?: string;
  userName?: string;
  ipAddress?: string;
}

// 日志类别配置
const CATEGORY_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  thinking: { label: '自主思考', icon: <CpuIcon className="w-3.5 h-3.5" />, color: 'bg-violet-100 text-violet-700' },
  knowledge: { label: '知识检索', icon: <DatabaseIcon className="w-3.5 h-3.5" />, color: 'bg-blue-100 text-blue-700' },
  mcp: { label: '工具调用', icon: <LayersIcon className="w-3.5 h-3.5" />, color: 'bg-cyan-100 text-cyan-700' },
  response: { label: '生成回复', icon: <MessageSquareIcon className="w-3.5 h-3.5" />, color: 'bg-emerald-100 text-emerald-700' },
  system: { label: '系统操作', icon: <ServerIcon className="w-3.5 h-3.5" />, color: 'bg-muted/50 text-foreground' },
};

// 日志级别配置
const LEVEL_CONFIG: Record<string, { label: string; icon: React.ReactNode; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  info: { label: '信息', icon: <ClockIcon className="w-3 h-3" />, variant: 'secondary' },
  success: { label: '成功', icon: <CheckCircleIcon className="w-3 h-3" />, variant: 'default' },
  warning: { label: '警告', icon: <AlertCircleIcon className="w-3 h-3" />, variant: 'outline' },
  error: { label: '错误', icon: <XCircleIcon className="w-3 h-3" />, variant: 'destructive' },
};

// 模拟日志数据
const mockLogs: IAgentLog[] = [
  {
    id: 'log-001',
    agentId: 'agent-001',
    agentName: '财税合规助手',
    sessionId: 'session-001',
    timestamp: '2026-05-13 14:32:15',
    level: 'info',
    action: '开始处理用户请求',
    category: 'system',
    details: {
      input: '请帮我检查一下这个月的增值税申报有哪些风险点',
      duration: 0,
    },
    userId: 'user-001',
    userName: '张经理',
    ipAddress: '192.168.1.100',
  },
  {
    id: 'log-002',
    agentId: 'agent-001',
    agentName: '财税合规助手',
    sessionId: 'session-001',
    timestamp: '2026-05-13 14:32:16',
    level: 'info',
    action: '任务拆解与思考',
    category: 'thinking',
    details: {
      reasoning: '用户需要检查增值税申报风险，我需要：1）检索相关法规政策；2）分析常见风险点；3）生成检查报告',
      duration: 850,
    },
  },
  {
    id: 'log-003',
    agentId: 'agent-001',
    agentName: '财税合规助手',
    sessionId: 'session-001',
    timestamp: '2026-05-13 14:32:18',
    level: 'success',
    action: '检索知识库',
    category: 'knowledge',
    details: {
      knowledgeBases: ['财税法规库', '申报指南'],
      output: '检索到15条相关法规，包括最新增值税优惠政策、申报注意事项等',
      duration: 1200,
    },
  },
  {
    id: 'log-004',
    agentId: 'agent-001',
    agentName: '财税合规助手',
    sessionId: 'session-001',
    timestamp: '2026-05-13 14:32:20',
    level: 'success',
    action: '调用票据解析工具',
    category: 'mcp',
    details: {
      tools: ['票据解析MCP', '税务计算器'],
      output: '成功解析本月进销项票据，计算应纳税额',
      duration: 2300,
    },
  },
  {
    id: 'log-005',
    agentId: 'agent-001',
    agentName: '财税合规助手',
    sessionId: 'session-001',
    timestamp: '2026-05-13 14:32:23',
    level: 'success',
    action: '生成风险检查报告',
    category: 'response',
    details: {
      output: '已识别3个潜在风险点：1）进项税额转出遗漏；2）优惠政策适用错误；3）发票开具不规范。详细报告已生成。',
      duration: 1500,
    },
  },
  {
    id: 'log-006',
    agentId: 'agent-002',
    agentName: '生产质检助手',
    sessionId: 'session-002',
    timestamp: '2026-05-13 14:28:10',
    level: 'warning',
    action: '质检标准检索异常',
    category: 'knowledge',
    details: {
      knowledgeBases: ['质检标准库'],
      error: '知识库连接超时，使用本地缓存数据',
      duration: 5000,
    },
  },
  {
    id: 'log-007',
    agentId: 'agent-002',
    agentName: '生产质检助手',
    sessionId: 'session-002',
    timestamp: '2026-05-13 14:28:15',
    level: 'success',
    action: '完成质检判定',
    category: 'response',
    details: {
      output: '产品批次QC-2026-0513-001经检测符合A级标准，可放行。',
      duration: 3200,
    },
  },
  {
    id: 'log-008',
    agentId: 'agent-003',
    agentName: '电商客服助手',
    sessionId: 'session-003',
    timestamp: '2026-05-13 14:25:30',
    level: 'error',
    action: '订单查询失败',
    category: 'mcp',
    details: {
      tools: ['订单系统MCP'],
      error: 'MCP服务连接失败，错误码：ECONNREFUSED',
      duration: 100,
    },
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

export default function AgentLogsSection() {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [expandedLogs, setExpandedLogs] = useState<string[]>([]);

  // 过滤日志
  const filteredLogs = mockLogs.filter((log) => {
    const matchesSearch =
      searchQuery === '' ||
      log.agentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.details.input?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.details.output?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory = categoryFilter === 'all' || log.category === categoryFilter;
    const matchesLevel = levelFilter === 'all' || log.level === levelFilter;

    return matchesSearch && matchesCategory && matchesLevel;
  });

  // 切换展开状态
  const toggleExpand = (logId: string) => {
    setExpandedLogs((prev) =>
      prev.includes(logId) ? prev.filter((id) => id !== logId) : [...prev, logId]
    );
  };

  // 导出日志
  const handleExport = () => {
    toast.success('日志导出成功');
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 安全提示 */}
      <motion.div variants={itemVariants}>
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                <ShieldCheckIcon className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="flex-1">
                <h4 className="font-semibold text-sm flex items-center gap-2">
                  <LockIcon className="w-4 h-4 text-emerald-600" />
                  {t('agent.privateExecution') || '私有化安全执行'}
                </h4>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('agent.zeroDataLeak') || '所有智能体思考、检索、调用、执行动作全部内网闭环，无数据外溢、无云端中转，满足敏感业务场景合规要求'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 统计卡片 */}
      <motion.div variants={itemVariants}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ScrollTextIcon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">1,248</p>
                  <p className="text-xs text-muted-foreground">今日日志总数</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center">
                  <CheckCircleIcon className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">98.2%</p>
                  <p className="text-xs text-muted-foreground">{t('dashboard.successRate') || '执行成功率'}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-violet-100 flex items-center justify-center">
                  <CpuIcon className="w-5 h-5 text-violet-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">856</p>
                  <p className="text-xs text-muted-foreground">{t('dashboard.thinkingCount') || '自主思考次数'}</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-cyan-100 flex items-center justify-center">
                  <LayersIcon className="w-5 h-5 text-cyan-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">432</p>
                  <p className="text-xs text-muted-foreground">工具调用次数</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </motion.div>

      {/* 过滤器 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1 relative">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="搜索智能体、操作、内容..."
                  className="pl-9"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-[140px]">
                    <FilterIcon className="w-4 h-4 mr-2" />
                    <SelectValue placeholder="类别" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部类别</SelectItem>
                    <SelectItem value="thinking">自主思考</SelectItem>
                    <SelectItem value="knowledge">知识检索</SelectItem>
                    <SelectItem value="mcp">工具调用</SelectItem>
                    <SelectItem value="response">生成回复</SelectItem>
                    <SelectItem value="system">系统操作</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={levelFilter} onValueChange={setLevelFilter}>
                  <SelectTrigger className="w-[120px]">
                    <AlertCircleIcon className="w-4 h-4 mr-2" />
                    <SelectValue placeholder="级别" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部级别</SelectItem>
                    <SelectItem value="info">信息</SelectItem>
                    <SelectItem value="success">成功</SelectItem>
                    <SelectItem value="warning">警告</SelectItem>
                    <SelectItem value="error">错误</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={handleExport}>
                  <DownloadIcon className="w-4 h-4 mr-2" />
                  导出
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 日志列表 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ScrollTextIcon className="w-5 h-5 text-primary" />
              执行日志明细
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {filteredLogs.map((log) => {
                const category = CATEGORY_CONFIG[log.category];
                const level = LEVEL_CONFIG[log.level];
                const isExpanded = expandedLogs.includes(log.id);

                return (
                  <Collapsible
                    key={log.id}
                    open={isExpanded}
                    onOpenChange={() => toggleExpand(log.id)}
                  >
                    <div className="p-4 hover:bg-muted/50 transition-colors">
                      <div className="flex items-start gap-4">
                        {/* 类别图标 */}
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${category.color}`}>
                          {category.icon}
                        </div>

                        {/* 主要内容 */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-sm">{log.action}</span>
                                <Badge variant={level.variant} className="text-xs gap-1">
                                  {level.icon}
                                  {level.label}
                                </Badge>
                                <Badge variant="outline" className="text-xs gap-1">
                                  {category.icon}
                                  {category.label}
                                </Badge>
                              </div>
                              <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                                <span>{log.agentName}</span>
                                <span>·</span>
                                <span className="flex items-center gap-1">
                                  <ClockIcon className="w-3 h-3" />
                                  {log.timestamp}
                                </span>
                                {log.details.duration && (
                                  <>
                                    <span>·</span>
                                    <span>{log.details.duration}ms</span>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* 展开按钮 */}
                            <CollapsibleTrigger asChild>
                              <Button variant="ghost" size="sm" className="shrink-0 h-8 w-8 p-0">
                                {isExpanded ? (
                                  <ChevronDownIcon className="w-4 h-4" />
                                ) : (
                                  <ChevronRightIcon className="w-4 h-4" />
                                )}
                              </Button>
                            </CollapsibleTrigger>
                          </div>

                          {/* 简要输出 */}
                          {!isExpanded && log.details.output && (
                            <p className="text-sm text-muted-foreground mt-2 line-clamp-1">
                              {log.details.output}
                            </p>
                          )}

                          {/* 详细信息 */}
                          <CollapsibleContent>
                            <div className="mt-3 space-y-3 bg-muted/30 rounded-lg p-3">
                              {/* 输入 */}
                              {log.details.input && (
                                <div>
                                  <p className="text-xs text-muted-foreground mb-1">用户输入</p>
                                  <p className="text-sm bg-background rounded p-2">{log.details.input}</p>
                                </div>
                              )}

                              {/* 思考过程 */}
                              {log.details.reasoning && (
                                <div>
                                  <p className="text-xs text-muted-foreground mb-1">思考过程</p>
                                  <p className="text-sm bg-background rounded p-2">{log.details.reasoning}</p>
                                </div>
                              )}

                              {/* 知识库 */}
                              {log.details.knowledgeBases && log.details.knowledgeBases.length > 0 && (
                                <div>
                                  <p className="text-xs text-muted-foreground mb-1">检索知识库</p>
                                  <div className="flex flex-wrap gap-1">
                                    {log.details.knowledgeBases.map((kb, idx) => (
                                      <Badge key={idx} variant="secondary" className="text-xs">
                                        <DatabaseIcon className="w-3 h-3 mr-1" />
                                        {kb}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 工具调用 */}
                              {log.details.tools && log.details.tools.length > 0 && (
                                <div>
                                  <p className="text-xs text-muted-foreground mb-1">调用工具</p>
                                  <div className="flex flex-wrap gap-1">
                                    {log.details.tools.map((tool, idx) => (
                                      <Badge key={idx} variant="secondary" className="text-xs">
                                        <LayersIcon className="w-3 h-3 mr-1" />
                                        {tool}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* 输出 */}
                              {log.details.output && (
                                <div>
                                  <p className="text-xs text-muted-foreground mb-1">输出结果</p>
                                  <p className="text-sm bg-background rounded p-2">{log.details.output}</p>
                                </div>
                              )}

                              {/* 错误 */}
                              {log.details.error && (
                                <div>
                                  <p className="text-xs text-destructive mb-1">错误信息</p>
                                  <p className="text-sm bg-destructive/10 text-destructive rounded p-2">
                                    {log.details.error}
                                  </p>
                                </div>
                              )}

                              {/* 审计信息 */}
                              <Separator />
                              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1">
                                  <EyeIcon className="w-3 h-3" />
                                  操作人: {log.userName || '未知'}
                                </span>
                                <span>会话ID: {log.sessionId}</span>
                                {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                              </div>
                            </div>
                          </CollapsibleContent>
                        </div>
                      </div>
                    </div>
                  </Collapsible>
                );
              })}

              {filteredLogs.length === 0 && (
                <div className="p-8 text-center text-muted-foreground">
                  <ScrollTextIcon className="w-12 h-12 mx-auto mb-3 opacity-50" />
                  <p>暂无符合条件的日志</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  );
}
