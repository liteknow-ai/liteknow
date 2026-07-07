import { request } from "../request";
import { getApiUrl } from "../config";
import { buildAuthHeaders } from "../authHeaders";
import type {
  BuiltinImportSpec,
  BuiltinUpdateNotice,
  HubInstallTaskResponse,
  HubSkillSpec,
  PoolSkillSpec,
  SkillSpec,
  WorkspaceSkillSummary,
} from "../types";
import {
  mapPoolSkill,
  mapSkill,
  mapWorkspaceSkills,
  type LiteKnowPage,
  type LiteKnowSkill,
} from "./liteknow";

// Declare VITE_API_BASE_URL as global (injected by Vite)
declare const VITE_API_BASE_URL: string;

// Simple in-memory cache with TTL
const CACHE_TTL_MS = 30000; // 30 seconds
const apiCache = new Map<string, { data: unknown; timestamp: number }>();
const liteKnowSkillIds = new Map<string, string>();

function rememberSkillIds(skills: SkillSpec[]): SkillSpec[] {
  for (const skill of skills) {
    const id = (skill.config?.id as string | undefined) || skill.name;
    liteKnowSkillIds.set(skill.name, id);
  }
  return skills;
}

function resolveSkillId(skillName: string): string {
  return liteKnowSkillIds.get(skillName) || skillName;
}

function selectedAgentId(): string {
  try {
    const raw =
      sessionStorage.getItem("liteknow-agent-storage") ||
      localStorage.getItem("liteknow-agent-storage");
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed?.state?.selectedAgent || "default";
    }
  } catch {
    // ignore
  }
  return "default";
}

function getCached<T>(key: string): T | null {
  const cached = apiCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.timestamp > CACHE_TTL_MS) {
    apiCache.delete(key);
    return null;
  }
  return cached.data as T;
}

function setCache<T>(key: string, data: T): void {
  apiCache.set(key, { data, timestamp: Date.now() });
}

export function invalidateSkillCache(options?: {
  agentId?: string;
  workspaces?: boolean;
  pool?: boolean;
}): void {
  // Clear all skill-related cache entries
  for (const key of Array.from(apiCache.keys())) {
    if (!key.startsWith("/skills")) continue;

    // If no specific options provided, clear all
    if (!options) {
      apiCache.delete(key);
      continue;
    }

    // Targeted invalidation based on options
    if (options.pool && key === "/skills/pool") {
      apiCache.delete(key);
      apiCache.delete("/skills/pool/builtin-notice");
      apiCache.delete("/skills/pool/builtin-sources");
    } else if (options.workspaces && key === "/skills/workspaces") {
      apiCache.delete(key);
    } else if (options.agentId && key === `/skills?agent=${options.agentId}`) {
      apiCache.delete(key);
    } else if (options.agentId && key === "/skills") {
      // Also clear generic /skills cache when specific agent cache is invalidated
      apiCache.delete(key);
    }
  }
}

function getStreamApiUrl(): string {
  const base = typeof VITE_API_BASE_URL === "string" ? VITE_API_BASE_URL : "";
  return `${base}/api`;
}

async function _uploadZip(
  endpoint: string,
  file: File,
  options?: {
    enable?: boolean;
    target_name?: string;
    rename_map?: Record<string, string>;
  },
): Promise<Record<string, unknown>> {
  const formData = new FormData();
  formData.append("file", file);

  const params = new URLSearchParams();
  if (options?.enable !== undefined) {
    params.set("enable", String(options.enable));
  }
  if (options?.target_name) {
    params.set("target_name", options.target_name);
  }
  if (options?.rename_map && Object.keys(options.rename_map).length) {
    params.set("rename_map", JSON.stringify(options.rename_map));
  }
  const qs = params.toString();
  const url = getApiUrl(`${endpoint}${qs ? `?${qs}` : ""}`);

  const headers = buildAuthHeaders();

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      // Format like request.ts so parseErrorDetail() can extract structured fields
      throw new Error(`${response.status} ${response.statusText} - ${text}`);
    }
    throw new Error(text || `Request failed: ${response.status}`);
  }

  return await response.json();
}

export const skillApi = {
  listSkills: async (agentId?: string) => {
    const cacheKey = `/skills${agentId ? `?agent=${agentId}` : ""}`;
    const cached = getCached<SkillSpec[]>(cacheKey);
    if (cached) return cached;

    const endpoint =
      agentId && agentId !== "default"
        ? `/skill/by-agent/${encodeURIComponent(agentId)}`
        : "/skill/list?page=1&size=100";
    const raw = await request<LiteKnowPage<LiteKnowSkill> | LiteKnowSkill[]>(
      endpoint,
    );
    const records = Array.isArray(raw) ? raw : raw.records ?? [];
    const data = rememberSkillIds(records.map((skill) => mapSkill(skill, true)));
    setCache(cacheKey, data);
    return data;
  },

  listSkillWorkspaces: async () => {
    const cacheKey = "/skills/workspaces";
    const cached = getCached<WorkspaceSkillSummary[]>(cacheKey);
    if (cached) return cached;

    const data = [
      mapWorkspaceSkills("default", "LiteKnow", await skillApi.listSkills()),
    ];
    setCache(cacheKey, data);
    return data;
  },

  listSkillPoolSkills: async () => {
    const cacheKey = "/skills/pool";
    const cached = getCached<PoolSkillSpec[]>(cacheKey);
    if (cached) return cached;

    const raw = await request<LiteKnowPage<LiteKnowSkill>>(
      "/skill/list?page=1&size=100",
    );
    const data = (raw.records ?? []).map(mapPoolSkill);
    setCache(cacheKey, data);
    return data;
  },

  refreshSkills: async (agentId?: string) => {
    invalidateSkillCache({ agentId });
    const data = await skillApi.listSkills(agentId);
    const cacheKey = `/skills${agentId ? `?agent=${agentId}` : ""}`;
    setCache(cacheKey, data);
    return data;
  },

  refreshSkillPool: async () => {
    invalidateSkillCache({ pool: true });
    const data = await skillApi.listSkillPoolSkills();
    setCache("/skills/pool", data);
    return data;
  },

  searchHubSkills: (q: string, limit: number = 20) =>
    request<HubSkillSpec[]>(
      `/skills/hub/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),

  createSkill: (
    skillName: string,
    content: string,
    config?: Record<string, unknown>,
    enable?: boolean,
  ) =>
    request<{ created: boolean; name: string }>("/skills", {
      method: "POST",
      body: JSON.stringify({
        name: skillName,
        content,
        config,
        enable,
      }),
    }),

  saveSkill: (payload: {
    name: string;
    content: string;
    source_name?: string;
    config?: Record<string, unknown>;
    overwrite?: boolean;
  }) =>
    request<{
      success: boolean;
      mode: "edit" | "rename" | "noop";
      name: string;
    }>("/skills/save", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  createSkillPoolSkill: (payload: {
    name: string;
    content: string;
    config?: Record<string, unknown>;
  }) =>
    request<{ created: boolean; name: string }>("/skills/pool/create", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  saveSkillPoolSkill: (payload: {
    name: string;
    content: string;
    source_name?: string;
    config?: Record<string, unknown>;
    overwrite?: boolean;
  }) =>
    request<{
      success: boolean;
      mode: "edit" | "rename" | "noop";
      name: string;
    }>("/skills/pool/save", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  enableSkill: (skillName: string, agentId = selectedAgentId()) => {
    if (!agentId || agentId === "default") return Promise.resolve();
    return request<void>(
      `/skill/${encodeURIComponent(resolveSkillId(skillName))}/agents/${encodeURIComponent(agentId)}`,
      { method: "POST", body: JSON.stringify({}) },
    );
  },

  disableSkill: (skillName: string, agentId = selectedAgentId()) => {
    if (!agentId || agentId === "default") return Promise.resolve();
    return request<void>(
      `/skill/${encodeURIComponent(resolveSkillId(skillName))}/agents/${encodeURIComponent(agentId)}`,
      { method: "DELETE" },
    );
  },

  batchEnableSkills: (skillNames: string[]) =>
    request<{
      results: Record<
        string,
        {
          success?: boolean;
          reason?: string;
          detail?: unknown;
        }
      >;
    }>("/skills/batch-enable", {
      method: "POST",
      body: JSON.stringify(skillNames),
    }),

  batchDisableSkills: (skillNames: string[]) =>
    request<{
      results: Record<string, { success: boolean; reason?: string }>;
    }>("/skills/batch-disable", {
      method: "POST",
      body: JSON.stringify(skillNames),
    }),

  batchDeleteSkills: (skillNames: string[]) =>
    request<{
      results: Record<string, { success: boolean; reason?: string }>;
    }>("/skills/batch-delete", {
      method: "POST",
      body: JSON.stringify(skillNames),
    }),

  batchDeletePoolSkills: (skillNames: string[]) =>
    request<{
      results: Record<string, { success: boolean; reason?: string }>;
    }>("/skills/pool/batch-delete", {
      method: "POST",
      body: JSON.stringify(skillNames),
    }),

  deleteSkill: (skillName: string) =>
    request<{ deleted: boolean }>(`/skills/${encodeURIComponent(skillName)}`, {
      method: "DELETE",
    }),

  startHubSkillInstall: (
    payload: {
      bundle_url: string;
      version?: string;
      enable?: boolean;
      target_name?: string;
    },
    agentId?: string,
  ) => {
    const headers = agentId
      ? new Headers({ "X-Agent-Id": agentId })
      : undefined;
    return request<HubInstallTaskResponse>("/skills/hub/install/start", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  },

  importPoolSkillFromHub: (payload: {
    bundle_url: string;
    version?: string;
    target_name?: string;
  }) =>
    request<{
      installed: boolean;
      name: string;
      enabled: boolean;
      source_url: string;
    }>("/skills/pool/import", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getHubSkillInstallStatus: (taskId: string, agentId?: string) => {
    const headers = agentId
      ? new Headers({ "X-Agent-Id": agentId })
      : undefined;
    return request<HubInstallTaskResponse>(
      `/skills/hub/install/status/${encodeURIComponent(taskId)}`,
      { headers },
    );
  },

  cancelHubSkillInstall: (taskId: string, agentId?: string) => {
    const headers = agentId
      ? new Headers({ "X-Agent-Id": agentId })
      : undefined;
    return request<{ task_id: string; status: string }>(
      `/skills/hub/install/cancel/${encodeURIComponent(taskId)}`,
      { method: "POST", headers },
    );
  },

  listPoolBuiltinSources: () =>
    request<BuiltinImportSpec[]>("/skills/pool/builtin-sources"),

  getPoolBuiltinNotice: async () => {
    const cacheKey = "/skills/pool/builtin-notice";
    const cached = getCached<BuiltinUpdateNotice>(cacheKey);
    if (cached) return cached;

    const data = await request<BuiltinUpdateNotice>(
      "/skills/pool/builtin-notice",
    );
    setCache(cacheKey, data);
    return data;
  },

  importSelectedPoolBuiltins: (payload: {
    imports: Array<{ skill_name: string; language: string }>;
    overwrite_conflicts?: boolean;
  }) =>
    request<{
      imported: string[];
      updated: string[];
      unchanged: string[];
      conflicts: Array<{
        skill_name: string;
        language?: string;
        status?: string;
        source_name?: string;
        source_version_text?: string;
        current_version_text?: string;
        current_source?: string;
        current_language?: string;
      }>;
    }>("/skills/pool/import-builtin", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updatePoolBuiltin: (skillName: string, language: string) =>
    request<Record<string, unknown>>(
      `/skills/pool/${encodeURIComponent(skillName)}/update-builtin`,
      {
        method: "POST",
        body: JSON.stringify({ language }),
      },
    ),

  deleteSkillPoolSkill: (skillName: string) =>
    request<{ deleted: boolean }>(
      `/skills/pool/${encodeURIComponent(skillName)}`,
      {
        method: "DELETE",
      },
    ),

  uploadWorkspaceSkillToPool: (payload: {
    workspace_id: string;
    skill_name: string;
    overwrite?: boolean;
    preview_only?: boolean;
  }) =>
    request<{ success: boolean; name: string }>("/skills/pool/upload", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  downloadSkillPoolSkill: (payload: {
    skill_name: string;
    targets: Array<{ workspace_id: string }>;
    all_workspaces?: boolean;
    overwrite?: boolean;
    preview_only?: boolean;
  }) =>
    request<{
      downloaded: Array<{
        workspace_id: string;
        workspace_name?: string;
        name: string;
      }>;
      conflicts?: Array<{
        reason?: string;
        skill_name?: string;
        workspace_id?: string;
        workspace_name?: string;
        suggested_name?: string;
        current_version_text?: string;
        source_version_text?: string;
      }>;
    }>("/skills/pool/download", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSkillChannels: (skillName: string, channels: string[]) =>
    request<{ updated: boolean; channels: string[] }>(
      `/skills/${encodeURIComponent(skillName)}/channels`,
      {
        method: "PUT",
        body: JSON.stringify(channels),
      },
    ),

  updateSkillTags: (skillName: string, tags: string[]) =>
    request<{ updated: boolean; tags: string[] }>(
      `/skills/${encodeURIComponent(skillName)}/tags`,
      {
        method: "PUT",
        body: JSON.stringify(tags),
      },
    ),

  updatePoolSkillTags: (skillName: string, tags: string[]) =>
    request<{ updated: boolean; tags: string[] }>(
      `/skills/pool/${encodeURIComponent(skillName)}/tags`,
      {
        method: "PUT",
        body: JSON.stringify(tags),
      },
    ),

  getSkillConfig: (skillName: string) =>
    request<{ config: Record<string, unknown> }>(
      `/skills/${encodeURIComponent(skillName)}/config`,
    ),

  updateSkillConfig: (skillName: string, config: Record<string, unknown>) =>
    request<{ updated: boolean }>(
      `/skills/${encodeURIComponent(skillName)}/config`,
      {
        method: "PUT",
        body: JSON.stringify({ config }),
      },
    ),

  deleteSkillConfig: (skillName: string) =>
    request<{ cleared: boolean }>(
      `/skills/${encodeURIComponent(skillName)}/config`,
      { method: "DELETE" },
    ),

  getPoolSkillConfig: (skillName: string) =>
    request<{ config: Record<string, unknown> }>(
      `/skills/pool/${encodeURIComponent(skillName)}/config`,
    ),

  updatePoolSkillConfig: (skillName: string, config: Record<string, unknown>) =>
    request<{ updated: boolean }>(
      `/skills/pool/${encodeURIComponent(skillName)}/config`,
      {
        method: "PUT",
        body: JSON.stringify({ config }),
      },
    ),

  deletePoolSkillConfig: (skillName: string) =>
    request<{ cleared: boolean }>(
      `/skills/pool/${encodeURIComponent(skillName)}/config`,
      { method: "DELETE" },
    ),

  streamOptimizeSkill: async function (
    content: string,
    onChunk: (text: string) => void,
    signal: AbortSignal,
    language: string = "en",
  ): Promise<void> {
    const apiUrl = getStreamApiUrl();

    const response = await fetch(`${apiUrl}/skills/ai/optimize/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content, language }),
      signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("No reader available");
    }

    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");

        for (let i = 0; i < lines.length - 1; i++) {
          const line = lines[i].trim();
          if (line.startsWith("data: ")) {
            const data = line.slice(6);
            try {
              const parsed = JSON.parse(data);
              if (parsed.text) {
                onChunk(parsed.text);
              } else if (parsed.error) {
                throw new Error(parsed.error);
              } else if (parsed.done) {
                return;
              }
            } catch {
              // Ignore malformed chunks.
            }
          }
        }

        buffer = lines[lines.length - 1];
      }
    } finally {
      reader.releaseLock();
    }
  },

  uploadSkill: (
    file: File,
    options?: {
      enable?: boolean;
      target_name?: string;
      rename_map?: Record<string, string>;
    },
  ) =>
    _uploadZip("/skills/upload", file, options) as Promise<{
      imported: string[];
      count: number;
      enabled: boolean;
      conflicts?: Array<{
        reason: string;
        skill_name: string;
        suggested_name: string;
      }>;
    }>,

  uploadSkillPoolZip: (
    file: File,
    options?: {
      target_name?: string;
      rename_map?: Record<string, string>;
    },
  ) =>
    _uploadZip("/skills/pool/upload-zip", file, options) as Promise<{
      imported: string[];
      count: number;
      conflicts?: Array<{
        reason: string;
        skill_name: string;
        suggested_name: string;
      }>;
    }>,
};

// ==================== 两级绑定（企业/个人）====================
// 对应后端 SkillInstallController：/skill/install/*

export interface EffectiveSkill {
  skillId: number;
  name: string;
  displayName?: string;
  description?: string;
  category?: string;
  icon?: string;
  provenance: "enterprise" | "personal";
  sourceLabel: string;
  config?: Record<string, unknown>;
  removable: boolean;
  canSubmitForReview: boolean;
}

export interface SkillBinding {
  id: number;
  skillId: number;
  provenance: "enterprise" | "personal";
  userId?: number | null;
  configJson?: string | null;
  isEnabled: number;
  createdBy?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SkillInstallLog {
  id: number;
  skillId: number;
  provenance: string;
  userId?: number | null;
  action: string;
  status: string;
  detail?: string | null;
  reviewComment?: string | null;
  reviewerId?: number | null;
  reviewedAt?: string | null;
  operatedBy?: number | null;
  createdAt?: string;
}

export const skillBindingApi = {
  /** 安装技能（企业/个人） */
  install: async (params: {
    skillId: number;
    provenance: "enterprise" | "personal";
    userId?: number | null;
    configJson?: string;
  }): Promise<SkillBinding> => {
    return request<SkillBinding>("/skill/install", {
      method: "POST",
      body: JSON.stringify(params),
      headers: { "Content-Type": "application/json", ...buildAuthHeaders() },
    });
  },

  /** 卸载技能 */
  uninstall: async (bindingId: number): Promise<void> => {
    await request<void>(`/skill/install/${bindingId}`, {
      method: "DELETE",
      headers: buildAuthHeaders(),
    });
  },

  /** 更新绑定配置 */
  updateConfig: async (bindingId: number, configJson: string): Promise<SkillBinding> => {
    return request<SkillBinding>(`/skill/install/${bindingId}/config`, {
      method: "PUT",
      body: JSON.stringify({ configJson }),
      headers: { "Content-Type": "application/json", ...buildAuthHeaders() },
    });
  },

  /** 查询安装列表（按 provenance / userId 过滤） */
  listInstalled: async (params?: {
    provenance?: "enterprise" | "personal";
    userId?: number;
  }): Promise<SkillBinding[]> => {
    const qs = new URLSearchParams();
    if (params?.provenance) qs.set("provenance", params.provenance);
    if (params?.userId != null) qs.set("userId", String(params.userId));
    const query = qs.toString();
    return request<SkillBinding[]>(
      `/skill/install/installed${query ? `?${query}` : ""}`,
      { headers: buildAuthHeaders() },
    );
  },

  /** 查询用户的有效技能（enterprise + personal 合并） */
  listEffective: async (userId: number): Promise<EffectiveSkill[]> => {
    return request<EffectiveSkill[]>(`/skill/install/effective/${userId}`, {
      headers: buildAuthHeaders(),
    });
  },

  /** 提交 personal→enterprise 升级审核 */
  submitReview: async (bindingId: number, reason: string): Promise<SkillInstallLog> => {
    return request<SkillInstallLog>("/skill/install/submit-review", {
      method: "POST",
      body: JSON.stringify({ bindingId, reason }),
      headers: { "Content-Type": "application/json", ...buildAuthHeaders() },
    });
  },

  /** 查询审核请求列表 */
  listReviews: async (status: "pending" | "approved" | "rejected" = "pending"): Promise<SkillInstallLog[]> => {
    return request<SkillInstallLog[]>(`/skill/install/reviews?status=${status}`, {
      headers: buildAuthHeaders(),
    });
  },

  /** 通过审核 */
  approveReview: async (logId: number, comment?: string): Promise<SkillInstallLog> => {
    return request<SkillInstallLog>(`/skill/install/reviews/${logId}/approve`, {
      method: "POST",
      body: JSON.stringify({ comment: comment ?? "" }),
      headers: { "Content-Type": "application/json", ...buildAuthHeaders() },
    });
  },

  /** 拒绝审核 */
  rejectReview: async (logId: number, comment?: string): Promise<SkillInstallLog> => {
    return request<SkillInstallLog>(`/skill/install/reviews/${logId}/reject`, {
      method: "POST",
      body: JSON.stringify({ comment: comment ?? "" }),
      headers: { "Content-Type": "application/json", ...buildAuthHeaders() },
    });
  },
};

