import { apiClient } from './axios';

// ============ 类型定义 ============

/** 模型配置 */
export interface ModelConfig {
  id: string;
  name: string;
  type: 'api' | 'local';
  provider: string;
  apiEndpoint?: string;
  modelName?: string;
  modelPath?: string;
  adapterPath?: string;
  gpuEnabled?: boolean;
  maxTokens: number;
  temperature: number;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  remarks?: string;
  createdAt: string;
  updatedAt: string;
}

/** 模型列表响应 */
export interface ModelListResponse {
  records: ModelConfig[];
  total: number;
}

/** 创建模型请求 */
export interface CreateModelRequest {
  name: string;
  type: 'api' | 'local';
  provider: string;
  apiKey?: string;
  apiEndpoint?: string;
  modelName?: string;
  modelPath?: string;
  adapterPath?: string;
  gpuEnabled?: boolean;
  maxTokens?: number;
  temperature?: number;
  sortOrder?: number;
  remarks?: string;
}

/** 更新模型请求 */
export interface UpdateModelRequest {
  name?: string;
  apiKey?: string;
  apiEndpoint?: string;
  modelName?: string;
  modelPath?: string;
  adapterPath?: string;
  gpuEnabled?: boolean;
  maxTokens?: number;
  temperature?: number;
  sortOrder?: number;
  remarks?: string;
}

/** 提供商信息 */
export interface Provider {
  id: string;
  name: string;
  type: 'api' | 'local';
  defaultEndpoint: string;
  defaultModels: string[];
}

/** 可下载模型 */
export interface DownloadableModel {
  id: string;
  name: string;
  description: string;
  provider: string;
  size: string;
  diskSize: string;
  url: string;
  alreadyDownloaded: boolean;
}

/** 下载任务 */
export interface DownloadTask {
  taskId: string;
  modelId: string;
  status: 'pending' | 'running' | 'downloading' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  message: string;
  userMessage?: string;
}

/** 模型测试结果 */
export interface ModelTestResult {
  success: boolean;
  message: string;
  status: string;
}

/** 硬件信息 */
export interface HardwareInfo {
  os_type: string;
  os_version: string;
  arch: string;
  cpu_cores: number;
  cpu_model: string;
  total_ram_gb: number;
  available_ram_gb: number;
  disk_free_gb: number;
  has_nvidia_gpu: boolean;
  nvidia_driver_version: string;
  gpu_count: number;
  gpus: { index: number; name: string; vram_total_gb: number; vram_free_gb: number }[];
  has_apple_silicon: boolean;
  has_amd_gpu: boolean;
}

/** 推荐模型 */
export interface RecommendedModel {
  model_id: string;
  name: string;
  engine: string;
  pull_name: string;
  disk_size_gb: number;
  ram_required_gb: number;
  vram_required_gb: number;
  supports_cpu: boolean;
  description: string;
  recommended_for: string[];
  match: 'perfect' | 'suitable' | 'low_mem' | 'incompatible';
  score: number;
}

/** 引擎安装状态 */
export interface EngineInfo {
  installed: boolean;
  version: string;
  error: string;
  installCommand?: string;
  downloadUrl?: string;
  autoInstallable?: boolean;
  guide?: string;
  /** Ollama 镜像地址（仅 ollama 引擎返回） */
  ollamaMirror?: string;
}

export interface EngineStatus {
  ollama: EngineInfo;
  vllm: EngineInfo;
}

/** 硬件+推荐响应 */
export interface RecommendResponse {
  success: boolean;
  hardware: HardwareInfo;
  hardware_summary: string;
  models: RecommendedModel[];
  total: number;
}

// ============ API 函数 ============

/** 获取模型列表 */
export const listModels = async (type?: string, page = 1, size = 20): Promise<ModelListResponse> => {
  const params: Record<string, any> = { page, size };
  if (type) params.type = type;
  const response = await apiClient.get<ModelListResponse>('/model/list', { params });
  return response.data;
};

/** 获取单个模型详情 */
export const getModel = async (id: string): Promise<ModelConfig> => {
  const response = await apiClient.get<ModelConfig>(`/model/${id}`);
  return response.data;
};

/** 创建模型配置 */
export const createModel = async (data: CreateModelRequest): Promise<ModelConfig> => {
  const response = await apiClient.post<ModelConfig>('/model', data);
  return response.data;
};

/** 更新模型配置 */
export const updateModel = async (id: string, data: UpdateModelRequest): Promise<ModelConfig> => {
  const response = await apiClient.put<ModelConfig>(`/model/${id}`, data);
  return response.data;
};

/** 删除模型配置 */
export const deleteModel = async (id: string): Promise<void> => {
  await apiClient.delete(`/model/${id}`);
};

/** 测试模型连接 */
export const testModelConnection = async (id: string): Promise<ModelTestResult> => {
  const response = await apiClient.post<ModelTestResult>(`/model/${id}/test`);
  return response.data;
};

/** 启用模型 */
export const enableModel = async (id: string): Promise<void> => {
  await apiClient.post(`/model/${id}/enable`);
};

/** 禁用模型 */
export const disableModel = async (id: string): Promise<void> => {
  await apiClient.post(`/model/${id}/disable`);
};

/** 设置默认模型 */
export const setDefaultModel = async (id: string): Promise<void> => {
  await apiClient.post(`/model/${id}/default`);
};

/** 获取支持的提供商列表 */
export const getProviders = async (): Promise<Provider[]> => {
  const response = await apiClient.get<Provider[]>('/model/providers');
  return response.data;
};

/** 获取可下载模型列表 */
export const getDownloadableModels = async (): Promise<DownloadableModel[]> => {
  const response = await apiClient.get<DownloadableModel[]>('/model/download/list');
  return response.data;
};

/** 开始下载模型 */
export const startModelDownload = async (modelId: string): Promise<DownloadTask> => {
  const response = await apiClient.post<DownloadTask>(`/model/download/${modelId}`);
  return response.data;
};

/** 获取下载任务状态 */
export const getDownloadTaskStatus = async (taskId: string): Promise<DownloadTask> => {
  const response = await apiClient.get<DownloadTask>(`/model/download/task/${taskId}`);
  return response.data;
};

/** 获取系统硬件信息 */
export const getHardwareInfo = async (): Promise<Record<string, any>> => {
  const response = await apiClient.get('/model/download/hardware');
  return response.data;
};

/** 获取推荐模型列表（基于硬件检测） */
export const getRecommendedModels = async (): Promise<RecommendResponse> => {
  const response = await apiClient.get<RecommendResponse>('/model/download/recommend');
  return response.data;
};

/** 获取引擎安装状态 */
export const getEngineStatus = async (): Promise<Record<string, any>> => {
  const response = await apiClient.get('/model/download/engine/status');
  return response.data;
};

/** 一键安装推理引擎（返回 DownloadTask，与模型下载任务一致的轮询机制） */
export const installEngine = async (engine: string): Promise<DownloadTask> => {
  const response = await apiClient.post<DownloadTask>(`/model/download/engine/install/${engine}`);
  return response.data;
};

/** 获取 Ollama 下载镜像地址 */
export const getOllamaMirror = async (): Promise<{ mirror: string; ollamaHost: string }> => {
  const response = await apiClient.get('/model/download/ollama-mirror');
  return response.data;
};

/** 设置 Ollama 下载镜像地址（动态覆盖，重启后失效） */
export const setOllamaMirror = async (mirror: string): Promise<void> => {
  await apiClient.put('/model/download/ollama-mirror', { mirror });
};