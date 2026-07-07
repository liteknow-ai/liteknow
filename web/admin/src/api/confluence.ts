import { apiClient } from './axios';

export interface ConfluenceConfig {
  id: string;
  knowledgeBaseId: string;
  confluenceUrl: string;
  username: string;
  spaceKey: string;
  spaceName: string;
  syncType: 'full' | 'incremental';
  autoSync: boolean;
  syncIntervalHours: number;
  isConnected: boolean;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
  type: string;
  pageCount?: number;
}

export interface ConfluenceSyncRecord {
  id: string;
  configId: string;
  knowledgeBaseId: string;
  spaceKey: string;
  spaceName: string;
  syncType: 'full' | 'incremental';
  status: 'syncing' | 'success' | 'failed';
  pageCount: number;
  successCount: number;
  failCount: number;
  errorMessage?: string;
  startedAt: string;
  completedAt?: string;
  createdAt: string;
}

export interface ConfluenceConnectionDTO {
  url: string;
  username: string;
  apiToken: string;
}

export interface ConfluenceConfigDTO {
  url: string;
  username: string;
  apiToken: string;
  spaceKey: string;
  syncType: 'full' | 'incremental';
  autoSync: boolean;
  syncInterval: number;
}

export interface SyncRequestDTO {
  syncType: 'full' | 'incremental';
}

// 测试 Confluence 连接
export async function testConfluenceConnection(data: ConfluenceConnectionDTO): Promise<boolean> {
  const response = await apiClient.post<boolean>('/knowledge/confluence/test-connection', data);
  return response.data;
}

// 获取 Confluence 空间列表
export async function getConfluenceSpaces(data: ConfluenceConnectionDTO): Promise<ConfluenceSpace[]> {
  const response = await apiClient.post<ConfluenceSpace[]>('/knowledge/confluence/spaces', data);
  return response.data;
}

// 保存 Confluence 配置
export async function saveConfluenceConfig(kbId: string, data: ConfluenceConfigDTO): Promise<ConfluenceConfig> {
  const response = await apiClient.post<ConfluenceConfig>(`/knowledge/confluence/config/${kbId}`, data);
  return response.data;
}

// 获取 Confluence 配置
export async function getConfluenceConfig(kbId: string): Promise<ConfluenceConfig | null> {
  const response = await apiClient.get<ConfluenceConfig>(`/knowledge/confluence/config/${kbId}`);
  return response.data;
}

// 开始同步
export async function startConfluenceSync(kbId: string, data: SyncRequestDTO): Promise<ConfluenceSyncRecord> {
  const response = await apiClient.post<ConfluenceSyncRecord>(`/knowledge/confluence/sync/${kbId}`, data);
  return response.data;
}

// 获取同步记录
export async function getConfluenceSyncRecords(kbId: string): Promise<ConfluenceSyncRecord[]> {
  const response = await apiClient.get<ConfluenceSyncRecord[]>(`/knowledge/confluence/sync-records/${kbId}`);
  return response.data;
}