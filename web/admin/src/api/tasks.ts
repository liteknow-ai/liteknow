import { apiClient } from './axios';

// ============ 类型定义 ============

/** 任务类型 */
export type TaskType = 'document_job' | 'finetune' | 'evaluation' | 'model_download' | 'all';

/** 任务状态 */
export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'stopped' | 'cancelled';

/** 任务信息 */
export interface Task {
  id: string;
  type: TaskType;
  typeName: string;
  name: string;
  status: TaskStatus;
  progress: number;
  currentStep?: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
  /** 文档名称（仅 document_job 类型有值） */
  documentName?: string;
}

/** 任务列表响应 */
export interface TaskListResponse {
  records: Task[];
  total: number;
}

/** 任务统计 */
export interface TaskStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
}

// ============ API 函数 ============

/** 获取任务列表 */
export const listTasks = async (
  type: TaskType = 'all',
  status: string = 'all',
  page: number = 1,
  size: number = 20
): Promise<TaskListResponse> => {
  const params: Record<string, any> = { type, status, page, size };
  const response = await apiClient.get<TaskListResponse>('/task/list', { params });
  return response.data;
};

/** 获取任务统计 */
export const getTaskStats = async (): Promise<TaskStats> => {
  const response = await apiClient.get<TaskStats>('/task/stats');
  return response.data;
};

/** 重试任务 */
export const retryTask = async (type: TaskType, id: string): Promise<void> => {
  await apiClient.post(`/task/${type}/${id}/retry`);
};

/** 取消任务 */
export const cancelTask = async (type: TaskType, id: string): Promise<void> => {
  await apiClient.post(`/task/${type}/${id}/cancel`);
};

/** 删除任务 */
export const deleteTask = async (type: TaskType, id: string): Promise<void> => {
  await apiClient.delete(`/task/${type}/${id}`);
};