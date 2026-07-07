import { get, post, put, del } from './axios';

export interface AiTeam {
  id?: number;
  name: string;
  description?: string;
  type?: string;
  sourceTemplateId?: number;
  category?: string;
  icon?: string;
  teamConfig?: string;
  executionMode: 'serial' | 'parallel' | 'hybrid';
  dispatchEnabled?: boolean;
  dispatchCategory?: string;
  isEnabled?: number;
  useCount?: number;
  avgScore?: number;
  createdBy?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpertTeamExecLog {
  id: number;
  teamId: number;
  agentId?: number;
  sessionId?: string;
  inputText?: string;
  outputText?: string;
  status: 'running' | 'success' | 'failed';
  executionMode?: string;
  stepCount?: number;
  durationMs?: number;
  errorMessage?: string;
  expertBindings?: string;
  score?: number;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface ResolutionStatus {
  role: string;
  order: number;
  resolvedEmployeeId: number | null;
  resolvedEmployeeName: string | null;
  resolutionMethod: 'direct' | 'position' | 'fallback';
}

export function listTeams(params?: { type?: string; category?: string; page?: number; size?: number }) {
  return get<{ records: AiTeam[]; total: number }>('/ai/teams/list', params);
}

export function getTeam(id: number) {
  return get<AiTeam>(`/ai/teams/${id}`);
}

export function createTeam(data: Partial<AiTeam>) {
  return post<AiTeam>('/ai/teams', data);
}

export function createTeamFromTemplate(data: { sourceTemplateId: number; name?: string; teamConfig?: string }) {
  return post<AiTeam>('/ai/teams/from-template', data);
}

export function updateTeam(id: number, data: Partial<AiTeam>) {
  return put(`/ai/teams/${id}`, data);
}

export function updateTeamBindings(id: number, roleEmployeeMap: Record<string, number>) {
  return put(`/ai/teams/${id}/bindings`, roleEmployeeMap);
}

export function deleteTeam(id: number) {
  return del(`/ai/teams/${id}`);
}

export function executeTeam(id: number, agentId: number, input: string, sessionId?: string) {
  return post<string>(`/ai/teams/${id}/execute`, null, { params: { agentId, input, sessionId } });
}

export function getTeamLogs(id: number) {
  return get<ExpertTeamExecLog[]>(`/ai/teams/${id}/logs`);
}

export function matchIntent(input: string) {
  return get<{ category: string }>('/ai/teams/match-intent', { input });
}

export function getExecLogsByTeam(teamId: number) {
  return get<ExpertTeamExecLog[]>(`/ai/teams/${teamId}/logs`);
}

export function getResolutionStatus(id: number) {
  return get<ResolutionStatus[]>(`/ai/teams/${id}/resolution-status`);
}
