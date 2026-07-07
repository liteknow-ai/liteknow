import React, { useState, useEffect } from 'react';
import {
  PuzzleIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  XIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { listTools, listCallLogs, listBindings } from '@/api/mcp-server';
import type { McpServer, McpTool, McpCallLog, McpAgentBinding } from '@/types/mcp';

interface Props {
  server: McpServer;
  onClose: () => void;
}

const STATUS_CFG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  running: { label: '运行中', icon: <CheckCircleIcon className="w-3.5 h-3.5" />, color: 'text-emerald-600' },
  stopped: { label: '已停止', icon: <XCircleIcon className="w-3.5 h-3.5" />, color: 'text-muted-foreground' },
  error: { label: '异常', icon: <AlertCircleIcon className="w-3.5 h-3.5" />, color: 'text-red-600' },
};

export default function McpServiceDetailSection({ server, onClose }: Props) {
  const [activeTab, setActiveTab] = useState('tools');
  const [tools, setTools] = useState<McpTool[]>([]);
  const [logs, setLogs] = useState<McpCallLog[]>([]);
  const [bindings, setBindings] = useState<McpAgentBinding[]>([]);

  useEffect(() => {
    loadTools();
  }, [server.id]);

  const loadTools = async () => {
    try {
      const res = await listTools({ serverId: server.id, page: 1, size: 100 });
      setTools(res.records || []);
    } catch { setTools([]); }
  };

  const loadLogs = async () => {
    try {
      const res = await listCallLogs({ serverId: server.id, page: 1, size: 20 });
      setLogs(res.records || []);
    } catch { setLogs([]); }
  };

  const loadBindings = async () => {
    try {
      const res = await listBindings({ serverId: server.id });
      setBindings(res || []);
    } catch { setBindings([]); }
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    if (tab === 'logs') loadLogs();
    if (tab === 'bindings') loadBindings();
  };

  const statusCfg = STATUS_CFG[server.status] || STATUS_CFG.stopped;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <PuzzleIcon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">{server.name}</h2>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-xs ${statusCfg.color} flex items-center gap-1`}>
                {statusCfg.icon}{statusCfg.label}
              </span>
              <Badge variant="outline" className="text-[10px]">{server.transportType?.toUpperCase()}</Badge>
              {server.version && <span className="text-xs text-muted-foreground">v{server.version}</span>}
            </div>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}><XIcon className="w-4 h-4" /></Button>
      </div>

      {server.description && (
        <p className="text-sm text-muted-foreground">{server.description}</p>
      )}

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="tools">工具列表 ({tools.length})</TabsTrigger>
          <TabsTrigger value="config">连接配置</TabsTrigger>
          <TabsTrigger value="logs">调用日志</TabsTrigger>
          <TabsTrigger value="bindings">Agent绑定</TabsTrigger>
        </TabsList>

        <TabsContent value="tools" className="space-y-2 mt-4">
          {tools.map((tool) => (
            <Card key={tool.id} className="border-border/50">
              <CardContent className="p-3 flex items-start gap-3">
                <div className="w-7 h-7 rounded bg-primary/5 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <PuzzleIcon className="w-3.5 h-3.5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{tool.name}</span>
                    {tool.isEnabled ? (
                      <Badge variant="default" className="text-[10px] h-4 px-1">启用</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px] h-4 px-1">禁用</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{tool.description || '暂无描述'}</p>
                </div>
              </CardContent>
            </Card>
          ))}
          {tools.length === 0 && (
            <div className="text-center py-8 text-sm text-muted-foreground">暂无工具定义，请先同步</div>
          )}
        </TabsContent>

        <TabsContent value="config" className="mt-4">
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-muted-foreground">传输协议：</span><span>{server.transportType?.toUpperCase()}</span></div>
              <div><span className="text-muted-foreground">可见范围：</span><span>{server.visibility === 'public' ? '公开' : '私有'}</span></div>
              {server.transportType === 'sse' && (
                <div className="col-span-2"><span className="text-muted-foreground">服务地址：</span><span className="font-mono text-xs">{server.serverUrl}</span></div>
              )}
              {server.command && (
                <div className="col-span-2"><span className="text-muted-foreground">启动命令：</span><span className="font-mono text-xs">{server.command}</span></div>
              )}
              <div><span className="text-muted-foreground">超时设置：</span><span>{server.timeoutMs}ms</span></div>
              <div><span className="text-muted-foreground">频率限制：</span><span>{server.rateLimit || '不限'}/s</span></div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="logs" className="mt-4">
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="flex items-start gap-3 p-2 rounded bg-muted/30 text-xs">
                <Badge variant={log.responseStatus === 'success' ? 'default' : 'destructive'} className="text-[10px]">
                  {log.responseStatus}
                </Badge>
                <span className="font-medium">{log.toolName}</span>
                <span className="text-muted-foreground ml-auto">{log.durationMs}ms</span>
              </div>
            ))}
            {logs.length === 0 && <p className="text-center text-muted-foreground py-4 text-sm">暂无调用记录</p>}
          </div>
        </TabsContent>

        <TabsContent value="bindings" className="mt-4">
          <div className="space-y-2">
            {bindings.map((b) => (
              <div key={b.id} className="flex items-center justify-between p-2 rounded bg-muted/30 text-sm">
                <span>Agent ID: {b.agentId}</span>
                <Badge variant={b.isEnabled ? 'default' : 'secondary'}>{b.isEnabled ? '已启用' : '已禁用'}</Badge>
              </div>
            ))}
            {bindings.length === 0 && <p className="text-center text-muted-foreground py-4 text-sm">暂未绑定Agent</p>}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
