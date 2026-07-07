// MCP 服务实例
export interface McpServer {
  id: string;
  name: string;
  description: string;
  version: string;

  // 传输协议
  transportType: 'stdio' | 'sse' | 'streamable_http';

  // stdio 配置
  command?: string;
  workingDir?: string;
  envVars?: string;

  // SSE / Streamable HTTP 配置
  serverUrl: string;
  healthCheckUrl: string;

  // 认证配置
  authType: 'none' | 'api_key' | 'basic' | 'bearer' | 'oauth2';
  authConfig: string;

  // 状态
  status: 'running' | 'stopped' | 'error';
  errorMessage: string;
  lastHeartbeat: string;

  // 权限
  category: string;
  visibility: 'private' | 'public';
  allowedAgents: string;
  allowedUsers: string;

  // 调控制
  rateLimit: number;
  timeoutMs: number;
  retryCount: number;
  retryInterval: number;

  // 来源
  isSystem: number;
  icon: string;
  tags: string;
  sourceType: 'native' | 'connector' | 'openapi' | 'market' | 'system';
  sourceId: string;
  instanceId?: string;
  connectorId: string;

  // 元信息
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// MCP 我的工具定义（替代 McpTool）
export interface McpMyTool {
  id: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  sourceType: 'plugin_instance' | 'self_registered';
  instanceId?: string;
  serverId: string;
  isEnabled: number;
  createdAt: string;
  updatedAt: string;
}

// 向后兼容别名（逐步迁移到 McpMyTool）
export type McpTool = McpMyTool;

// MCP 调用日志
export interface McpCallLog {
  id: string;
  serverId: string;
  toolName: string;
  callerType: 'agent' | 'workflow' | 'api' | 'test';
  callerId: string;
  callerName: string;
  requestParams: string;
  requestTime: string;
  responseStatus: 'pending' | 'success' | 'error' | 'timeout';
  responseData: string;
  errorMessage: string;
  durationMs: number;
  conversationId: string;
  traceId: string;
  createdAt: string;
}

// Agent-MCP 绑定关系（按 instanceId 绑定）
export interface McpAgentBinding {
  id: string;
  agentId: string;
  instanceId: string;
  toolIds: string;
  isEnabled: number;
  createdAt: string;
}

// 工具调用请求
export interface McpCallRequest {
  serverId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  callerType?: string;
  callerId?: string;
  callerName?: string;
}

// 工具调用结果
export interface McpCallResult {
  success: boolean;
  errorMessage: string;
  data: string;
  durationMs: number;
}

// 工具调用统计
export interface McpStatistic {
  totalCalls: number;
  successCalls: number;
  errorCalls: number;
  successRate: number;
  timeRange: string;
}
