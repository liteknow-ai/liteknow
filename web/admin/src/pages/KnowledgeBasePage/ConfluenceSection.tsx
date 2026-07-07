import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  GlobeIcon,
  LinkIcon,
  RefreshCwIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  Loader2Icon,
  SettingsIcon,
  DatabaseIcon,
  ClockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from 'sonner';
import {
  testConfluenceConnection,
  getConfluenceSpaces,
  saveConfluenceConfig,
  getConfluenceConfig,
  startConfluenceSync,
  getConfluenceSyncRecords,
  ConfluenceSpace,
  ConfluenceSyncRecord,
} from '@/api/confluence';

// Confluence 空间类型
interface IConfluenceSpace {
  id: string;
  key: string;
  name: string;
  type: 'global' | 'personal';
  description?: string;
  pageCount: number;
}

// 同步记录类型
interface ISyncRecord {
  id: string;
  spaceId: string;
  spaceName: string;
  syncType: 'full' | 'incremental';
  status: 'success' | 'failed' | 'syncing';
  pageCount: number;
  successCount: number;
  failCount: number;
  startedAt: string;
  completedAt?: string;
  errorMessage?: string;
}

interface IConfluenceSectionProps {
  kbId?: string;
}

const ConfluenceSection: React.FC<IConfluenceSectionProps> = ({ kbId }) => {
  const { t } = useTranslation();
  // 连接配置状态
  const [confluenceUrl, setConfluenceUrl] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [apiToken, setApiToken] = React.useState('');
  const [isConnected, setIsConnected] = React.useState(false);
  const [isConnecting, setIsConnecting] = React.useState(false);

  // 同步配置状态
  const [selectedSpace, setSelectedSpace] = React.useState<string>('');
  const [selectedSpaceName, setSelectedSpaceName] = React.useState<string>('');
  const [syncType, setSyncType] = React.useState<'full' | 'incremental'>('incremental');
  const [autoSync, setAutoSync] = React.useState(false);
  const [syncInterval, setSyncInterval] = React.useState('24');
  const [isSyncing, setIsSyncing] = React.useState(false);

  // 展开状态
  const [showConfig, setShowConfig] = React.useState(true);
  const [showSyncHistory, setShowSyncHistory] = React.useState(true);

  // 空间列表
  const [spaces, setSpaces] = React.useState<IConfluenceSpace[]>([]);
  const [syncRecords, setSyncRecords] = React.useState<ISyncRecord[]>([]);

  // 加载已有配置
  React.useEffect(() => {
    if (kbId) {
      getConfluenceConfig(kbId).then(config => {
        if (config) {
          setConfluenceUrl(config.confluenceUrl);
          setUsername(config.username);
          setSelectedSpace(config.spaceKey);
          setSelectedSpaceName(config.spaceName || '');
          setSyncType(config.syncType);
          setAutoSync(config.autoSync);
          setSyncInterval(String(config.syncIntervalHours));
          setIsConnected(config.isConnected);
        }
      }).catch(() => {});

      getConfluenceSyncRecords(kbId).then(records => {
        setSyncRecords(records.map(r => ({
          id: r.id,
          spaceId: r.spaceKey,
          spaceName: r.spaceName,
          syncType: r.syncType,
          status: r.status,
          pageCount: r.pageCount,
          successCount: r.successCount,
          failCount: r.failCount,
          startedAt: r.startedAt,
          completedAt: r.completedAt,
          errorMessage: r.errorMessage,
        })));
      }).catch(() => {});
    }
  }, [kbId]);

  // 测试连接
  const handleTestConnection = async () => {
    if (!confluenceUrl || !username || !apiToken) {
      toast.error('请填写完整的连接信息');
      return;
    }

    setIsConnecting(true);
    try {
      const success = await testConfluenceConnection({
        url: confluenceUrl,
        username,
        apiToken,
      });

      if (success) {
        setIsConnected(true);
        toast.success('连接成功');

        // 获取空间列表
        const spaceList = await getConfluenceSpaces({
          url: confluenceUrl,
          username,
          apiToken,
        });
        setSpaces(spaceList.map(s => ({
          id: s.key,
          key: s.key,
          name: s.name,
          type: s.type as 'global' | 'personal',
          pageCount: s.pageCount || 0,
        })));
      } else {
        toast.error('连接失败，请检查地址和凭证');
      }
    } catch (error) {
      toast.error('连接测试失败');
    } finally {
      setIsConnecting(false);
    }
  };

  // 开始同步
  const handleStartSync = async () => {
    if (!selectedSpace) {
      toast.error('请选择要同步的空间');
      return;
    }

    if (!kbId) {
      toast.error('请先选择知识库');
      return;
    }

    setIsSyncing(true);

    try {
      // 先保存配置
      await saveConfluenceConfig(kbId, {
        url: confluenceUrl,
        username,
        apiToken,
        spaceKey: selectedSpace,
        syncType,
        autoSync,
        syncInterval: parseInt(syncInterval),
      });

      // 开始同步
      const record = await startConfluenceSync(kbId, { syncType });

      toast.success(`同步完成，成功 ${record.successCount} 页，失败 ${record.failCount} 页`);

      // 添加到同步记录
      setSyncRecords(prev => [{
        id: record.id,
        spaceId: record.spaceKey,
        spaceName: record.spaceName,
        syncType: record.syncType,
        status: record.status,
        pageCount: record.pageCount,
        successCount: record.successCount,
        failCount: record.failCount,
        startedAt: record.startedAt,
        completedAt: record.completedAt,
        errorMessage: record.errorMessage,
      }, ...prev]);

      // 刷新同步记录列表
      getConfluenceSyncRecords(kbId).then(records => {
        setSyncRecords(records.map(r => ({
          id: r.id,
          spaceId: r.spaceKey,
          spaceName: r.spaceName,
          syncType: r.syncType,
          status: r.status,
          pageCount: r.pageCount,
          successCount: r.successCount,
          failCount: r.failCount,
          startedAt: r.startedAt,
          completedAt: r.completedAt,
          errorMessage: r.errorMessage,
        })));
      });
    } catch (error) {
      toast.error('同步失败');
    } finally {
      setIsSyncing(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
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

  return (
    <motion.section
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 连接配置卡片 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader
            className="cursor-pointer hover:bg-muted/50 transition-colors"
            onClick={() => setShowConfig(!showConfig)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <GlobeIcon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">Confluence 连接配置</CardTitle>
                  <CardDescription>配置 Confluence Wiki 服务器连接信息</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {isConnected && (
                  <Badge variant="default" className="gap-1 bg-success hover:bg-success">
                    <CheckCircleIcon className="w-3 h-3" />
                    已连接
                  </Badge>
                )}
                {showConfig ? (
                  <ChevronDownIcon className="w-5 h-5 text-muted-foreground" />
                ) : (
                  <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
                )}
              </div>
            </div>
          </CardHeader>
          {showConfig && (
            <CardContent className="space-y-4">
              <Separator />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="confluence-url">Confluence 地址</Label>
                  <div className="relative">
                    <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      id="confluence-url"
                      placeholder="https://your-domain.atlassian.net/wiki"
                      value={confluenceUrl}
                      onChange={(e) => setConfluenceUrl(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="username">用户名 / 邮箱</Label>
                  <Input
                    id="username"
                    placeholder="admin@example.com"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="api-token">API Token</Label>
                  <Input
                    id="api-token"
                    type="password"
                    placeholder="请输入 API Token"
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    在 Confluence 个人设置中生成 API Token，用于身份验证
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  onClick={handleTestConnection}
                  disabled={isConnecting}
                  className="gap-2"
                >
                  {isConnecting ? (
                    <>
                      <Loader2Icon className="w-4 h-4 animate-spin" />
                      连接中...
                    </>
                  ) : (
                    <>
                      <LinkIcon className="w-4 h-4" />
                      测试连接
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          )}
        </Card>
      </motion.div>

      {/* 同步配置卡片 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <DatabaseIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-lg">文档同步配置</CardTitle>
                <CardDescription>选择要同步的空间并配置同步策略</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {!isConnected && (
              <Alert variant="warning">
                <AlertCircleIcon className="w-4 h-4" />
                <AlertDescription>
                  请先完成 Confluence 连接配置并测试连接成功
                </AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>选择空间</Label>
                <Select
                  value={selectedSpace}
                  onValueChange={setSelectedSpace}
                  disabled={!isConnected}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="请选择要同步的空间" />
                  </SelectTrigger>
                  <SelectContent>
                    {spaces.map((space) => (
                      <SelectItem key={space.id} value={space.id}>
                        <div className="flex items-center gap-2">
                          <span>{space.name}</span>
                          <Badge variant="outline" className="text-xs">
                            {space.pageCount} 页
                          </Badge>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>同步类型</Label>
                <Select
                  value={syncType}
                  onValueChange={(v) => setSyncType(v as 'full' | 'incremental')}
                  disabled={!isConnected}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="incremental">增量同步（仅同步更新）</SelectItem>
                    <SelectItem value="full">全量同步（重新同步所有文档）</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-4">
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>自动同步</Label>
                  <p className="text-sm text-muted-foreground">
                    定期自动从 Confluence 同步最新文档
                  </p>
                </div>
                <Switch
                  checked={autoSync}
                  onCheckedChange={setAutoSync}
                  disabled={!isConnected}
                />
              </div>

              {autoSync && (
                <div className="space-y-2">
                  <Label>同步间隔</Label>
                  <Select
                    value={syncInterval}
                    onValueChange={setSyncInterval}
                    disabled={!isConnected}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">每 1 小时</SelectItem>
                      <SelectItem value="6">每 6 小时</SelectItem>
                      <SelectItem value="12">每 12 小时</SelectItem>
                      <SelectItem value="24">每 24 小时</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedSpace('');
                  setSyncType('incremental');
                }}
                disabled={!isConnected}
              >
                重置配置
              </Button>
              <Button
                onClick={handleStartSync}
                disabled={!isConnected || !selectedSpace || isSyncing}
                className="gap-2"
              >
                {isSyncing ? (
                  <>
                    <Loader2Icon className="w-4 h-4 animate-spin" />
                    同步中...
                  </>
                ) : (
                  <>
                    <RefreshCwIcon className="w-4 h-4" />
                    开始同步
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 同步历史卡片 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader
            className="cursor-pointer hover:bg-muted/50 transition-colors"
            onClick={() => setShowSyncHistory(!showSyncHistory)}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <ClockIcon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">同步历史</CardTitle>
                  <CardDescription>查看文档同步记录</CardDescription>
                </div>
              </div>
              {showSyncHistory ? (
                <ChevronDownIcon className="w-5 h-5 text-muted-foreground" />
              ) : (
                <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
              )}
            </div>
          </CardHeader>
          {showSyncHistory && (
            <CardContent>
              <Separator className="mb-4" />
              {syncRecords.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                  <ClockIcon className="w-12 h-12 mb-3 text-muted" />
                  <p className="text-sm">暂无同步记录</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {syncRecords.map((record) => (
                    <div
                      key={record.id}
                      className="flex items-center justify-between p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            record.status === 'success'
                              ? 'bg-success/10'
                              : record.status === 'failed'
                              ? 'bg-destructive/10'
                              : 'bg-warning/10'
                          }`}
                        >
                          {record.status === 'success' ? (
                            <CheckCircleIcon className="w-4 h-4 text-success" />
                          ) : record.status === 'failed' ? (
                            <AlertCircleIcon className="w-4 h-4 text-destructive" />
                          ) : (
                            <Loader2Icon className="w-4 h-4 text-warning animate-spin" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium">{record.spaceName}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span>{record.startedAt}</span>
                            <span>·</span>
                            <span>{record.syncType === 'full' ? '全量同步' : '增量同步'}</span>
                            <span>·</span>
                            <span>{record.pageCount} 页</span>
                            <span>·</span>
                            <span>成功 {record.successCount}</span>
                            <span>·</span>
                            <span>失败 {record.failCount}</span>
                          </div>
                          {record.errorMessage && (
                            <p className="text-xs text-destructive mt-1">{record.errorMessage}</p>
                          )}
                        </div>
                      </div>
                      <Badge
                        variant={
                          record.status === 'success'
                            ? 'default'
                            : record.status === 'failed'
                            ? 'destructive'
                            : 'secondary'
                        }
                        className={
                          record.status === 'success'
                            ? 'bg-success hover:bg-success'
                            : ''
                        }
                      >
                        {record.status === 'success'
                          ? '成功'
                          : record.status === 'failed'
                          ? '失败'
                          : '同步中'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          )}
        </Card>
      </motion.div>
    </motion.section>
  );
};

export default ConfluenceSection;
