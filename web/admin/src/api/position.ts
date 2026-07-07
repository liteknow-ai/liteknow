import { get, post, put, del } from './axios';

export interface AiPosition {
  id: string;
  name: string;
  role: string;
  description: string;
  promptTemplateCode: string;
  /** 从 sys_prompt_i18n 解析的 prompt 内容（响应中由后端填充） */
  promptTemplate?: string;
  category: string;
  icon: string;
  tags: string;
  isSystem: boolean;
  usageCount: number;
  openingGreetingEnabled?: boolean;
  openingWelcome?: string;
  openingQuestions?: string[];
  pushOpeningGuidance?: boolean;
}

export interface PositionCategory {
  id: string;
  name: string;
  icon: string;
}

export interface CreatePositionDTO {
  name: string;
  role: string;
  description?: string;
  /** prompt 文本内容（后端存入 sys_prompt_i18n） */
  promptTemplate: string;
  category?: string;
  icon?: string;
  tags?: string;
}

export interface ApplyPositionDTO {
  agentName?: string;
  description?: string;
}

export interface ApplyPositionResult {
  success: boolean;
  templateId: string;
  role: string;
  systemPrompt: string;
  name: string;
  description: string;
}

/**
 * 获取岗位列表
 */
export async function listPositions(category?: string, search?: string): Promise<AiPosition[]> {
  const params = new URLSearchParams();
  if (category) params.append('category', category);
  if (search) params.append('search', search);
  return get<AiPosition[]>(`/ai/positions?${params.toString()}`);
}

/**
 * 获取岗位分类列表
 */
export async function getPositionCategories(): Promise<PositionCategory[]> {
  return get<PositionCategory[]>('/ai/positions/categories');
}

/**
 * 获取单个岗位详情
 */
export async function getPosition(id: string): Promise<AiPosition> {
  return get<AiPosition>(`/ai/positions/${id}`);
}

/**
 * 创建自定义岗位
 */
export async function createPosition(data: CreatePositionDTO): Promise<{ id: string; name: string; success: boolean }> {
  return post(`/ai/positions`, data);
}

/**
 * 更新自定义岗位
 */
export async function updatePosition(id: string, data: Partial<CreatePositionDTO>): Promise<void> {
  return put<void>(`/ai/positions/${id}`, data);
}

/**
 * 删除自定义岗位
 */
export async function deletePosition(id: string): Promise<void> {
  return del<void>(`/ai/positions/${id}`);
}

/**
 * 应用岗位模板
 */
export async function applyPosition(id: string, data?: ApplyPositionDTO): Promise<ApplyPositionResult> {
  return post<ApplyPositionResult>(`/ai/positions/${id}/apply`, data || {});
}
