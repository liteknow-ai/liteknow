import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ScrollTextIcon,
  CheckCircle2Icon,
  XCircleIcon,
  ClockIcon,
  SearchIcon,
  RefreshCwIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { listCallLogs } from '@/api/mcp-server';
import type { McpCallLog } from '@/types/mcp';

const STATUS_CFG: Record<string, { label: string; color: string }> = {
  success: { label: '成功', color: 'bg-emerald-500' },
  error: { label: '失败', color: 'bg-red-500' },
  timeout: { label: '超时', color: 'bg-amber-500' },
  pending: { label: '进行中', color: 'bg-blue-500' },
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
};

export default function McpCallLogsSection() {
  const [logs, setLogs] = useState<McpCallLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCallLogs({
        status: statusFilter !== 'all' ? statusFilter : undefined,
        page: 1,
        size: 50,
      });
      setLogs(res.records || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filteredLogs = logs.filter((log) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return log.toolName.toLowerCase().includes(q) || (log.callerName || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <section className="w-full space-y-6">
      {/* Stats */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          { label: '总调用', value: logs.length, icon: <ScrollTextIcon className="w-4 h-4" />, color: 'text-primary' },
          { label: '成功', value: logs.filter((l) => l.responseStatus === 'success').length, icon: <CheckCircle2Icon className="w-4 h-4" />, color: 'text-emerald-600' },
          { label: '失败', value: logs.filter((l) => l.responseStatus === 'error').length, icon: <XCircleIcon className="w-4 h-4" />, color: 'text-red-600' },
          { label: '平均耗时', value: logs.length > 0 ? `${Math.round(logs.reduce((a, l) => a + (l.durationMs || 0), 0) / logs.length)}ms` : '-', icon: <ClockIcon className="w-4 h-4" />, color: 'text-blue-600' },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-4 flex items-center gap-3">
              <div className={`${stat.color}`}>{stat.icon}</div>
              <div>
                <p className="text-lg font-semibold">{stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </motion.div>

      {/* Filters */}
      <motion.div variants={itemVariants} className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="搜索工具名称..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 h-9" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-28 h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="success">成功</SelectItem>
            <SelectItem value="error">失败</SelectItem>
            <SelectItem value="timeout">超时</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="h-9" onClick={fetchLogs}>
          <RefreshCwIcon className="w-4 h-4" />
        </Button>
      </motion.div>

      {/* Log List */}
      <motion.div variants={containerVariants} className="space-y-2">
        {filteredLogs.map((log) => {
          const cfg = STATUS_CFG[log.responseStatus] || STATUS_CFG.pending;
          return (
            <motion.div key={log.id} variants={itemVariants}>
              <Card className="border-border/50 hover:border-primary/20 transition-colors">
                <CardContent className="p-4">
                  <div className="flex items-start gap-4">
                    <div className={`w-2 h-2 rounded-full mt-1.5 ${cfg.color}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{log.toolName}</span>
                        <Badge variant={log.responseStatus === 'success' ? 'default' : 'destructive'} className="text-[10px]">
                          {cfg.label}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>调用方: {log.callerName || log.callerId || '-'}</span>
                        <span>类型: {log.callerType}</span>
                        <span>耗时: {log.durationMs}ms</span>
                        <span>{log.createdAt}</span>
                      </div>
                      {log.errorMessage && (
                        <p className="text-xs text-red-500 mt-1">{log.errorMessage}</p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
        {filteredLogs.length === 0 && (
          <div className="text-center py-12">
            <ScrollTextIcon className="w-12 h-12 mx-auto text-muted-foreground/40" />
            <p className="mt-4 text-sm text-muted-foreground">暂无调用日志</p>
          </div>
        )}
      </motion.div>
    </section>
  );
}
