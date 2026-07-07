import { request } from "../request";
import type { LiteKnowPage } from "./liteknow";

/** 工作流配置 JSON */
export interface WorkflowConfig {
  prompt?: string;
  triggerType?: "scheduled" | "manual" | "event";
  scheduleConfig?: {
    type: "daily" | "weekly" | "monthly";
    time: string;
    daysOfWeek?: number[];
    dayOfMonth?: number;
  };
  category?: string;
  icon?: string;
  iconBg?: string;
  iconColor?: string;
  model?: string;
  mode?: "work" | "code";
  runtime?: "cloud" | "local";
  notification?: Record<string, unknown>;
}

/** 工作流 VO */
export interface WorkflowVO {
  id: string;
  name: string;
  description: string | null;
  config: WorkflowConfig | null;
  version: number;
  status: string;
  creatorId: string;
  createTime: string | null;
  updateTime: string | null;
  nextRunTime: string | null;
  lastRunTime: string | null;
  totalRuns: number;
  successRate: number;
}

/** 工作流保存 DTO */
export interface WorkflowSaveDTO {
  name: string;
  description?: string;
  config?: WorkflowConfig;
}

/** 执行记录 VO */
export interface ExecutionVO {
  executionId: string;
  workflowId: string;
  status: string;
  outputData: string | null;
  errorMessage: string | null;
  startTime: string | null;
  endTime: string | null;
  triggerType: string | null;
  durationMs: number | null;
  sessionId: string | null;
}

/** 状态更新 DTO */
export interface StatusUpdateDTO {
  status: "active" | "paused";
}

export const automationApi = {
  /** 分页查询工作流列表 */
  listWorkflows: (params?: { page?: number; size?: number; status?: string; category?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.size) searchParams.set("size", String(params.size));
    if (params?.status) searchParams.set("status", params.status);
    if (params?.category) searchParams.set("category", params.category);
    const qs = searchParams.toString();
    return request<LiteKnowPage<WorkflowVO>>(`/workflow${qs ? `?${qs}` : ""}`);
  },

  /** 获取工作流详情 */
  getWorkflow: (id: string) => request<WorkflowVO>(`/workflow/${encodeURIComponent(id)}`),

  /** 创建工作流 */
  createWorkflow: (dto: WorkflowSaveDTO) =>
    request<WorkflowVO>("/workflow/save", {
      method: "POST",
      body: JSON.stringify(dto),
    }),

  /** 更新工作流 */
  updateWorkflow: (id: string, dto: WorkflowSaveDTO) =>
    request<WorkflowVO>(`/workflow/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(dto),
    }),

  /** 删除工作流 */
  deleteWorkflow: (id: string) =>
    request<void>(`/workflow/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  /** 立即执行工作流 */
  executeWorkflow: (id: string) =>
    request<ExecutionVO>(`/workflow/${encodeURIComponent(id)}/execute`, {
      method: "POST",
    }),

  /** 切换工作流状态 */
  updateWorkflowStatus: (id: string, dto: StatusUpdateDTO) =>
    request<void>(`/workflow/${encodeURIComponent(id)}/status`, {
      method: "PUT",
      body: JSON.stringify(dto),
    }),

  /** 查询某个工作流的执行记录 */
  getExecutionHistory: (workflowId: string, limit = 10) =>
    request<ExecutionVO[]>(
      `/workflow/${encodeURIComponent(workflowId)}/executions?limit=${limit}`,
    ),

  /** 分页查询全部执行记录 */
  listExecutions: (params?: { page?: number; size?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.set("page", String(params.page));
    if (params?.size) searchParams.set("size", String(params.size));
    const qs = searchParams.toString();
    return request<LiteKnowPage<ExecutionVO>>(`/workflow/executions${qs ? `?${qs}` : ""}`);
  },
};

/** 运行时模式 */
export interface RuntimeMode {
  mode: "local" | "remote";
}

export const runtimeApi = {
  /** 检测后端运行模式 */
  getMode: () => request<RuntimeMode>("/api/runtime/mode"),

  /** 发送心跳 */
  heartbeat: (userId: number) =>
    request<void>(`/api/runtime/heartbeat?userId=${userId}`, { method: "POST" }),
};

/** 工作流模板 VO */
export interface TemplateVO {
  id: string;
  name: string;
  description: string | null;
  category: string;
  tags: string | null;
  config: Record<string, unknown> | null;
  prompt: string;
  icon: string;
  iconBg: string;
  iconColor: string;
  usageCount: number;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export const templateApi = {
  /** 获取模板列表 */
  listTemplates: (category?: string) => {
    const qs = category ? `?category=${encodeURIComponent(category)}` : "";
    return request<TemplateVO[]>(`/templates${qs}`);
  },

  /** 获取模板详情 */
  getTemplate: (id: string) => request<TemplateVO>(`/templates/${encodeURIComponent(id)}`),

  /** 记录模板使用 */
  recordUsage: (id: string) =>
    request<void>(`/templates/${encodeURIComponent(id)}/usage`, { method: "POST" }),
};
