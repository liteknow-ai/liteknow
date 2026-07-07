import { get, post, put, del } from './axios';

export interface DispatchRule {
  id?: number;
  priority?: number;
  domain?: string;
  scenario?: string;
  targetType: 'agent' | 'team';
  targetId: number;
  fallback?: string;
  status?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function listDispatchRules(params?: {
  domain?: string;
  scenario?: string;
  status?: string;
  page?: number;
  size?: number;
}) {
  return get<{ records: DispatchRule[]; total: number }>('/dispatch/rules', params);
}

export function createDispatchRule(data: Partial<DispatchRule>) {
  return post<DispatchRule>('/dispatch/rules', data);
}

export function updateDispatchRule(id: number, data: Partial<DispatchRule>) {
  return put<DispatchRule>(`/dispatch/rules/${id}`, data);
}

export function deleteDispatchRule(id: number) {
  return del(`/dispatch/rules/${id}`);
}
