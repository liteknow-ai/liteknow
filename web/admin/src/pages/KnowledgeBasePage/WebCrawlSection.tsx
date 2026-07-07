import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  GlobeIcon,
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  PlusIcon,
  Trash2Icon,
  CheckCircleIcon,
  Loader2Icon,
  AlertCircleIcon,
  SettingsIcon,
  FilterIcon,
  ClockIcon,
  LayersIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

interface ICrawlTask {
  id: string;
  url: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'paused';
  progress: number;
  pagesCrawled: number;
  totalPages: number;
  depth: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
}

interface ICrawlConfig {
  maxDepth: number;
  crawlDelay: number;
  maxPages: number;
  followExternal: boolean;
  extractImages: boolean;
  extractTables: boolean;
  contentFilter: string;
  userAgent: string;
}

const defaultConfig: ICrawlConfig = {
  maxDepth: 3,
  crawlDelay: 2,
  maxPages: 500,
  followExternal: false,
  extractImages: true,
  extractTables: true,
  contentFilter: 'all',
  userAgent: 'LiteKnow-Crawler/1.0',
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 24,
    },
  },
};

const WebCrawlSection: React.FC = () => {
  const { t } = useTranslation();
  const [targetUrl, setTargetUrl] = useState('');
  const [config, setConfig] = useState<ICrawlConfig>(defaultConfig);
  const [crawlTasks, setCrawlTasks] = useState<ICrawlTask[]>([]);
  const [isCrawling, setIsCrawling] = useState(false);

  const handleAddTask = () => {
    if (!targetUrl.trim()) {
      toast.error('请输入目标 URL');
      return;
    }

    const newTask: ICrawlTask = {
      id: `crawl-${Date.now()}`,
      url: targetUrl,
      status: 'pending',
      progress: 0,
      pagesCrawled: 0,
      totalPages: config.maxPages,
      depth: config.maxDepth,
      createdAt: new Date().toISOString(),
    };

    setCrawlTasks((prev) => [newTask, ...prev]);
    setTargetUrl('');
    toast.success('爬取任务已添加');
  };

  const handleStartTask = (taskId: string) => {
    setCrawlTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? { ...task, status: 'running' as const, startedAt: new Date().toISOString() }
          : task
      )
    );
    setIsCrawling(true);
    toast.info('爬取任务已开始');
  };

  const handlePauseTask = (taskId: string) => {
    setCrawlTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, status: 'paused' as const } : task
      )
    );
    toast.info('爬取任务已暂停');
  };

  const handleDeleteTask = (taskId: string) => {
    setCrawlTasks((prev) => prev.filter((task) => task.id !== taskId));
    toast.success('任务已删除');
  };

  const getStatusBadge = (status: ICrawlTask['status']) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="outline" className="gap-1">
            <ClockIcon className="w-3 h-3" />
            等待中
          </Badge>
        );
      case 'running':
        return (
          <Badge variant="default" className="bg-info gap-1">
            <Loader2Icon className="w-3 h-3 animate-spin" />
            爬取中
          </Badge>
        );
      case 'completed':
        return (
          <Badge variant="default" className="bg-success gap-1">
            <CheckCircleIcon className="w-3 h-3" />
            已完成
          </Badge>
        );
      case 'failed':
        return (
          <Badge variant="destructive" className="gap-1">
            <AlertCircleIcon className="w-3 h-3" />
            失败
          </Badge>
        );
      case 'paused':
        return (
          <Badge variant="secondary" className="gap-1">
            <PauseIcon className="w-3 h-3" />
            已暂停
          </Badge>
        );
    }
  };

  return (
    <motion.section
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 爬取配置卡片 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <GlobeIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle>互联网爬取配置</CardTitle>
              <CardDescription>配置爬取参数，从目标网站抓取行业知识</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 目标 URL 输入 */}
          <div className="space-y-2">
            <Label>目标 URL</Label>
            <div className="flex gap-2">
              <Input
                placeholder="https://example.com"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="flex-1"
              />
              <Button onClick={handleAddTask} className="gap-2">
                <PlusIcon className="w-4 h-4" />
                添加任务
              </Button>
            </div>
          </div>

          <Separator />

          {/* 爬取参数配置 */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <SettingsIcon className="w-4 h-4" />
              爬取参数
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 最大深度 */}
              <div className="space-y-2">
                <Label className="text-xs">最大爬取深度</Label>
                <Select
                  value={config.maxDepth.toString()}
                  onValueChange={(v) => setConfig({ ...config, maxDepth: parseInt(v) })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 层（仅首页）</SelectItem>
                    <SelectItem value="2">2 层</SelectItem>
                    <SelectItem value="3">3 层</SelectItem>
                    <SelectItem value="5">5 层</SelectItem>
                    <SelectItem value="10">10 层（深度爬取）</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* 爬取间隔 */}
              <div className="space-y-2">
                <Label className="text-xs">爬取间隔（秒）</Label>
                <Input
                  type="number"
                  min="1"
                  max="60"
                  value={config.crawlDelay}
                  onChange={(e) =>
                    setConfig({ ...config, crawlDelay: parseInt(e.target.value) || 2 })
                  }
                />
              </div>

              {/* 最大页面数 */}
              <div className="space-y-2">
                <Label className="text-xs">最大页面数</Label>
                <Input
                  type="number"
                  min="10"
                  max="10000"
                  value={config.maxPages}
                  onChange={(e) =>
                    setConfig({ ...config, maxPages: parseInt(e.target.value) || 500 })
                  }
                />
              </div>
            </div>

            {/* 内容提取选项 */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <FilterIcon className="w-4 h-4" />
                内容提取选项
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">跟随外部链接</p>
                    <p className="text-xs text-muted-foreground">爬取时是否跟随指向其他域名的链接</p>
                  </div>
                  <Switch
                    checked={config.followExternal}
                    onCheckedChange={(v) => setConfig({ ...config, followExternal: v })}
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">提取图片</p>
                    <p className="text-xs text-muted-foreground">抓取页面中的图片资源</p>
                  </div>
                  <Switch
                    checked={config.extractImages}
                    onCheckedChange={(v) => setConfig({ ...config, extractImages: v })}
                  />
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium">提取表格</p>
                    <p className="text-xs text-muted-foreground">结构化提取页面中的表格数据</p>
                  </div>
                  <Switch
                    checked={config.extractTables}
                    onCheckedChange={(v) => setConfig({ ...config, extractTables: v })}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">内容过滤器</Label>
                  <Select
                    value={config.contentFilter}
                    onValueChange={(v) => setConfig({ ...config, contentFilter: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部内容</SelectItem>
                      <SelectItem value="text">仅文本</SelectItem>
                      <SelectItem value="article">仅文章</SelectItem>
                      <SelectItem value="custom">自定义规则</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 爬取任务列表 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <LayersIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <CardTitle>爬取任务列表</CardTitle>
                <CardDescription>
                  共 {crawlTasks.length} 个任务，{crawlTasks.filter((t) => t.status === 'running').length} 个进行中
                </CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {crawlTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <GlobeIcon className="w-12 h-12 mb-3 text-muted" />
              <p className="text-sm">暂无爬取任务</p>
              <p className="text-xs mt-1">添加目标 URL 开始爬取</p>
            </div>
          ) : (
            <motion.div className="space-y-3" variants={containerVariants}>
              {crawlTasks.map((task) => (
                <motion.div
                  key={task.id}
                  variants={itemVariants}
                  className="group p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors border border-transparent hover:border-border"
                >
                  <div className="flex items-start justify-between gap-4">
                    {/* 任务信息 */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-foreground truncate" title={task.url}>
                          {task.url}
                        </p>
                        {getStatusBadge(task.status)}
                      </div>

                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <LayersIcon className="w-3 h-3" />
                          深度 {task.depth} 层
                        </span>
                        <span>已爬取 {task.pagesCrawled} / {task.totalPages} 页</span>
                        <span>创建于 {new Date(task.createdAt).toLocaleString('zh-CN')}</span>
                      </div>

                      {/* 进度条 */}
                      {task.status === 'running' && (
                        <div className="space-y-1.5">
                          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-300"
                              style={{ width: `${task.progress}%` }}
                            />
                          </div>
                          <p className="text-xs text-muted-foreground">爬取进度 {task.progress}%</p>
                        </div>
                      )}

                      {task.status === 'failed' && task.errorMessage && (
                        <p className="text-xs text-destructive flex items-center gap-1">
                          <AlertCircleIcon className="w-3 h-3" />
                          {task.errorMessage}
                        </p>
                      )}
                    </div>

                    {/* 操作按钮 */}
                    <div className="flex items-center gap-2 shrink-0">
                      {task.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="default"
                          className="gap-1.5 h-8"
                          onClick={() => handleStartTask(task.id)}
                        >
                          <PlayIcon className="w-3.5 h-3.5" />
                          开始
                        </Button>
                      )}
                      {task.status === 'running' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 h-8"
                          onClick={() => handlePauseTask(task.id)}
                        >
                          <PauseIcon className="w-3.5 h-3.5" />
                          暂停
                        </Button>
                      )}
                      {task.status === 'paused' && (
                        <Button
                          size="sm"
                          variant="default"
                          className="gap-1.5 h-8"
                          onClick={() => handleStartTask(task.id)}
                        >
                          <PlayIcon className="w-3.5 h-3.5" />
                          继续
                        </Button>
                      )}
                      {task.status === 'completed' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 h-8"
                          onClick={() => handleStartTask(task.id)}
                        >
                          <RotateCcwIcon className="w-3.5 h-3.5" />
                          重新爬取
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => handleDeleteTask(task.id)}
                      >
                        <Trash2Icon className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}
        </CardContent>
      </Card>
    </motion.section>
  );
};

export default WebCrawlSection;
