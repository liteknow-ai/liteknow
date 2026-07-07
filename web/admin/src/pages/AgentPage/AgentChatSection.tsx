import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  SendIcon,
  BotIcon,
  UserIcon,
  SparklesIcon,
  RefreshCwIcon,
  CopyIcon,
  ThumbsUpIcon,
  ThumbsDownIcon,
  Loader2Icon,
  MessageSquareIcon,
  BrainIcon,
  WrenchIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  TerminalIcon,
  LightbulbIcon,
  TargetIcon,
  LockIcon,
  ShieldCheckIcon,
  FileTextIcon,
  PaperclipIcon,
  XIcon,
  ImageIcon,
  FileIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Streamdown } from '@/components/ui/streamdown';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';
import type { IAgent } from '@/data/mock-data';
import { callAgent, callAgentStreaming, getAgentOpening, recordAgentInteraction, uploadAgentFile, listAgentSessions, deleteAgentSession, AgentOpeningInfo, AIAgentCallResult, AIRetrievedChunk, AIRetrievalLog, AIDebugInfo, AgentSession } from '@/api/agent';
import { listModels, ModelConfig } from '@/api/models';

interface UploadedAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
}

// 工具调用步骤
interface IToolStep {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  input?: string;
  output?: string;
  duration?: number;
}

// 思考步骤
interface IThinkingStep {
  id: string;
  type: 'analysis' | 'planning' | 'reasoning' | 'reflection';
  content: string;
  timestamp: string;
}

// 任务拆解
interface ITaskBreakdown {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'in_progress' | 'completed';
  subtasks?: ITaskBreakdown[];
}

// 知识来源详细信息
interface ISourceInfo {
  document_name: string;
  update_time?: string;
  similarity_score?: number;
  content_type?: string;
}

// 开发者调试：召回块详情
interface IRetrievedChunk {
  content_preview: string;
  full_content: string;
  document_name: string;
  update_time?: string;
  similarity_score: number;
  content_type?: string;
  is_latest_version?: boolean;
  chunk_id?: string;
  knowledge_base_id?: string;
  // Query改写新增字段
  query_source?: string;
  query_sources?: string[];
  rewrite_query?: string;
  rewrite_type?: string;
}

// 开发者调试：检索迭代日志
interface IRetrievalLog {
  iteration: number;
  step?: string;
  input?: string | Record<string, any>;
  thought?: string;
  decision?: string;  // 决策字段
  action?: string;
  observation?: string;
  output?: Record<string, any>;
  reasoning?: string;
  results_count?: number;
  // Query改写新增字段
  rewrite_queries?: string[];
  rewrite_types?: string[];
  trigger_reason?: string;
  // ReAct检索新增字段
  action_type?: string;
  coverage?: number;
  top_score?: number;
  query_used?: string;
  cumulative_count?: number;
  current_count?: number;
  // 去重/聚合新增字段
  before_count?: number;
  after_count?: number;
  removed_count?: number;
  removed_preview?: Array<{ content_preview: string; score: number; document: string; kb_id?: string }>;
  retained_preview?: Array<{ rank: number; content_preview: string; score: number; document: string; kb_id?: string; full_content_length?: number; content_type?: string; is_latest?: boolean; chunk_id?: string }>;
  retained_items_preview?: Array<{ rank: number; content_preview: string; score: number; document: string; kb_id?: string }>;
  aggregated_preview?: Array<{ rank: number; content_preview: string; full_content_length: number; score: number; document: string; content_type: string; is_latest: boolean; kb_id: string; chunk_id: string }>;
  context_preview?: string;
  final_sources?: Array<{ document_name: string; update_time?: string; similarity_score?: number; content_type?: string }>;
  // 步骤详情字段
  intent?: string;
  confidence?: number;
  matched_keywords?: string[];
  content_types?: string[];
  type_distribution?: Record<string, number>;
  latest_count?: number;
  old_count?: number;
  semantic_dedup_removed?: number;
  top_sources?: string[];
  top_scores?: number[];
  top_documents?: string[];
  context_length?: number;
  response_length?: number;
  sources_count?: number;
  is_fallback?: boolean;
}

// 开发者调试信息
interface IDebugInfo {
  intent_confidence?: number;
  matched_keywords?: string[];
  is_fallback?: boolean;
  aggregation_count?: number;
}

// 消息类型
interface IMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  thinkingSteps?: IThinkingStep[];
  toolSteps?: IToolStep[];
  taskBreakdown?: ITaskBreakdown[];
  knowledgeSources?: string[];
  sourceInfo?: ISourceInfo[];  // 新增：详细的溯源信息
  intent?: string;             // 新增：场景意图
  thought?: string;            // 新增：思考过程
  // 开发者调试字段
  retrievedChunks?: IRetrievedChunk[];  // 召回内容详情
  retrievalLogs?: IRetrievalLog[];      // 检索过程日志
  debugInfo?: IDebugInfo;               // 调试元信息
  // 错误状态
  isError?: boolean;          // 是否为错误消息
  retryInput?: string;        // 重试时的原始输入
  // 用户反馈
  feedback?: 'like' | 'dislike' | null;  // 用户对AI回复的反馈
  originalInput?: string;     // 原始用户输入（用于重新生成）
  // 附件
  files?: Array<{
    id: string;
    name: string;
    size: number;
    type: string;
    url: string;
  }>;
}

interface IAgentChatSectionProps {
  agent: IAgent | null;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.1 },
  },
};

const messageVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.95 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring', stiffness: 300, damping: 24 },
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } },
};

const thinkingVariants = {
  hidden: { opacity: 0, height: 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    transition: { duration: 0.3, ease: 'easeOut' },
  },
  exit: { opacity: 0, height: 0, transition: { duration: 0.2 } },
};

const toolStepVariants = {
  hidden: { opacity: 0, x: -10 },
  visible: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.1, duration: 0.3 },
  }),
};


export default function AgentChatSection({ agent }: IAgentChatSectionProps) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<IMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [showThinking, setShowThinking] = useState(true);
  const [currentThinking, setCurrentThinking] = useState<IThinkingStep[]>([]);
  const [streamingThinkingText, setStreamingThinkingText] = useState<string>('');
  const isSendingRef = useRef(false);
  const [currentTools, setCurrentTools] = useState<IToolStep[]>([]);
  const [currentTasks, setCurrentTasks] = useState<ITaskBreakdown[]>([]);
  const [openingInfo, setOpeningInfo] = useState<AgentOpeningInfo | null>(null);
  const [interactionRecorded, setInteractionRecorded] = useState(false);
  const [hasSentMessage, setHasSentMessage] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedAttachments, setUploadedAttachments] = useState<UploadedAttachment[]>([]);
  const [availableModels, setAvailableModels] = useState<ModelConfig[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const generateSessionId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [sessionId, setSessionId] = useState<string>(generateSessionId());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessionList, setSessionList] = useState<AgentSession[]>([]);
  const [sessionListLoading, setSessionListLoading] = useState(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, currentThinking, currentTools]);

  // 加载开场白信息
  useEffect(() => {
    if (!agent) return;
    setOpeningInfo(null);
    setHasSentMessage(false);
    setInteractionRecorded(false);
    setMessages([]);
    setSelectedModelId(agent.modelConfigId || null);
    setSessionId(generateSessionId());
    getAgentOpening(agent.id).then(info => {
      setOpeningInfo(info);
    }).catch(() => {
      setOpeningInfo(null);
    });
  }, [agent?.id]);

  // 加载可用模型列表，默认选中本地模型
  useEffect(() => {
    listModels().then(res => {
      const enabledModels = res.records.filter(m => m.enabled);
      setAvailableModels(enabledModels);
      // 当智能体未指定模型时，默认选中第一个本地模型
      setSelectedModelId(prev => {
        if (prev) return prev;
        const localModel = enabledModels.find(m => m.type === 'local');
        return localModel ? localModel.id : (enabledModels[0]?.id || null);
      });
    }).catch(() => {
      setAvailableModels([]);
    });
  }, []);

  const adjustTextareaHeight = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
    }
  };

  useEffect(() => {
    adjustTextareaHeight();
  }, [inputValue]);

  // 记录交互时间
  const recordInteraction = async () => {
    if (interactionRecorded || !agent?.id) return;
    try {
      await recordAgentInteraction(agent.id);
      setInteractionRecorded(true);
    } catch {
      // 静默失败，不影响用户体验
    }
  };

  // 处理推荐问题点击
  const handleSuggestedQuestion = async (question: string) => {
    if (isLoading) return;

    const userMessage: IMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');
    setHasSentMessage(true);
    setOpeningInfo(null); // 隐藏开场白

    // 记录交互时间（不阻塞消息发送）
    recordInteraction();

    // 创建占位消息用于流式更新
    const assistantId = crypto.randomUUID();
    const placeholderMessage: IMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      originalInput: question,
    };
    setMessages((prev) => [...prev, placeholderMessage]);
    setStreamingMessageId(assistantId);

    try {
      await callAgentStreaming(
        agent.id,
        { input: question, maxTokens: 512, temperature: 0.7, modelConfigId: selectedModelId || undefined, sessionId },
        {
          onStage: (stage, data) => {
            if (stage === 'intent' && data?.intent) {
              setCurrentThinking([{
                id: 'think-1',
                type: 'analysis' as const,
                content: `意图识别: ${data.intent} (置信度: ${(data.confidence || 0).toFixed(2)})`,
                timestamp: new Date().toISOString(),
              }]);
            }
          },
          onThinking: (thinking) => {
            setStreamingThinkingText(thinking);
          },
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + token }
                  : m
              )
            );
          },
          onToolCall: (toolCall) => {
            setCurrentTools((prev) => {
              const stepId = `tool-${toolCall.toolName}-${toolCall.iteration || 0}`;
              const existing = prev.findIndex((t) => t.id === stepId);
              const step: IToolStep = {
                id: stepId,
                name: toolCall.toolName,
                status: toolCall.status === 'success' ? 'completed' : 'error',
                output: toolCall.result,
                duration: toolCall.durationMs,
              };
              if (existing >= 0) {
                const next = [...prev];
                next[existing] = step;
                return next;
              }
              return [...prev, step];
            });
          },
          onError: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: '服务器异常', isError: true }
                  : m
              )
            );
          },
          onDone: (result) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const sourceInfo = result.sources?.map(src => ({
                  document_name: src.document_name || '',
                  update_time: src.update_time || '',
                  similarity_score: src.similarity_score ?? 0,
                  content_type: src.content_type || '',
                })) || [];

                const buildChunks = (chunks: any[] | undefined) =>
                  Array.isArray(chunks) ? chunks.filter(Boolean).map((rc: any) => ({
                    content_preview: rc?.content_preview || '',
                    full_content: rc?.full_content || '',
                    document_name: rc?.document_name || '未知文档',
                    update_time: rc?.update_time || '',
                    similarity_score: rc?.similarity_score ?? 0,
                    content_type: rc?.content_type || '',
                    is_latest_version: rc?.is_latest_version ?? false,
                    chunk_id: rc?.chunk_id || '',
                    knowledge_base_id: rc?.knowledge_base_id || '',
                    query_source: rc?.query_source || '',
                    query_sources: Array.isArray(rc?.query_sources) ? rc.query_sources : [],
                    rewrite_query: rc?.rewrite_query || '',
                    rewrite_type: rc?.rewrite_type || '',
                  })) : [];

                const retrievedChunks = buildChunks(
                  (result as any).retrieved_chunks ?? result.retrievedChunks
                );

                const retrievalLogs = Array.isArray((result as any).retrieval_logs)
                  ? (result as any).retrieval_logs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      step: rl?.step || '',
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      action_type: rl?.action_type || '',
                      coverage: rl?.coverage ?? 0,
                      top_score: rl?.top_score ?? 0,
                      query_used: rl?.query_used || '',
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      intent: rl?.intent || '',
                    }))
                  : Array.isArray(result.retrievalLogs)
                  ? result.retrievalLogs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      step: rl?.step || '',
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      action_type: rl?.action_type || '',
                      coverage: rl?.coverage ?? 0,
                      top_score: rl?.top_score ?? 0,
                      query_used: rl?.query_used || '',
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      intent: rl?.intent || '',
                    }))
                  : [];

                const debugInfo: any = result.debugInfo ? {
                  intent_confidence: result.debugInfo?.intent_confidence ?? 0,
                  matched_keywords: Array.isArray(result.debugInfo?.matched_keywords) ? result.debugInfo.matched_keywords : [],
                  is_fallback: result.debugInfo?.is_fallback ?? false,
                  aggregation_count: result.debugInfo?.aggregation_count ?? 0,
                } : undefined;

                const toolSteps: IToolStep[] = (result.toolCalls || [])
                  .filter(tc => tc.status === 'success' || tc.status === 'error')
                  .map(tc => ({
                    id: `tool-${tc.toolName}-${tc.iteration || 0}`,
                    name: tc.toolName,
                    status: tc.status === 'success' ? 'completed' : 'error',
                    output: tc.result,
                    duration: tc.durationMs,
                  }));

                return {
                  ...m,
                  content: result.response || m.content,
                  sourceInfo,
                  intent: result.intent || undefined,
                  thought: result.thought,
                  thinkingSteps: result.thought ? [{
                    id: 'thinking-final',
                    type: 'reasoning' as const,
                    content: result.thought,
                    timestamp: new Date().toISOString(),
                  }] : undefined,
                  toolSteps,
                  retrievedChunks,
                  retrievalLogs,
                  debugInfo,
                };
              })
            );
          },
        }
      );
    } catch (error) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: '服务器异常', isError: true, retryInput: question }
            : m
        )
      );
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      setCurrentThinking([]);
      setCurrentTools([]);
      setCurrentTasks([]);
    }
  };

  // ===== 附件上传相关 =====

  const isImageFile = (file: File): boolean => file.type.startsWith('image/');

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    // 先拷贝 FileList 到数组，再清空 input value
    // 注意：FileList 是 live 对象，e.target.value = '' 会原地清空 FileList
    const fileArray = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileArray.length === 0) return;

    // 类型过滤
    const allowedTypes = agent?.attachmentAllowedTypes || '';
    const allowedExts = allowedTypes ? allowedTypes.split(',').map(s => s.trim().toLowerCase()) : [];

    for (const file of fileArray) {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';

      // 校验文件类型
      if (allowedExts.length > 0 && !allowedExts.includes(ext)) {
        toast.error(`不支持的文件类型: .${ext}`);
        continue;
      }

      // 校验文件大小
      const maxSize = agent?.attachmentMaxSize || 20;
      if (file.size > maxSize * 1024 * 1024) {
        toast.error(`文件 "${file.name}" 超过大小限制(${maxSize}MB)`);
        continue;
      }

      // 加入待上传列表
      setSelectedFiles(prev => [...prev, file]);
    }
  };

  // 上传队列：监控 selectedFiles，逐个上传
  useEffect(() => {
    if (selectedFiles.length === 0 || isUploading) return;
    const file = selectedFiles[0];
    setIsUploading(true);

    (async () => {
      try {
        const result = await uploadAgentFile(agent.id, file);
        setSelectedFiles(prev => prev.filter(f => f !== file));
        setUploadedAttachments(prev => [...prev, {
          id: result.fileId,
          name: result.fileName,
          size: result.fileSize,
          type: result.fileType,
          url: result.fileUrl,
        }]);
      } catch (e) {
        console.error('上传文件失败:', e);
        toast.error(`文件 "${file.name}" 上传失败`);
        setSelectedFiles(prev => prev.filter(f => f !== file));
      } finally {
        setIsUploading(false);
      }
    })();
  }, [selectedFiles, isUploading]);

  const handleRemoveFile = (index: number) => {
    setUploadedAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleSendMessage = async () => {
    const hasText = inputValue.trim().length > 0;
    const hasFiles = uploadedAttachments.length > 0;
    if (!hasText && !hasFiles) return;
    if (isLoading || isUploading || selectedFiles.length > 0 || isSendingRef.current) return;
    isSendingRef.current = true;

    const fileIds = uploadedAttachments.map(f => f.id);
    const userMessage: IMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: hasText ? inputValue.trim() : '',
      timestamp: new Date().toISOString(),
      files: uploadedAttachments.length > 0 ? uploadedAttachments : undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setUploadedAttachments([]);
    setIsLoading(true);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');
    setHasSentMessage(true);
    setOpeningInfo(null); // 隐藏开场白

    // 记录交互时间（不阻塞消息发送）
    recordInteraction();

    // 创建占位消息用于流式更新
    const assistantId = crypto.randomUUID();
    const placeholderMessage: IMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      originalInput: userMessage.content,
    };
    setMessages((prev) => [...prev, placeholderMessage]);
    setStreamingMessageId(assistantId);

    // 流式调用
    try {
      await callAgentStreaming(
        agent.id,
        { input: userMessage.content, maxTokens: 512, temperature: 0.7, fileIds: fileIds.length > 0 ? fileIds : undefined, modelConfigId: selectedModelId || undefined, sessionId },
        {
          onStage: (stage, data) => {
            // 阶段更新：可用于更新thinkingSteps
            if (stage === 'intent' && data?.intent) {
              setCurrentThinking([{
                id: 'think-1',
                type: 'analysis' as const,
                content: `意图识别: ${data.intent} (置信度: ${(data.confidence || 0).toFixed(2)})`,
                timestamp: new Date().toISOString(),
              }]);
            }
          },
          onThinking: (thinking) => {
            setStreamingThinkingText(thinking);
          },
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + token }
                  : m
              )
            );
          },
          onToolCall: (toolCall) => {
            setCurrentTools((prev) => {
              const stepId = `tool-${toolCall.toolName}-${toolCall.iteration || 0}`;
              const existing = prev.findIndex((t) => t.id === stepId);
              const step: IToolStep = {
                id: stepId,
                name: toolCall.toolName,
                status: toolCall.status === 'success' ? 'completed' : 'error',
                output: toolCall.result,
                duration: toolCall.durationMs,
              };
              if (existing >= 0) {
                const next = [...prev];
                next[existing] = step;
                return next;
              }
              return [...prev, step];
            });
          },
          onError: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: '服务器异常', isError: true }
                  : m
              )
            );
          },
          onDone: (result) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;

                const sourceInfo = result.sources?.map(src => ({
                  document_name: src.document_name || '',
                  update_time: src.update_time || '',
                  similarity_score: src.similarity_score ?? 0,
                  content_type: src.content_type || '',
                })) || [];

                // 构建retrievedChunks（兼容两种命名）
                const buildChunks = (chunks: any[] | undefined) =>
                  Array.isArray(chunks) ? chunks.filter(Boolean).map((rc: any) => ({
                    content_preview: rc?.content_preview || '',
                    full_content: rc?.full_content || '',
                    document_name: rc?.document_name || '未知文档',
                    update_time: rc?.update_time || '',
                    similarity_score: rc?.similarity_score ?? 0,
                    content_type: rc?.content_type || '',
                    is_latest_version: rc?.is_latest_version ?? false,
                    chunk_id: rc?.chunk_id || '',
                    knowledge_base_id: rc?.knowledge_base_id || '',
                    query_source: rc?.query_source || '',
                    query_sources: Array.isArray(rc?.query_sources) ? rc.query_sources : [],
                    rewrite_query: rc?.rewrite_query || '',
                    rewrite_type: rc?.rewrite_type || '',
                  })) : [];

                const retrievedChunks = buildChunks(
                  (result as any).retrieved_chunks ?? result.retrievedChunks
                );

                const retrievalLogs = Array.isArray((result as any).retrieval_logs)
                  ? (result as any).retrieval_logs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      step: rl?.step || '',
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      action_type: rl?.action_type || '',
                      coverage: rl?.coverage ?? 0,
                      top_score: rl?.top_score ?? 0,
                      query_used: rl?.query_used || '',
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      intent: rl?.intent || '',
                    }))
                  : Array.isArray(result.retrievalLogs)
                  ? result.retrievalLogs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      step: rl?.step || '',
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      action_type: rl?.action_type || '',
                      coverage: rl?.coverage ?? 0,
                      top_score: rl?.top_score ?? 0,
                      query_used: rl?.query_used || '',
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      intent: rl?.intent || '',
                    }))
                  : [];

                const debugInfo: any = result.debugInfo ? {
                  intent_confidence: result.debugInfo?.intent_confidence ?? 0,
                  matched_keywords: Array.isArray(result.debugInfo?.matched_keywords) ? result.debugInfo.matched_keywords : [],
                  is_fallback: result.debugInfo?.is_fallback ?? false,
                  aggregation_count: result.debugInfo?.aggregation_count ?? 0,
                  timing_ms: result.debugInfo?.timing_ms || undefined,
                  token_estimate: result.debugInfo?.token_estimate || undefined,
                  model: result.debugInfo?.model || undefined,
                } : undefined;

                const toolSteps2: IToolStep[] = (result.toolCalls || [])
                  .filter(tc => tc.status === 'success' || tc.status === 'error')
                  .map(tc => ({
                    id: `tool-${tc.toolName}-${tc.iteration || 0}`,
                    name: tc.toolName,
                    status: tc.status === 'success' ? 'completed' : 'error',
                    output: tc.result,
                    duration: tc.durationMs,
                  }));

                return {
                  ...m,
                  content: result.response || m.content,
                  sourceInfo,
                  intent: result.intent || undefined,
                  thought: result.thought,
                  thinkingSteps: result.thought ? [{
                    id: 'thinking-final',
                    type: 'reasoning' as const,
                    content: result.thought,
                    timestamp: new Date().toISOString(),
                  }] : undefined,
                  toolSteps: toolSteps2,
                  retrievedChunks,
                  retrievalLogs,
                  debugInfo,
                };
              })
            );
          },
        }
      );
    } catch (error) {
      // 更新占位消息为错误状态
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: '服务器异常', isError: true, retryInput: userMessage.content }
            : m
        )
      );
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      setCurrentThinking([]);
      setCurrentTools([]);
      setCurrentTasks([]);
      isSendingRef.current = false;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // 重试发送消息
  const handleRetry = async (retryInput: string, failedMessageId: string) => {
    // 移除之前的错误消息
    setMessages((prev) => prev.filter((m) => m.id !== failedMessageId));
    setInputValue(retryInput);
    // 自动触发发送
    const userMessage: IMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: retryInput,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');

    try {
      const retryAssistantId = crypto.randomUUID();
      // 创建占位消息用于流式更新
      const placeholderRetryMessage: IMessage = {
        id: retryAssistantId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toISOString(),
        originalInput: retryInput,
      };
      setMessages((prev) => [...prev, placeholderRetryMessage]);
      setStreamingMessageId(retryAssistantId);

      await callAgentStreaming(
        agent.id,
        { input: retryInput, maxTokens: 512, temperature: 0.7, modelConfigId: selectedModelId || undefined, sessionId },
        {
          onThinking: (thinking) => {
            setStreamingThinkingText(thinking);
          },
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === retryAssistantId
                  ? { ...m, content: m.content + token }
                  : m
              )
            );
          },
          onToolCall: (toolCall) => {
            setCurrentTools((prev) => {
              const stepId = `tool-${toolCall.toolName}-${toolCall.iteration || 0}`;
              const existing = prev.findIndex((t) => t.id === stepId);
              const step: IToolStep = {
                id: stepId,
                name: toolCall.toolName,
                status: toolCall.status === 'success' ? 'completed' : 'error',
                output: toolCall.result,
                duration: toolCall.durationMs,
              };
              if (existing >= 0) {
                const next = [...prev];
                next[existing] = step;
                return next;
              }
              return [...prev, step];
            });
          },
          onError: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === retryAssistantId
                  ? { ...m, content: '服务器异常', isError: true }
                  : m
              )
            );
          },
          onDone: (result) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== retryAssistantId) return m;

                const sourceInfo = result.sources?.map(src => ({
                  document_name: src.document_name || '',
                  update_time: src.update_time || '',
                  similarity_score: src.similarity_score ?? 0,
                  content_type: src.content_type || '',
                })) || [];

                const buildChunks = (chunks: any[] | undefined) =>
                  Array.isArray(chunks) ? chunks.filter(Boolean).map((rc: any) => ({
                    content_preview: rc?.content_preview || '',
                    full_content: rc?.full_content || '',
                    document_name: rc?.document_name || '未知文档',
                    update_time: rc?.update_time || '',
                    similarity_score: rc?.similarity_score ?? 0,
                    content_type: rc?.content_type || '',
                    is_latest_version: rc?.is_latest_version ?? false,
                    chunk_id: rc?.chunk_id || '',
                    knowledge_base_id: rc?.knowledge_base_id || '',
                    query_source: rc?.query_source || '',
                    query_sources: Array.isArray(rc?.query_sources) ? rc.query_sources : [],
                    rewrite_query: rc?.rewrite_query || '',
                    rewrite_type: rc?.rewrite_type || '',
                  })) : [];

                const retrievedChunks = buildChunks(
                  (result as any).retrieved_chunks ?? result.retrievedChunks
                );

                const retrievalLogs = Array.isArray((result as any).retrieval_logs)
                  ? (result as any).retrieval_logs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      step: rl?.step || '',
                      intent: rl?.intent || '',
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                    }))
                  : [];

                const debugInfo: any = result.debugInfo ? {
                  intent_confidence: result.debugInfo?.intent_confidence ?? 0,
                  matched_keywords: Array.isArray(result.debugInfo?.matched_keywords) ? result.debugInfo.matched_keywords : [],
                  is_fallback: result.debugInfo?.is_fallback ?? false,
                  aggregation_count: result.debugInfo?.aggregation_count ?? 0,
                  timing_ms: result.debugInfo?.timing_ms || undefined,
                  token_estimate: result.debugInfo?.token_estimate || undefined,
                  model: result.debugInfo?.model || undefined,
                } : undefined;

                const toolSteps3: IToolStep[] = (result.toolCalls || [])
                  .filter(tc => tc.status === 'success' || tc.status === 'error')
                  .map(tc => ({
                    id: `tool-${tc.toolName}-${tc.iteration || 0}`,
                    name: tc.toolName,
                    status: tc.status === 'success' ? 'completed' : 'error',
                    output: tc.result,
                    duration: tc.durationMs,
                  }));

                return {
                  ...m,
                  content: result.response || m.content,
                  sourceInfo,
                  intent: result.intent || undefined,
                  thought: result.thought,
                  thinkingSteps: result.thought ? [{
                    id: 'thinking-final',
                    type: 'reasoning' as const,
                    content: result.thought,
                    timestamp: new Date().toISOString(),
                  }] : undefined,
                  toolSteps: toolSteps3,
                  retrievedChunks,
                  retrievalLogs,
                  debugInfo,
                };
              })
            );
          },
        }
      );
    } catch (error) {
      toast.error('调用智能体失败');
      const errorMessage: IMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '服务器异常',
        timestamp: new Date().toISOString(),
        isError: true,
        retryInput: retryInput,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      setCurrentThinking([]);
      setCurrentTools([]);
      setCurrentTasks([]);
    }
  };

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    toast.success(t('agent.copiedToClipboard') || '已复制到剪贴板');
  };

  // 处理喜欢反馈
  const handleLike = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, feedback: m.feedback === 'like' ? null : 'like' }
          : m
      )
    );
    toast.success('感谢您的反馈');
  };

  // 处理不喜欢反馈
  const handleDislike = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, feedback: m.feedback === 'dislike' ? null : 'dislike' }
          : m
      )
    );
    toast.success('感谢您的反馈，我们会持续改进');
  };

  // 重新生成回复
  const handleRegenerate = async (messageId: string, originalInput: string) => {
    // 找到这条消息的位置
    const messageIndex = messages.findIndex((m) => m.id === messageId);
    if (messageIndex === -1) return;

    // 移除该消息及其之后的所有消息（包括这条AI回复和可能的后续对话）
    // 但保留原始用户输入之前的消息
    const userMessageIndex = messageIndex - 1; // 前一条应该是用户输入
    if (userMessageIndex < 0) return;

    const userMessage = messages[userMessageIndex];
    if (userMessage.role !== 'user') return;

    // 移除AI回复
    setMessages((prev) => prev.filter((m) => m.id !== messageId));

    // 重新发送请求
    setIsLoading(true);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');

        try {
      const newAssistantId = crypto.randomUUID();
      // 创建占位消息用于流式更新
      const placeholderMessage: IMessage = {
        id: newAssistantId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toISOString(),
        originalInput: originalInput || userMessage.content,
      };
      setMessages((prev) => [...prev, placeholderMessage]);
      setStreamingMessageId(newAssistantId);

      await callAgentStreaming(
        agent.id,
        { input: originalInput || userMessage.content, maxTokens: 512, temperature: 0.7, modelConfigId: selectedModelId || undefined, sessionId },
        {
          onThinking: (thinking) => {
            setStreamingThinkingText(thinking);
          },
          onToken: (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === newAssistantId
                  ? { ...m, content: m.content + token }
                  : m
              )
            );
          },
          onToolCall: (toolCall) => {
            setCurrentTools((prev) => {
              const stepId = `tool-${toolCall.toolName}-${toolCall.iteration || 0}`;
              const existing = prev.findIndex((t) => t.id === stepId);
              const step: IToolStep = {
                id: stepId,
                name: toolCall.toolName,
                status: toolCall.status === 'success' ? 'completed' : 'error',
                output: toolCall.result,
                duration: toolCall.durationMs,
              };
              if (existing >= 0) {
                const next = [...prev];
                next[existing] = step;
                return next;
              }
              return [...prev, step];
            });
          },
          onError: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === newAssistantId
                  ? { ...m, content: '服务器异常', isError: true }
                  : m
              )
            );
          },
          onDone: (result) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== newAssistantId) return m;

                const sourceInfo = result.sources?.map(src => ({
                  document_name: src.document_name || '',
                  update_time: src.update_time || '',
                  similarity_score: src.similarity_score ?? 0,
                  content_type: src.content_type || '',
                })) || [];

                const buildChunks = (chunks: any[] | undefined) =>
                  Array.isArray(chunks) ? chunks.filter(Boolean).map((rc: any) => ({
                    content_preview: rc?.content_preview || '',
                    full_content: rc?.full_content || '',
                    document_name: rc?.document_name || '未知文档',
                    update_time: rc?.update_time || '',
                    similarity_score: rc?.similarity_score ?? 0,
                    content_type: rc?.content_type || '',
                    is_latest_version: rc?.is_latest_version ?? false,
                    chunk_id: rc?.chunk_id || '',
                    knowledge_base_id: rc?.knowledge_base_id || '',
                    query_source: rc?.query_source || '',
                    query_sources: Array.isArray(rc?.query_sources) ? rc.query_sources : [],
                    rewrite_query: rc?.rewrite_query || '',
                    rewrite_type: rc?.rewrite_type || '',
                  })) : [];

                const retrievedChunks = buildChunks(
                  (result as any).retrieved_chunks ?? result.retrievedChunks
                );

                const retrievalLogs = Array.isArray((result as any).retrieval_logs)
                  ? (result as any).retrieval_logs.filter(Boolean).map((rl: any) => ({
                      iteration: rl?.iteration ?? 0,
                      thought: rl?.thought || '',
                      action: rl?.action || '',
                      results_count: rl?.results_count ?? 0,
                      rewrite_queries: Array.isArray(rl?.rewrite_queries) ? rl.rewrite_queries : [],
                      rewrite_types: Array.isArray(rl?.rewrite_types) ? rl.rewrite_types : [],
                      trigger_reason: rl?.trigger_reason || '',
                      step: rl?.step || '',
                      intent: rl?.intent || '',
                      confidence: rl?.confidence ?? 0,
                      matched_keywords: Array.isArray(rl?.matched_keywords) ? rl.matched_keywords : [],
                      before_count: rl?.before_count ?? 0,
                      after_count: rl?.after_count ?? 0,
                      top_sources: Array.isArray(rl?.top_sources) ? rl.top_sources : [],
                    }))
                  : [];

                const debugInfo: any = result.debugInfo ? {
                  intent_confidence: result.debugInfo?.intent_confidence ?? 0,
                  matched_keywords: Array.isArray(result.debugInfo?.matched_keywords) ? result.debugInfo.matched_keywords : [],
                  is_fallback: result.debugInfo?.is_fallback ?? false,
                  aggregation_count: result.debugInfo?.aggregation_count ?? 0,
                  timing_ms: result.debugInfo?.timing_ms || undefined,
                  token_estimate: result.debugInfo?.token_estimate || undefined,
                  model: result.debugInfo?.model || undefined,
                } : undefined;

                const toolSteps4: IToolStep[] = (result.toolCalls || [])
                  .filter(tc => tc.status === 'success' || tc.status === 'error')
                  .map(tc => ({
                    id: `tool-${tc.toolName}-${tc.iteration || 0}`,
                    name: tc.toolName,
                    status: tc.status === 'success' ? 'completed' : 'error',
                    output: tc.result,
                    duration: tc.durationMs,
                  }));

                return {
                  ...m,
                  content: result.response || m.content,
                  sourceInfo,
                  intent: result.intent || undefined,
                  thought: result.thought,
                  thinkingSteps: result.thought ? [{
                    id: 'thinking-final',
                    type: 'reasoning' as const,
                    content: result.thought,
                    timestamp: new Date().toISOString(),
                  }] : undefined,
                  toolSteps: toolSteps4,
                  retrievedChunks,
                  retrievalLogs,
                  debugInfo,
                };
              })
            );
          },
        }
      );
    } catch (error) {
      // 恢复原来的消息
      const originalMessage = messages.find((m) => m.id === messageId);
      if (originalMessage) {
        setMessages((prev) => [...prev, originalMessage]);
      }
    } finally {
      setIsLoading(false);
      setStreamingMessageId(null);
      setCurrentThinking([]);
      setCurrentTools([]);
      setCurrentTasks([]);
    }
  };

  const loadSessions = async () => {
    if (!agent) return;
    setSessionListLoading(true);
    try {
      const result = await listAgentSessions(agent.id, 1, 50);
      setSessionList(result.records || []);
    } catch {
      toast.error('加载历史会话失败');
    } finally {
      setSessionListLoading(false);
    }
  };

  const handleResumeSession = (s: AgentSession) => {
    setSessionId(s.sessionId);
    setHistoryOpen(false);
    setMessages([]);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');
    setHasSentMessage(false);
    setOpeningInfo(null);
    toast.success(`已恢复会话: ${s.title || '未命名会话'}`);
  };

  const handleDeleteSession = async (e: React.MouseEvent, s: AgentSession) => {
    e.stopPropagation();
    if (!agent) return;
    try {
      await deleteAgentSession(agent.id, s.sessionId);
      setSessionList(prev => prev.filter(item => item.sessionId !== s.sessionId));
      toast.success('会话已删除');
    } catch {
      toast.error('删除失败');
    }
  };

  const handleNewSession = () => {
    setSessionId(generateSessionId());
    setMessages([]);
    setCurrentThinking([]);
    setCurrentTools([]);
    setCurrentTasks([]);
    setStreamingThinkingText('');
    setHasSentMessage(false);
    setOpeningInfo(null);
  };

  const formatTime = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getThinkingIcon = (type: IThinkingStep['type']) => {
    switch (type) {
      case 'analysis':
        return <TargetIcon className="w-4 h-4" />;
      case 'planning':
        return <LightbulbIcon className="w-4 h-4" />;
      case 'reasoning':
        return <BrainIcon className="w-4 h-4" />;
      case 'reflection':
        return <SparklesIcon className="w-4 h-4" />;
      default:
        return <BrainIcon className="w-4 h-4" />;
    }
  };

  if (!agent) {
    return (
      <section className="w-full h-full flex flex-col items-center justify-center text-muted-foreground">
        <BotIcon className="w-16 h-16 mb-4 opacity-50" />
        <p className="text-lg font-medium">{t('agent.selectAgent') || '请选择一个智能体'}</p>
        <p className="text-sm">{t('agent.selectAgentDesc') || '从列表中选择一个智能体开始对话'}</p>
      </section>
    );
  }

  return (
    <section className="w-full h-full flex flex-col">
      {/* 头部信息 */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card">
        <div className="flex items-center gap-3">
          <Avatar className="w-10 h-10">
            <AvatarImage src={agent.avatar} />
            <AvatarFallback className="bg-primary/10">
              <BotIcon className="w-5 h-5 text-primary" />
            </AvatarFallback>
          </Avatar>
          <div>
            <h3 className="font-semibold text-foreground">{agent.name}</h3>
            <p className="text-xs text-muted-foreground">{agent.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5 h-7 text-xs" onClick={() => { setHistoryOpen(true); loadSessions(); }}>
            <ClockIcon className="w-3 h-3" />
            历史会话
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 h-7 text-xs" onClick={handleNewSession}>
            <RefreshCwIcon className="w-3 h-3" />
            新会话
          </Button>
{availableModels.length > 0 && (
            <Select
              value={selectedModelId || 'default'}
              onValueChange={(v) => setSelectedModelId(v === 'default' ? null : v)}
            >
              <SelectTrigger className="w-[160px] h-7 text-xs gap-1">
                <SparklesIcon className="w-3 h-3 shrink-0" />
                <SelectValue placeholder={t('agent.selectModel') || '选择模型'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">
                  <span className="text-muted-foreground">{t('agent.defaultModel') || '默认模型'}</span>
                </SelectItem>
                {availableModels.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    <span className="flex items-center gap-2">
                      {m.type === 'local' ? (
                        <Badge variant="outline" className="text-[10px] h-4 px-1 bg-emerald-50 text-emerald-600 border-0">本地</Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] h-4 px-1 bg-blue-50 text-blue-600 border-0">API</Badge>
                      )}
                      <span>{m.name}</span>
                      {m.isDefault && <span className="text-muted-foreground">(默认)</span>}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
        <AnimatePresence mode="popLayout">
          {messages.length === 0 && openingInfo?.shouldShow ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center justify-center h-full px-8"
            >
              {/* 智能体头像 */}
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center mb-6 shadow-lg shadow-violet-500/20">
                <BotIcon className="w-8 h-8 text-white" />
              </div>

              {/* 欢迎语 */}
              {openingInfo.welcome && (
                <div className="text-center max-w-lg mb-8">
                  <p className="text-base text-foreground font-medium leading-relaxed whitespace-pre-wrap">
                    {openingInfo.welcome}
                  </p>
                </div>
              )}

              {/* 推荐问题 */}
              {openingInfo.questions && openingInfo.questions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-3 max-w-xl">
                  {openingInfo.questions.map((question, idx) => (
                    <motion.button
                      key={idx}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.1 + idx * 0.08 }}
                      onClick={() => handleSuggestedQuestion(question)}
                      disabled={isLoading}
                      className="group relative px-4 py-2.5 rounded-xl border border-border bg-card hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm transition-all text-sm text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span className="relative z-10">{question}</span>
                    </motion.button>
                  ))}
                </div>
              )}

              {openingInfo.reason === 'first_visit' && (
                <p className="text-xs text-muted-foreground/60 mt-8">
                  选择以上问题或输入消息开始对话
                </p>
              )}
            </motion.div>
          ) : messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center justify-center h-full text-muted-foreground"
            >
              <MessageSquareIcon className="w-12 h-12 mb-4 opacity-50" />
              <p className="text-sm">{t('agent.startAgentChat') || '开始与智能体对话'}</p>
              <p className="text-xs mt-2">{t('agent.agentChatDesc') || '支持多轮思考、任务拆解、工具协同调用'}</p>
            </motion.div>
          ) : (
            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              className="space-y-6"
            >
              {messages.map((message, index) => (
                <motion.div
                  key={message.id}
                  variants={messageVariants}
                  layout
                  className={`flex gap-4 ${
                    message.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {/* 头像 */}
                  <div className="flex-shrink-0">
                    {message.role === 'user' ? (
                      <Avatar className="w-8 h-8">
                        <AvatarFallback className="bg-secondary">
                          <UserIcon className="w-4 h-4" />
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <Avatar className="w-8 h-8">
                        <AvatarImage src={agent.avatar} />
                        <AvatarFallback className="bg-primary/10">
                          <BotIcon className="w-4 h-4 text-primary" />
                        </AvatarFallback>
                      </Avatar>
                    )}
                  </div>

                  {/* 消息内容 */}
                  <div
                    className={`flex flex-col max-w-[85%] ${
                      message.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {/* 思考过程（仅AI消息，非错误消息） */}
                    {message.role === 'assistant' && !message.isError && message.thinkingSteps && (
                      <Collapsible defaultOpen={showThinking} className="w-full mb-2">
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <BrainIcon className="w-3.5 h-3.5 mr-1.5" />
                            {t('agent.thinkingProcess') || '思考过程'} ({message.thinkingSteps.length}{t('agent.steps') || '步'})
                            <ChevronDownIcon className="w-3 h-3 ml-1 transition-transform data-[state=open]:rotate-180" />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <motion.div
                            variants={thinkingVariants}
                            initial="hidden"
                            animate="visible"
                            exit="exit"
                            className="bg-muted/50 rounded-lg p-3 mb-2 space-y-2"
                          >
                            {message.thinkingSteps.map((step, i) => (
                              <motion.div
                                key={step.id}
                                initial={{ opacity: 0, x: -10 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: i * 0.1 }}
                                className="flex items-start gap-2 text-xs"
                              >
                                <span className="text-primary mt-0.5">
                                  {getThinkingIcon(step.type)}
                                </span>
                                <div>
                                  <span className="font-medium text-foreground capitalize">
                                    {step.type === 'analysis' && (t('agent.intentAnalysis') || '意图分析')}
                                    {step.type === 'planning' && (t('agent.taskPlanning') || '任务规划')}
                                    {step.type === 'reasoning' && (t('agent.logicalReasoning') || '逻辑推理')}
                                    {step.type === 'reflection' && (t('agent.reflectionOptimization') || '反思优化')}
                                  </span>
                                  <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap">
                                    {step.content}
                                  </p>
                                </div>
                              </motion.div>
                            ))}
                          </motion.div>
                        </CollapsibleContent>
                      </Collapsible>
                    )}

                    {/* 流式思考过程（消息气泡内实时展示，与完成后的位置一致，避免跳动） */}
                    {message.role === 'assistant' && !message.isError && message.id === streamingMessageId && isLoading && (currentThinking.length > 0 || streamingThinkingText) && (
                      <motion.div
                        variants={thinkingVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        className="bg-muted/50 rounded-lg p-3 mb-2 space-y-2"
                      >
                        <AnimatePresence>
                          {currentThinking.map((step, i) => (
                            <motion.div
                              key={step.id}
                              initial={{ opacity: 0, x: -10 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: i * 0.1 }}
                              className="flex items-start gap-2 text-xs"
                            >
                              <span className="text-primary mt-0.5">
                                {getThinkingIcon(step.type)}
                              </span>
                              <div>
                                <span className="font-medium text-foreground capitalize">
                                  {step.type === 'analysis' && (t('agent.intentAnalysis') || '意图分析')}
                                  {step.type === 'planning' && (t('agent.taskPlanning') || '任务规划')}
                                  {step.type === 'reasoning' && (t('agent.logicalReasoning') || '逻辑推理')}
                                  {step.type === 'reflection' && (t('agent.reflectionOptimization') || '反思优化')}
                                </span>
                                <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap">
                                  {step.content}
                                </p>
                              </div>
                            </motion.div>
                          ))}
                          {streamingThinkingText && (
                            <motion.div
                              key="streaming-thinking"
                              initial={{ opacity: 0, x: -10 }}
                              animate={{ opacity: 1, x: 0 }}
                              className="flex items-start gap-2 text-xs"
                            >
                              <span className="text-primary">
                                <BrainIcon className="w-4 h-4" />
                              </span>
                              <span className="text-foreground whitespace-pre-wrap">{streamingThinkingText}</span>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}

                    {/* 任务拆解（仅AI消息，非错误消息） */}
                    {message.role === 'assistant' && !message.isError && message.taskBreakdown && (
                      <Collapsible className="w-full mb-2">
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <TargetIcon className="w-3.5 h-3.5 mr-1.5" />
                            {t('agent.taskDecomposition') || '任务拆解'} ({message.taskBreakdown.length}{t('agent.counts') || '个'})
                            <ChevronDownIcon className="w-3 h-3 ml-1" />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="bg-muted/50 rounded-lg p-3 mb-2 space-y-2">
                            {message.taskBreakdown.map((task) => (
                              <div key={task.id} className="flex items-start gap-2 text-xs">
                                <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-500 mt-0.5" />
                                <div>
                                  <span className="font-medium text-foreground">
                                    {task.title}
                                  </span>
                                  <p className="text-muted-foreground">{task.description}</p>
                                  {task.subtasks && (
                                    <div className="mt-1 ml-4 space-y-1">
                                      {task.subtasks.map((sub) => (
                                        <div key={sub.id} className="flex items-center gap-1.5">
                                          <CheckCircleIcon className="w-3 h-3 text-emerald-400" />
                                          <span className="text-muted-foreground">
                                            {sub.title}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    )}

                    {/* 工具调用（仅AI消息，非错误消息） */}
                    {message.role === 'assistant' && !message.isError && message.toolSteps && (
                      <Collapsible className="w-full mb-2">
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <WrenchIcon className="w-3.5 h-3.5 mr-1.5" />
                            {t('agent.toolCalling') || '工具调用'} ({message.toolSteps.length}{t('agent.counts') || '个'})
                            <ChevronDownIcon className="w-3 h-3 ml-1" />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="bg-muted/50 rounded-lg p-3 mb-2 space-y-2">
                            {message.toolSteps.map((tool, i) => (
                              <motion.div
                                key={tool.id}
                                custom={i}
                                variants={toolStepVariants}
                                initial="hidden"
                                animate="visible"
                                className="flex items-start gap-2 text-xs"
                              >
                                <TerminalIcon className="w-3.5 h-3.5 text-primary mt-0.5" />
                                <div className="flex-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-medium text-foreground">
                                      {tool.name}
                                    </span>
                                    <span className="text-muted-foreground">
                                      {tool.duration}ms
                                    </span>
                                  </div>
                                  <p className="text-muted-foreground mt-0.5">{tool.output}</p>
                                </div>
                              </motion.div>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    )}

                    {/* 消息主体 */}
                    <div
                      className={`px-4 py-3 rounded-2xl ${
                        message.role === 'user'
                          ? 'bg-primary text-primary-foreground rounded-br-md'
                          : message.isError
                            ? 'bg-red-50 border border-red-200 text-red-600 rounded-bl-md'
                            : 'bg-muted rounded-bl-md'
                      }`}
                    >
                      {message.role === 'user' ? (
                        <div className="space-y-2">
                          {/* 用户消息中的附件 */}
                          {message.files && message.files.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {message.files.map((file) => (
                                <a
                                  key={file.id}
                                  href={file.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/20 hover:bg-white/30 transition-colors text-primary-foreground"
                                >
                                  {file.type.startsWith('image/') ? (
                                    <ImageIcon className="w-4 h-4 shrink-0" />
                                  ) : (
                                    <FileTextIcon className="w-4 h-4 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium truncate max-w-[150px]">{file.name}</p>
                                    <p className="text-[10px] opacity-70">{formatFileSize(file.size)}</p>
                                  </div>
                                </a>
                              ))}
                            </div>
                          )}
                          {message.content && (
                            <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                          )}
                        </div>
                      ) : (
                        <Streamdown streaming={streamingMessageId === message.id && isLoading}>{message.content}</Streamdown>
                      )}
                    </div>

                    {/* 错误消息重试按钮 */}
                    {message.role === 'assistant' && message.isError && (
                      <div className="mt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() => handleRetry(message.retryInput || '', message.id)}
                          disabled={isLoading}
                        >
                          <RefreshCwIcon className="w-3.5 h-3.5" />
                          重试
                        </Button>
                      </div>
                    )}

                    {/* 知识来源（仅AI消息，非错误消息）- 企业级溯源信息展示 */}
                    {message.role === 'assistant' && !message.isError && (message.knowledgeSources || message.sourceInfo) && (
                      <div className="mt-3 p-3 bg-muted/30 rounded-lg border border-border/50">
                        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <FileTextIcon className="w-4 h-4" />
                          {t('agent.knowledgeSource') || '知识来源'}
                          <Badge variant="outline" className="text-[10px] h-5 px-1.5 ml-auto">
                            <LockIcon className="w-2.5 h-2.5 mr-1" />
                            {t('agent.intranetSource') || '内网'}
                          </Badge>
                        </div>

                        {/* 详细溯源信息 */}
                        {message.sourceInfo && message.sourceInfo.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            {message.sourceInfo.map((src, idx) => (
                              <div key={idx} className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2">
                                  <Badge variant="secondary" className="h-5 px-2 truncate max-w-[200px]">
                                    {src.document_name}
                                  </Badge>
                                  {src.content_type && (
                                    <span className="text-muted-foreground">
                                      [{src.content_type}]
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-muted-foreground">
                                  {src.similarity_score && (
                                    <span className="text-emerald-600">
                                      {src.similarity_score.toFixed(2)}
                                    </span>
                                  )}
                                  {src.update_time && (
                                    <span className="text-[10px]">
                                      {src.update_time.split('T')[0].split(' ')[0]}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* 简略展示（兼容旧数据） */}
                        {!message.sourceInfo && message.knowledgeSources && message.knowledgeSources.length > 0 && (
                          <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                            {message.knowledgeSources.map((source) => (
                              <Badge
                                key={source}
                                variant="secondary"
                                className="text-[10px] h-5 px-1.5"
                              >
                                {source}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {/* 场景意图标签 */}
                        {message.intent && (
                          <div className="mt-2 pt-2 border-t border-border/30">
                            <Badge variant="outline" className="text-[10px] h-5 px-1.5 bg-violet-50 text-violet-600 border-violet-200">
                              {message.intent}
                            </Badge>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 开发者调试：召回详情（仅AI消息，非错误消息） */}
                    {message.role === 'assistant' && !message.isError && (() => {
                      try {
                        const safeChunks = Array.isArray(message.retrievedChunks)
                          ? message.retrievedChunks.filter(c => c != null && typeof c === 'object')
                          : [];
                        const safeLogs = Array.isArray(message.retrievalLogs)
                          ? message.retrievalLogs.filter(l => l != null && typeof l === 'object')
                          : [];
                        return safeChunks.length > 0 || safeLogs.length > 0;
                      } catch { return false; }
                    })() && (
                      <Collapsible className="w-full mt-3" defaultOpen={false}>
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            type="button"
                            onClick={(e) => { e.stopPropagation(); }}
                          >
                            <TerminalIcon className="w-3.5 h-3.5 mr-1.5" />
                            {t('agent.recallDetails') || '召回详情'}
                            <ChevronDownIcon className="w-3 h-3 ml-1" />
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="bg-muted/30 rounded-lg p-3 mb-2 border border-border/50 space-y-3">
                            {/* 检索迭代日志 - 类似 Claude Code 执行过程 */}
                            {(() => {
                              try {
                                const logs = Array.isArray(message.retrievalLogs)
                                  ? message.retrievalLogs.filter(l => l != null && typeof l === 'object')
                                  : [];
                                if (logs.length === 0) return null;
                                return (
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                                        <BrainIcon className="w-3.5 h-3.5" />
                                        {t('agent.retrievalProcess') || '检索过程'}
                                        <Badge variant="outline" className="h-4 px-1 text-[9px]">
                                          {logs.length}步
                                        </Badge>
                                      </div>
                                    </div>
                                    {logs.map((log, i) => {
                                      if (!log || typeof log !== 'object') return null;
                                      const iteration = typeof log.iteration === 'number' ? log.iteration : i + 1;
                                      const step = typeof log.step === 'string' ? log.step : '';
                                      const input = log.input;
                                      const thought = typeof log.thought === 'string' ? log.thought : '';
                                      const action = typeof log.action === 'string' ? log.action : '';
                                      const observation = typeof log.observation === 'string' ? log.observation : '';
                                      const output = log.output || {};
                                      const reasoning = typeof log.reasoning === 'string' ? log.reasoning : '';
                                      const resultsCount = typeof log.results_count === 'number' ? log.results_count : 0;
                                      const confidence = typeof log.confidence === 'number' ? log.confidence : 0;
                                      const intent = typeof log.intent === 'string' ? log.intent : '';
                                      const matchedKeywords = Array.isArray(log.matched_keywords)
                                        ? log.matched_keywords.filter(k => typeof k === 'string')
                                        : [];
                                      const rewriteQueries = Array.isArray(log.rewrite_queries)
                                        ? log.rewrite_queries.filter(q => typeof q === 'string')
                                        : [];
                                      const rewriteTypes = Array.isArray(log.rewrite_types)
                                        ? log.rewrite_types.filter(t => typeof t === 'string')
                                        : [];
                                      const triggerReason = typeof log.trigger_reason === 'string' ? log.trigger_reason : '';
                                      const beforeCount = typeof log.before_count === 'number' ? log.before_count : 0;
                                      const afterCount = typeof log.after_count === 'number' ? log.after_count : 0;
                                      const removedCount = typeof log.removed_count === 'number' ? log.removed_count : 0;
                                      const removedPreview = Array.isArray(log.removed_preview) ? log.removed_preview : [];
                                      const retainedPreview = Array.isArray(log.retained_preview) ? log.retained_preview : [];
                                      const retainedItemsPreview = Array.isArray(log.retained_items_preview) ? log.retained_items_preview : [];
                                      const aggregatedPreview = Array.isArray(log.aggregated_preview) ? log.aggregated_preview : [];
                                      const contextPreview = typeof log.context_preview === 'string' ? log.context_preview : '';
                                      const finalSources = Array.isArray(log.final_sources) ? log.final_sources : [];
                                      const topSources = Array.isArray(log.top_sources)
                                        ? log.top_sources.filter(s => typeof s === 'string')
                                        : [];
                                      const contentTypes = Array.isArray(log.content_types)
                                        ? log.content_types.filter(c => typeof c === 'string')
                                        : [];
                                      const typeDistribution = log.type_distribution || {};
                                      const topScores = Array.isArray(log.top_scores) ? log.top_scores : [];
                                      const topDocuments = Array.isArray(log.top_documents) ? log.top_documents : [];
                                      const latestCount = typeof log.latest_count === 'number' ? log.latest_count : 0;
                                      const oldCount = typeof log.old_count === 'number' ? log.old_count : 0;
                                      const semanticDedupRemoved = typeof log.semantic_dedup_removed === 'number' ? log.semantic_dedup_removed : 0;
                                      const actionType = typeof log.action_type === 'string' ? log.action_type : '';
                                      const coverage = typeof log.coverage === 'number' ? log.coverage : 0;
                                      const topScore = typeof log.top_score === 'number' ? log.top_score : 0;
                                      const queryUsed = typeof log.query_used === 'string' ? log.query_used : '';
                                      const decisionStr = typeof log.decision === 'string' ? log.decision : '';
                                      const cumulativeCount = typeof log.cumulative_count === 'number' ? log.cumulative_count : 0;
                                      const contextLength = typeof log.context_length === 'number' ? log.context_length : 0;
                                      const responseLength = typeof log.response_length === 'number' ? log.response_length : 0;
                                      const sourcesCount = typeof log.sources_count === 'number' ? log.sources_count : 0;
                                      const isFallback = log.is_fallback === true;
                                      // 步骤类型中文名映射
                                      const stepNameMap: Record<string, string> = {
                                        'intent_classification': '意图识别',
                                        'react_retrieval': 'ReAct检索',
                                        'query_rewrite': 'Query改写',
                                        'merge_deduplicate': '合并去重',
                                        'result_aggregation': '结果聚合',
                                        'final_output': '最终输出',
                                      };
                                      const stepName = stepNameMap[step] || step || '检索';
                                      return (
                                        <Collapsible key={i} className={`pl-4 border-l-2 ${
                                          step === 'intent_classification' ? 'border-violet-400' :
                                          step === 'react_retrieval' ? 'border-blue-400' :
                                          step === 'query_rewrite' ? 'border-orange-400' :
                                          step === 'merge_deduplicate' ? 'border-emerald-400' :
                                          step === 'result_aggregation' ? 'border-purple-400' :
                                          step === 'final_output' ? 'border-cyan-400' :
                                          'border-gray-300'
                                        }`}>
                                          <CollapsibleTrigger asChild>
                                            <button className="w-full py-2 text-left group">
                                              <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                  <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-mono">
                                                    #{iteration}
                                                  </Badge>
                                                  <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                                                    {stepName}
                                                  </Badge>
                                                  {actionType && step === 'react_retrieval' && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-blue-50 text-blue-600 border-blue-200">
                                                      {actionType}
                                                    </Badge>
                                                  )}
                                                  {coverage > 0 && step === 'react_retrieval' && (
                                                    <Badge variant="outline" className={`h-5 px-1.5 text-[10px] ${
                                                      coverage >= 0.7 ? 'bg-emerald-100 text-emerald-700 border-emerald-300' :
                                                      coverage >= 0.5 ? 'bg-blue-100 text-blue-700 border-blue-300' :
                                                      'bg-orange-100 text-orange-700 border-orange-300'
                                                    }`}>
                                                      覆盖度 {coverage.toFixed(2)}
                                                    </Badge>
                                                  )}
                                                  {resultsCount > 0 && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-gray-50 text-gray-600">
                                                      {resultsCount}条
                                                    </Badge>
                                                  )}
                                                  {cumulativeCount > 0 && step === 'react_retrieval' && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-blue-50 text-blue-600 border-blue-200">
                                                      累积{cumulativeCount}条
                                                    </Badge>
                                                  )}
                                                  {retainedItemsPreview && retainedItemsPreview.length > 0 && step === 'react_retrieval' && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-blue-50 text-blue-600 border-blue-200">
                                                      含内容详情
                                                    </Badge>
                                                  )}
                                                  {retainedPreview && retainedPreview.length > 0 && step === 'merge_deduplicate' && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-emerald-50 text-emerald-600 border-emerald-200">
                                                      含内容详情
                                                    </Badge>
                                                  )}
                                                  {aggregatedPreview && aggregatedPreview.length > 0 && step === 'result_aggregation' && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-purple-50 text-purple-600 border-purple-200">
                                                      含内容详情
                                                    </Badge>
                                                  )}
                                                  {confidence > 0 && step === 'intent_classification' && (
                                                    <Badge variant="outline" className={`h-5 px-1.5 text-[10px] ${
                                                      confidence >= 0.8 ? 'bg-emerald-100 text-emerald-700 border-emerald-300' :
                                                      confidence >= 0.5 ? 'bg-blue-100 text-blue-700 border-blue-300' :
                                                      'bg-orange-100 text-orange-700 border-orange-300'
                                                    }`}>
                                                      置信度 {confidence.toFixed(2)}
                                                    </Badge>
                                                  )}
                                                  {removedCount > 0 && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-red-50 text-red-600 border-red-200">
                                                      去重-{removedCount}
                                                    </Badge>
                                                  )}
                                                  {semanticDedupRemoved > 0 && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-red-50 text-red-600 border-red-200">
                                                      语义去重-{semanticDedupRemoved}
                                                    </Badge>
                                                  )}
                                                  {beforeCount > 0 && afterCount > 0 && step === 'merge_deduplicate' && (
                                                    <span className="text-muted-foreground text-[10px] font-mono">{beforeCount}→{afterCount}</span>
                                                  )}
                                                  {latestCount > 0 && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-emerald-50 text-emerald-600 border-emerald-200">
                                                      {latestCount}最新
                                                    </Badge>
                                                  )}
                                                  {isFallback && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-orange-50 text-orange-600 border-orange-200">
                                                      降级模式
                                                    </Badge>
                                                  )}
                                                </div>
                                                <ChevronRightIcon className="w-4 h-4 text-muted-foreground group-data-[state=open]:rotate-90 transition-transform" />
                                              </div>
                                            </button>
                                          </CollapsibleTrigger>
                                          <CollapsibleContent>
                                            <div className="space-y-2 pt-2 pb-3 text-xs">
                                              {/* 输入参数 */}
                                              {input && (
                                                <div className="bg-slate-50 rounded p-3 border border-slate-200">
                                                  <div className="flex items-center gap-2 mb-2">
                                                    <span className="font-medium text-slate-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-slate-100">INPUT</Badge>
                                                      输入参数
                                                    </span>
                                                  </div>
                                                  <div className="text-slate-600 whitespace-pre-wrap break-all leading-relaxed bg-slate-100/50 rounded p-2">
                                                    {typeof input === 'string' ? input : JSON.stringify(input, null, 2)}
                                                  </div>
                                                </div>
                                              )}
                                              {/* 思考过程 */}
                                              {thought && (
                                                <div className="bg-violet-50 rounded p-3 border border-violet-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-violet-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-violet-100">THOUGHT</Badge>
                                                      思考判断
                                                    </span>
                                                  </div>
                                                  <div className="text-violet-600 whitespace-pre-wrap break-all leading-relaxed">{thought}</div>
                                                </div>
                                              )}
                                              {/* 决策选择 */}
                                              {decisionStr && (
                                                <div className="bg-orange-50 rounded p-3 border border-orange-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-orange-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-orange-100">DECISION</Badge>
                                                      决策选择
                                                    </span>
                                                  </div>
                                                  <div className="text-orange-600 whitespace-pre-wrap break-all leading-relaxed">{decisionStr}</div>
                                                </div>
                                              )}
                                              {/* 执行动作 */}
                                              {action && (
                                                <div className="bg-blue-50 rounded p-3 border border-blue-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-blue-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-blue-100">ACTION</Badge>
                                                      执行动作
                                                    </span>
                                                  </div>
                                                  <div className="text-blue-600 whitespace-pre-wrap break-all leading-relaxed">{action}</div>
                                                  {queryUsed && queryUsed !== action && (
                                                    <div className="mt-2 pt-2 border-t border-blue-200">
                                                      <span className="text-muted-foreground text-[10px]">实际Query: </span>
                                                      <code className="text-blue-500 bg-blue-100/50 px-1 rounded">{queryUsed}</code>
                                                    </div>
                                                  )}
                                                </div>
                                              )}
                                              {/* 观察结果 */}
                                              {observation && (
                                                <div className="bg-emerald-50 rounded p-3 border border-emerald-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-emerald-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-emerald-100">OBSERVATION</Badge>
                                                      观察结果
                                                    </span>
                                                  </div>
                                                  <div className="text-emerald-600 whitespace-pre-wrap break-all leading-relaxed">{observation}</div>
                                                </div>
                                              )}
                                              {/* 输出结果 */}
                                              {output && Object.keys(output).length > 0 && (
                                                <div className="bg-cyan-50 rounded p-3 border border-cyan-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-cyan-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-cyan-100">OUTPUT</Badge>
                                                      输出结果
                                                    </span>
                                                  </div>
                                                  <div className="space-y-2 text-cyan-600">
                                                    {Object.entries(output).map(([key, value]) => {
                                                      // 特殊处理召回内容预览字段
                                                      if (key === 'retained_items_preview' || key === 'retained_preview' || key === 'aggregated_preview') {
                                                        const items = Array.isArray(value) ? value : [];
                                                        if (items.length === 0) return null;
                                                        return (
                                                          <div key={key} className="space-y-1">
                                                            <span className="text-muted-foreground text-[10px] font-medium">召回内容（{items.length}条）:</span>
                                                            {items.slice(0, 5).map((item: any, idx: number) => (
                                                              <div key={idx} className="p-2 bg-cyan-100/30 rounded border border-cyan-200/50">
                                                                <div className="flex items-center justify-between mb-1">
                                                                  <div className="flex items-center gap-2">
                                                                    <Badge variant="outline" className="h-4 px-1 text-[9px]">#{item.rank || idx + 1}</Badge>
                                                                    <Badge variant="secondary" className="h-4 px-1 text-[9px] truncate max-w-[100px]">{item.document || '未知'}</Badge>
                                                                  </div>
                                                                  <div className="flex items-center gap-2">
                                                                    {item.score > 0 && (
                                                                      <Badge variant="outline" className={`h-4 px-1 text-[9px] ${
                                                                        item.score >= 0.8 ? 'bg-emerald-100 text-emerald-600' :
                                                                        item.score >= 0.6 ? 'bg-blue-100 text-blue-600' :
                                                                        'bg-gray-100 text-gray-600'
                                                                      }`}>
                                                                        {item.score.toFixed(3)}
                                                                      </Badge>
                                                                    )}
                                                                    {item.is_latest !== undefined && (
                                                                      <Badge variant="outline" className={`h-4 px-1 text-[9px] ${item.is_latest ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-50 text-gray-500'}`}>
                                                                        {item.is_latest ? '最新' : '旧版'}
                                                                      </Badge>
                                                                    )}
                                                                    {item.content_type && (
                                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-purple-50 text-purple-600">{item.content_type}</Badge>
                                                                    )}
                                                                  </div>
                                                                </div>
                                                                <div className="text-cyan-600 text-[10px] leading-relaxed break-all whitespace-pre-wrap">
                                                                  {item.content_preview || item.content?.slice(0, 150) || ''}
                                                                </div>
                                                                {item.full_content_length && (
                                                                  <div className="text-muted-foreground text-[9px] mt-1">完整内容: {item.full_content_length}字符</div>
                                                                )}
                                                              </div>
                                                            ))}
                                                            {items.length > 5 && (
                                                              <div className="text-muted-foreground text-[10px]">... 还有 {items.length - 5} 条</div>
                                                            )}
                                                          </div>
                                                        );
                                                      }
                                                      // 特殊处理被去重的内容预览
                                                      if (key === 'removed_preview') {
                                                        const items = Array.isArray(value) ? value : [];
                                                        if (items.length === 0) return null;
                                                        return (
                                                          <div key={key} className="space-y-1">
                                                            <span className="text-red-600 text-[10px] font-medium">被剔除的重复内容（{items.length}条）:</span>
                                                            {items.slice(0, 3).map((item: any, idx: number) => (
                                                              <div key={idx} className="p-1.5 bg-red-100/30 rounded text-[10px]">
                                                                <div className="text-red-600 truncate">{item.content_preview?.slice(0, 100)}</div>
                                                                <div className="text-muted-foreground mt-0.5">来源: {item.document} | 分数: {item.score?.toFixed(3)}</div>
                                                              </div>
                                                            ))}
                                                          </div>
                                                        );
                                                      }
                                                      // 特殊处理上下文预览
                                                      if (key === 'context_preview') {
                                                        return (
                                                          <div key={key} className="space-y-1">
                                                            <span className="text-muted-foreground text-[10px] font-medium">LLM上下文预览:</span>
                                                            <div className="p-2 bg-cyan-100/30 rounded text-[10px] text-cyan-600 whitespace-pre-wrap break-all leading-relaxed max-h-[100px] overflow-y-auto">
                                                              {String(value)}
                                                            </div>
                                                          </div>
                                                        );
                                                      }
                                                      // 特殊处理最终溯源信息
                                                      if (key === 'final_sources') {
                                                        const sources = Array.isArray(value) ? value : [];
                                                        if (sources.length === 0) return null;
                                                        return (
                                                          <div key={key} className="space-y-1">
                                                            <span className="text-muted-foreground text-[10px] font-medium">最终溯源（{sources.length}条）:</span>
                                                            <div className="flex flex-wrap gap-1">
                                                              {sources.map((s: any, si: number) => (
                                                                <Badge key={si} variant="secondary" className="h-4 px-1 text-[9px]">
                                                                  {s.document_name || s}
                                                                </Badge>
                                                              ))}
                                                            </div>
                                                          </div>
                                                        );
                                                      }
                                                      // 通用数组处理
                                                      if (Array.isArray(value)) {
                                                        const simpleItems = value.filter(v => typeof v !== 'object');
                                                        if (simpleItems.length > 0) {
                                                          return (
                                                            <div key={key} className="flex items-start gap-2">
                                                              <span className="text-muted-foreground text-[10px] shrink-0">{key}:</span>
                                                              <div className="flex flex-wrap gap-1">
                                                                {simpleItems.slice(0, 5).map((v, vi) => (
                                                                  <Badge key={vi} variant="secondary" className="h-4 px-1 text-[9px]">
                                                                    {String(v).slice(0, 30)}
                                                                  </Badge>
                                                                ))}
                                                                {simpleItems.length > 5 && <span className="text-muted-foreground text-[10px]">+{simpleItems.length - 5}条</span>}
                                                              </div>
                                                            </div>
                                                          );
                                                        }
                                                        return null;
                                                      }
                                                      // 对象和普通值处理
                                                      return (
                                                        <div key={key} className="flex items-start gap-2">
                                                          <span className="text-muted-foreground text-[10px] shrink-0">{key}:</span>
                                                          <span className="break-all leading-relaxed text-[10px]">
                                                            {typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}
                                                          </span>
                                                        </div>
                                                      );
                                                    })}
                                                  </div>
                                                </div>
                                              )}
                                              {/* 推导依据 */}
                                              {reasoning && (
                                                <div className="bg-amber-50 rounded p-3 border border-amber-200">
                                                  <div className="flex items-center justify-between mb-2">
                                                    <span className="font-medium text-amber-700 flex items-center gap-1">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-amber-100">REASONING</Badge>
                                                      推导依据
                                                    </span>
                                                  </div>
                                                  <div className="text-amber-600 whitespace-pre-wrap break-all leading-relaxed">{reasoning}</div>
                                                </div>
                                              )}
                                              {/* 意图识别详情 */}
                                              {step === 'intent_classification' && matchedKeywords.length > 0 && (
                                                <div className="bg-violet-50/50 rounded p-2 border border-violet-200/50 space-y-1.5">
                                                  <div className="text-violet-700 font-medium text-[10px]">关键词匹配详情</div>
                                                  <div className="flex flex-wrap gap-1">
                                                    {matchedKeywords.map((kw, ki) => (
                                                      <Badge key={ki} variant="outline" className="h-4 px-1 text-[9px] bg-violet-100 text-violet-600">{kw}</Badge>
                                                    ))}
                                                  </div>
                                                </div>
                                              )}
                                              {/* Query改写详情 */}
                                              {step === 'query_rewrite' && rewriteQueries.length > 0 && (
                                                <div className="bg-orange-50/50 rounded p-2 border border-orange-200/50 space-y-1.5">
                                                  <div className="text-orange-700 font-medium text-[10px]">改写Query列表</div>
                                                  {rewriteQueries.map((q, qi) => (
                                                    <div key={qi} className="flex items-start gap-2 p-1.5 bg-orange-100/30 rounded">
                                                      <Badge variant="secondary" className="h-4 px-1 text-[9px] shrink-0">
                                                        {rewriteTypes[qi] || 'unknown'}
                                                      </Badge>
                                                      <span className="text-orange-600 text-[10px] break-all">{q}</span>
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                              {/* 去重详情 */}
                                              {step === 'merge_deduplicate' && removedPreview.length > 0 && (
                                                <div className="bg-red-50/50 rounded p-2 border border-red-200/50 space-y-1.5">
                                                  <div className="text-red-700 font-medium text-[10px]">被去重的重复内容（前5条）</div>
                                                  {removedPreview.slice(0, 5).map((rp, ri) => (
                                                    <div key={ri} className="p-1.5 bg-red-100/30 rounded text-[10px]">
                                                      <div className="text-red-600 truncate">{rp.content_preview}</div>
                                                      <div className="text-muted-foreground mt-0.5">
                                                        来源: {rp.document} | 分数: {rp.score.toFixed(3)}
                                                      </div>
                                                    </div>
                                                  ))}
                                                </div>
                                              )}
                                              {/* 结果聚合详情 */}
                                              {step === 'result_aggregation' && Object.keys(typeDistribution).length > 0 && (
                                                <div className="bg-purple-50/50 rounded p-2 border border-purple-200/50 space-y-1.5">
                                                  <div className="text-purple-700 font-medium text-[10px]">内容类型分布</div>
                                                  <div className="flex flex-wrap gap-1">
                                                    {Object.entries(typeDistribution).map(([type, count]) => (
                                                      <Badge key={type} variant="outline" className="h-4 px-1 text-[9px] bg-purple-100 text-purple-600">
                                                        {type}: {count}
                                                      </Badge>
                                                    ))}
                                                  </div>
                                                  {latestCount > 0 && oldCount > 0 && (
                                                    <div className="flex items-center gap-2 mt-1.5">
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-emerald-50 text-emerald-600">最新版本: {latestCount}</Badge>
                                                      <Badge variant="outline" className="h-4 px-1 text-[9px] bg-gray-50 text-gray-600">旧版本: {oldCount}</Badge>
                                                    </div>
                                                  )}
                                                  {topScores.length > 0 && (
                                                    <div className="mt-1.5">
                                                      <span className="text-muted-foreground text-[10px]">Top分数:</span>
                                                      <span className="text-purple-600 ml-1">{topScores.map(s => s.toFixed(3)).join(', ')}</span>
                                                    </div>
                                                  )}
                                                </div>
                                              )}
                                              {/* ReAct检索详情 - 展示具体召回内容 */}
                                              {step === 'react_retrieval' && retainedItemsPreview && retainedItemsPreview.length > 0 && (
                                                <div className="bg-blue-50/50 rounded p-2 border border-blue-200/50 space-y-1.5">
                                                  <div className="text-blue-700 font-medium text-[10px]">本次召回的具体内容（{retainedItemsPreview.length}条）</div>
                                                  {retainedItemsPreview.slice(0, 5).map((item, ri) => (
                                                    <div key={ri} className="p-2 bg-blue-100/30 rounded">
                                                      <div className="flex items-center justify-between mb-1">
                                                        <div className="flex items-center gap-2">
                                                          <Badge variant="outline" className="h-4 px-1 text-[9px]">#{item.rank}</Badge>
                                                          <Badge variant="secondary" className="h-4 px-1 text-[9px] truncate max-w-[80px]">{item.document}</Badge>
                                                        </div>
                                                        <Badge variant="outline" className={`h-4 px-1 text-[9px] ${
                                                          item.score >= 0.8 ? 'bg-emerald-100 text-emerald-600' :
                                                          item.score >= 0.6 ? 'bg-blue-100 text-blue-600' :
                                                          'bg-gray-100 text-gray-600'
                                                        }`}>
                                                          {item.score.toFixed(3)}
                                                        </Badge>
                                                      </div>
                                                      <div className="text-blue-600 text-[10px] break-all whitespace-pre-wrap leading-relaxed">
                                                        {item.content_preview}
                                                      </div>
                                                    </div>
                                                  ))}
                                                  {retainedItemsPreview.length > 5 && (
                                                    <div className="text-muted-foreground text-[10px]">... 还有 {retainedItemsPreview.length - 5} 条未显示</div>
                                                  )}
                                                </div>
                                              )}
                                              {/* 合并去重详情 - 展示保留的内容 */}
                                              {step === 'merge_deduplicate' && retainedPreview && retainedPreview.length > 0 && (
                                                <div className="bg-emerald-50/50 rounded p-2 border border-emerald-200/50 space-y-1.5">
                                                  <div className="text-emerald-700 font-medium text-[10px]">去重后保留的内容（{retainedPreview.length}条）</div>
                                                  {retainedPreview.slice(0, 5).map((item, ri) => (
                                                    <div key={ri} className="p-2 bg-emerald-100/30 rounded">
                                                      <div className="flex items-center justify-between mb-1">
                                                        <div className="flex items-center gap-2">
                                                          <Badge variant="outline" className="h-4 px-1 text-[9px]">#{item.rank}</Badge>
                                                          <Badge variant="secondary" className="h-4 px-1 text-[9px] truncate max-w-[80px]">{item.document}</Badge>
                                                        </div>
                                                        <Badge variant="outline" className={`h-4 px-1 text-[9px] ${
                                                          item.score >= 0.8 ? 'bg-emerald-100 text-emerald-600' :
                                                          item.score >= 0.6 ? 'bg-blue-100 text-blue-600' :
                                                          'bg-gray-100 text-gray-600'
                                                        }`}>
                                                          {item.score.toFixed(3)}
                                                        </Badge>
                                                      </div>
                                                      <div className="text-emerald-600 text-[10px] break-all whitespace-pre-wrap leading-relaxed">
                                                        {item.content_preview}
                                                      </div>
                                                    </div>
                                                  ))}
                                                  {retainedPreview.length > 5 && (
                                                    <div className="text-muted-foreground text-[10px]">... 还有 {retainedPreview.length - 5} 条未显示</div>
                                                  )}
                                                </div>
                                              )}
                                              {/* 结果聚合详情 - 展示聚合后的内容 */}
                                              {step === 'result_aggregation' && aggregatedPreview && aggregatedPreview.length > 0 && (
                                                <div className="bg-purple-50/50 rounded p-2 border border-purple-200/50 space-y-1.5">
                                                  <div className="text-purple-700 font-medium text-[10px]">聚合后的最终内容（{aggregatedPreview.length}条）</div>
                                                  {aggregatedPreview.slice(0, 5).map((item, ri) => (
                                                    <div key={ri} className="p-2 bg-purple-100/30 rounded">
                                                      <div className="flex items-center justify-between mb-1">
                                                        <div className="flex items-center gap-2">
                                                          <Badge variant="outline" className="h-4 px-1 text-[9px]">#{item.rank}</Badge>
                                                          <Badge variant="secondary" className="h-4 px-1 text-[9px] truncate max-w-[80px]">{item.document}</Badge>
                                                          {item.content_type && (
                                                            <Badge variant="outline" className="h-4 px-1 text-[9px] bg-purple-50 text-purple-600">{item.content_type}</Badge>
                                                          )}
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                          <Badge variant="outline" className={`h-4 px-1 text-[9px] ${
                                                            item.score >= 0.8 ? 'bg-emerald-100 text-emerald-600' :
                                                            item.score >= 0.6 ? 'bg-blue-100 text-blue-600' :
                                                            'bg-gray-100 text-gray-600'
                                                          }`}>
                                                            {item.score.toFixed(3)}
                                                          </Badge>
                                                          <Badge variant="outline" className={`h-4 px-1 text-[9px] ${item.is_latest ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-50 text-gray-500'}`}>
                                                            {item.is_latest ? '最新' : '旧版'}
                                                          </Badge>
                                                        </div>
                                                      </div>
                                                      <div className="text-purple-600 text-[10px] break-all whitespace-pre-wrap leading-relaxed">
                                                        {item.content_preview}
                                                      </div>
                                                      <div className="text-muted-foreground text-[9px] mt-1">完整内容: {item.full_content_length}字符</div>
                                                    </div>
                                                  ))}
                                                  {aggregatedPreview.length > 5 && (
                                                    <div className="text-muted-foreground text-[10px]">... 还有 {aggregatedPreview.length - 5} 条未显示</div>
                                                  )}
                                                </div>
                                              )}
                                              {/* 最终输出详情 - 展示上下文 */}
                                              {step === 'final_output' && contextPreview && (
                                                <div className="bg-cyan-50/50 rounded p-2 border border-cyan-200/50 space-y-1.5">
                                                  <div className="text-cyan-700 font-medium text-[10px]">LLM输入上下文预览</div>
                                                  <div className="p-2 bg-cyan-100/30 rounded text-[10px] text-cyan-600 whitespace-pre-wrap break-all leading-relaxed max-h-[120px] overflow-y-auto">
                                                    {contextPreview}
                                                  </div>
                                                  {finalSources && finalSources.length > 0 && (
                                                    <div className="mt-2">
                                                      <span className="text-muted-foreground text-[10px]">最终溯源文档:</span>
                                                      <div className="flex flex-wrap gap-1 mt-1">
                                                        {finalSources.slice(0, 5).map((fs, fsi) => (
                                                          <Badge key={fsi} variant="secondary" className="h-4 px-1 text-[9px]">
                                                            {fs.document_name || fs}
                                                          </Badge>
                                                        ))}
                                                      </div>
                                                    </div>
                                                  )}
                                                </div>
                                              )}
                                              {/* 最终输出详情 */}
                                              {step === 'final_output' && !contextPreview && (
                                                <div className="bg-cyan-50/50 rounded p-2 border border-cyan-200/50 space-y-1.5">
                                                  <div className="text-cyan-700 font-medium text-[10px]">生成统计</div>
                                                  <div className="grid grid-cols-2 gap-2">
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-muted-foreground text-[10px]">上下文长度:</span>
                                                      <span className="text-cyan-600 font-mono">{contextLength}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-muted-foreground text-[10px]">回复长度:</span>
                                                      <span className="text-cyan-600 font-mono">{responseLength}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-muted-foreground text-[10px]">溯源数量:</span>
                                                      <span className="text-cyan-600 font-mono">{sourcesCount}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-muted-foreground text-[10px]">降级模式:</span>
                                                      <span className={`font-mono ${isFallback ? 'text-orange-600' : 'text-emerald-600'}`}>
                                                        {isFallback ? '是' : '否'}
                                                      </span>
                                                    </div>
                                                  </div>
                                                </div>
                                              )}
                                              {/* 技术元信息 */}
                                              <div className="grid grid-cols-3 gap-2 bg-muted/30 rounded p-2 border border-border/30 text-[10px]">
                                                <div>
                                                  <span className="text-muted-foreground">序号:</span>
                                                  <span className="font-mono ml-1">{iteration}</span>
                                                </div>
                                                <div>
                                                  <span className="text-muted-foreground">步骤:</span>
                                                  <span className="ml-1">{stepName}</span>
                                                </div>
                                                {resultsCount > 0 && (
                                                  <div>
                                                    <span className="text-muted-foreground">结果:</span>
                                                    <span className="font-mono ml-1">{resultsCount}</span>
                                                  </div>
                                                )}
                                                {confidence > 0 && (
                                                  <div>
                                                    <span className="text-muted-foreground">置信度:</span>
                                                    <span className="font-mono ml-1">{confidence.toFixed(4)}</span>
                                                  </div>
                                                )}
                                                {coverage > 0 && (
                                                  <div>
                                                    <span className="text-muted-foreground">覆盖度:</span>
                                                    <span className="font-mono ml-1">{coverage.toFixed(4)}</span>
                                                  </div>
                                                )}
                                                {topScore > 0 && (
                                                  <div>
                                                    <span className="text-muted-foreground">最高分:</span>
                                                    <span className="font-mono ml-1">{topScore.toFixed(4)}</span>
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          </CollapsibleContent>
                                        </Collapsible>
                                      );
                                    })}
                                  </div>
                                );
                              } catch { return null; }
                            })()}

                            {/* 召回内容详情 */}
                            {(() => {
                              try {
                                const chunks = Array.isArray(message.retrievedChunks)
                                  ? message.retrievedChunks.filter(c => c != null && typeof c === 'object')
                                  : [];
                                if (chunks.length === 0) return null;
                                return (
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                                        <FileTextIcon className="w-3.5 h-3.5" />
                                        {t('agent.retrievedChunks') || '召回内容'}
                                        <Badge variant="outline" className="h-4 px-1 text-[9px]">
                                          {chunks.length}条
                                        </Badge>
                                      </div>
                                    </div>
                                    {chunks.map((chunk, i) => {
                                      if (!chunk || typeof chunk !== 'object') return null;
                                      const documentName = typeof chunk.document_name === 'string' ? chunk.document_name : '未知文档';
                                      const contentType = typeof chunk.content_type === 'string' ? chunk.content_type : '';
                                      const similarityScore = typeof chunk.similarity_score === 'number' ? chunk.similarity_score : 0;
                                      const isLatest = chunk.is_latest_version === true;
                                      const querySources = Array.isArray(chunk.query_sources)
                                        ? chunk.query_sources.filter(q => typeof q === 'string')
                                        : [];
                                      const contentPreview = typeof chunk.content_preview === 'string'
                                        ? chunk.content_preview
                                        : (typeof chunk.full_content === 'string' ? chunk.full_content : '');
                                      const fullContent = typeof chunk.full_content === 'string' ? chunk.full_content : contentPreview;
                                      const rewriteQuery = typeof chunk.rewrite_query === 'string' ? chunk.rewrite_query : '';
                                      const updateTime = typeof chunk.update_time === 'string' ? chunk.update_time : '';
                                      const chunkId = typeof chunk.chunk_id === 'string' ? chunk.chunk_id : '';
                                      const kbId = typeof chunk.knowledge_base_id === 'string' ? chunk.knowledge_base_id : '';
                                      const rewriteType = typeof chunk.rewrite_type === 'string' ? chunk.rewrite_type : '';
                                      const querySource = typeof chunk.query_source === 'string' ? chunk.query_source : '';
                                      return (
                                        <Collapsible key={i} className="pl-4 border-l-2 border-primary/30">
                                          <CollapsibleTrigger asChild>
                                            <button className="w-full py-2 text-left group">
                                              <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                  <Badge variant="secondary" className="h-5 px-2 text-xs">
                                                    #{i + 1}
                                                  </Badge>
                                                  <Badge variant="outline" className="h-5 px-2 truncate max-w-[120px]">
                                                    {documentName}
                                                  </Badge>
                                                  {contentType && (
                                                    <span className="text-[10px] text-muted-foreground">[{contentType}]</span>
                                                  )}
                                                  {similarityScore > 0 && (
                                                    <Badge variant="outline" className={`h-5 px-1.5 text-[10px] ${
                                                      similarityScore >= 0.8 ? 'bg-emerald-100 text-emerald-700' :
                                                      similarityScore >= 0.6 ? 'bg-blue-100 text-blue-700' :
                                                      'bg-gray-100 text-gray-700'
                                                    }`}>
                                                      {similarityScore.toFixed(4)}
                                                    </Badge>
                                                  )}
                                                  {isLatest && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-emerald-50 text-emerald-600">最新</Badge>
                                                  )}
                                                  {querySources.length > 0 && (
                                                    <Badge variant="outline" className="h-4 px-1 text-[9px] bg-violet-50 text-violet-600">
                                                      {querySources.includes('original') ? '原始Query' : '改写Query'}
                                                    </Badge>
                                                  )}
                                                </div>
                                                <ChevronRightIcon className="w-4 h-4 text-muted-foreground group-data-[state=open]:rotate-90 transition-transform" />
                                              </div>
                                            </button>
                                          </CollapsibleTrigger>
                                          <CollapsibleContent>
                                            <div className="space-y-2 pt-2 pb-3 text-xs">
                                              {/* 内容预览/完整内容 */}
                                              <div className="bg-muted/50 rounded p-3 border border-border/50">
                                                <div className="flex items-center justify-between mb-1">
                                                  <span className="font-medium text-foreground">召回内容</span>
                                                  <span className="text-muted-foreground text-[10px]">
                                                    {fullContent.length}字符
                                                  </span>
                                                </div>
                                                <div className="text-muted-foreground whitespace-pre-wrap break-all leading-relaxed">
                                                  {fullContent}
                                                </div>
                                              </div>
                                              {/* Query改写来源 */}
                                              {(rewriteQuery || querySource || rewriteType) && (
                                                <div className="bg-blue-50/50 rounded p-2 border border-blue-200/50">
                                                  <div className="font-medium text-blue-700 mb-1">Query来源</div>
                                                  <div className="space-y-1 text-blue-600">
                                                    {rewriteQuery && (
                                                      <div className="flex items-center gap-2">
                                                        <span className="text-[10px] opacity-70">改写Query:</span>
                                                        <span className="text-xs">{rewriteQuery}</span>
                                                      </div>
                                                    )}
                                                    {rewriteType && (
                                                      <div className="flex items-center gap-2">
                                                        <span className="text-[10px] opacity-70">改写类型:</span>
                                                        <Badge variant="secondary" className="h-4 px-1 text-[9px]">{rewriteType}</Badge>
                                                      </div>
                                                    )}
                                                    {querySource && (
                                                      <div className="flex items-center gap-2">
                                                        <span className="text-[10px] opacity-70">来源:</span>
                                                        <span className="text-xs">{querySource}</span>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                              )}
                                              {/* 技术细节 */}
                                              <div className="grid grid-cols-2 gap-2 bg-gray-50/50 rounded p-2 border border-gray-200/50">
                                                <div>
                                                  <span className="text-muted-foreground text-[10px]">相似度分数:</span>
                                                  <span className="text-xs font-mono ml-1">{similarityScore.toFixed(6)}</span>
                                                </div>
                                                <div>
                                                  <span className="text-muted-foreground text-[10px]">更新时间:</span>
                                                  <span className="text-xs ml-1">{updateTime || '未知'}</span>
                                                </div>
                                                <div className="col-span-2">
                                                  <span className="text-muted-foreground text-[10px]">Chunk ID:</span>
                                                  <span className="text-xs font-mono ml-1 truncate">{chunkId || '未知'}</span>
                                                </div>
                                                <div className="col-span-2">
                                                  <span className="text-muted-foreground text-[10px]">知识库 ID:</span>
                                                  <span className="text-xs font-mono ml-1 truncate">{kbId || '未知'}</span>
                                                </div>
                                                <div>
                                                  <span className="text-muted-foreground text-[10px]">是否最新:</span>
                                                  <span className={`text-xs ml-1 ${isLatest ? 'text-emerald-600' : 'text-gray-500'}`}>
                                                    {isLatest ? '是' : '否'}
                                                  </span>
                                                </div>
                                                <div>
                                                  <span className="text-muted-foreground text-[10px]">内容类型:</span>
                                                  <span className="text-xs ml-1">{contentType || '文本'}</span>
                                                </div>
                                              </div>
                                            </div>
                                          </CollapsibleContent>
                                        </Collapsible>
                                      );
                                    })}
                                  </div>
                                );
                              } catch { return null; }
                            })()}

                            {/* 调试元信息 */}
                            {(() => {
                              try {
                                const debugInfo = message.debugInfo;
                                if (!debugInfo || typeof debugInfo !== 'object') return null;
                                const intentConfidence = typeof debugInfo.intent_confidence === 'number' ? debugInfo.intent_confidence : 0;
                                const isFallback = debugInfo.is_fallback === true;
                                const matchedKeywords = Array.isArray(debugInfo.matched_keywords)
                                  ? debugInfo.matched_keywords.filter(k => typeof k === 'string')
                                  : [];
                                const aggregationCount = typeof debugInfo.aggregation_count === 'number' ? debugInfo.aggregation_count : 0;
                                const timingMs = debugInfo.timing_ms;
                                const tokenEst = debugInfo.token_estimate;
                                const modelInfo = debugInfo.model;
                                if (!intentConfidence && !isFallback && matchedKeywords.length === 0 && !aggregationCount && !timingMs && !tokenEst && !modelInfo) return null;
                                return (
                                  <div className="pt-2 border-t border-border/30 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap text-[10px]">
                                      {intentConfidence > 0 && (
                                        <span className="text-muted-foreground">置信度: {intentConfidence.toFixed(2)}</span>
                                      )}
                                      {isFallback && (
                                        <Badge variant="outline" className="h-4 px-1 bg-orange-50 text-orange-600 border-orange-200">降级模式</Badge>
                                      )}
                                      {matchedKeywords.length > 0 && (
                                        <div className="flex items-center gap-1">
                                          <span className="text-muted-foreground">关键词:</span>
                                          {matchedKeywords.slice(0, 5).map((kw, ki) => (
                                            <Badge key={ki} variant="secondary" className="h-4 px-1 text-[9px]">{kw}</Badge>
                                          ))}
                                        </div>
                                      )}
                                      {aggregationCount > 0 && (
                                        <span className="text-muted-foreground">聚合数: {aggregationCount}</span>
                                      )}
                                    </div>
                                    {/* 各阶段耗时 */}
                                    {timingMs && (timingMs.intent || timingMs.total) && (
                                      <div className="flex items-center gap-2 flex-wrap text-[10px]">
                                        <span className="text-muted-foreground font-medium">⏱ 耗时:</span>
                                        {timingMs.intent !== undefined && <span className="text-muted-foreground">意图 {timingMs.intent}ms</span>}
                                        {timingMs.retrieval !== undefined && <span className="text-muted-foreground">检索 {timingMs.retrieval}ms</span>}
                                        {timingMs.rewrite !== undefined && <span className="text-muted-foreground">改写 {timingMs.rewrite}ms</span>}
                                        {timingMs.aggregation !== undefined && <span className="text-muted-foreground">聚合 {timingMs.aggregation}ms</span>}
                                        {timingMs.llm_generation !== undefined && <span className="text-muted-foreground">生成 {timingMs.llm_generation}ms</span>}
                                        {timingMs.total !== undefined && <span className="text-muted-foreground font-medium">总计 {timingMs.total}ms</span>}
                                      </div>
                                    )}
                                    {/* Token估算 */}
                                    {tokenEst && (tokenEst.prompt || tokenEst.output) && (
                                      <div className="flex items-center gap-2 flex-wrap text-[10px]">
                                        <span className="text-muted-foreground font-medium">📊 Token:</span>
                                        {tokenEst.prompt !== undefined && <span className="text-muted-foreground">输入 ≈{tokenEst.prompt}</span>}
                                        {tokenEst.output !== undefined && <span className="text-muted-foreground">输出 ≈{tokenEst.output}</span>}
                                        {tokenEst.context_chars !== undefined && <span className="text-muted-foreground">上下文 {tokenEst.context_chars}字</span>}
                                      </div>
                                    )}
                                    {/* 模型信息 */}
                                    {modelInfo && (modelInfo.name || modelInfo.engine) && (
                                      <div className="flex items-center gap-2 flex-wrap text-[10px]">
                                        <span className="text-muted-foreground font-medium">🤖 模型:</span>
                                        {modelInfo.name && <span className="text-muted-foreground">{modelInfo.name}</span>}
                                        {modelInfo.engine && <span className="text-muted-foreground">({modelInfo.engine})</span>}
                                      </div>
                                    )}
                                  </div>
                                );
                              } catch { return null; }
                            })()}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    )}

                    {/* 消息操作栏（非错误消息） */}
                    {!message.isError && (
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-xs text-muted-foreground">
                          {formatTime(message.timestamp)}
                        </span>
                        {message.role === 'assistant' && (
                          <>
                            {/* 复制按钮 */}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 hover:bg-muted"
                              onClick={() => handleCopy(message.content)}
                              title="复制"
                            >
                              <CopyIcon className="w-3 h-3" />
                            </Button>
                            {/* 喜欢按钮 */}
                            <Button
                              variant="ghost"
                              size="icon"
                              className={`h-6 w-6 ${
                                message.feedback === 'like'
                                  ? 'bg-emerald-100 text-emerald-600 hover:bg-emerald-200'
                                  : 'hover:bg-muted'
                              }`}
                              onClick={() => handleLike(message.id)}
                              title="喜欢"
                            >
                              <ThumbsUpIcon className="w-3 h-3" />
                            </Button>
                            {/* 不喜欢按钮 */}
                            <Button
                              variant="ghost"
                              size="icon"
                              className={`h-6 w-6 ${
                                message.feedback === 'dislike'
                                  ? 'bg-red-100 text-red-600 hover:bg-red-200'
                                  : 'hover:bg-muted'
                              }`}
                              onClick={() => handleDislike(message.id)}
                              title="不喜欢"
                            >
                              <ThumbsDownIcon className="w-3 h-3" />
                            </Button>
                            {/* 重新生成按钮 */}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 hover:bg-muted"
                              onClick={() => handleRegenerate(message.id, message.originalInput || '')}
                              disabled={isLoading}
                              title="重新生成"
                            >
                              <RefreshCwIcon className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}

              {/* 实时思考过程（仅当不在消息气泡内展示时兜底显示） */}
              {(!streamingMessageId && isLoading && (currentThinking.length > 0 || streamingThinkingText)) && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-4"
                >
                  <Avatar className="w-8 h-8 flex-shrink-0">
                    <AvatarImage src={agent.avatar} />
                    <AvatarFallback className="bg-primary/10">
                      <BotIcon className="w-4 h-4 text-primary" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col max-w-[85%]">
                    <div className="bg-muted/80 rounded-2xl rounded-bl-md px-4 py-3 space-y-2">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <BrainIcon className="w-4 h-4 animate-pulse text-primary" />
                        <span>{t('agent.autonomousThinking') || '自主思考中...'}</span>
                      </div>
                      <AnimatePresence>
                        {currentThinking.map((step, i) => (
                          <motion.div
                            key={step.id}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            className="flex items-start gap-2 text-xs"
                          >
                            <span className="text-primary">
                              {getThinkingIcon(step.type)}
                            </span>
                            <span className="text-foreground">{step.content}</span>
                          </motion.div>
                        ))}
                        {streamingThinkingText && (
                          <motion.div
                            key="streaming-thinking"
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            className="flex items-start gap-2 text-xs"
                          >
                            <span className="text-primary">
                              <BrainIcon className="w-4 h-4" />
                            </span>
                            <span className="text-foreground whitespace-pre-wrap">{streamingThinkingText}</span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {currentTools.length > 0 && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-border/50">
                          <WrenchIcon className="w-3.5 h-3.5" />
                          <span>{t('agent.toolCalling') || '工具调用中...'}</span>
                          <span className="text-foreground">
                            {currentTools.filter((t) => t.status === 'completed').length}/
                            {currentTools.length}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </div>

      {/* 输入区域 */}
      <div className="border-t border-border p-4 bg-card">
        <div className="flex gap-3 items-end max-w-4xl mx-auto">
          <div className="flex-1 relative">
            {/* 已上传附件列表 */}
            {selectedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {selectedFiles.map((file, idx) => (
                  <div key={`uploading-${idx}`}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted/50 text-xs ${idx === 0 && isUploading ? 'animate-pulse' : ''}`}
                  >
                    {idx === 0 && isUploading ? (
                      <Loader2Icon className="w-3 h-3 text-primary animate-spin" />
                    ) : (
                      <ClockIcon className="w-3 h-3 text-muted-foreground" />
                    )}
                    <span className="max-w-[120px] truncate">{file.name}</span>
                    <span className="text-muted-foreground">
                      {idx === 0 && isUploading ? '上传中...' : '排队中...'}
                    </span>
                    {idx !== 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFiles(prev => prev.filter((_, i) => i !== idx));
                        }}
                        className="ml-0.5 p-0.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <XIcon className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {uploadedAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {uploadedAttachments.map((file, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted/50 text-xs group"
                  >
                    {file.type.startsWith('image/') ? (
                      <ImageIcon className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <FileTextIcon className="w-3.5 h-3.5 text-primary" />
                    )}
                    <span className="max-w-[120px] truncate">{file.name}</span>
                    <span className="text-muted-foreground">{formatFileSize(file.size)}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(idx)}
                      className="ml-0.5 p-0.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <XIcon className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <Textarea
              ref={textareaRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('agent.sendMessage')?.replace('发送消息', `给 ${agent.name} 发送消息`) || `给 ${agent.name} 发送消息...`}
              className="min-h-[56px] max-h-[200px] pr-12 resize-none py-3"
              rows={1}
              disabled={isLoading || isUploading || selectedFiles.length > 0}
            />
            {/* 附件按钮 */}
            {agent.attachmentEnabled && (
              <>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                  multiple
                  accept={agent.attachmentAllowedTypes ? `.${agent.attachmentAllowedTypes.split(',').map(s => s.trim()).join(',.')}` : undefined}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading || isUploading || selectedFiles.length > 0}
                  className="absolute right-2 bottom-2.5 p-1.5 rounded-md hover:bg-muted disabled:opacity-50 text-muted-foreground hover:text-foreground transition-colors"
                  title="上传附件"
                >
                  <PaperclipIcon className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
          <Button
            onClick={handleSendMessage}
            disabled={(!inputValue.trim() && uploadedAttachments.length === 0) || isLoading || isUploading || selectedFiles.length > 0}
            className="h-14 w-14 shrink-0 rounded-xl"
          >
            {isLoading || isUploading || selectedFiles.length > 0 ? (
              <Loader2Icon className="w-5 h-5 animate-spin" />
            ) : (
              <SendIcon className="w-5 h-5" />
            )}
          </Button>
        </div>
        <div className="flex items-center justify-center gap-4 mt-2 text-xs text-muted-foreground">
          <span>{t('agent.pressEnter') || '按 Enter 发送，Shift + Enter 换行'}</span>
          <span className="flex items-center gap-1">
            <ShieldCheckIcon className="w-3 h-3" />
            {t('agent.zeroDataLeak') || '全流程内网执行，数据零外泄'}
          </span>
        </div>
      </div>

      {/* 历史会话对话框 */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-[480px] max-h-[70vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>历史会话</DialogTitle>
          </DialogHeader>
          {sessionListLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2Icon className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : sessionList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <MessageSquareIcon className="w-8 h-8 mb-2 opacity-50" />
              <span className="text-sm">暂无历史会话</span>
            </div>
          ) : (
            <ScrollArea className="flex-1 pr-2">
              <div className="space-y-2">
                {sessionList.map((s) => (
                  <div
                    key={s.sessionId}
                    className="flex items-center justify-between p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-1 min-w-0 mr-3">
                      <p className="text-sm font-medium truncate">{s.title}</p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>{s.messageCount} 条消息</span>
                        <span>{new Date(s.updatedAt).toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => {
                          handleResumeSession(s);
                          setHistoryOpen(false);
                        }}
                      >
                        继续
                      </Button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(e, s)}
                        className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <XIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
