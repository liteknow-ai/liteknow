import { apiClient } from './axios';

// ==================== 数据集管理 ====================

export interface FinetuneDataset {
  name: string;
  path: string;
  records: int;
  created_at: float;
  stats: {
    unique_questions: int;
    avg_instruction_length: float;
    avg_output_length: float;
    with_input_ratio: float;
  };
}

export interface DatasetUploadResult {
  success: boolean;
  json_path?: string;
  dataset_name?: string;
  total_records?: int;
  stats?: FinetuneDataset['stats'];
  error?: string;
}

export interface DatasetValidateResult {
  success: boolean;
  dataset_path?: string;
  total_records?: int;
  format?: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  };
  duplicates?: {
    count: int;
    details: any[];
  };
  contradictions?: {
    count: int;
    details: any[];
  };
  quality?: {
    score: int;
    issues: any[];
    total_issues: int;
  };
  passed?: boolean;
  error?: string;
}

export async function uploadDataset(
  file: File,
  datasetName?: string
): Promise<DatasetUploadResult> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiClient.post<DatasetUploadResult>(
    '/finetune/dataset/upload',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      params: datasetName ? { dataset_name: datasetName } : {},
    }
  );
  return response.data;
}

export async function listDatasets(): Promise<FinetuneDataset[]> {
  const response = await apiClient.get<FinetuneDataset[]>('/finetune/dataset/list');
  return response.data;
}

export async function validateDataset(datasetName: string): Promise<DatasetValidateResult> {
  const response = await apiClient.get<DatasetValidateResult>(
    `/finetune/dataset/validate/${datasetName}`
  );
  return response.data;
}

export async function deleteDataset(datasetName: string): Promise<void> {
  await apiClient.delete(`/finetune/dataset/${datasetName}`);
}

export async function downloadDatasetTemplate(): Promise<void> {
  const response = await apiClient.get('/finetune/dataset/template', {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', '微调数据集模板.xlsx');
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function downloadDataset(datasetName: string): Promise<void> {
  const response = await apiClient.get(`/finetune/dataset/download/${datasetName}`, {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${datasetName}.json`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// ==================== 训练任务 ====================

export interface TrainStartRequest {
  dataset_name: string;
  model_path?: string;
  output_name: string;
  method: 'lora' | 'qlora_4bit' | 'qlora_8bit';
  learning_rate?: float;
  epochs?: int;
  batch_size?: int;
  gradient_accumulation_steps?: int;
  lora_rank?: int;
  lora_alpha?: int;
  max_seq_length?: int;
}

export interface TrainStartResult {
  success: boolean;
  task_id?: string;
  config_path?: string;
  output_path?: string;
  method?: string;
  error?: string;
}

export interface TrainProgress {
  success: boolean;
  task_id?: string;
  status?: 'running' | 'completed' | 'failed' | 'stopped';
  progress?: float;
  current_epoch?: int;
  current_step?: int;
  total_steps?: int;
  loss?: float;
  elapsed_time?: float;
  logs?: string[];
  error?: string;
}

export interface TrainMethodsInfo {
  methods: string[];
  descriptions: Record<string, string>;
  hardware_requirements: Record<string, { min_vram: string; recommend_gpu: string }>;
}

export async function startTrain(request: TrainStartRequest): Promise<TrainStartResult> {
  const response = await apiClient.post<TrainStartResult>('/finetune/train/start', request);
  return response.data;
}

export async function getTrainProgress(taskId: string): Promise<TrainProgress> {
  const response = await apiClient.get<TrainProgress>(`/finetune/train/progress/${taskId}`);
  return response.data;
}

export async function stopTrain(taskId: string): Promise<{ success: boolean; stopped: boolean }> {
  const response = await apiClient.post<{ success: boolean; stopped: boolean }>(
    `/finetune/train/stop/${taskId}`
  );
  return response.data;
}

export async function getTrainMethods(): Promise<TrainMethodsInfo> {
  const response = await apiClient.get<TrainMethodsInfo>('/finetune/train/methods');
  return response.data;
}

// ==================== 版本管理 ====================

export interface LoRAVersion {
  name: string;
  path: string;
  size_mb: float;
  created_at: float;
  lora_rank: int;
  lora_alpha: int;
  target_modules: string[];
  adapter_config: Record<string, any>;
  train_log?: Record<string, any>;
  metadata?: Record<string, any>;
}

export async function listVersions(): Promise<LoRAVersion[]> {
  const response = await apiClient.get<LoRAVersion[]>('/finetune/version/list');
  return response.data;
}

export async function getVersion(versionName: string): Promise<LoRAVersion> {
  const response = await apiClient.get<LoRAVersion>(`/finetune/version/${versionName}`);
  return response.data;
}

export async function loadVersion(versionName: string): Promise<{
  success: boolean;
  version?: string;
  adapter_path?: string;
  message?: string;
  error?: string;
}> {
  const response = await apiClient.post(`/finetune/version/load/${versionName}`);
  return response.data;
}

export async function unloadVersion(): Promise<{
  success: boolean;
  message?: string;
}> {
  const response = await apiClient.post('/finetune/version/unload');
  return response.data;
}

export async function mergeVersion(
  versionName: string,
  outputName?: string
): Promise<{
  success: boolean;
  output_path?: string;
  output_name?: string;
  message?: string;
  error?: string;
}> {
  const response = await apiClient.post('/finetune/version/merge', {
    version_name: versionName,
    output_name: outputName,
  });
  return response.data;
}

export async function deleteVersion(versionName: string): Promise<void> {
  await apiClient.delete(`/finetune/version/${versionName}`);
}

export async function renameVersion(
  oldName: string,
  newName: string
): Promise<{ success: boolean; old_name: string; new_name: string }> {
  const response = await apiClient.put(`/finetune/version/${oldName}/rename`, null, {
    params: { new_name: newName },
  });
  return response.data;
}

export async function compareVersions(
  versionNames: string[],
  testQuestions: string[]
): Promise<{
  success: boolean;
  test_questions: string[];
  versions: string[];
  results: Record<string, Record<string, string>>;
}> {
  const response = await apiClient.post('/finetune/version/compare', {
    version_names: versionNames,
    test_questions: testQuestions,
  });
  return response.data;
}

// ==================== 基座模型管理 ====================

export async function getBaseModels(): Promise<{
  status: string;
  model_path?: string;
  adapter_path?: string;
  available_models?: string[];
}> {
  const response = await apiClient.get('/models/status');
  return response.data;
}

export async function loadBaseModel(modelPath: string): Promise<void> {
  const response = await apiClient.post('/models/load', { model_path: modelPath });
  return response.data;
}

export async function unloadModel(): Promise<void> {
  await apiClient.post('/models/unload');
}