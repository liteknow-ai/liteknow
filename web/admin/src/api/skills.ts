import { apiClient, get, post, put, del } from './axios';

export interface McpSkill {
  id: number;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  icon?: string;
  promptHint?: string;
  executionRules?: string;
  categoryPath?: string;
  tags?: string;
  provenance: string;
  state: 'draft' | 'published' | 'stale' | 'archived';
  version: number;
  changelog?: string;
  ownerId?: number;
  pinned: number;
  staleAt?: string;
  archivedAt?: string;
  archiveReason?: string;
  createdAt: string;
  updatedAt: string;
  stats?: McpSkillStats;
}

export interface McpSkillStats {
  id: number;
  skillId: number;
  useCount: number;
  successCount: number;
  avgDurationMs?: number;
  lastUsedAt?: string;
  lastEvalScore?: number;
  successRate?: number;
}

export interface McpSkillTool {
  id: number;
  skillId: number;
  toolId: number;
  sortOrder: number;
  isRequired: number;
  usageHint?: string;
}

export interface McpSkillVersion {
  id: number;
  skillId: number;
  version: number;
  snapshotJson: string;
  changelog?: string;
  createdBy?: number;
  createdAt: string;
}

// ========== 两级绑定（企业/个人） ==========

export interface McpSkillBinding {
  id: number;
  skillId: number;
  provenance: 'enterprise' | 'personal';
  userId?: number | null;
  configJson?: string;
  isEnabled: number;
  createdBy?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveSkill {
  skillId: number;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  icon?: string;
  provenance: 'enterprise' | 'personal';
  sourceLabel: string;
  config?: Record<string, any>;
  removable: boolean;
  canSubmitForReview: boolean;
}

export interface McpSkillInstallLog {
  id: number;
  skillId: number;
  provenance: 'enterprise' | 'personal';
  userId?: number | null;
  action: string;
  status: 'pending' | 'approved' | 'rejected';
  detail?: string;
  reviewComment?: string;
  reviewerId?: number;
  reviewedAt?: string;
  operatedBy?: number;
  createdAt: string;
}

// ========== CRUD ==========

export function listSkills(params?: { keyword?: string; category?: string; state?: string; page?: number; size?: number }) {
  return get<{ records: McpSkill[]; total: number }>('/skill/list', params);
}

export function getSkill(id: number) {
  return get<McpSkill>(`/skill/${id}`);
}

export function getSkillReadme(id: number) {
  return get<string>(`/skill/${id}/readme`);
}

export function createSkill(data: Partial<McpSkill>) {
  return post<McpSkill>('/skill', data);
}

export function updateSkill(id: number, data: Partial<McpSkill>) {
  return put<McpSkill>(`/skill/${id}`, data);
}

export function deleteSkill(id: number) {
  return del(`/skill/${id}`);
}

// ========== 状态管理 ==========

export function publishSkill(id: number, changelog?: string) {
  return post(`/skill/${id}/publish?changelog=${encodeURIComponent(changelog || '')}`);
}

export function archiveSkill(id: number, reason?: string) {
  return post(`/skill/${id}/archive?reason=${encodeURIComponent(reason || '')}`);
}

export function markStaleSkill(id: number) {
  return post(`/skill/${id}/stale`);
}

// ========== 工具关联 ==========

export function getSkillTools(id: number) {
  return get<McpSkillTool[]>(`/skill/${id}/tools`);
}

export function bindSkillTools(id: number, toolIds: number[]) {
  return post(`/skill/${id}/tools`, { toolIds });
}

export function unbindSkillTool(skillId: number, toolId: number) {
  return del(`/skill/${skillId}/tools/${toolId}`);
}

// ========== 两级绑定：安装 / 卸载 / 审核 ==========

export function installSkill(data: {
  skillId: number;
  provenance: 'enterprise' | 'personal';
  userId?: number | null;
  configJson?: string;
}) {
  return post<McpSkillBinding>('/skill/install', data);
}

export function uninstallSkill(bindingId: number) {
  return del(`/skill/install/${bindingId}`);
}

export function updateSkillConfig(bindingId: number, configJson: string) {
  return put<McpSkillBinding>(`/skill/install/${bindingId}/config`, { configJson });
}

export function listInstalledSkills(params?: { provenance?: string; userId?: number }) {
  return get<McpSkillBinding[]>('/skill/install/installed', params);
}

export function listEffectiveSkills(userId: number) {
  return get<EffectiveSkill[]>(`/skill/install/effective/${userId}`);
}

export function submitSkillReview(bindingId: number, reason: string) {
  return post<McpSkillInstallLog>('/skill/install/submit-review', { bindingId, reason });
}

export function listSkillReviews(status: 'pending' | 'approved' | 'rejected' = 'pending') {
  return get<McpSkillInstallLog[]>('/skill/install/reviews', { status });
}

export function approveSkillReview(logId: number, comment?: string) {
  return post<McpSkillInstallLog>(`/skill/install/reviews/${logId}/approve`, { comment });
}

export function rejectSkillReview(logId: number, comment?: string) {
  return post<McpSkillInstallLog>(`/skill/install/reviews/${logId}/reject`, { comment });
}

// ========== SkillHub 市场 ==========

export interface MarketSkill {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  icon?: string;
  tags?: string[];
  version: string;
  author?: string;
  installed: boolean;
  installable: boolean;
  updateAvailable?: boolean;
  readme?: string;
  /** 工具定义列表 */
  toolDefinitions?: {
    name: string;
    description?: string;
    input_schema?: Record<string, any>;
  }[];
}

export function listMarketSkills() {
  return get<MarketSkill[]>('/skill/market/list');
}

export function installMarketSkill(id: string, data?: { name?: string; config?: Record<string, string> }) {
  return post(`/skill/market/${id}/install`, data);
}

// ========== 版本管理 ==========

export function getSkillVersions(id: number) {
  return get<McpSkillVersion[]>(`/skill/${id}/versions`);
}

export function rollbackSkill(id: number, version: number) {
  return post(`/skill/${id}/rollback?version=${version}`);
}

// ========== 导入/导出（.skill.zip 包格式） ==========

export interface ValidationIssue {
  type: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface SkillImportResult {
  success: boolean;
  message: string;
  issues: ValidationIssue[];
  skillId: number | null;
}

/**
 * 导出 Skill 为 .skill.zip。
 * 触发浏览器下载。
 */
export async function exportSkillPackage(id: number) {
  const response = await apiClient.get(`/v1/skill/${id}/export`, {
    responseType: 'blob',
  });
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?(.+?)"?$/);
  const filename = match ? match[1] : `skill-${id}.skill.zip`;
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 导入 .skill.zip。
 */
export async function importSkillPackage(file: File, conflictStrategy: string = 'skip'): Promise<SkillImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('conflictStrategy', conflictStrategy);
  const response = await apiClient.post('/v1/skill/import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}
