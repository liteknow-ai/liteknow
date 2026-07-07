import { get, post } from './axios';

export interface McpApproval {
  id: number;
  agentId?: number;
  conversationId?: number;
  sessionId?: string;
  toolInstanceId?: number;
  toolName?: string;
  skillId?: number;
  inputJson?: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  requestedBy?: number;
  approverId?: number;
  reason?: string;
  comment?: string;
  expiresAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function getPendingApprovals(params?: { approverId?: number; page?: number; size?: number }) {
  return get<{ records: McpApproval[]; total: number }>('/approval/pending', params);
}

export function getApprovalHistory(params?: { userId?: number; page?: number; size?: number }) {
  return get<{ records: McpApproval[]; total: number }>('/approval/history', params);
}

export function getApprovalsBySession(sessionId: string) {
  return get<McpApproval[]>(`/approval/session/${sessionId}`);
}

export function approveApproval(id: number, approverId: number, comment?: string) {
  return post(`/approval/${id}/approve`, null, { params: { approverId, comment } });
}

export function rejectApproval(id: number, approverId: number, comment?: string) {
  return post(`/approval/${id}/reject`, null, { params: { approverId, comment } });
}
