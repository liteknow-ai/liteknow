import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  PlusIcon,
  Trash2Icon,
  Loader2Icon,
  ServerIcon,
  AlertCircleIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { listPluginInstances, deletePluginInstance, addPluginInstance } from '@/api/mcp-server';
import type { MarketPlugin, PluginInstance } from '@/api/mcp';
import McpPluginConfigDialog from './McpPluginConfigDialog';

interface IMcpInstanceListSectionProps {
  plugin: MarketPlugin;
  onRefresh?: () => void;
}

const McpInstanceListSection: React.FC<IMcpInstanceListSectionProps> = ({ plugin, onRefresh }) => {
  const [instances, setInstances] = useState<PluginInstance[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [adding, setAdding] = useState(false);

  const fetchInstances = useCallback(async () => {
    if (!plugin.installed) return;
    setLoading(true);
    try {
      const data = await listPluginInstances(plugin.id);
      setInstances(data);
    } catch (e: any) {
      console.error('获取实例列表失败', e);
    } finally {
      setLoading(false);
    }
  }, [plugin.id, plugin.installed]);

  useEffect(() => {
    fetchInstances();
  }, [fetchInstances]);

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    setDeleting(true);
    try {
      await deletePluginInstance(deleteConfirmId);
      toast.success('实例已删除');
      setDeleteConfirmId(null);
      fetchInstances();
      onRefresh?.();
    } catch (e: any) {
      toast.error(e.message || '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  const handleAdd = async (config: Record<string, string>) => {
    setAdding(true);
    try {
      await addPluginInstance(plugin.id, config);
      toast.success('实例添加成功');
      setShowAddDialog(false);
      fetchInstances();
      onRefresh?.();
    } catch (e: any) {
      toast.error(e.message || '添加失败');
    } finally {
      setAdding(false);
    }
  };

  if (!plugin.installed) return null;

  return (
    <div className="space-y-3 mt-4 pt-4 border-t border-border/60">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-medium">实例列表</h4>
          {loading ? (
            <Loader2Icon className="w-3 h-3 animate-spin text-muted-foreground" />
          ) : (
            <Badge variant="outline" className="text-[10px] h-4 px-1">
              {instances.length}
            </Badge>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1"
          onClick={() => setShowAddDialog(true)}
        >
          <PlusIcon className="w-3 h-3" />
          添加实例
        </Button>
      </div>

      {instances.length === 0 && !loading && (
        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <AlertCircleIcon className="w-3 h-3" />
          暂无实例，点击"添加实例"创建
        </div>
      )}

      <motion.div
        initial="hidden"
        animate="visible"
        variants={{
          visible: { transition: { staggerChildren: 0.05 } },
          hidden: {},
        }}
        className="space-y-2"
      >
        {instances.map((inst) => (
          <motion.div
            key={inst.id}
            variants={{
              hidden: { opacity: 0, y: -8 },
              visible: { opacity: 1, y: 0 },
            }}
          >
            <Card className="border border-border/40 bg-muted/20">
              <CardHeader className="py-2 px-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ServerIcon className="w-3.5 h-3.5 text-muted-foreground" />
                    <CardTitle className="text-xs font-medium">{inst.name}</CardTitle>
                    <Badge
                      className={`text-[10px] h-4 px-1 border-0 ${
                        inst.serverStatus === 'running'
                          ? 'bg-emerald-50 text-emerald-600'
                          : inst.serverStatus === 'error'
                          ? 'bg-red-50 text-red-600'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {inst.serverStatus === 'running' ? '运行中' : inst.serverStatus === 'error' ? '错误' : '已停止'}
                    </Badge>
                    {inst.transportType && (
                      <Badge variant="outline" className="text-[10px] h-4 px-1">
                        {inst.transportType === 'sse' ? 'SSE' : 'STDIO'}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                      onClick={() => setDeleteConfirmId(inst.id)}
                    >
                      <Trash2Icon className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              {inst.config && Object.keys(inst.config).length > 0 && (
                <CardContent className="py-1 px-3 pb-2">
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(inst.config).map(([key, value]) => (
                      <Badge key={key} variant="outline" className="text-[10px] h-4 px-1">
                        {key}: {typeof value === 'string' && value.length > 20 ? value.slice(0, 20) + '...' : String(value ?? '')}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              )}
            </Card>
          </motion.div>
        ))}
      </motion.div>

      {/* 删除确认 */}
      <Dialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认删除实例</DialogTitle>
            <DialogDescription>
              删除实例将同时移除关联的服务器和工具绑定，此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>取消</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? '删除中...' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 添加实例配置弹窗 */}
      {showAddDialog && (
        <McpPluginConfigDialog
          open={showAddDialog}
          onOpenChange={(open) => { if (!open) setShowAddDialog(false); }}
          pluginName={plugin.name}
          configSchema={plugin.configSchema || []}
          onConfirm={handleAdd}
          loading={adding}
          actionLabel="添加实例"
        />
      )}
    </div>
  );
};

export default McpInstanceListSection;
