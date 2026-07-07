// ============================================================
// 通用业务模型类型定义
// ============================================================

// ===== 用户 & 权限 =====

export interface IUser {
  id: string;
  username: string;
  email: string;
  avatar?: string;
  role: 'admin' | 'user' | 'operator';
  status: 'active' | 'inactive';
  lastLoginAt?: string;
}

export interface IFolder {
  id: string;
  name: string;
  parentId?: string;
  documents: IDocument[];
}

export interface IDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  status: 'parsing' | 'completed' | 'failed';
  progress?: number;
  createdAt: string;
}

export type PermissionRole = 'viewer' | 'editor' | 'admin';

export interface IKnowledgeBaseMember {
  userId: string;
  username: string;
  avatar?: string;
  role: PermissionRole;
  addedAt: string;
}

export interface IKnowledgeBase {
  id: string;
  name: string;
  description?: string;
  documentCount: number;
  chunkCount?: number;
  category?: string;
  status?: string;
  createdAt: string;
  updatedAt: string;
  visibility: 'public' | 'private' | 'restricted';
  members: IKnowledgeBaseMember[];
  ownerId: string;
  folders?: IFolder[];
}

export interface ISource {
  documentId: string;
  documentName: string;
  content: string;
  score: number;
}

export interface IMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ISource[];
  createdAt: string;
}

export interface IChatSession {
  id: string;
  title: string;
  messages: IMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface IRecentQa {
  id: string;
  question: string;
  answer: string;
  createdAt: string;
  status: 'success' | 'failed';
}

export interface IPendingDoc {
  id: string;
  name: string;
  progress: number;
  status: 'parsing' | 'completed' | 'failed';
}

export interface IDashboardStats {
  knowledgeBaseCount: number;
  documentCount: number;
  qaCount: number;
  activeUserCount: number;
  dailyQaTrend: { date: string; count: number }[];
  kbUsageDistribution: { name: string; value: number }[];
  recentQaList: IRecentQa[];
  pendingDocuments: IPendingDoc[];
}

// ===== 智能体模块 =====

export type AgentStatus = 'draft' | 'published' | 'archived';

export interface IAgent {
  id: string;
  name: string;
  description: string;
  avatar?: string;
  status: AgentStatus;
  systemPrompt: string;
  roleDefinition: string;
  knowledgeBaseIds: string[];
  mcpToolIds: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  usageCount: number;
  openingGreetingEnabled?: boolean;
  openingWelcome?: string;
  openingQuestions?: string[];
  pushOpeningGuidance?: boolean;
  attachmentEnabled?: boolean;
  attachmentAllowedTypes?: string;
  attachmentMaxSize?: number;
  /** 关联的模型配置 ID（用于选择 API 模型或本地模型） */
  modelConfigId?: string;
}

export interface IAgentTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  systemPrompt: string;
  defaultTools: string[];
}

// ===== MCP工具模块（旧 mock 类型，逐步迁移到 McpMyTool） =====

export type McpServiceStatus = 'online' | 'offline' | 'error';

export interface IMcpTool {
  id: string;
  name: string;
  description: string;
  parameters: object;
  serviceId: string;
}

export interface IMcpService {
  id: string;
  name: string;
  description: string;
  status: McpServiceStatus;
  serverUrl: string;
  toolCount: number;
  callCount: number;
  tools: IMcpTool[];
  createdAt: string;
  isEnabled: boolean;
}

export interface IMcpCallLog {
  id: string;
  serviceId: string;
  serviceName: string;
  toolId: string;
  toolName: string;
  parameters: object;
  result: 'success' | 'failed';
  duration: number;
  errorMessage?: string;
  createdAt: string;
}

// ===== 模型训练模块 =====

export type TrainingStatus = 'queued' | 'training' | 'completed' | 'failed';
export type TrainingModelStatus = 'deployed' | 'standby' | 'archived';

export interface ITrainingTask {
  id: string;
  name: string;
  baseModel: string;
  status: TrainingStatus;
  progress: number;
  startedAt?: string;
  completedAt?: string;
  estimatedCompletionAt?: string;
  loraRank: number;
  learningRate: number;
  epochs: number;
  batchSize: number;
  trainingDataSize: number;
  loss?: number;
  accuracy?: number;
}

export interface ITrainedModel {
  id: string;
  name: string;
  baseModel: string;
  taskId: string;
  status: TrainingModelStatus;
  fileSize: number;
  createdAt: string;
  metrics: {
    accuracy: number;
    loss: number;
    perplexity: number;
  };
  evaluationCurves: {
    steps: number[];
    loss: number[];
    accuracy: number[];
  };
}
