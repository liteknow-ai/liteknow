import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  PuzzleIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
  SearchIcon,
  PlusIcon,
  RefreshCwIcon,
  MoreVerticalIcon,
  Trash2Icon,
  GlobeIcon,
  ActivityIcon,
  SettingsIcon,
  Loader2Icon,
  WrenchIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { listServers, deleteServer, syncTools, testConnection, listPluginInstances, updatePluginInstanceConfig } from '@/api/mcp-server';
import { listMarketPlugins, uninstallPlugin, upgradePlugin, listMyTools } from '@/api/mcp';
import type { McpServer, McpMyTool } from '@/types/mcp';
import type { MarketPlugin, ConfigFieldDef } from '@/api/mcp';
import McpAddServiceSection from './McpAddServiceSection';

import McpPluginConfigDialog from './McpPluginConfigDialog';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 15 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 200, damping: 20 },
  },
};

const STATUS_CFG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  running: { label: '运行中', icon: <CheckCircleIcon className="w-3.5 h-3.5" />, color: 'text-emerald-600' },
  stopped: { label: '已停止', icon: <XCircleIcon className="w-3.5 h-3.5" />, color: 'text-muted-foreground' },
  error: { label: '异常', icon: <AlertCircleIcon className="w-3.5 h-3.5" />, color: 'text-red-600' },
};

const TRANSPORT_LABEL: Record<string, string> = {
  stdio: 'stdio',
  sse: 'SSE',
  streamable_http: 'Streamable HTTP',
};

export default function McpServiceListSection() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [installedPlugins, setInstalledPlugins] = useState<MarketPlugin[]>([]);
  /** 展开后的实例列表（每个实例一个卡片） */
  const [pluginInstances, setPluginInstances] = useState<Array<{
    pluginId: string;
    pluginName: string;
    pluginIcon: string;
    pluginDescription: string;
    pluginVersion: string;
    instanceId: string;
    instanceName: string;
    instanceConfig?: Record<string, any>;
    configSchema?: ConfigFieldDef[];
  }>>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [selectedServer, setSelectedServer] = useState<McpServer | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [pluginUninstalling, setPluginUninstalling] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState<string | null>(null);
  const [upgradeConfirmId, setUpgradeConfirmId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [configuringPlugin, setConfiguringPlugin] = useState<MarketPlugin | null>(null);
  const [configuringInstance, setConfiguringInstance] = useState<any | null>(null);
  const [configSaving, setConfigSaving] = useState(false);
  const [pluginInstanceUninstallId, setPluginInstanceUninstallId] = useState<string | null>(null);
  const [myTools, setMyTools] = useState<McpMyTool[]>([]);

  const fetchServers = useCallback(async () => {
    setLoading(true);
    try {
      const [serverRes, pluginData] = await Promise.allSettled([
        listServers({
          keyword: searchQuery || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          page: 1,
          size: 100,
        }),
        listMarketPlugins(),
      ]);
      if (serverRes.status === 'fulfilled') {
        setServers(serverRes.value.records || []);
      } else {
        setServers([]);
      }
      if (pluginData.status === 'fulfilled') {
        const installed = pluginData.value.filter((p) => p.installed);
        setInstalledPlugins(installed);
        // 展开每个插件的实例列表
        const instances: Array<{
          pluginId: string;
          pluginName: string;
          pluginIcon: string;
          pluginDescription: string;
          pluginVersion: string;
          instanceId: string;
          instanceName: string;
          instanceConfig?: Record<string, any>;
          configSchema?: ConfigFieldDef[];
        }> = [];
        for (const plugin of installed) {
          // 获取该插件的实例列表
          try {
            const pluginInstances = await listPluginInstances(plugin.id);
            for (const inst of pluginInstances) {
              instances.push({
                pluginId: plugin.id,
                pluginName: plugin.name,
                pluginIcon: plugin.icon || '🔌',
                pluginDescription: plugin.description,
                pluginVersion: plugin.version,
                instanceId: inst.id,
                instanceName: inst.name,
                instanceConfig: inst.config,
                configSchema: plugin.configSchema,
              });
            }
          } catch {
            // 获取实例失败时，使用默认实例名
            if (plugin.instanceNames && plugin.instanceNames.length > 0) {
              for (let i = 0; i < plugin.instanceNames.length; i++) {
                instances.push({
                  pluginId: plugin.id,
                  pluginName: plugin.name,
                  pluginIcon: plugin.icon || '🔌',
                  pluginDescription: plugin.description,
                  pluginVersion: plugin.version,
                  instanceId: `${plugin.id}-${i}`,
                  instanceName: plugin.instanceNames[i],
                  configSchema: plugin.configSchema,
                });
              }
            }
          }
        }
        setPluginInstances(instances);
      } else {
        setInstalledPlugins([]);
        setPluginInstances([]);
      }
      // 获取所有工具（包含手动添加的 MCP Server 同步的工具）
      try {
        const toolsRes = await listMyTools({ page: 1, size: 999 });
        setMyTools(toolsRes.records || []);
      } catch {
        setMyTools([]);
      }
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    fetchServers();
  }, [fetchServers]);

  const handlePluginUninstall = async (pluginId: string) => {
    setPluginUninstalling(pluginId);
    try {
      await uninstallPlugin(pluginId);
      toast.success('插件已卸载');
      setInstalledPlugins((prev) => prev.filter((p) => p.id !== pluginId));
    } catch (e: any) {
      toast.error(e.message || '卸载失败');
    } finally {
      setPluginUninstalling(null);
    }
  };

  const handleUpgrade = async (pluginId: string) => {
    setUpgrading(pluginId);
    try {
      await upgradePlugin(pluginId);
      toast.success('插件已更新到最新版本');
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '更新失败');
    } finally {
      setUpgrading(null);
    }
  };

  const handleConfigurePlugin = async (plugin: MarketPlugin) => {
    try {
      const instances = await listPluginInstances(plugin.id);
      console.log('listPluginInstances response:', instances);
      if (instances && instances.length > 0) {
        console.log('First instance config:', instances[0].config);
        setConfiguringPlugin(plugin);
        setConfiguringInstance(instances[0]);
      } else {
        toast.error('该插件没有可配置的实例');
      }
    } catch (e: any) {
      toast.error('获取实例信息失败');
    }
  };

  const handleSavePluginConfig = async (instanceName: string, config: Record<string, string>) => {
    if (!configuringInstance) return;
    setConfigSaving(true);
    try {
      await updatePluginInstanceConfig(configuringInstance.id, { name: instanceName, config });
      toast.success('插件配置已更新');
      setConfiguringPlugin(null);
      setConfiguringInstance(null);
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '保存配置失败');
    } finally {
      setConfigSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteServer(id);
      toast.success('服务已删除');
      setDeleteConfirmId(null);
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '删除失败');
    }
  };

  const handlePluginInstanceUninstall = async (instanceId: string) => {
    try {
      const { deletePluginInstance } = await import('@/api/mcp-server');
      await deletePluginInstance(instanceId);
      toast.success('实例已卸载');
      setPluginInstanceUninstallId(null);
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '卸载失败');
    }
  };

  const handleTestConnection = async (id: string) => {
    setTestingId(id);
    try {
      const server = await testConnection(id);
      if (server.status === 'running') {
        toast.success('连接成功');
      } else {
        toast.error(server.errorMessage || '连接失败');
      }
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '连接失败');
    } finally {
      setTestingId(null);
    }
  };

  const handleSync = async (id: string) => {
    try {
      const count = await syncTools(id);
      toast.success(`同步成功，发现 ${count} 个工具`);
      fetchServers();
    } catch (e: any) {
      toast.error(e.message || '同步失败');
    }
  };

  const filteredServers = servers.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q);
    }
    return true;
  });

  const filteredPlugins = pluginInstances.filter((inst) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return inst.instanceName.toLowerCase().includes(q)
        || inst.pluginName.toLowerCase().includes(q)
        || inst.pluginDescription.toLowerCase().includes(q);
    }
    return true;
  });

  const filteredTools = myTools.filter((tool) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return tool.name.toLowerCase().includes(q)
        || (tool.description || '').toLowerCase().includes(q);
    }
    return true;
  });

  const getServerName = (serverId: string) => {
    const server = servers.find((s) => s.id === serverId);
    return server?.name || '';
  };

  const stats = {
    total: servers.length,
    running: servers.filter((s) => s.status === 'running').length,
    error: servers.filter((s) => s.status === 'error').length,
    tools: myTools.length,
  };

  return (
    <section className="w-full space-y-6">
      {/* Stat Cards */}
      <motion.div variants={itemVariants} className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <PuzzleIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-semibold">{stats.total}</p>
              <p className="text-xs text-muted-foreground">总服务数</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <CheckCircleIcon className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-semibold">{stats.running}</p>
              <p className="text-xs text-muted-foreground">运行中</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center">
              <AlertCircleIcon className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-2xl font-semibold">{stats.error}</p>
              <p className="text-xs text-muted-foreground">异常</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <WrenchIcon className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-semibold">{stats.tools}</p>
              <p className="text-xs text-muted-foreground">可使用的工具</p>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Filter Bar */}
      <motion.div variants={itemVariants} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 flex-1">
          <div className="relative w-full max-w-md">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="搜索服务名称或描述..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-28 h-9">
              <SelectValue placeholder="全部状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="running">运行中</SelectItem>
              <SelectItem value="stopped">已停止</SelectItem>
              <SelectItem value="error">异常</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9" onClick={fetchServers}>
            <RefreshCwIcon className="w-4 h-4 mr-1" />
            刷新
          </Button>
          <Button onClick={() => setIsAddDialogOpen(true)} className="gap-2 h-9">
            <PlusIcon className="w-4 h-4" />
            添加服务
          </Button>
        </div>
      </motion.div>

      {/* Server Card Grid */}
      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        {filteredServers.map((server) => {
          const statusCfg = STATUS_CFG[server.status] || STATUS_CFG.stopped;
          return (
            <motion.div key={server.id} variants={itemVariants}>
              <Card className="group h-full border-border/50 hover:border-primary/30 hover:shadow-sm transition-all">
                <CardContent className="p-5">
                  {/* Header */}
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <PuzzleIcon className="w-4 h-4 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-medium truncate">{server.name}</h3>
                        <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                          {TRANSPORT_LABEL[server.transportType] || server.transportType}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className={`text-xs ${statusCfg.color} flex items-center gap-1`}>
                          {statusCfg.icon}
                          {statusCfg.label}
                        </span>
                        {server.version && (
                          <>
                            <span className="text-xs text-muted-foreground">·</span>
                            <span className="text-xs text-muted-foreground">v{server.version}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">
                    {server.description || '暂无描述'}
                  </p>

                  {/* Tags and info */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mb-4 pb-4 border-b border-border/50">
                    <span className="flex items-center gap-1">
                      <GlobeIcon className="w-3 h-3" />
                      {server.serverUrl || '未配置'}
                    </span>
                    {server.category && (
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5">{server.category}</Badge>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost" size="sm" className="h-7 text-xs px-2 hover:bg-primary/5"
                      onClick={() => { setSelectedServer(server); setIsAddDialogOpen(true); }}
                    >
                      <SettingsIcon className="w-3.5 h-3.5 mr-1" />
                      配置
                    </Button>
                    <Button
                      variant="ghost" size="sm" className="h-7 text-xs px-2 hover:bg-primary/5"
                      onClick={() => handleSync(server.id)}
                    >
                      <RefreshCwIcon className="w-3.5 h-3.5 mr-1" />
                      同步
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-7 px-2 ml-auto hover:bg-primary/5">
                          <MoreVerticalIcon className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleTestConnection(server.id)} disabled={testingId === server.id}>
                          {testingId === server.id ? <Loader2Icon className="w-4 h-4 mr-2 animate-spin" /> : <ActivityIcon className="w-4 h-4 mr-2" />}
                          测试连接
                        </DropdownMenuItem>
                        {server.sourceType !== 'system' && <DropdownMenuSeparator />}
                        {server.sourceType !== 'system' && (
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => setDeleteConfirmId(server.id)}
                          >
                            <Trash2Icon className="w-4 h-4 mr-2" />
                            删除服务
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </motion.div>

      {/* Installed Plugin Instance Cards */}
      {filteredPlugins.length > 0 && (
        <>
          <div className="flex items-center gap-2 pt-2">
            <div className="w-1 h-5 rounded-full bg-violet-500" />
            <h3 className="text-sm font-medium text-muted-foreground">已安装的插件</h3>
            <span className="text-xs text-muted-foreground">({filteredPlugins.length} 个实例)</span>
          </div>
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          >
            {filteredPlugins.map((inst) => (
              <motion.div key={inst.instanceId} variants={itemVariants}>
                <Card className="group h-full border-border/50 hover:border-violet-300 hover:shadow-sm transition-all">
                  <CardContent className="p-5">
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-9 h-9 rounded-lg bg-violet-50 flex items-center justify-center flex-shrink-0 text-lg">
                        {inst.pluginIcon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-medium truncate" title={inst.instanceName}>
                            {inst.instanceName}
                          </h3>
                          <Badge className="text-[10px] h-4 px-1.5 bg-violet-50 text-violet-600 border-0">插件</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground/60 truncate">{inst.pluginName}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-emerald-600 flex items-center gap-1">
                            <CheckCircleIcon className="w-3 h-3" />已安装
                          </span>
                          <span className="text-xs text-muted-foreground">·</span>
                          <span className="text-xs text-muted-foreground">v{inst.pluginVersion}</span>
                        </div>
                      </div>
                    </div>

                    <p className="text-sm text-muted-foreground line-clamp-2 mb-4 min-h-[2.5rem]">
                      {inst.pluginDescription}
                    </p>

                    <div className="flex items-center gap-2 flex-wrap">
                      {inst.configSchema && inst.configSchema.length > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs gap-1"
                          onClick={() => {
                            setConfiguringPlugin({
                              id: inst.pluginId,
                              name: inst.pluginName,
                              configSchema: inst.configSchema,
                            } as any);
                            setConfiguringInstance({
                              id: inst.instanceId,
                              name: inst.instanceName,
                              config: inst.instanceConfig,
                            });
                          }}
                        >
                          <SettingsIcon className="w-3 h-3" />
                          配置
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                        onClick={() => setPluginInstanceUninstallId(inst.instanceId)}
                      >
                        <Trash2Icon className="w-3 h-3" />
                        卸载
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </motion.div>
        </>
      )}

      {/* All Tools Section */}
      {filteredTools.length > 0 && (
        <>
          <div className="flex items-center gap-2 pt-2">
            <div className="w-1 h-5 rounded-full bg-amber-500" />
            <h3 className="text-sm font-medium text-muted-foreground">可使用的工具</h3>
            <span className="text-xs text-muted-foreground">({filteredTools.length} 个工具)</span>
          </div>
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          >
            {filteredTools.map((tool) => {
              const serverName = getServerName(tool.serverId);
              return (
                <motion.div key={tool.id} variants={itemVariants}>
                  <Card className="group h-full border-border/50 hover:border-amber-300 hover:shadow-sm transition-all">
                    <CardContent className="p-5">
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
                          <WrenchIcon className="w-4 h-4 text-amber-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm font-medium truncate" title={tool.name}>{tool.name}</h3>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <Badge className="text-[10px] h-4 px-1.5 bg-amber-50 text-amber-600 border-0">
                              {tool.sourceType === 'self_registered' ? '自定义' : '插件工具'}
                            </Badge>
                            {serverName && (
                              <>
                                <span className="text-xs text-muted-foreground">·</span>
                                <span className="text-xs text-muted-foreground truncate max-w-[120px]" title={serverName}>
                                  {serverName}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2 min-h-[2.5rem]">
                        {tool.description || '暂无描述'}
                      </p>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </motion.div>
        </>
      )}

      {/* Empty State */}
      {!loading && filteredServers.length === 0 && filteredPlugins.length === 0 && filteredTools.length === 0 && (
        <div className="text-center py-12">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <PuzzleIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">暂无工具</h3>
          <p className="text-sm text-muted-foreground mb-4">您还没有任何MCP服务或已安装的插件，请先在插件市场中安装或手动添加服务</p>
          <div className="flex items-center justify-center gap-3">
            <Button onClick={() => setIsAddDialogOpen(true)}>
              <PlusIcon className="w-4 h-4 mr-2" />
              添加服务
            </Button>
          </div>
        </div>
      )}

      {/* Add / Edit Server Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={(open) => { if (!open) { setIsAddDialogOpen(false); setSelectedServer(null); } }}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PlusIcon className="w-5 h-5 text-primary" />
              {selectedServer ? '配置MCP服务' : '添加MCP服务'}
            </DialogTitle>
            <DialogDescription>
              配置MCP Server连接，支持SSE和Streamable HTTP远程服务
            </DialogDescription>
          </DialogHeader>
          <McpAddServiceSection
            initialData={selectedServer}
            isSystem={selectedServer?.sourceType === 'system'}
            onSuccess={() => { setIsAddDialogOpen(false); setSelectedServer(null); fetchServers(); }}
            onCancel={() => { setIsAddDialogOpen(false); setSelectedServer(null); }}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>删除后将同时移除关联的工具定义，此操作不可撤销。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>取消</Button>
            <Button variant="destructive" onClick={() => deleteConfirmId && handleDelete(deleteConfirmId)}>删除</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upgrade Confirm Dialog */}
      <Dialog open={!!upgradeConfirmId} onOpenChange={() => setUpgradeConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认更新</DialogTitle>
            <DialogDescription>更新将重新部署插件到最新版本。旧版本将被卸载，此过程中相关工具暂时不可用。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUpgradeConfirmId(null)}>取消</Button>
            <Button onClick={() => { const id = upgradeConfirmId; setUpgradeConfirmId(null); if (id) handleUpgrade(id); }}>
              确认更新
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plugin Instance Uninstall Confirm */}
      <Dialog open={!!pluginInstanceUninstallId} onOpenChange={() => setPluginInstanceUninstallId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认卸载</DialogTitle>
            <DialogDescription>卸载此实例后，关联的工具将不再可用。此操作不可撤销。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPluginInstanceUninstallId(null)}>取消</Button>
            <Button variant="destructive" onClick={() => pluginInstanceUninstallId && handlePluginInstanceUninstall(pluginInstanceUninstallId)}>
              确认卸载
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plugin Config Dialog */}
      {configuringPlugin && configuringInstance && (
        <McpPluginConfigDialog
          open={!!configuringPlugin}
          onOpenChange={(open) => { if (!open) { setConfiguringPlugin(null); setConfiguringInstance(null); } }}
          pluginName={configuringPlugin.name}
          configSchema={configuringPlugin.configSchema || []}
          defaultName={configuringInstance.name}
          configValues={configuringInstance.config || {}}
          onConfirm={handleSavePluginConfig}
          loading={configSaving}
          actionLabel="保存配置"
        />
      )}
    </section>
  );
}
