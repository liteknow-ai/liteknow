import { apiClient } from './axios';

// ============ 知识库管理 API ============

export interface KnowledgeSpace {
  id: string;
  name: string;
  description?: string;
  category?: string;
  parentId?: string | null;
  userId?: string;
  creatorId?: string;
  permissionStrategy?: string;
  docCount?: number;
  chunkCount?: number;
  createTime?: string;
  updateTime?: string;
  createdAt?: string;
  updatedAt?: string;
  status?: number;
}

export interface KnowledgeSpacePageResult {
  records: KnowledgeSpace[];
  total: number;
  size: number;
  current: number;
  pages: number;
}

export interface PermissionDTO {
  spaceId: string;
  roleId?: string;
  userId?: string;
  permissionType: 'read' | 'edit' | 'manage';
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  versionNum: number;
  contentDiff: string;
  editorId: string;
  editTime: string;
  operationLog: string;
}

export interface RecallTestDTO {
  testQuestion: string;
  spaceId: string;
  recallTopN: number;
  retrieveType: 'semantic' | 'fulltext' | 'fuzzy';
}

export interface RecallTestResult {
  recordId: string;
  fragments: Array<{
    fragmentId: string;
    similarityScore: number;
    sourceDocId: string;
    content: string;
    isValid: boolean;
  }>;
}

export interface RecallTestReport {
  batchId: string;
  totalQuestions: number;
  validCount: number;
  invalidCount: number;
  avgSimilarity: number;
  createTime: string;
}

export interface EffectEvaluateDTO {
  input: string;
  output: string;
  spaceId?: string;
}

export interface EffectEvaluateVO {
  evaluateId: string;
  accuracyScore: number;
  logicScore: number;
  formatScore: number;
  professionalScore: number;
  concisenessScore: number;
  totalScore: number;
  suggestions: string[];
}

export interface LocalFolderSyncDTO {
  folderPath: string;
  spaceId: string;
  syncInterval: number;
  enabled: boolean;
}

export async function createSpace(data: Omit<KnowledgeSpace, 'id' | 'createTime' | 'updateTime'>): Promise<KnowledgeSpace> {
  const response = await apiClient.post<KnowledgeSpace>('/knowledge/space', data);
  return response.data;
}

export async function getSpace(spaceId: string): Promise<KnowledgeSpace> {
  const response = await apiClient.get<KnowledgeSpace>(`/knowledge/space/${spaceId}`);
  return response.data;
}

export async function updateSpace(spaceId: string, data: Partial<KnowledgeSpace>): Promise<KnowledgeSpace> {
  const response = await apiClient.put<KnowledgeSpace>(`/knowledge/space/${spaceId}`, data);
  return response.data;
}

export async function deleteSpace(spaceId: string): Promise<void> {
  const response = await apiClient.delete<void>(`/knowledge/space/${spaceId}`);
  return response.data;
}

export async function listSpaces(page: number = 1, size: number = 10, keyword?: string, parentId?: string): Promise<KnowledgeSpacePageResult> {
  const params: Record<string, any> = { page, size };
  if (keyword) params.keyword = keyword;
  if (parentId) params.parentId = parentId;
  const response = await apiClient.get<KnowledgeSpacePageResult>('/knowledge/space', { params });
  return response.data;
}

export async function configPermission(spaceId: string, data: PermissionDTO): Promise<void> {
  const response = await apiClient.post<void>(`/knowledge/space/${spaceId}/permission`, data);
  return response.data;
}

export async function rollbackDocument(docId: string, version: number): Promise<void> {
  const response = await apiClient.post<void>(`/knowledge/document/${docId}/rollback/${version}`);
  return response.data;
}

export async function getDocumentVersions(docId: string): Promise<DocumentVersion[]> {
  const response = await apiClient.get<DocumentVersion[]>(`/knowledge/document/${docId}/versions`);
  return response.data;
}

export async function configLocalFolderSync(data: LocalFolderSyncDTO): Promise<void> {
  const response = await apiClient.post<void>('/knowledge/sync/local-folder', data);
  return response.data;
}

export async function batchImportDocument(files: File[], spaceId: string): Promise<{ successCount: number; failCount: number }> {
  const formData = new FormData();
  files.forEach(file => formData.append('files', file));
  formData.append('spaceId', spaceId);
  const response = await apiClient.post<{ successCount: number; failCount: number }>('/knowledge/document/batch-import', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export async function singleRecallTest(data: RecallTestDTO): Promise<RecallTestResult> {
  const response = await apiClient.post<RecallTestResult>('/knowledge/recall/test', data);
  return response.data;
}

export async function batchImportQuestions(file: File, spaceId: string): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('spaceId', spaceId);
  const response = await apiClient.post<void>('/knowledge/recall/batch-import-questions', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

export async function generateReport(batchId: string): Promise<RecallTestReport> {
  const response = await apiClient.get<RecallTestReport>(`/knowledge/recall/report/${batchId}`);
  return response.data;
}

export async function evaluateEffect(data: EffectEvaluateDTO): Promise<EffectEvaluateVO> {
  const response = await apiClient.post<EffectEvaluateVO>('/knowledge/effect/evaluate', data);
  return response.data;
}

export async function compareEffect(beforeId: string, afterId: string): Promise<{ before: EffectEvaluateVO; after: EffectEvaluateVO }> {
  const response = await apiClient.get<{ before: EffectEvaluateVO; after: EffectEvaluateVO }>(`/knowledge/effect/compare/${beforeId}/${afterId}`);
  return response.data;
}

export async function exportReport(evaluateId: string): Promise<{ url: string; fileName: string }> {
  const response = await apiClient.get<{ url: string; fileName: string }>(`/knowledge/effect/export-report/${evaluateId}`);
  return response.data;
}

// ============ 文档管理 API ============

export interface KbDocument {
  id: string;
  spaceId: string;
  name: string;
  content: string;
  version: number;
  status: 'active' | 'inactive' | 'deleted';
  type: string;
  size: number;
  creatorId: string;
  parseStatus: number;  // 0=未处理, 1=等待处理, 2=已完成, 3=失败
  chunkCount?: number;
  fileSize?: number;
  createdAt: string;
  updatedAt: string;
}

export async function listDocuments(spaceId: string, page: number = 1, size: number = 20): Promise<{ records: KbDocument[]; total: number }> {
  const response = await apiClient.get<{ records: KbDocument[]; total: number }>(`/knowledge/document/list/${spaceId}`, {
    params: { page, size }
  });
  return response.data;
}

export async function deleteDocument(docId: string): Promise<void> {
  await apiClient.delete(`/knowledge/document/${docId}`);
}

export async function retryDocument(docId: string): Promise<void> {
  await apiClient.post(`/knowledge/document/${docId}/retry`);
}

// ============ 召回测试历史 API ============

export interface RecallTestHistory {
  id: string;
  query: string;
  spaceId: string;
  spaceName: string;
  topK: number;
  retrieveType: string;
  results: RecallTestResult;
  rating?: string;
  issues?: string[];
  notes?: string;
  duration: number;
  createdAt: string;
  createdBy: string;
  resultCount: number;
  avgScore: number;
}

export async function listRecallTestHistory(page: number = 1, size: number = 20): Promise<{ records: RecallTestHistory[]; total: number }> {
  const response = await apiClient.get<{ records: RecallTestHistory[]; total: number }>('/knowledge/recall/history', {
    params: { page, size }
  });
  return response.data;
}

export async function saveRecallTestResult(data: Partial<RecallTestHistory>): Promise<RecallTestHistory> {
  const response = await apiClient.post<RecallTestHistory>('/knowledge/recall/history', data);
  return response.data;
}

export async function deleteRecallTestHistory(id: string): Promise<void> {
  await apiClient.delete(`/knowledge/recall/history/${id}`);
}

// ============ 效果评测任务 API ============

export interface EvaluationTask {
  id: string;
  name: string;
  model: string;
  dataset: string;
  metrics: string[];
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  score?: number;
  description?: string;
  createdAt: string;
  completedAt?: string;
}

export async function listEvaluationTasks(page: number = 1, size: number = 20): Promise<{ records: EvaluationTask[]; total: number }> {
  const response = await apiClient.get<{ records: EvaluationTask[]; total: number }>('/knowledge/effect/tasks', {
    params: { page, size }
  });
  return response.data;
}

export async function createEvaluationTask(data: Omit<EvaluationTask, 'id' | 'status' | 'progress' | 'createdAt'>): Promise<EvaluationTask> {
  const response = await apiClient.post<EvaluationTask>('/knowledge/effect/tasks', data);
  return response.data;
}

export async function deleteEvaluationTask(id: string): Promise<void> {
  await apiClient.delete(`/knowledge/effect/tasks/${id}`);
}

export async function startEvaluationTask(id: string): Promise<void> {
  await apiClient.post(`/knowledge/effect/tasks/${id}/start`);
}

// ============ 切片管理 API ============

export interface ChunkConfig {
  chunkStrategy: string;
  chunkSize: number;
  overlapSize: number;
  separator: string;
  searchMode: string;
  similarityThreshold: number;
  topK: number;
  enableCleaning: boolean;
  removeHeadersFooters: boolean;
  removeEmptyLines: boolean;
  mergeShortParagraphs: boolean;
}

export interface KbChunkItem {
  id: string;
  documentId: string;
  documentName: string;
  content: string;
  chunkIndex: number;
  tokenCount: number;
  charCount: number;
  status: string;
  vectorId: string;
  metadata: string;
  createdAt: string;
}

export async function getChunkConfig(spaceId: string): Promise<ChunkConfig> {
  const response = await apiClient.get<ChunkConfig>(`/knowledge/space/${spaceId}/config`);
  return response.data;
}

export async function updateChunkConfig(spaceId: string, config: Partial<ChunkConfig>): Promise<void> {
  await apiClient.put(`/knowledge/space/${spaceId}/config`, config);
}

export async function listChunks(
  spaceId: string,
  params: { page?: number; size?: number; documentId?: string; keyword?: string }
): Promise<{ records: KbChunkItem[]; total: number }> {
  const response = await apiClient.get<{ records: KbChunkItem[]; total: number }>(`/knowledge/space/${spaceId}/chunks`, { params });
  return response.data;
}

export async function updateChunk(chunkId: string, data: { content?: string; status?: string; keywords?: string[] }): Promise<void> {
  await apiClient.put(`/knowledge/chunk/${chunkId}`, data);
}

export async function deleteChunkApi(chunkId: string): Promise<void> {
  await apiClient.delete(`/knowledge/chunk/${chunkId}`);
}

export async function batchDeleteChunksApi(chunkIds: string[]): Promise<void> {
  await apiClient.post('/knowledge/chunk/batch-delete', { ids: chunkIds });
}
