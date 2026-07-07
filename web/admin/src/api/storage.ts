import { get, post, del } from './axios';

export interface StorageConfig {
  storageType: string;
  storageTypeDisplay: string;
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  localPath: string;
  totalSpace: number;
  usedSpace: number;
  freeSpace: number;
  usagePercent: number;
  documentCount: number;
  totalFileSize: number;
  status: string;
  statusMessage: string;
}

export interface StorageSettings {
  storageType: string;
  autoBackup: string;
  backupCycle: string;
  retentionCount: string;
  fileSizeLimit: string;
}

export interface BackupRecord {
  id: string;
  name: string;
  type: 'manual' | 'automatic';
  size: number;
  sizeFormatted: string;
  createdAt: string;
  status: 'success' | 'failed' | 'in_progress';
  description: string;
  path: string;
}

export interface CleanupStats {
  tempFiles: number;
  expiredDocuments: number;
  oldVersions: number;
  orphanFiles: number;
  estimatedSize: number;
}

/** 获取存储配置 */
export async function getStorageConfig(): Promise<StorageConfig> {
  return get<StorageConfig>('/storage/config');
}

/** 获取存储设置 */
export async function getStorageSettings(): Promise<StorageSettings> {
  return get<StorageSettings>('/storage/settings');
}

/** 保存存储设置 */
export async function saveStorageSettings(settings: Partial<StorageSettings>): Promise<void> {
  return post<void>('/storage/settings', settings);
}

/** 获取备份列表 */
export async function getBackupList(): Promise<BackupRecord[]> {
  return get<BackupRecord[]>('/storage/backups');
}

/** 创建备份 */
export async function createBackup(description?: string): Promise<BackupRecord> {
  return post<BackupRecord>('/storage/backup', null, { params: { description } });
}

/** 删除备份 */
export async function deleteBackup(id: string): Promise<void> {
  return del<void>(`/storage/backup/${id}`);
}

/** 获取清理统计 */
export async function getCleanupStats(): Promise<CleanupStats> {
  return get<CleanupStats>('/storage/cleanup/stats');
}

/** 执行清理 */
export async function executeCleanup(options: { tempFiles?: boolean; expiredDocuments?: boolean }): Promise<{ cleanedSize: number; cleanedSizeFormatted: string; cleanedAt: string }> {
  return post('/storage/cleanup', options);
}

/** 格式化字节大小 */
export function formatBytes(bytes: number, decimals: number = 2): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}