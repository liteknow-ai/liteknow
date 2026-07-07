import { get, post, put, del } from './axios';
import type { AiTeam } from './expert-team';

export interface AiEmployee {
  id?: number;
  name: string;
  role: string;
  description?: string;
  promptTemplate?: string;
  promptTemplateCode?: string;
  knowledgeSpaceIds?: string;
  avatar?: string;
  status?: string;
  aiPositionId?: number | null;
  modelConfigId?: number | null;
  creatorId?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AiAgentVO {
  id: string;
  name: string;
  employeeNo: string;
  role: string;
  description: string;
  promptTemplate: string;
  promptTemplateCode: string;
  avatar: string;
  knowledgeSpaceIds: string[];
  status: string;
  creatorId: string;
  createTime: string;
  updateTime: string;
  modelConfigId: string | null;
  aiPositionId?: number | null;
}

export function listEmployees(page = 1, size = 20) {
  return get<{ records: AiAgentVO[]; total: number }>('/ai/agent', { page, size });
}

export function getEmployee(id: number | string) {
  return get<AiAgentVO>(`/ai/agent/${id}`);
}

export function createEmployee(data: Partial<AiEmployee>) {
  return post<AiAgentVO>('/ai/agent', data);
}

export function updateEmployee(id: number | string, data: Partial<AiEmployee>) {
  return put<AiAgentVO>(`/ai/agent/${id}`, data);
}

export function deleteEmployee(id: number | string) {
  return del(`/ai/agent/${id}`);
}

export function updateEmployeePosition(id: number | string, aiPositionId: number | null) {
  return put(`/ai/employees/${id}/position`, { aiPositionId });
}

export function getEmployeeTeamBindings(id: number | string) {
  return get<AiTeam[]>(`/ai/employees/${id}/team-bindings`);
}
