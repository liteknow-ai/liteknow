import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DownloadIcon,
  CheckCircleIcon,
  Loader2Icon,
  AlertCircleIcon,
  StarIcon,
  InfoIcon,
  WrenchIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { listMarketPlugins, installMarketPlugin } from '@/api/mcp';
import type { MarketPlugin, ToolDefinition } from '@/api/mcp';
import McpPluginConfigDialog from './McpPluginConfigDialog';
import { Streamdown } from '@/components/ui/streamdown';

// 7 大插件分类
const CATEGORIES: { id: string; name: string }[] = [
  { id: 'all', name: '全部' },
  { id: 'office', name: '通用办公' },
  { id: 'manufacturing', name: '生产制造' },
  { id: 'finance', name: '财税合规' },
  { id: 'ecommerce', name: '电商零售' },
  { id: 'system', name: '系统集成' },
  { id: 'data', name: '数据处理' },
  { id: 'ai', name: 'AI增强' },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 15 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 200, damping: 20 } },
};

const ICON_MAP: Record<string, string> = {
  office: '📄',
  manufacturing: '🏭',
  finance: '💰',
  ecommerce: '🛒',
  system: '⚙️',
  data: '📊',
  ai: '🤖',
};


interface IMcpMarketplaceSectionProps {
  onInstall?: (pluginId: string) => void;
}

const McpMarketplaceSection: React.FC<IMcpMarketplaceSectionProps> = ({
  onInstall,
}) => {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [plugins, setPlugins] = useState<MarketPlugin[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [selectedPlugin, setSelectedPlugin] = useState<MarketPlugin | null>(null);
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [detailTab, setDetailTab] = useState<'info' | 'tools'>('info');
  const [configPlugin, setConfigPlugin] = useState<MarketPlugin | null>(null);

  const fetchPlugins = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const data = await listMarketPlugins();
      setPlugins(data);
    } catch (e: any) {
      setError('插件市场暂不可用');
      setPlugins([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlugins();
  }, [fetchPlugins]);

  const filteredPlugins = plugins.filter((p) =>
    selectedCategory === 'all' || p.category === selectedCategory
  );

  const handleInstall = async (pluginId: string) => {
    // 总是弹出配置弹窗（含实例名称输入），无论是否有 configSchema
    const plugin = plugins.find((p) => p.id === pluginId);
    if (plugin) {
      setConfigPlugin(plugin);
    }
  };

  const doInstall = async (pluginId: string, name: string, config?: Record<string, string>) => {
    setInstalling(pluginId);
    try {
      await installMarketPlugin(pluginId, { name, config });
      toast.success('插件安装成功');
      onInstall?.(pluginId);
      fetchPlugins();
    } catch (e: any) {
      toast.error(e.message || '安装失败');
    } finally {
      setInstalling(null);
    }
  };

  const handleInstallWithConfig = (instanceName: string, config: Record<string, string>) => {
    if (!configPlugin) return;
    const pluginId = configPlugin.id;
    setConfigPlugin(null);
    doInstall(pluginId, instanceName, config);
  };

  const handleViewDetail = (plugin: MarketPlugin) => {
    setSelectedPlugin(plugin);
    setDetailTab('info');
    setShowDetailDialog(true);
  };

  const renderPluginCard = (plugin: MarketPlugin) => {
    const catName = CATEGORIES.find((c) => c.id === plugin.category)?.name || plugin.category;
    const isInstalling = installing === plugin.id;

    return (
      <motion.div key={plugin.id} variants={itemVariants}>
        <Card className="group h-full hover:shadow-md transition-all duration-200 border-border/60">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-xl">
                  {plugin.icon || ICON_MAP[plugin.category] || '🔌'}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-sm font-semibold">{plugin.name}</CardTitle>
                    <Badge className={`text-[10px] px-1.5 py-0 border-0 ${
                      plugin.installed && plugin.updateAvailable
                        ? 'bg-amber-50 text-amber-600'
                        : plugin.installed
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-muted text-muted-foreground'
                    }`}>
                      {plugin.installed && plugin.updateAvailable ? '可更新' : plugin.installed ? '已安装' : '未安装'}
                    </Badge>
                  </div>
                  <CardDescription className="text-xs mt-0.5">{catName}</CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            <p className="text-xs text-muted-foreground line-clamp-2">{plugin.description}</p>

            {/* 标签 */}
            <div className="flex flex-wrap gap-1">
              {plugin.tags?.slice(0, 3).map((tag) => (
                <Badge key={tag} variant="outline" className="text-[10px] h-5 px-1.5">{tag}</Badge>
              ))}
            </div>

            {/* 信息 */}
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>v{plugin.version}</span>
              <span>{plugin.author}</span>
            </div>

            {/* 操作按钮 */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-medium">
                <span className="text-emerald-600">免费</span>
                {plugin.installed && plugin.instanceCount != null && (
                  <span className="text-muted-foreground ml-2 font-normal">
                    {plugin.instanceCount} 个实例
                  </span>
                )}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleViewDetail(plugin)}>
                  详情
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs gap-1"
                  disabled={isInstalling}
                  onClick={() => handleInstall(plugin.id)}
                >
                  {isInstalling ? (
                    <Loader2Icon className="w-3 h-3 animate-spin" />
                  ) : (
                    <DownloadIcon className="w-3 h-3" />
                  )}
                  {isInstalling ? '安装中...' : '安装'}
                </Button>
              </div>
            </div>

          </CardContent>
        </Card>
      </motion.div>
    );
  };

  return (
    <section className="w-full space-y-4">
      {/* 分类筛选 */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            className={`inline-flex items-center px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
              selectedCategory === cat.id
                ? 'bg-primary text-white shadow-sm shadow-primary/30'
                : 'bg-white border border-border text-muted-foreground hover:border-primary/40 hover:text-primary hover:bg-primary/5'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* 加载中 */}
      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2Icon className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* 错误提示 */}
      {error && !loading && (
        <div className="text-center py-16">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
            <AlertCircleIcon className="w-8 h-8 text-muted-foreground" />
          </div>
          <p className="text-muted-foreground">{error}</p>
        </div>
      )}

      {/* 插件网格 */}
      {!loading && !error && (
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
        >
          {filteredPlugins.map((plugin) => renderPluginCard(plugin))}
        </motion.div>
      )}

      {/* 详情弹窗 — 支持 详情/工具 tab */}
      <Dialog open={showDetailDialog} onOpenChange={setShowDetailDialog}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="text-2xl">{selectedPlugin?.icon || '🔌'}</span>
              <span>{selectedPlugin?.name}</span>
            </DialogTitle>
            <DialogDescription>{selectedPlugin?.description}</DialogDescription>
          </DialogHeader>
          {selectedPlugin && (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Tabs */}
              <div className="flex gap-1 border-b mb-4">
                <button
                  className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                    detailTab === 'info'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                  onClick={() => setDetailTab('info')}
                >
                  <InfoIcon className="w-4 h-4" />简介
                </button>
                <button
                  className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                    detailTab === 'tools'
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                  onClick={() => setDetailTab('tools')}
                >
                  <WrenchIcon className="w-4 h-4" />工具
                  {selectedPlugin.toolDefinitions?.length ? (
                    <span className="ml-1 text-xs text-muted-foreground">({selectedPlugin.toolDefinitions.length})</span>
                  ) : null}
                </button>
              </div>

              {/* Tab: 简介 */}
              {detailTab === 'info' && (
                <div className="space-y-4 overflow-y-auto flex-1 pr-1">
                  {/* 插件简介（Markdown 内容） */}
                  {selectedPlugin.readme ? (
                    <div className="prose prose-sm max-w-none text-sm leading-relaxed">
                      <MarkdownContent content={selectedPlugin.readme} />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-muted-foreground text-xs">版本</p>
                        <p className="font-medium">v{selectedPlugin.version}</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-muted-foreground text-xs">作者</p>
                        <p className="font-medium">{selectedPlugin.author}</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-muted-foreground text-xs">分类</p>
                        <p className="font-medium">{CATEGORIES.find(c => c.id === selectedPlugin.category)?.name}</p>
                      </div>
                      <div className="p-3 bg-muted rounded-lg">
                        <p className="text-muted-foreground text-xs">定价</p>
                        <p className="font-medium text-emerald-600">免费</p>
                      </div>
                    </div>
                  )}
                  {selectedPlugin.tags && selectedPlugin.tags.length > 0 && (
                    <div>
                      <p className="text-sm font-medium mb-2">标签</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedPlugin.tags.map((tag) => (
                          <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab: 工具 */}
              {detailTab === 'tools' && (
                <div className="space-y-3 overflow-y-auto flex-1 pr-1">
                  {selectedPlugin.toolDefinitions && selectedPlugin.toolDefinitions.length > 0 ? (
                    selectedPlugin.toolDefinitions.map((tool, idx) => (
                      <ToolDefCard key={tool.name} tool={tool} index={idx} />
                    ))
                  ) : (
                    <div className="text-center py-10 text-muted-foreground">
                      <WrenchIcon className="w-10 h-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm">该插件暂未声明工具信息</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetailDialog(false)}>关闭</Button>
            {selectedPlugin && (
              <Button onClick={() => { setShowDetailDialog(false); handleInstall(selectedPlugin.id); }}>
                <DownloadIcon className="w-4 h-4 mr-2" />安装
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 插件配置弹窗 */}
      {configPlugin && (
        <McpPluginConfigDialog
          open={!!configPlugin}
          onOpenChange={(open) => { if (!open) setConfigPlugin(null); }}
          pluginName={configPlugin.name}
          configSchema={configPlugin.configSchema || []}
          onConfirm={handleInstallWithConfig}
          loading={installing === configPlugin.id}
          actionLabel="安装"
        />
      )}
    </section>
  );
};

export default McpMarketplaceSection;

// ── 工具定义卡片 ─────────────────────────────────────────
function ToolDefCard({ tool, index }: { tool: ToolDefinition; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const props = tool.input_schema?.properties;
  const required = tool.input_schema?.required;

  return (
    <Card className="border-border/60">
      <CardHeader className="pb-2 pt-3 px-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-xs font-medium">
              {index + 1}
            </span>
            <CardTitle className="text-sm font-mono font-semibold">{tool.name}</CardTitle>
          </div>
          <Badge variant="outline" className="text-[10px] h-5">
            {tool.input_schema?.type || 'object'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pb-3 px-4 pt-1 space-y-2">
        {tool.description && (
          <p className="text-xs text-muted-foreground">{tool.description}</p>
        )}

        {props && Object.keys(props).length > 0 && (
          <>
            <div className="flex items-center gap-2">
              <button
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? '收起参数' : '查看参数'}
                <span className="text-[10px] text-muted-foreground">({Object.keys(props).length} 个)</span>
              </button>
            </div>

            {expanded && (
              <div className="space-y-1.5 pl-1">
                {Object.entries(props).map(([name, def]) => (
                  <div key={name} className="flex items-start gap-2 text-xs">
                    <code className="shrink-0 text-[11px] bg-muted px-1.5 py-0.5 rounded font-mono">
                      {name}
                      {required?.includes(name) && <span className="text-destructive ml-0.5">*</span>}
                    </code>
                    <span className="text-muted-foreground">{def.description || def.type}</span>
                    {def.enum && (
                      <span className="text-muted-foreground/60">
                        enum: {def.enum.join(', ')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Markdown 内容渲染组件 ─────────────────────────────────────────
function MarkdownContent({ content }: { content: string }) {
  return (
    <Streamdown streaming={false} className="text-sm">
      {content}
    </Streamdown>
  );
}
