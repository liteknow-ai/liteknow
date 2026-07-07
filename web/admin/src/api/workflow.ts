import { apiClient } from './axios';

export interface Workflow {
  id: string;
  name: string;
  description: string;
  nodes: Array<{
    id: string;
    type: string;
    config: Record<string, any>;
    position: { x: number; y: number };
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string;
    targetHandle?: string;
  }>;
  config?: Record<string, any>;
  version: number;
  status: 'draft' | 'published' | 'disabled';
  creatorId: string;
  createTime: string;
  updateTime: string;
}

export interface WorkflowExecuteDTO {
  workflowId: string;
  inputData?: Record<string, any>;
  triggerType?: 'manual' | 'scheduled' | 'event';
}

export interface WorkflowExecuteResult {
  executionId: string;
  workflowId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  outputData?: Record<string, any>;
  errorMessage?: string;
  startTime: string;
  endTime?: string;
  nodeExecutions: Array<{
    nodeId: string;
    status: 'success' | 'failed' | 'skipped';
    output?: Record<string, any>;
    error?: string;
  }>;
}

export async function saveWorkflow(data: Omit<Workflow, 'id' | 'version' | 'createTime' | 'updateTime'> & { id?: string }): Promise<Workflow> {
  if (data.id) {
    const response = await apiClient.put<Workflow>(`/workflow/${data.id}`, data);
    return response.data;
  }
  const response = await apiClient.post<Workflow>('/workflow/save', data);
  return response.data;
}

export async function getWorkflow(workflowId: string): Promise<Workflow> {
  const response = await apiClient.get<Workflow>(`/workflow/${workflowId}`);
  return response.data;
}

export async function deleteWorkflow(workflowId: string): Promise<void> {
  const response = await apiClient.delete<void>(`/workflow/${workflowId}`);
  return response.data;
}

export async function listWorkflows(page: number = 1, size: number = 10): Promise<Workflow[]> {
  const response = await apiClient.get<Workflow[]>('/workflow', { params: { page, size } });
  return response.data;
}

export async function executeWorkflow(workflowId: string, data: Omit<WorkflowExecuteDTO, 'workflowId'>): Promise<WorkflowExecuteResult> {
  const response = await apiClient.post<WorkflowExecuteResult>(`/workflow/${workflowId}/execute`, data);
  return response.data;
}

export async function rollbackWorkflow(workflowId: string, version: number): Promise<void> {
  const response = await apiClient.post<void>(`/workflow/${workflowId}/rollback/${version}`);
  return response.data;
}

export async function getWorkflowVersions(workflowId: string): Promise<Array<{ version: number; updateTime: string; editorId: string }>> {
  const response = await apiClient.get<Array<{ version: number; updateTime: string; editorId: string }>>(`/workflow/${workflowId}/versions`);
  return response.data;
}

export async function getExecutionHistory(workflowId: string, limit: number = 10): Promise<WorkflowExecuteResult[]> {
  const response = await apiClient.get<WorkflowExecuteResult[]>(`/workflow/${workflowId}/executions`, { params: { limit } });
  return response.data;
}
