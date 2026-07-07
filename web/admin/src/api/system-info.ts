import { get } from './axios';

export interface SystemInfo {
  // 版本信息
  version: string;
  buildTime: string;
  javaVersion: string;
  springVersion: string;

  // 许可证信息
  licenseType: string;
  licenseStatus: string;
  expireDate: string;

  // 运行环境
  osName: string;
  osVersion: string;
  osArch: string;
  hostname: string;
  uptimeMillis: number;
  uptimeFormatted: string;

  // 统计数据
  userCount: number;
  knowledgeBaseCount: number;
  documentCount: number;
  conversationCount: number;
  agentCount: number;

  // 系统资源
  cpuUsage: number;
  cpuCores: number;
  memoryUsage: number;
  memoryTotal: number;
  memoryUsed: number;
  diskUsage: number;
  diskTotal: number;
  diskUsed: number;

  // 数据库信息
  databaseType: string;
  databaseVersion: string;
  databaseStatus: string;

  // 存储信息
  storageType: string;
  storageStatus: string;
}

/** 获取完整系统信息 */
export async function getSystemFullInfo(): Promise<SystemInfo> {
  return get<SystemInfo>('/system/full-info');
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