import { request } from "../request";
import { getApiUrl } from "../config";

/**
 * 智能路由聊天（SSE 流）
 */
export function chatStream(
  input: string,
  sessionId: string,
  fileIds?: string[],
  modelConfigId?: string | null,
  forceAgentId?: number | null,
  forceTeamId?: number | null,
  mentionedAgentIds?: number[],
  mentionedTeamIds?: number[],
): Promise<Response> {
  const url = getApiUrl("/chat/stream");
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...buildAuthHeaders(),
    },
    body: JSON.stringify({
      input,
      sessionId,
      fileIds: fileIds || [],
      modelConfigId: modelConfigId || null,
      forceAgentId: forceAgentId || null,
      forceTeamId: forceTeamId || null,
      mentionedAgentIds: mentionedAgentIds || [],
      mentionedTeamIds: mentionedTeamIds || [],
    }),
  });
}

/**
 * 获取可路由的专家和团队列表
 */
export async function getTargets(query?: string) {
  const params = query ? `?q=${encodeURIComponent(query)}` : "";
  return request<any>(`/chat/targets${params}`);
}

/**
 * 切换会话目标
 */
export async function switchTarget(
  sessionId: string,
  targetType: string,
  targetId: number,
) {
  return request<any>("/chat/switch", {
    method: "POST",
    body: JSON.stringify({ sessionId, targetType, targetId }),
  });
}

/**
 * 查询当前会话状态
 */
export async function getChatStatus(sessionId: string) {
  return request<any>(`/chat/status?sessionId=${encodeURIComponent(sessionId)}`);
}

/**
 * 获取默认 Agent 欢迎语
 */
export async function getWelcome(): Promise<{ welcome: string }> {
  return request<{ welcome: string }>("/chat/welcome");
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const token =
      localStorage.getItem("__global_ailite_token") ||
      sessionStorage.getItem("__global_ailite_token");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  } catch {
    // ignore
  }
  return headers;
}

export const routingApi = {
  chatStream,
  getTargets,
  switchTarget,
  getChatStatus,
  getWelcome,
};
