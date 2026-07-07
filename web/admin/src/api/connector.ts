import { get, post, put, del, PageResult } from './axios';

export interface Connector {
  id: string;
  name: string;
  type: string;
  description: string;
  status: 'connected' | 'disconnected' | 'error';
  config: Record<string, any>;
  syncStatus: 'synced' | 'syncing' | 'failed' | '';
  lastSyncTime: string;
  creatorId: string;
  createTime: string;
  updateTime: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
}

export interface ConnectorCreateDTO {
  name: string;
  type: string;
  description?: string;
  config: Record<string, any>;
}

export interface ConnectorUpdateDTO {
  name?: string;
  description?: string;
  config?: Record<string, any>;
}

/**
 * Connector Types supported by the system
 */
export const CONNECTOR_TYPES = [
  { id: 'ldap', name: 'LDAP/AD域', icon: 'LDAP', color: 'blue', category: 'auth' },
  { id: 'wechat', name: '企业微信', icon: 'WeChat', color: 'green', category: 'auth' },
  { id: 'dingtalk', name: '钉钉', icon: 'DingTalk', color: 'blue', category: 'auth' },
  { id: 'feishu', name: '飞书', icon: 'Feishu', color: 'cyan', category: 'auth' },
  { id: 'database', name: '数据库', icon: 'Database', color: 'purple', category: 'data' },
  { id: 'api', name: '外部API', icon: 'Api', color: 'orange', category: 'data' },
  { id: 'knowledge', name: '知识库', icon: 'Knowledge', color: 'indigo', category: 'knowledge' },
] as const;

/**
 * Get connector list with pagination
 */
export async function listConnectors(page: number = 1, size: number = 20): Promise<PageResult<Connector>> {
  return get<PageResult<Connector>>('/connector', { page, size });
}

/**
 * Get connector detail
 */
export async function getConnector(connectorId: string): Promise<Connector> {
  return get<Connector>(`/connector/${connectorId}`);
}

/**
 * Create a new connector
 */
export async function createConnector(data: ConnectorCreateDTO): Promise<Connector> {
  return post<Connector>('/connector', data);
}

/**
 * Update a connector
 */
export async function updateConnector(connectorId: string, data: ConnectorUpdateDTO): Promise<Connector> {
  return put<Connector>(`/connector/${connectorId}`, data);
}

/**
 * Delete a connector
 */
export async function deleteConnector(connectorId: string): Promise<void> {
  return del<void>(`/connector/${connectorId}`);
}

/**
 * Test connector connection
 */
export async function testConnection(connectorId: string): Promise<ConnectionTestResult> {
  return post<ConnectionTestResult>(`/connector/${connectorId}/test`);
}

/**
 * Sync data from connector
 */
export async function syncData(connectorId: string): Promise<void> {
  return post<void>(`/connector/${connectorId}/sync`);
}