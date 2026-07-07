import { request } from "../request";
import { getApiUrl, getApiToken } from "../config";
import { buildAuthHeaders } from "../authHeaders";
import type {
  ChatSpec,
  ChatHistory,
  ChatUpdateRequest,
  ChatDeleteResponse,
  Session,
} from "../types";
import {
  localEmptyHistory,
  mapLiteKnowSession,
  type LiteKnowPage,
} from "./liteknow";

/** Response from POST /console/upload. url = filename only; agent_id from header. */
export interface ChatUploadResponse {
  url: string;
  file_name: string;
  file_id?: string;
  stored_name?: string;
}

const FILES_PREVIEW = "/files/preview";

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

function withTokenQuery(url: string): string {
  const token = getApiToken();
  if (!token) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}token=${encodeURIComponent(token)}`;
}

export const chatApi = {
  /** Upload a file for chat attachment. Returns URL path for content. */
  uploadFile: async (
    file: File,
    agentId = selectedAgentId(),
  ): Promise<ChatUploadResponse> => {
    if (!agentId || agentId === "default") {
      throw new Error("Please select an agent before uploading attachments");
    }

    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch(
      getApiUrl(`/ai/agent/${encodeURIComponent(agentId)}/upload`),
      {
        method: "POST",
        headers: buildAuthHeaders(),
        body: formData,
      },
    );
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `Upload failed: ${response.status} ${response.statusText}${
          text ? ` - ${text}` : ""
        }`,
      );
    }
    const result = await response.json();
    const data = result?.data ?? result;
    const fileId = data.fileId || data.file_id || data.stored_name;
    return {
      url: data.fileUrl || data.url || fileId || data.fileName,
      file_name: data.fileName || file.name,
      file_id: fileId,
      stored_name: fileId,
    };
  },

  filePreviewUrl: (filename: string): string => {
    if (!filename) return "";
    if (filename.startsWith("http://") || filename.startsWith("https://"))
      return filename;
    if (filename.startsWith("/api/") || filename.startsWith("/storage/")) {
      return withTokenQuery(filename);
    }
    let cleaned = filename.replace(/^\/+/, "");
    const path = `${FILES_PREVIEW}/${cleaned}`;
    return withTokenQuery(getApiUrl(path));
  },
  listChats: (params?: { user_id?: string; channel?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.user_id) searchParams.append("user_id", params.user_id);
    if (params?.channel) searchParams.append("channel", params.channel);
    const query = searchParams.toString();
    void query;
    // Dispatch mode: always fetch all sessions for the current user.
    return request<
      LiteKnowPage<{
        sessionId: string;
        title?: string;
        messageCount?: number;
        createdAt?: string;
        updatedAt?: string;
        pinned?: boolean;
      }>
    >(`/chat/sessions?page=1&size=50`).then(
      (page) =>
        (page.records ?? []).map((item) => mapLiteKnowSession("", item)),
    );
  },

  createChat: (chat: Partial<ChatSpec>) =>
    Promise.resolve({
      id: chat.id || chat.session_id || crypto.randomUUID(),
      session_id: chat.session_id || chat.id || crypto.randomUUID(),
      user_id: chat.user_id || "default",
      channel: chat.channel || "console",
      name: chat.name || "新会话",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      meta: chat.meta,
      status: "idle" as const,
    }),

  getChat: async (chatId: string): Promise<ChatHistory> => {
    try {
      const data = await request<{
        messages: Array<{ role: string; content: unknown }>;
        status?: string;
      }>(`/chat/sessions/${chatId}/messages`);
      return {
        messages: data.messages ?? [],
        status: (data.status as ChatStatus) || "idle",
      };
    } catch {
      // 会话不存在或未就绪 — 返回空历史
      return localEmptyHistory();
    }
  },

  updateChat: async (
    chatId: string,
    chat: ChatUpdateRequest,
  ): Promise<ChatSpec> => {
    const body: Record<string, unknown> = {};
    if (chat.name) body.title = chat.name;
    if (Object.keys(body).length > 0) {
      await request(`/chat/sessions/${chatId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
    }
    return {
      id: chatId,
      session_id: chatId,
      user_id: "default",
      channel: "console",
      name: chat.name,
      created_at: null,
      updated_at: new Date().toISOString(),
      meta: {},
      status: "idle" as const,
      pinned: chat.pinned,
    };
  },

  deleteChat: async (chatId: string): Promise<ChatDeleteResponse> => {
    try {
      await request(`/chat/sessions/${chatId}`, { method: "DELETE" });
      return { success: true, chat_id: chatId };
    } catch {
      return { success: true, chat_id: chatId };
    }
  },

  batchDeleteChats: async (chatIds: string[]) => {
    await Promise.allSettled(
      chatIds.map((id) =>
        request(`/chat/sessions/${id}`, { method: "DELETE" }),
      ),
    );
    return { success: true, deleted_count: chatIds.length };
  },

  stopChat: (chatId: string) => Promise.resolve(void chatId),
};

export const sessionApi = {
  listSessions: (params?: { user_id?: string; channel?: string }) => {
    return chatApi.listChats(params) as Promise<Session[]>;
  },

  getSession: (sessionId: string) => chatApi.getChat(sessionId),

  deleteSession: (sessionId: string) => chatApi.deleteChat(sessionId),

  createSession: (session: Partial<Session>) =>
    chatApi.createChat(session) as Promise<Session>,

  updateSession: (sessionId: string, session: ChatUpdateRequest) =>
    chatApi.updateChat(sessionId, session) as Promise<Session>,

  batchDeleteSessions: (sessionIds: string[]) =>
    chatApi.batchDeleteChats(sessionIds),
};
