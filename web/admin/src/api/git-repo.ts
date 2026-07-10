import { get, post, put, del } from './axios';

export interface SkillGitRepo {
  id?: number;
  name: string;
  url: string;
  branch?: string;
  conflictStrategy?: string;
  enabled: number;
  description?: string;
  lastSyncStatus?: string;
  lastSyncMessage?: string;
  lastSyncAt?: string;
  createdBy?: number;
  updatedBy?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface GitSyncResult {
  repoUrl: string;
  status: string;
  message: string;
  imported: number;
  skipped: number;
  details?: string[];
}

export function listGitRepos() {
  return get<SkillGitRepo[]>('/skill/market/repos');
}

export function getGitRepo(id: number) {
  return get<SkillGitRepo>(`/skill/market/repos/${id}`);
}

export function createGitRepo(data: Partial<SkillGitRepo>) {
  return post<SkillGitRepo>('/skill/market/repos', data);
}

export function updateGitRepo(id: number, data: Partial<SkillGitRepo>) {
  return put<SkillGitRepo>(`/skill/market/repos/${id}`, data);
}

export function deleteGitRepo(id: number) {
  return del(`/skill/market/repos/${id}`);
}

export function syncAllRepos() {
  return post<GitSyncResult[]>('/skill/market/sync');
}
