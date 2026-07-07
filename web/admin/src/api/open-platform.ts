import { apiClient, get, post, put, del } from './axios';

export interface OpenPlatformConfig {
  id: string;
  platformType: 'feishu' | 'wecom' | 'wechat' | 'dingtalk';
  appId: string;
  appSecret?: string;
  corpId?: string;
  agentId?: string;
  webhookUrl?: string;
  token?: string;
  encodingAESKey?: string;
  status: 'connected' | 'disconnected' | 'error';
  enabled: number;
  securityLevel?: 'low' | 'medium' | 'high';
  requireAudit?: number;
  maxResponseLength?: number;
  allowedContentTypes?: string;
  extraConfig?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OpenPlatformConfigDTO {
  appId?: string;
  appSecret?: string;
  corpId?: string;
  agentId?: string;
  token?: string;
  encodingAESKey?: string;
  miniProgramAppId?: string;
  miniProgramSecret?: string;
  enabled?: number;
  securityLevel?: string;
  requireAudit?: number;
  maxResponseLength?: number;
  allowedContentTypes?: string;
}

export interface OpenPlatformApiKey {
  id: string;
  name: string;
  apiKey: string;
  enabled: number;
  expireTime?: string;
  totalCalls: number;
  monthlyCalls: number;
  createdAt?: string;
}

export interface OpenPlatformApiKeyDTO {
  name: string;
  enabled?: number;
  expireTime?: string;
}

export interface ExternalCapability {
  id: string;
  type: 'agent' | 'knowledge' | 'workflow';
  name: string;
  description?: string;
  sourceId: number;
  endpoint: string;
  accessKey: string;
  channels: string;
  status: 'active' | 'inactive';
  allowAnonymous: number;
  rateLimit: number;
  responseMode: 'sync' | 'async';
  timeout: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExternalCapabilityDTO {
  type: 'agent' | 'knowledge' | 'workflow';
  name: string;
  description?: string;
  sourceId: number;
  channels?: string[];
  allowAnonymous?: number;
  rateLimit?: number;
  responseMode?: 'sync' | 'async';
  timeout?: number;
}

export interface OpenPlatformAccessLog {
  id: string;
  accessTime: string;
  platform: string;
  userType: 'internal' | 'external';
  userId?: string;
  userName?: string;
  action: string;
  resourceId?: string;
  resourceName?: string;
  requestContent?: string;
  responseContent?: string;
  status: string;
  duration: number;
  isSensitive: number;
}

// =========== 平台配置 API ===========

export async function getAllPlatformConfigs(): Promise<OpenPlatformConfig[]> {
  return get<OpenPlatformConfig[]>('/open-platform/platforms');
}

export async function getPlatformConfig(platformType: string): Promise<OpenPlatformConfig> {
  return get<OpenPlatformConfig>(`/open-platform/platforms/${platformType}`);
}

export async function updatePlatformConfig(platformType: string, data: OpenPlatformConfigDTO): Promise<void> {
  return put<void>(`/open-platform/platforms/${platformType}`, data);
}

export async function testPlatformConnection(platformType: string): Promise<{ success: boolean; message: string }> {
  return post<{ success: boolean; message: string }>(`/open-platform/platforms/${platformType}/test`);
}

// =========== API 密钥 API ===========

export async function getAllApiKeys(): Promise<OpenPlatformApiKey[]> {
  return get<OpenPlatformApiKey[]>('/open-platform/api-keys');
}

export async function createApiKey(data: OpenPlatformApiKeyDTO): Promise<OpenPlatformApiKey> {
  return post<OpenPlatformApiKey>('/open-platform/api-keys', data);
}

export async function deleteApiKey(id: string): Promise<void> {
  return del<void>(`/open-platform/api-keys/${id}`);
}

export async function updateApiKeyStatus(id: string, enabled: number): Promise<void> {
  return put<void>(`/open-platform/api-keys/${id}/status?enabled=${enabled}`);
}

export async function getApiKeyStats(id: string): Promise<{ totalCalls: number; monthlyCalls: number; errorCount: number; usagePercent: number }> {
  return get(`/open-platform/api-keys/${id}/stats`);
}

// =========== 对外能力 API ===========

export async function getAllCapabilities(): Promise<ExternalCapability[]> {
  return get<ExternalCapability[]>('/open-platform/capabilities');
}

export async function createCapability(data: ExternalCapabilityDTO): Promise<ExternalCapability> {
  return post<ExternalCapability>('/open-platform/capabilities', data);
}

export async function updateCapability(id: string, data: ExternalCapabilityDTO): Promise<void> {
  return put<void>(`/open-platform/capabilities/${id}`, data);
}

export async function deleteCapability(id: string): Promise<void> {
  return del<void>(`/open-platform/capabilities/${id}`);
}

export async function updateCapabilityStatus(id: string, status: string): Promise<void> {
  return put<void>(`/open-platform/capabilities/${id}/status?status=${status}`);
}

// =========== 访问日志 API ===========

export async function getAccessLogs(params: {
  page?: number;
  pageSize?: number;
  platform?: string;
  action?: string;
  status?: string;
  userType?: string;
}): Promise<{ records: OpenPlatformAccessLog[]; total: number }> {
  return get('/open-platform/access-logs', params);
}

export async function getAccessLogDetail(id: string): Promise<OpenPlatformAccessLog> {
  return get<OpenPlatformAccessLog>(`/open-platform/access-logs/${id}`);
}

export async function getAccessStats(): Promise<Record<string, number>> {
  return get('/open-platform/access-logs/stats');
}
