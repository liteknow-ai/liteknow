import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { chatApi } from "./chat";

vi.mock("../request", () => ({ request: vi.fn() }));
vi.mock("../config", () => ({
  getApiUrl: (path: string) => `/api${path}`,
  getApiToken: vi.fn(() => ""),
}));
vi.mock("../authHeaders", () => ({
  buildAuthHeaders: vi.fn(() => ({ Authorization: "Bearer token" })),
}));

import { request } from "../request";
import { getApiToken } from "../config";

function setSelectedAgent(agentId: string) {
  sessionStorage.setItem(
    "liteknow-agent-storage",
    JSON.stringify({ state: { selectedAgent: agentId } }),
  );
}

describe("chatApi.filePreviewUrl", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.mocked(getApiToken).mockReturnValue("");
  });

  it("returns empty string for empty input", () => {
    expect(chatApi.filePreviewUrl("")).toBe("");
  });

  it("returns http URL as-is", () => {
    expect(chatApi.filePreviewUrl("http://cdn.com/img.png")).toBe(
      "http://cdn.com/img.png",
    );
  });

  it("returns https URL as-is", () => {
    expect(chatApi.filePreviewUrl("https://cdn.com/img.png")).toBe(
      "https://cdn.com/img.png",
    );
  });

  it("prepends /api/files/preview/ for relative paths", () => {
    expect(chatApi.filePreviewUrl("img.png")).toBe(
      "/api/files/preview/img.png",
    );
  });

  it("passes LiteKnow storage URLs through and appends token", () => {
    vi.mocked(getApiToken).mockReturnValue("tok en+1");
    expect(chatApi.filePreviewUrl("/api/storage/agent-files/1/a.pdf")).toBe(
      "/api/storage/agent-files/1/a.pdf?token=tok%20en%2B1",
    );
  });

  it("appends token to relative preview URLs when token is present", () => {
    vi.mocked(getApiToken).mockReturnValue("my-token");
    expect(chatApi.filePreviewUrl("img.png")).toContain("?token=my-token");
  });
});

describe("chatApi.uploadFile", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects before fetch when no real agent is selected", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      chatApi.uploadFile(new File(["content"], "doc.txt")),
    ).rejects.toThrow("Please select an agent before uploading attachments");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts to the LiteKnow agent upload endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          code: 200,
          data: {
            fileId: "agent-files/12/a.txt",
            fileName: "a.txt",
            fileUrl: "/api/storage/agent-files/12/a.txt",
          },
        }),
    } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["content"], "a.txt", { type: "text/plain" });
    const result = await chatApi.uploadFile(file, "12");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/agent/12/upload",
      expect.objectContaining({ method: "POST" }),
    );
    expect(result).toEqual({
      url: "/api/storage/agent-files/12/a.txt",
      file_name: "a.txt",
      file_id: "agent-files/12/a.txt",
      stored_name: "agent-files/12/a.txt",
    });
  });

  it("uses the selected agent from storage when agentId is omitted", async () => {
    setSelectedAgent("9");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: {
            fileId: "agent-files/9/b.pdf",
            fileName: "b.pdf",
          },
        }),
    } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    await chatApi.uploadFile(new File(["content"], "b.pdf"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ai/agent/9/upload",
      expect.any(Object),
    );
  });

  it("throws error with status code on upload failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 413,
        statusText: "Payload Too Large",
        text: () => Promise.resolve("File too large"),
      } as unknown as Response),
    );

    await expect(
      chatApi.uploadFile(new File([""], "big.bin"), "12"),
    ).rejects.toThrow("Upload failed: 413 Payload Too Large - File too large");
  });
});

describe("chatApi.listChats", () => {
  beforeEach(() => {
    vi.mocked(request).mockResolvedValue({
      records: [
        {
          sessionId: "s1",
          title: "会话 1",
          messageCount: 2,
          createdAt: "2026-01-01T00:00:00",
          updatedAt: "2026-01-01T00:01:00",
        },
      ],
    });
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => vi.clearAllMocks());

  it("loads all sessions from /chat/sessions regardless of agent selection", async () => {
    const result = await chatApi.listChats();

    expect(request).toHaveBeenCalledWith(
      "/chat/sessions?page=1&size=50",
    );
    expect(result[0]).toMatchObject({
      id: "s1",
      session_id: "s1",
      name: "会话 1",
      // agentId is empty string since listChats always passes "" to mapLiteKnowSession
      meta: { agentId: "", messageCount: 2 },
    });
  });
});

describe("chatApi local session helpers", () => {
  it("creates a local chat spec without calling the backend", async () => {
    const chat = await chatApi.createChat({ name: "New Name" });
    expect(chat.name).toBe("New Name");
    expect(chat.status).toBe("idle");
  });

  it("returns empty history for getChat", async () => {
    await expect(chatApi.getChat("chat/1")).resolves.toMatchObject({
      messages: [],
      status: "idle",
    });
  });

  it("deleteChat and stopChat are local no-op helpers", async () => {
    await expect(chatApi.deleteChat("chat-1")).resolves.toEqual({
      success: true,
      chat_id: "chat-1",
    });
    await expect(chatApi.stopChat("chat-1")).resolves.toBeUndefined();
  });
});
