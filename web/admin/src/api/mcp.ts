import { apiClient, get, PageResult } from './axios';

// ==================== 插件市场（backend 管理 API） ====================

/** 配置字段定义 — 插件通过 getConfigSchema() 声明所需配置项 */
export interface ConfigFieldDef {
  key: string;
  label: string;
  type: 'string' | 'password' | 'number' | 'select';
  required: boolean;
  default_value?: string;
  description?: string;
  options?: { label: string; value: string }[];
  /** 条件可见：当指定字段等于某值时，该字段才显示 */
  visibleWhen?: { field: string; equals: string };
}

/** 工具定义 */
export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: string;
    properties?: Record<string, {
      type: string;
      description?: string;
      enum?: string[];
    }>;
    required?: string[];
  };
}

/** 市场插件定义 */
export interface MarketPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  category: string;
  icon: string;
  tags: string[];
  installed: boolean;
  installable: boolean;
  updateAvailable?: boolean;
  configSchema?: ConfigFieldDef[];
  /** 工具定义列表（plugin.json 中声明） */
  toolDefinitions?: ToolDefinition[];
  /** 已安装的实例数 */
  instanceCount?: number;
  /** 实例名称列表 */
  instanceNames?: string[];
  /** 系统内置插件（不可安装/卸载） */
  system?: boolean;
  /** 启动类型 */
  launchType?: string;
  /** 插件简介（Markdown 格式） */
  readme?: string;
}

/** 插件实例 */
export interface PluginInstance {
  id: string;
  pluginId: string;
  name: string;
  status: string;
  config?: Record<string, any>;
  serverId?: string;
  serverStatus?: string;
  transportType?: string;
  createdAt?: string;
}

/** 获取插件市场列表 */
export async function listMarketPlugins(): Promise<MarketPlugin[]> {
  const response = await apiClient.get<MarketPlugin[]>('/mcp/market/plugins');
  return response.data;
}

/** 安装插件（支持传入实例名称和配置） */
export async function installMarketPlugin(
  pluginId: string,
  params?: { name?: string; config?: Record<string, string> }
): Promise<void> {
  const body: Record<string, any> = {};
  if (params?.name) body.name = params.name;
  if (params?.config) body.config = params.config;
  await apiClient.post(`/mcp/market/${pluginId}/install`, Object.keys(body).length > 0 ? body : undefined);
}

/** 卸载插件 */
export async function uninstallPlugin(pluginId: string): Promise<void> {
  await apiClient.post(`/mcp/market/${pluginId}/uninstall`);
}

/** 升级插件到最新版本 */
export async function upgradePlugin(pluginId: string): Promise<void> {
  await apiClient.post(`/mcp/market/${pluginId}/upgrade`);
}

// ==================== 向后兼容（Agent 创建页使用） ====================

/** @deprecated 兼容旧的 MCPPlugin 类型 */
export interface MCPPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  category: string;
  status: 'installed' | 'uninstalled' | 'running' | 'stopped';
  price: number;
  isFree: boolean;
  subscriptionType: 'free' | 'paid' | 'custom';
  createTime: string;
  updateTime: string;
}

/** @deprecated 兼容旧的 getPlugins 调用 */
export async function getPlugins(page?: number, size?: number): Promise<MarketPlugin[]> {
  const response = await apiClient.get<MarketPlugin[]>('/mcp/market/plugins');
  return response.data;
}

// ==================== 已安装插件（智能体 MCP 选择页使用） ====================

/** 工具定义（从 plugin.json 中声明） */
export interface PluginToolDefinition {
  name: string;
  description: string;
  input_schema?: {
    type: string;
    properties?: Record<string, {
      type: string;
      description?: string;
      enum?: string[];
    }>;
    required?: string[];
  };
}

/** 已安装的 MCP 插件（含实例和工具） */
export interface InstalledPluginInfo {
  id: string;
  name: string;
  description: string;
  icon: string;
  version: string;
  pluginKey: string;
  launchType: string;
  isMarket: number;
  sourceLabel: string;
  serverId: string;
  serverName: string;
  serverStatus: string;
  instances: {
    id: string;
    name: string;
    status: string;
    serverId: string;
    serverName: string;
    serverStatus: string;
  }[];
  /** 运行时注册的工具（从 mcp_my_tool 表） */
  tools: { id: string; name: string; description: string; serverId: string }[];
  /** 插件声明的工具定义（从 plugin.json） */
  toolDefinitions: PluginToolDefinition[];
}

/** 获取已安装的 MCP 插件列表（含实例和工具） */
export async function listInstalledPlugins(): Promise<InstalledPluginInfo[]> {
  const response = await apiClient.get<InstalledPluginInfo[]>('/v1/mcp/plugin-instance/installed-plugins');
  return response.data;
}

// ==================== MCP 我的工具（全局工具列表） ====================

/** 我的工具 */
export interface McpMyTool {
  id: number;
  name: string;
  description: string;
  inputSchema: string;
  outputSchema?: string;
  sourceType: string;
  instanceId?: number;
  serverId: number;
  isEnabled: number;
  createdAt?: string;
  updatedAt?: string;
}

/** 分页查询我的工具 */
export async function listMyTools(params: {
  page?: number;
  size?: number;
  serverId?: number;
  keyword?: string;
}): Promise<PageResult<McpMyTool>> {
  return get('/v1/mcp/tool', params);
}
