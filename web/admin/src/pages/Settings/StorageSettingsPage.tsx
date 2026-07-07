import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  HardDriveIcon,
  CloudIcon,
  DatabaseIcon,
  ArchiveIcon,
  Trash2Icon,
  RefreshCwIcon,
  DownloadIcon,
  PlusIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  ServerIcon,
  FolderIcon,
  FileIcon,
  SettingsIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import {
  getStorageConfig,
  getStorageSettings,
  saveStorageSettings,
  getBackupList,
  createBackup,
  deleteBackup,
  getCleanupStats,
  executeCleanup,
  formatBytes,
  StorageConfig,
  StorageSettings,
  BackupRecord,
  CleanupStats,
} from '@/api/storage';

export default function StorageSettingsPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // 存储配置
  const [storageConfig, setStorageConfig] = useState<StorageConfig | null>(null);
  const [storageSettings, setStorageSettings] = useState<StorageSettings>({
    storageType: 'local',
    autoBackup: 'true',
    backupCycle: 'daily',
    retentionCount: '7',
    fileSizeLimit: '100',
  });

  // 备份列表
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [creatingBackup, setCreatingBackup] = useState(false);

  // 清理统计
  const [cleanupStats, setCleanupStats] = useState<CleanupStats | null>(null);
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupOptions, setCleanupOptions] = useState({ tempFiles: false, expiredDocuments: false });

  // 设置开关
  const [autoBackup, setAutoBackup] = useState(true);

  // 初始加载提示状态
  const [initialLoad, setInitialLoad] = useState(true);

  useEffect(() => {
    // 不自动加载，用户手动刷新
  }, []);

  const fetchData = async () => {
    setLoading(true);
    setInitialLoad(false);
    try {
      const [config, settings, backupList, cleanup] = await Promise.all([
        getStorageConfig(),
        getStorageSettings(),
        getBackupList(),
        getCleanupStats(),
      ]);

      if (config) setStorageConfig(config);
      if (settings) {
        setStorageSettings(settings);
        setAutoBackup(settings.autoBackup === 'true');
      }
      if (backupList) setBackups(backupList);
      if (cleanup) setCleanupStats(cleanup);
    } catch (error) {
      console.error('Failed to fetch storage data:', error);
      toast.error(t('storage.fetchConfigFailed') || '获取存储信息失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      await saveStorageSettings({
        ...storageSettings,
        autoBackup: autoBackup ? 'true' : 'false',
      });
      toast.success(t('storage.configSaved') || '存储设置已保存');
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast.error(t('storage.saveConfigFailed') || '保存设置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      const result = await createBackup('手动创建备份');
      if (result && result.status === 'success') {
        toast.success(t('storage.backupCreated') || '备份创建成功');
        fetchData();
      } else {
        toast.error(t('storage.backupCreateFailed') || '备份创建失败');
      }
    } catch (error) {
      console.error('Failed to create backup:', error);
      toast.error(t('storage.backupCreateFailed') || '备份创建失败');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDeleteBackup = async (id: string) => {
    try {
      await deleteBackup(id);
      toast.success(t('storage.backupDeleted') || '备份已删除');
      fetchData();
    } catch (error) {
      console.error('Failed to delete backup:', error);
      toast.error(t('storage.backupDeleteFailed') || '删除备份失败');
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const result = await executeCleanup(cleanupOptions);
      if (result) {
        toast.success(`${t('storage.cleanupSuccess') || '清理完成'}: ${result.cleanedSizeFormatted}`);
        setCleanupDialogOpen(false);
        fetchData();
      }
    } catch (error) {
      console.error('Failed to cleanup:', error);
      toast.error(t('storage.cleanupFailed') || '清理失败');
    } finally {
      setCleaning(false);
    }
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

  // 初始状态提示用户点击刷新
  if (initialLoad) {
    return (
      <SettingsLayout>
        <div className="flex flex-col items-center justify-center h-64 gap-4">
          <HardDriveIcon className="w-12 h-12 text-muted-foreground" />
          <p className="text-muted-foreground">{t('storage.clickToLoad') || '点击刷新按钮加载存储信息'}</p>
          <Button onClick={fetchData}>
            <RefreshCwIcon className="w-4 h-4 mr-2" />
            {t('common.refresh') || '刷新'}
          </Button>
        </div>
      </SettingsLayout>
    );
  }

  return (
    <SettingsLayout>
      <div className="space-y-6">
        {/* 存储概览 */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <HardDriveIcon className="w-5 h-5 text-primary" />
                  {t('storage.storageOverview') || '存储概览'}
                </CardTitle>
                <CardDescription>{t('storage.storageOverviewDesc') || '当前存储状态和空间使用情况'}</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={fetchData}>
                <RefreshCwIcon className="w-4 h-4 mr-1" />
                {t('common.refresh') || '刷新'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 存储状态 */}
            <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${
                  storageConfig?.status === 'connected' ? 'bg-green-100' : 'bg-red-100'
                }`}>
                  {storageConfig?.status === 'connected' ? (
                    <CheckCircleIcon className="w-6 h-6 text-green-600" />
                  ) : (
                    <AlertCircleIcon className="w-6 h-6 text-red-600" />
                  )}
                </div>
                <div>
                  <p className="font-medium">{t(storageConfig?.storageTypeDisplay) || '本地存储'}</p>
                  <p className="text-sm text-muted-foreground">
                    {t(storageConfig?.statusMessage) || '存储正常运行'}
                  </p>
                </div>
              </div>
              <Badge variant={storageConfig?.status === 'connected' ? 'default' : 'destructive'}>
                {storageConfig?.status === 'connected' ? (t('storage.connected') || '已连接') : (t('storage.disconnected') || '未连接')}
              </Badge>
            </div>

            {/* 存储空间使用 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label className="text-base">{t('storage.usedSpace') || '存储空间使用'}</Label>
                <span className="text-sm font-medium">
                  {formatBytes(storageConfig?.usedSpace || 0)} / {formatBytes(storageConfig?.totalSpace || 0)}
                </span>
              </div>
              <Progress value={storageConfig?.usagePercent || 0} className="h-4" />
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>{t('storage.usedSpace') || '已使用'} {(storageConfig?.usagePercent || 0).toFixed(1)}%</span>
                <span>{t('storage.freeSpace') || '可用'} {formatBytes(storageConfig?.freeSpace || 0)}</span>
              </div>
            </div>

            {/* 文件统计 */}
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 border rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <FileIcon className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{t('storage.documentCount') || '文档数量'}</span>
                </div>
                <p className="text-2xl font-bold">{storageConfig?.documentCount || 0}</p>
              </div>
              <div className="p-4 border rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <FolderIcon className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{t('storage.totalFileSize') || '文件总大小'}</span>
                </div>
                <p className="text-2xl font-bold">{formatBytes(storageConfig?.totalFileSize || 0)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 对象存储配置 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CloudIcon className="w-5 h-5 text-primary" />
              {t('storage.objectStorage') || '对象存储'}
            </CardTitle>
            <CardDescription>{t('storage.objectStorageDesc') || '配置S3兼容对象存储服务（MinIO/OSS/COS等）'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 存储类型 */}
            <div className="space-y-2">
              <Label>{t('storage.storageType') || '存储类型'}</Label>
              <Select
                value={storageSettings.storageType}
                onValueChange={(v) => setStorageSettings({ ...storageSettings, storageType: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">
                    <div className="flex items-center gap-2">
                      <ServerIcon className="w-4 h-4" />
                      {t('storage.localStorage') || '本地存储'}
                    </div>
                  </SelectItem>
                  <SelectItem value="minio">
                    <div className="flex items-center gap-2">
                      <HardDriveIcon className="w-4 h-4" />
                      MinIO
                    </div>
                  </SelectItem>
                  <SelectItem value="oss">
                    <div className="flex items-center gap-2">
                      <CloudIcon className="w-4 h-4" />
                      {t('storage.ossStorage') || '阿里云 OSS'}
                    </div>
                  </SelectItem>
                  <SelectItem value="cos">
                    <div className="flex items-center gap-2">
                      <CloudIcon className="w-4 h-4" />
                      {t('storage.cosStorage') || '腾讯云 COS'}
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 文件大小限制 */}
            <div className="space-y-2">
              <Label>{t('storage.fileSizeLimit') || '文件大小限制 (MB)'}</Label>
              <Input
                type="number"
                value={storageSettings.fileSizeLimit}
                onChange={(e) => setStorageSettings({ ...storageSettings, fileSizeLimit: e.target.value })}
              />
            </div>

            <div className="h-px bg-border" />

            {/* 自动备份 */}
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('storage.autoBackup') || '自动备份'}</p>
                <p className="text-sm text-muted-foreground">
                  {t('storage.autoBackupDesc') || '按设定周期自动备份数据库和文件'}
                </p>
              </div>
              <Switch checked={autoBackup} onCheckedChange={setAutoBackup} />
            </div>

            {autoBackup && (
              <div className="grid grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                <div className="space-y-2">
                  <Label>{t('storage.backupCycle') || '备份周期'}</Label>
                  <Select
                    value={storageSettings.backupCycle}
                    onValueChange={(v) => setStorageSettings({ ...storageSettings, backupCycle: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hourly">{t('storage.hourly') || '每小时'}</SelectItem>
                      <SelectItem value="daily">{t('storage.daily') || '每天'}</SelectItem>
                      <SelectItem value="weekly">{t('storage.weekly') || '每周'}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{t('storage.retentionCount') || '保留数量'}</Label>
                  <Input
                    type="number"
                    value={storageSettings.retentionCount}
                    onChange={(e) => setStorageSettings({ ...storageSettings, retentionCount: e.target.value })}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button onClick={handleSaveSettings} disabled={saving}>
                {saving ? (t('common.saving') || '保存中...') : (t('common.save') || '保存')}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 备份管理 */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ArchiveIcon className="w-5 h-5 text-primary" />
                  {t('storage.backupManagement') || '备份管理'}
                </CardTitle>
                <CardDescription>{t('storage.backupManagementDesc') || '查看和管理系统备份'}</CardDescription>
              </div>
              <Button onClick={handleCreateBackup} disabled={creatingBackup}>
                <PlusIcon className="w-4 h-4 mr-1" />
                {creatingBackup ? (t('storage.creating') || '创建中...') : (t('storage.createBackup') || '创建备份')}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {backups.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <ArchiveIcon className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>{t('storage.noBackups') || '暂无备份记录'}</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('storage.backupName') || '备份名称'}</TableHead>
                    <TableHead>{t('storage.backupType') || '类型'}</TableHead>
                    <TableHead>{t('storage.backupSize') || '大小'}</TableHead>
                    <TableHead>{t('storage.backupTime') || '创建时间'}</TableHead>
                    <TableHead>{t('storage.backupStatus') || '状态'}</TableHead>
                    <TableHead className="w-[80px]">{t('common.action') || '操作'}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {backups.map((backup) => (
                    <TableRow key={backup.id}>
                      <TableCell className="font-medium">{backup.name}</TableCell>
                      <TableCell>
                        <Badge variant={backup.type === 'manual' ? 'default' : 'secondary'}>
                          {backup.type === 'manual' ? (t('storage.manual') || '手动') : (t('storage.auto') || '自动')}
                        </Badge>
                      </TableCell>
                      <TableCell>{backup.sizeFormatted}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {backup.createdAt ? new Date(backup.createdAt).toLocaleString('zh-CN') : '-'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={backup.status === 'success' ? 'default' : 'destructive'}>
                          {backup.status === 'success' ? (t('storage.success') || '成功') : (t('storage.failed') || '失败')}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" className="h-6 w-6">
                            <DownloadIcon className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-destructive"
                            onClick={() => handleDeleteBackup(backup.id)}
                          >
                            <Trash2Icon className="w-4 h-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* 数据清理 */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Trash2Icon className="w-5 h-5 text-primary" />
                  {t('storage.dataCleanup') || '数据清理'}
                </CardTitle>
                <CardDescription>{t('storage.dataCleanupDesc') || '清理无用数据释放存储空间'}</CardDescription>
              </div>
              <Button variant="outline" onClick={() => setCleanupDialogOpen(true)}>
                <Trash2Icon className="w-4 h-4 mr-1" />
                {t('storage.executeCleanup') || '开始清理'}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 border rounded-lg text-center">
                <FileIcon className="w-5 h-5 text-muted-foreground mx-auto mb-2" />
                <p className="text-2xl font-bold">{cleanupStats?.tempFiles || 0}</p>
                <p className="text-xs text-muted-foreground">{t('storage.tempFiles') || '临时文件'}</p>
              </div>
              <div className="p-4 border rounded-lg text-center">
                <ClockIcon className="w-5 h-5 text-muted-foreground mx-auto mb-2" />
                <p className="text-2xl font-bold">{cleanupStats?.expiredDocuments || 0}</p>
                <p className="text-xs text-muted-foreground">{t('storage.expiredDocuments') || '过期文档'}</p>
              </div>
              <div className="p-4 border rounded-lg text-center">
                <DatabaseIcon className="w-5 h-5 text-muted-foreground mx-auto mb-2" />
                <p className="text-2xl font-bold">{cleanupStats?.oldVersions || 0}</p>
                <p className="text-xs text-muted-foreground">{t('storage.oldVersions') || '旧版本'}</p>
              </div>
              <div className="p-4 border rounded-lg text-center bg-green-50">
                <HardDriveIcon className="w-5 h-5 text-green-600 mx-auto mb-2" />
                <p className="text-2xl font-bold text-green-600">
                  {formatBytes(cleanupStats?.estimatedSize || 0)}
                </p>
                <p className="text-xs text-muted-foreground">{t('storage.estimatedSize') || '可清理'}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 清理确认对话框 */}
        <Dialog open={cleanupDialogOpen} onOpenChange={setCleanupDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('storage.cleanupConfirm') || '确认清理'}</DialogTitle>
              <DialogDescription>
                {t('storage.cleanupWarning') || '请选择要清理的数据类型，清理后无法恢复'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div>
                  <p className="font-medium">{t('storage.tempFiles') || '临时文件'}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('storage.tempFilesDesc') || '上传和处理过程中的临时文件'}
                  </p>
                </div>
                <Switch
                  checked={cleanupOptions.tempFiles}
                  onCheckedChange={(v) => setCleanupOptions({ ...cleanupOptions, tempFiles: v })}
                />
              </div>
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div>
                  <p className="font-medium">{t('storage.expiredDocuments') || '过期文档'}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('storage.expiredDocumentsDesc') || '已标记删除超过保留期的文档'}
                  </p>
                </div>
                <Switch
                  checked={cleanupOptions.expiredDocuments}
                  onCheckedChange={(v) => setCleanupOptions({ ...cleanupOptions, expiredDocuments: v })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCleanupDialogOpen(false)}>
                {t('common.cancel') || '取消'}
              </Button>
              <Button
                variant="destructive"
                onClick={handleCleanup}
                disabled={cleaning || (!cleanupOptions.tempFiles && !cleanupOptions.expiredDocuments)}
              >
                {cleaning ? (t('common.loading') || '清理中...') : (t('common.confirm') || '确认清理')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </SettingsLayout>
  );
}