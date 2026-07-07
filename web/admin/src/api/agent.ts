import { apiClient } from './axios';

export interface AIAgent {
  id: string;
  name: string;
  role: string;
  description: string;
  promptTemplate: string;
  knowledgeSpaceIds: string[];
  status: 'active' | 'inactive';
  creatorId: string;
  createTime: string;
  updateTime: string;
  openingGreetingEnabled?: boolean;
  openingWelcome?: string;
  openingQuestions?: string[];
  pushOpeningGuidance?: boolean;
  attachmentEnabled?: boolean;
  attachmentAllowedTypes?: string;
  attachmentMaxSize?: number;
  mcpBindings?: McpBindingVO[];
  /** 关联的模型配置 ID（用于选择 API 模型或本地模型） */
  modelConfigId?: string;
  /** 关联的 AI 岗位 ID */
  aiPositionId?: string | null;
}

export interface McpBindingDTO {
  instanceId: string;
  toolIds: string[] | null;
}

export interface McpBindingVO {
  instanceId: string;
  instanceName: string;
  toolIds: string[] | null;
  isAllTools: boolean;
  isEnabled: boolean;
}

export interface ResourceBindDTO {
  agentId: string;
  knowledgeSpaceIds?: string[];
  mcpBindings?: McpBindingDTO[];
}

export interface AIAgentCallDTO {
  agentId: string;
  input: string;
  context?: string;
  maxTokens?: number;
  temperature?: number;
  maxIterations?: number;    // ReAct 最大迭代次数
  fileIds?: string[];        // 上传的文件ID列表
  modelConfigId?: string;    // 指定使用的模型配置ID（覆盖智能体默认配置）
  sessionId?: string;        // 会话ID，用于多轮对话上下文延续
}

/** 文件上传结果 */
export interface AgentFileUploadResult {
  fileId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  fileUrl: string;
}

/**
 * 上传文件到智能体对话
 */
export async function uploadAgentFile(agentId: string, file: File): Promise<AgentFileUploadResult> {
  const token = localStorage.getItem('__global_liteknow_token') || sessionStorage.getItem('__global_liteknow_token');
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`/api/ai/agent/${agentId}/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    throw new Error('文件上传失败');
  }

  const body = await response.json();
  if (body.code === 200 && body.data) {
    return body.data;
  }
  throw new Error(body.msg || '文件上传失败');
}

export interface AISourceInfo {
  document_name: string;
  update_time?: string;
  similarity_score?: number;
  content_type?: string;
}

// 开发者调试：召回块详情
export interface AIRetrievedChunk {
  content_preview: string;      // 内容预览（前200字）
  full_content: string;         // 完整内容
  document_name: string;        // 文档名
  update_time?: string;         // 更新时间
  similarity_score: number;     // 相似度分数
  content_type?: string;        // 内容类型
  is_latest_version?: boolean;  // 是否最新版本
  chunk_id?: string;            // Chunk ID
  knowledge_base_id?: string;   // 知识库ID
  // Query改写新增字段
  query_source?: string;        // 来源类型: "original" | "rewritten"
  query_sources?: string[];     // 多源融合时的所有来源
  rewrite_query?: string;       // 具体改写语句
  rewrite_type?: string;        // 改写类型
}

// 开发者调试：检索迭代日志
export interface AIRetrievalLog {
  iteration: number;            // 迭代次数
  thought?: string;             // 思考内容
  action?: string;              // 执行动作
  observation?: string;         // 观察结果
  results_count?: number;       // 结果数量
  // Query改写新增字段
  rewrite_queries?: string[];   // 改写后的查询语句
  rewrite_types?: string[];     // 改写类型标签
  trigger_reason?: string;      // 触发原因
  // 步骤详情字段
  step?: string;                // 步骤类型: intent_classification | react_retrieval | query_rewrite | result_aggregation
  intent?: string;              // 意图识别结果
  confidence?: number;          // 意图置信度
  matched_keywords?: string[];  // 匹配关键词
  before_count?: number;        // 改写前结果数
  after_count?: number;         // 改写后结果数
  top_sources?: string[];       // 主要来源文档
}

// 开发者调试信息
export interface AIDebugInfo {
  intent_confidence?: number;   // 意图置信度
  matched_keywords?: string[];  // 匹配关键词
  is_fallback?: boolean;        // 是否降级
  aggregation_count?: number;   // 聚合结果数
  timing_ms?: {                 // 各阶段耗时(ms)
    intent?: number;
    retrieval?: number;
    rewrite?: number;
    aggregation?: number;
    llm_generation?: number;
    total?: number;
  };
  token_estimate?: {            // Token估算
    prompt?: number;
    output?: number;
    context_chars?: number;
  };
  model?: {                     // 模型信息
    name?: string;
    engine?: string;
  };
}

export interface AIAgentCallResult {
  agentId: string;
  response: string;
  thought?: string;
  toolCalls?: Array<{
    toolName: string;
    parameters: Record<string, any>;
    status?: string;
    result?: string;
    durationMs?: number;
    iteration?: number;      // ReAct 轮次
  }>;
  sources?: AISourceInfo[];  // 新增：详细溯源信息
  intent?: string;            // 新增：场景意图
  executionTime: number;
  finishReason: 'completed' | 'tool_call' | 'timeout' | 'error' | 'max_iterations_reached';
  iterations?: number;        // ReAct 实际迭代次数
  // 开发者调试字段
  retrievedChunks?: AIRetrievedChunk[];  // 召回内容详情
  retrievalLogs?: AIRetrievalLog[];      // 检索过程日志
  debugInfo?: AIDebugInfo;               // 调试元信息
}

export async function createAgent(data: Omit<AIAgent, 'id' | 'createTime' | 'updateTime'>): Promise<AIAgent> {
  const response = await apiClient.post<AIAgent>('/ai/agent', data);
  return response.data;
}

export async function getAgent(agentId: string): Promise<AIAgent> {
  const response = await apiClient.get<AIAgent>(`/ai/agent/${agentId}`);
  return response.data;
}

export async function updateAgent(agentId: string, data: Partial<AIAgent>): Promise<AIAgent> {
  const response = await apiClient.put<AIAgent>(`/ai/agent/${agentId}`, data);
  return response.data;
}

export async function deleteAgent(agentId: string): Promise<void> {
  const response = await apiClient.delete<void>(`/ai/agent/${agentId}`);
  return response.data;
}

export async function listAgents(page: number = 1, size: number = 10): Promise<AIAgent[]> {
  const response = await apiClient.get<AIAgent[]>('/ai/agent', { params: { page, size } });
  return response.data;
}

export interface AgentOpeningInfo {
  shouldShow: boolean;
  welcome?: string;
  questions?: string[];
  reason?: 'first_visit' | 'timeout_12h';
}

/**
 * 查询智能体开场白信息
 */
export async function getAgentOpening(agentId: string): Promise<AgentOpeningInfo> {
  const response = await apiClient.get<AgentOpeningInfo>(`/ai/agent/${agentId}/opening`);
  return response.data;
}

/**
 * 记录用户与智能体的交互时间
 */
export async function recordAgentInteraction(agentId: string): Promise<void> {
  await apiClient.post(`/ai/agent/${agentId}/interaction`);
}

export async function bindResource(agentId: string, data: Omit<ResourceBindDTO, 'agentId'>): Promise<AIAgent> {
  const response = await apiClient.post<AIAgent>(`/ai/agent/${agentId}/bind-resource`, data);
  return response.data;
}

/** 历史会话记录 */
export interface AgentSession {
  sessionId: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * 查询历史会话列表。
 */
export async function listAgentSessions(agentId: string, page: number = 1, size: number = 20): Promise<{ records: AgentSession[]; total: number }> {
  const response = await apiClient.get<{ records: AgentSession[]; total: number }>(`/ai/agent/${agentId}/sessions`, { params: { page, size } });
  return response.data || { records: [], total: 0 };
}

/**
 * 删除历史会话。
 */
export async function deleteAgentSession(agentId: string, sessionId: string): Promise<void> {
  await apiClient.delete(`/ai/agent/${agentId}/sessions/${sessionId}`);
}

export async function callAgent(agentId: string, data: Omit<AIAgentCallDTO, 'agentId'>): Promise<AIAgentCallResult> {
  const response = await apiClient.post<AIAgentCallResult>(`/ai/agent/${agentId}/call`, data);
  return response.data;
}

function extractAgentResultText(evt: any): string {
  const result = evt?.result && typeof evt.result === 'object' ? evt.result : evt;
  const content = result?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return typeof result?.text === 'string' ? result.text : '';
  return content
    .map((block: any) => {
      if (!block || typeof block !== 'object') return '';
      if (typeof block.text === 'string') return block.text;
      return '';
    })
    .join('');
}

/**
 * 流式调用智能体 - SSE 响应
 */
export async function callAgentStream(
  agentId: string,
  data: Omit<AIAgentCallDTO, 'agentId'>,
  onMessage: (content: string, done: boolean) => void,
  onThought?: (thought: string) => void
): Promise<void> {
  const token = localStorage.getItem('__global_liteknow_token') || sessionStorage.getItem('__global_liteknow_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`/api/ai/agent/${agentId}/call/stream`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error('流式调用失败');
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('无法获取响应流');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let thinkingText = '';
  let responseText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = '';

    for (const line of lines) {
      if (line.startsWith('data:')) {
        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;

        try {
          const json = JSON.parse(dataStr);
          const type = String(json.type || json.event || '');
          if (type === 'CUSTOM' && json.name === 'error') {
            throw new Error(String(json.value?.message || '流式调用失败'));
          }
          if (type === 'THINKING_BLOCK_DELTA') {
            thinkingText += String(json.delta || '');
            onThought?.(thinkingText);
            continue;
          }
          if (type === 'TEXT_BLOCK_DELTA') {
            const delta = String(json.delta || '');
            responseText += delta;
            onMessage(delta, false);
            continue;
          }
          if (type === 'AGENT_RESULT') {
            const finalText = extractAgentResultText(json);
            if (finalText && !responseText) {
              onMessage(finalText, true);
            }
            continue;
          }
          if (type === 'AGENT_END') {
            onMessage('', true);
            continue;
          }
          if (json.thought && onThought) {
            onThought(json.thought);
          }
          if (json.content) {
            responseText += json.content;
            onMessage(json.content, json.done || false);
          }
        } catch {
          // 非 JSON 格式，直接作为内容处理
          if (dataStr && dataStr !== '{"done": true}') {
            onMessage(dataStr, false);
          }
        }
      } else if (line.startsWith('event: thought')) {
        // 下一个 data 行是 thought
        const nextLineIndex = lines.indexOf(line) + 1;
        if (nextLineIndex < lines.length && lines[nextLineIndex].startsWith('data:')) {
          const thoughtStr = lines[nextLineIndex].slice(5).trim();
          try {
            const json = JSON.parse(thoughtStr);
            if (json.thought && onThought) {
              onThought(json.thought);
            }
          } catch {
            // ignore
          }
        }
      }
    }
  }

  onMessage('', true);
}

/**
 * 企业级流式调用智能体 - SSE 响应，含意图识别/检索/改写等阶段事件
 */
export interface AgentStreamEvent {
  /** stage | token | tool_call | done | thinking | error */
  event: 'stage' | 'token' | 'tool_call' | 'done' | 'thinking' | 'error';
  stage?: string;
  content?: string;
  data?: any;
  intent?: string;
  thought?: string;
  sources?: AISourceInfo[];
  debug_info?: AIDebugInfo;
  retrieved_chunks?: AIRetrievedChunk[];
  retrieval_logs?: AIRetrievalLog[];
  knowledge_base_ids?: string[];
  /** tool_call event fields */
  toolName?: string;
  status?: string;
  result?: string;
  durationMs?: number;
  iteration?: number;
  done?: boolean;
  error?: string;
  code?: number;
}

export interface AgentStreamCallbacks {
  onStage?: (stage: string, data: any) => void;
  onToken?: (token: string) => void;
  onThinking?: (thinking: string) => void;
  onToolCall?: (toolCall: { toolName: string; status: string; result?: string; durationMs?: number; iteration?: number }) => void;
  onDone?: (result: AIAgentCallResult) => void;
  onError?: (error: string) => void;
}

export async function callAgentStreaming(
  agentId: string,
  data: Omit<AIAgentCallDTO, 'agentId'>,
  callbacks: AgentStreamCallbacks
): Promise<void> {
  const token = localStorage.getItem('__global_liteknow_token') || sessionStorage.getItem('__global_liteknow_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`/api/ai/agent/${agentId}/call/stream`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error('流式调用失败');
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('无法获取响应流');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let doneCalled = false;
  let thinkingText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    // 保留最后一段不完整行，等待下个chunk拼合
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr) continue;

      try {
        const evt: AgentStreamEvent = JSON.parse(dataStr);
        const rawEvt: any = evt;
        const type = String(rawEvt.type || rawEvt.event || '');

        if (type === 'CUSTOM' && rawEvt.name === 'error') {
          callbacks.onError?.(String(rawEvt.value?.message || '流式调用失败'));
          doneCalled = true;
          continue;
        }
        if (type === 'EXCEED_MAX_ITERS') {
          callbacks.onError?.('Agent 迭代次数超过限制');
          doneCalled = true;
          continue;
        }
        if (type === 'THINKING_BLOCK_DELTA') {
          thinkingText += String(rawEvt.delta || '');
          callbacks.onThinking?.(thinkingText);
          continue;
        }
        if (type === 'TEXT_BLOCK_DELTA') {
          callbacks.onToken?.(String(rawEvt.delta || ''));
          continue;
        }
        if (
          type === 'TOOL_CALL_START' ||
          type === 'TOOL_CALL_DELTA' ||
          type === 'TOOL_CALL_END' ||
          type === 'TOOL_RESULT_START' ||
          type === 'TOOL_RESULT_TEXT_DELTA' ||
          type === 'TOOL_RESULT_DATA_DELTA' ||
          type === 'TOOL_RESULT_END'
        ) {
          callbacks.onToolCall?.({
            toolName: String(rawEvt.toolCallName || rawEvt.toolName || ''),
            status: type.endsWith('_END') ? String(rawEvt.state || 'completed').toLowerCase() : 'running',
            result:
              typeof rawEvt.delta === 'string'
                ? rawEvt.delta
                : rawEvt.data !== undefined
                ? JSON.stringify(rawEvt.data)
                : undefined,
          });
          continue;
        }
        if (type === 'AGENT_RESULT') {
          doneCalled = true;
          callbacks.onDone?.({
            agentId,
            response: extractAgentResultText(rawEvt),
            thought: thinkingText,
            intent: '',
            sources: [],
            debugInfo: undefined,
            retrievedChunks: [],
            retrievalLogs: [],
            executionTime: 0,
            finishReason: 'completed',
          });
          continue;
        }
        if (type === 'AGENT_END') {
          doneCalled = true;
          callbacks.onDone?.({ agentId, response: '', thought: thinkingText, intent: '', sources: [], debugInfo: undefined, retrievedChunks: [], retrievalLogs: [], executionTime: 0, finishReason: 'completed' });
          continue;
        }

        // 检测服务端推送的错误事件（event 缺失但有 error/code 字段）
        if (evt.error && evt.code) {
          callbacks.onError?.(evt.error);
          doneCalled = true;
          continue;
        }

        switch (evt.event) {
          case 'stage':
            callbacks.onStage?.(evt.stage || '', evt.data || {});
            break;
          case 'thinking':
            if (evt.content) {
              thinkingText += evt.content;
              callbacks.onThinking?.(thinkingText);
            }
            break;
          case 'token':
            if (evt.content) {
              callbacks.onToken?.(evt.content);
            }
            break;
          case 'tool_call':
            callbacks.onToolCall?.({
              toolName: evt.toolName || '',
              status: evt.status || '',
              result: evt.result,
              durationMs: evt.durationMs,
              iteration: evt.iteration,
            });
            break;
          case 'done':
            doneCalled = true;
            // 转换为 AIAgentCallResult 格式
            const result: AIAgentCallResult = {
              agentId,
              response: evt.content || '',
              thought: evt.thought || '',
              intent: evt.intent || '',
              sources: evt.sources || [],
              debugInfo: evt.debug_info || undefined,
              retrievedChunks: evt.retrieved_chunks || [],
              retrievalLogs: evt.retrieval_logs || [],
              executionTime: 0,
              finishReason: 'completed',
            };
            callbacks.onDone?.(result);
            break;
        }
      } catch {
        // Skip non-JSON lines
      }
    }
    if (doneCalled) {
      // 已收到 done 事件，主动退出 while 循环。
      // 不调用 reader.cancel()，避免 TCP RST 导致服务端 ClientAbortException，使已发送的 SSE 事件丢失。
      break;
    }
  }

  // 流结束但未收到 done 事件时，做一次兜底回调
  if (!doneCalled) {
    callbacks.onDone?.({ agentId, response: '', thought: '', intent: '', sources: [], debugInfo: undefined, retrievedChunks: [], retrievalLogs: [], executionTime: 0, finishReason: 'completed' });
  }
}
