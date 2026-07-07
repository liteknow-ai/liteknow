import { get, post, put, del } from './axios';
import type { McpServer, McpMyTool, McpCallLog, McpAgentBinding, McpCallRequest, McpCallResult, McpStatistic } from '@/types/mcp';
import type { PageResult } from './axios';

// ==================== MCP Server 管理 ====================

export function createServer(data: Partial<McpServer>): Promise<McpServer> {
  return post('/v1/mcp/server', data);
}

export function updateServer(serverId: string, data: Partial<McpServer>): Promise<McpServer> {
  return put(`/v1/mcp/server/${serverId}`, data);
}

export function deleteServer(serverId: string): Promise<void> {
  return del(`/v1/mcp/server/${serverId}`);
}

export function getServer(serverId: string): Promise<McpServer> {
  return get(`/v1/mcp/server/${serverId}`);
}

export function listServers(params?: {
  keyword?: string;
  category?: string;
  status?: string;
  page?: number;
  size?: number;
}): Promise<PageResult<McpServer>> {
  return get('/v1/mcp/server', params);
}

export function startServer(serverId: string): Promise<McpServer> {
  return post(`/v1/mcp/server/${serverId}/start`);
}

export function stopServer(serverId: string): Promise<void> {
  return post(`/v1/mcp/server/${serverId}/stop`);
}

export function syncTools(serverId: string): Promise<number> {
  return post(`/v1/mcp/server/${serverId}/sync-tools`);
}

export function testConnection(serverId: string): Promise<McpServer> {
  return post(`/v1/mcp/server/${serverId}/test-connection`);
}

export interface TestConnectionResult {
  ok: boolean;
  message: string;
  toolCount: number;
  serverName: string;
}

/**
 * 按配置测试连接（无副作用）：不写库，不依赖已存在的 server id。
 * 用于"添加服务"流程中的"测试连接"按钮 —— 不必先 create 再 test。
 */
export function testConnectionByConfig(data: Partial<McpServer>): Promise<TestConnectionResult> {
  return post('/v1/mcp/server/test-connection', {
    name: data.name,
    description: data.description,
    transportType: data.transportType,
    serverUrl: data.serverUrl,
    healthCheckUrl: data.healthCheckUrl,
    authType: data.authType,
    authConfig: data.authConfig,
    timeoutMs: data.timeoutMs,
  });
}

// ==================== 工具调用 ====================

export function callTool(data: McpCallRequest): Promise<McpCallResult> {
  return post('/v1/mcp/tool/call', data);
}

export function testCallTool(data: McpCallRequest): Promise<McpCallResult> {
  return post('/v1/mcp/tool/test-call', data);
}

export function listAvailableTools(agentId: string): Promise<McpMyTool[]> {
  return get('/v1/mcp/tool/available', { agentId });
}

// ==================== 工具定义 ====================

export function listTools(params?: {
  serverId?: string;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<PageResult<McpMyTool>> {
  return get('/v1/mcp/tool', params);
}

export function getTool(toolId: string): Promise<McpMyTool> {
  return get(`/v1/mcp/tool/${toolId}`);
}

// ==================== 调用日志 ====================

export function listCallLogs(params?: {
  serverId?: string;
  callerType?: string;
  status?: string;
  startTime?: string;
  endTime?: string;
  page?: number;
  size?: number;
}): Promise<PageResult<McpCallLog>> {
  return get('/v1/mcp/log', params);
}

export function getCallLog(logId: string): Promise<McpCallLog> {
  return get(`/v1/mcp/log/${logId}`);
}

export function getStatistic(timeRange?: string): Promise<McpStatistic> {
  return get('/v1/mcp/statistic', { timeRange: timeRange || '7d' });
}

// ==================== Agent 绑定管理 ====================

export function bindAgent(data: { agentId: string; instanceId: string; toolIds?: string }): Promise<void> {
  return post('/v1/mcp/binding', data);
}

export function unbindAgent(bindingId: string): Promise<void> {
  return del(`/v1/mcp/binding/${bindingId}`);
}

export function updateBinding(bindingId: string, data?: { toolIds?: string; isEnabled?: number }): Promise<void> {
  return put(`/v1/mcp/binding/${bindingId}`, data);
}

export function listBindings(params?: { agentId?: string; instanceId?: string }): Promise<McpAgentBinding[]> {
  return get('/v1/mcp/binding', params);
}

// ==================== 插件实例管理 ====================

export function listPluginInstances(pluginId: string): Promise<any[]> {
  return get('/v1/mcp/plugin-instance', { pluginId });
}

export function getPluginInstance(id: string): Promise<any> {
  return get(`/v1/mcp/plugin-instance/${id}`);
}

export function deletePluginInstance(id: string): Promise<void> {
  return del(`/v1/mcp/plugin-instance/${id}`);
}

export function addPluginInstance(pluginId: string, config?: Record<string, string>): Promise<any> {
  return post(`/mcp/market/${pluginId}/instances`, config ? { config } : {});
}

export function updatePluginInstanceConfig(id: string, data: { name?: string; config?: Record<string, string> }): Promise<void> {
  return put(`/v1/mcp/plugin-instance/${id}/config`, data);
}
