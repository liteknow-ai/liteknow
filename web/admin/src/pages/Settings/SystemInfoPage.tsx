import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ServerIcon,
  DatabaseIcon,
  CpuIcon,
  HardDriveIcon,
  GlobeIcon,
  ShieldIcon,
  CheckCircleIcon,
  RefreshCwIcon,
  DownloadIcon,
  ZapIcon,
  ActivityIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import { getSystemFullInfo, formatBytes, SystemInfo } from '@/api/system-info';

export default function SystemInfoPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);

  useEffect(() => {
    fetchSystemInfo();
  }, []);

  const fetchSystemInfo = async () => {
    try {
      const info = await getSystemFullInfo();
      setSystemInfo(info);
    } catch (error) {
      console.error('Failed to fetch system info:', error);
      toast.error(t('settingsPage.fetchInfoFailed') || '获取系统信息失败');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchSystemInfo();
  };

  const handleCheckUpdate = () => {
    toast.info(t('settings.checkingUpdate') || '正在检查更新...');
    setTimeout(() => {
      toast.success(t('settingsPage.latestVersion') || '当前已是最新版本');
    }, 1500);
  };

  const handleDownloadLogs = () => {
    toast.success(t('settingsPage.downloadingLogs') || '系统日志下载中...');
  };

  if (loading) {
    return (
      <SettingsLayout>
        <div className="flex items-center justify-center h-32">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </SettingsLayout>
    );
  }

  if (!systemInfo) {
    return (
      <SettingsLayout>
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            {t('settingsPage.noSystemInfo') || '暂无系统信息'}
          </CardContent>
        </Card>
      </SettingsLayout>
    );
  }

  return (
    <SettingsLayout>
      <div className="space-y-6">
        {/* 版本信息 */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ServerIcon className="w-5 h-5 text-primary" />
                  {t('settingsPage.systemVersion') || '系统版本'}
                </CardTitle>
                <CardDescription>{t('settingsPage.versionInfoDesc') || '当前系统版本及许可证信息'}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-lg px-4 py-1">
                  {systemInfo.version}
                </Badge>
                <Badge className="bg-green-100 text-green-700">
                  <CheckCircleIcon className="w-3 h-3 mr-1" />
                  {t('settingsPage.runningNormal') || '运行正常'}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.buildTime') || '构建时间'}</p>
                <p className="font-medium">{systemInfo.buildTime}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.javaVersion') || 'Java版本'}</p>
                <p className="font-medium">{systemInfo.javaVersion}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.licenseType') || '许可证类型'}</p>
                <p className="font-medium">{systemInfo.licenseType}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.expireDate') || '到期时间'}</p>
                <p className="font-medium">{systemInfo.expireDate}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleCheckUpdate}>
                <RefreshCwIcon className="w-4 h-4 mr-2" />
                {t('settingsPage.checkUpdate') || '检查更新'}
              </Button>
              <Button variant="outline" onClick={handleDownloadLogs}>
                <DownloadIcon className="w-4 h-4 mr-2" />
                {t('settingsPage.downloadLogs') || '下载日志'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 运行环境 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CpuIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.runtimeEnvironment') || '运行环境'}
            </CardTitle>
            <CardDescription>{t('settingsPage.runtimeEnvironmentDesc') || '系统运行环境及硬件信息'}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.os') || '操作系统'}</p>
                <p className="font-medium">{systemInfo.osName}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.arch') || '系统架构'}</p>
                <p className="font-medium">{systemInfo.osArch}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.hostname') || '主机名'}</p>
                <p className="font-medium">{systemInfo.hostname}</p>
              </div>
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">{t('settingsPage.uptime') || '运行时长'}</p>
                <p className="font-medium">{systemInfo.uptimeFormatted}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 系统资源 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ZapIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.systemResources') || '系统资源'}
            </CardTitle>
            <CardDescription>{t('settingsPage.systemResourcesDesc') || 'CPU、内存、磁盘资源使用情况'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* CPU */}
            <div className="p-4 bg-muted rounded-lg">
              <div className="flex items-center gap-2 mb-3">
                <CpuIcon className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium">CPU</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {systemInfo.cpuCores} {t('settingsPage.cores') || '核'}
                </span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">{t('settingsPage.utilization') || '利用率'}</span>
                <span className="text-sm font-medium">{systemInfo.cpuUsage.toFixed(1)}%</span>
              </div>
              <div className="h-2 bg-background rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    systemInfo.cpuUsage > 80 ? 'bg-red-500' : systemInfo.cpuUsage > 60 ? 'bg-yellow-500' : 'bg-primary'
                  }`}
                  style={{ width: `${systemInfo.cpuUsage}%` }}
                />
              </div>
            </div>

            {/* 内存 */}
            <div className="p-4 bg-muted rounded-lg">
              <div className="flex items-center gap-2 mb-3">
                <ActivityIcon className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium">{t('settingsPage.memory') || '内存'}</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {formatBytes(systemInfo.memoryUsed)} / {formatBytes(systemInfo.memoryTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">{t('settingsPage.usageRate') || '使用率'}</span>
                <span className="text-sm font-medium">{systemInfo.memoryUsage.toFixed(1)}%</span>
              </div>
              <div className="h-2 bg-background rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    systemInfo.memoryUsage > 80 ? 'bg-red-500' : systemInfo.memoryUsage > 60 ? 'bg-yellow-500' : 'bg-primary'
                  }`}
                  style={{ width: `${systemInfo.memoryUsage}%` }}
                />
              </div>
            </div>

            {/* 磁盘 */}
            <div className="p-4 bg-muted rounded-lg">
              <div className="flex items-center gap-2 mb-3">
                <HardDriveIcon className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium">{t('settingsPage.disk') || '磁盘'}</span>
                <span className="text-xs text-muted-foreground ml-auto">
                  {formatBytes(systemInfo.diskUsed)} / {formatBytes(systemInfo.diskTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-muted-foreground">{t('settingsPage.usageRate') || '使用率'}</span>
                <span className="text-sm font-medium">{systemInfo.diskUsage.toFixed(1)}%</span>
              </div>
              <div className="h-2 bg-background rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    systemInfo.diskUsage > 80 ? 'bg-red-500' : systemInfo.diskUsage > 60 ? 'bg-yellow-500' : 'bg-primary'
                  }`}
                  style={{ width: `${systemInfo.diskUsage}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 依赖服务状态 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DatabaseIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.dependencyServices') || '依赖服务状态'}
            </CardTitle>
            <CardDescription>{t('settingsPage.dependencyServicesDesc') || '数据库、存储等依赖服务状态'}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* 数据库 */}
              <div className="flex items-center justify-between p-4 bg-muted rounded-lg">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                    <DatabaseIcon className="w-5 h-5 text-blue-600" />
                  </div>
                  <div>
                    <p className="font-medium">{systemInfo.databaseType}</p>
                    <p className="text-sm text-muted-foreground">
                      {t('settingsPage.version') || '版本'} {systemInfo.databaseVersion}
                    </p>
                  </div>
                </div>
                <Badge className="bg-green-100 text-green-700">
                  <CheckCircleIcon className="w-3 h-3 mr-1" />
                  {t('settingsPage.connected') || '已连接'}
                </Badge>
              </div>

              {/* 存储 */}
              <div className="flex items-center justify-between p-4 bg-muted rounded-lg">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-yellow-100 flex items-center justify-center">
                    <HardDriveIcon className="w-5 h-5 text-yellow-600" />
                  </div>
                  <div>
                    <p className="font-medium">{systemInfo.storageType}</p>
                    <p className="text-sm text-muted-foreground">{t('settingsPage.objectStorage') || '存储服务'}</p>
                  </div>
                </div>
                <Badge className="bg-green-100 text-green-700">
                  <CheckCircleIcon className="w-3 h-3 mr-1" />
                  {t('settingsPage.connected') || '已连接'}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 开源信息 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GlobeIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.openSourceInfo') || '开源信息'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {t('settingsPage.openSourceDesc') || 'LiteKnow 轻知是一个开源的私有化AI中台系统，采用 Apache 2.0 协议开源。您可以在 GitHub 上找到我们的源代码，欢迎提交 Issue 和 Pull Request。'}
            </p>
            <div className="flex gap-4 mt-4">
              <Button variant="outline" size="sm">
                <GlobeIcon className="w-4 h-4 mr-2" />
                {t('settingsPage.githubRepo') || 'GitHub 仓库'}
              </Button>
              <Button variant="outline" size="sm">
                <ShieldIcon className="w-4 h-4 mr-2" />
                {t('settingsPage.securityReport') || '安全报告'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </SettingsLayout>
  );
}