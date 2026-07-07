import type {
  AgentListResponse,
  AgentProfileConfig,
  AgentProfileRef,
  AgentSummary,
  CreateAgentRequest,
} from "../types/agents";
import type { ChatHistory, Message, Session } from "../types/chat";
import type {
  SkillSpec,
  PoolSkillSpec,
  WorkspaceSkillSummary,
} from "../types/skill";

export interface LiteKnowResult<T> {
  code?: number;
  msg?: string;
  message?: string;
  data?: T;
  ok?: boolean;
}

export interface LiteKnowPage<T> {
  records?: T[];
  total?: number;
  size?: number;
  current?: number;
}

export interface LiteKnowAgent {
  id: string;
  name?: string;
  role?: string;
  description?: string;
  avatar?: string;
  status?: string;
  promptTemplate?: string;
  promptTemplateCode?: string;
  knowledgeSpaceIds?: string[];
  openingGreetingEnabled?: boolean;
  openingWelcome?: string;
  openingQuestions?: string[];
  pushOpeningGuidance?: boolean;
  attachmentEnabled?: boolean;
  attachmentAllowedTypes?: string;
  attachmentMaxSize?: number;
  modelConfigId?: string | null;
  aiPositionId?: string | null;
  mcpBindings?: unknown[];
  createTime?: string;
  updateTime?: string;
}

export interface LiteKnowSkill {
  id: string | number;
  name?: string;
  displayName?: string;
  description?: string;
  category?: string;
  icon?: string;
  promptHint?: string;
  tags?: string;
  state?: string;
  version?: number;
  changelog?: string;
  updatedAt?: string;
}

export function unwrapLiteKnowResult<T>(payload: unknown): T {
  if (!payload || typeof payload !== "object") {
    return payload as T;
  }
  const body = payload as LiteKnowResult<T>;
  const looksLikeResult =
    "code" in body || "data" in body || "msg" in body || "ok" in body;
  if (!looksLikeResult) {
    return payload as T;
  }
  const ok =
    body.ok === true ||
    body.code === 200 ||
    body.code === 0 ||
    body.code === undefined;
  if (!ok) {
    throw new Error(body.msg || body.message || `Request failed: ${body.code}`);
  }
  return body.data as T;
}

export function pageRecords<T>(
  pageOrArray: LiteKnowPage<T> | T[] | undefined,
): T[] {
  if (!pageOrArray) return [];
  return Array.isArray(pageOrArray) ? pageOrArray : pageOrArray.records ?? [];
}

export function mapAgentSummary(agent: LiteKnowAgent): AgentSummary {
  return {
    id: String(agent.id),
    name: agent.name || agent.role || `Agent ${agent.id}`,
    description: agent.description || agent.role || "",
    workspace_dir: "",
    enabled: agent.status !== "disabled" && agent.status !== "inactive",
    active_model: agent.modelConfigId
      ? { provider_id: "liteknow", model: String(agent.modelConfigId) }
      : null,
  };
}

export function mapAgentProfile(agent: LiteKnowAgent): AgentProfileConfig {
  return {
    ...mapAgentSummary(agent),
    approval_level: "normal",
    channels: {},
    mcp: agent.mcpBindings ?? [],
    heartbeat: {},
    running: {},
    llm_routing: {},
    system_prompt_files: [],
    tools: {},
    security: {},
  };
}

export function mapAgentList(
  data: LiteKnowPage<LiteKnowAgent> | LiteKnowAgent[],
): AgentListResponse {
  return {
    agents: pageRecords(data).map(mapAgentSummary),
  };
}

export function mapCreateAgentRequest(
  agent: CreateAgentRequest,
): Record<string, unknown> {
  return {
    name: agent.name,
    role: agent.name,
    description: agent.description || "",
    status: "active",
    modelConfigId: agent.active_model?.model
      ? Number(agent.active_model.model)
      : undefined,
  };
}

export function mapUpdateAgentRequest(
  agent: AgentProfileConfig,
): Record<string, unknown> {
  return {
    name: agent.name,
    role: agent.name,
    description: agent.description || "",
    status: "active",
    modelConfigId: agent.active_model?.model
      ? Number(agent.active_model.model)
      : undefined,
  };
}

export function mapAgentRef(agent: LiteKnowAgent): AgentProfileRef {
  return { id: String(agent.id), workspace_dir: "" };
}

export function mapSkill(skill: LiteKnowSkill, enabled = true): SkillSpec {
  const name = skill.displayName || skill.name || String(skill.id);
  return {
    name,
    description: skill.description || skill.promptHint || "",
    version_text: skill.version ? `v${skill.version}` : undefined,
    content: skill.promptHint || skill.description || "",
    source: skill.category || "liteknow",
    enabled,
    channels: ["all"],
    tags: parseTags(skill.tags),
    last_updated: skill.updatedAt,
    emoji: skill.icon,
    installed_from: skill.state,
    config: { id: String(skill.id), raw: skill },
  };
}

export function mapPoolSkill(skill: LiteKnowSkill): PoolSkillSpec {
  return {
    ...mapSkill(skill, skill.state === "published"),
    protected: skill.state === "published",
    external: false,
  };
}

export function mapWorkspaceSkills(
  agentId: string,
  agentName: string | undefined,
  skills: SkillSpec[],
): WorkspaceSkillSummary {
  return {
    agent_id: agentId,
    agent_name: agentName,
    workspace_dir: "",
    skills,
  };
}

function parseTags(tags?: string): string[] {
  if (!tags) return [];
  try {
    const parsed = JSON.parse(tags);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // fall through
  }
  return tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function extractUserText(
  input?: Array<Record<string, unknown>>,
): string {
  const last = input
    ?.slice()
    .reverse()
    .find((item) => item.role === "user");
  const content = last?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (!part || typeof part !== "object") return "";
        const record = part as Record<string, unknown>;
        return typeof record.text === "string" ? record.text : "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

export function transformLiteKnowTokenStream(
  response: Response,
  sessionId: string,
): Response {
  if (!response.body) return response;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const responseId = `response_${crypto.randomUUID()}`;
  const messageId = `msg_${crypto.randomUUID()}`;
  const createdAt = Math.floor(Date.now() / 1000);
  let sequence = 0;
  let buffer = "";
  let fullText = "";
  let started = false;
  let finished = false;
  let lastToken = "";

  const send = (
    controller: TransformStreamDefaultController<Uint8Array>,
    payload: Record<string, unknown>,
  ) => {
    controller.enqueue(
      encoder.encode(
        `data: ${JSON.stringify({
          sequence_number: sequence++,
          ...payload,
        })}\n\n`,
      ),
    );
  };

  const startIfNeeded = (
    controller: TransformStreamDefaultController<Uint8Array>,
  ) => {
    if (started) return;
    started = true;
    send(controller, {
      object: "response",
      status: "created",
      error: null,
      id: responseId,
      created_at: createdAt,
      completed_at: null,
      output: null,
      usage: null,
      session_id: sessionId,
    });
    send(controller, {
      object: "response",
      status: "in_progress",
      error: null,
      id: responseId,
      created_at: createdAt,
      completed_at: null,
      output: null,
      usage: null,
      session_id: sessionId,
    });
    send(controller, {
      object: "message",
      status: "in_progress",
      error: null,
      id: messageId,
      type: "message",
      role: "assistant",
      content: null,
      code: null,
      message: null,
      usage: null,
      metadata: null,
    });
  };

  const finish = (
    controller: TransformStreamDefaultController<Uint8Array>,
    status: "completed" | "failed",
    text: string,
  ) => {
    if (finished) return;
    finished = true;
    startIfNeeded(controller);
    const content = {
      object: "content",
      status,
      error: null,
      type: "text",
      index: null,
      delta: false,
      msg_id: messageId,
      text,
    };
    send(controller, content);
    const message = {
      object: "message",
      status,
      error: status === "failed" ? { message: text } : null,
      id: messageId,
      type: "message",
      role: "assistant",
      content: [content],
      code: null,
      message: status === "failed" ? text : null,
      usage: null,
      metadata: null,
    };
    send(controller, message);
    send(controller, {
      object: "response",
      status,
      error: status === "failed" ? { message: text } : null,
      id: responseId,
      created_at: createdAt,
      completed_at: Math.floor(Date.now() / 1000),
      output: [message],
      usage: null,
      session_id: sessionId,
    });
  };

  const handleSseData = (
    controller: TransformStreamDefaultController<Uint8Array>,
    raw: string,
  ) => {
    // Guard: stream already completed, ignore late events
    if (finished) return;

    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      payload = { event: "token", content: raw };
    }

    const event = String(payload.event || payload.type || "");
    if (event === "error" || payload.error) {
      finish(
        controller,
        "failed",
        String(payload.error || payload.content || "请求失败"),
      );
      return;
    }
    if (
      event === "done" ||
      payload.done === true ||
      payload.finished === true
    ) {
      finish(
        controller,
        "completed",
        fullText || String(payload.content || ""),
      );
      return;
    }

    const token =
      typeof payload.content === "string"
        ? payload.content
        : typeof payload.data === "string"
        ? payload.data
        : "";
    if (!token) return;

    // Deduplicate: skip if the same token text was just processed
    // (handles duplicate TextBlockDeltaEvent emission from AgentScope)
    if (token === lastToken) return;
    lastToken = token;

    startIfNeeded(controller);
    fullText += token;
    send(controller, {
      object: "content",
      status: "in_progress",
      error: null,
      type: "text",
      index: 0,
      delta: true,
      msg_id: messageId,
      text: token,
    });
  };

  const transformed = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const dataLines = part
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length) {
            handleSseData(controller, dataLines.join("\n"));
          }
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const dataLines = buffer
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length) {
            handleSseData(controller, dataLines.join("\n"));
          }
        }
        if (!finished && started && fullText) {
          finish(controller, "completed", fullText);
        }
      },
    }),
  );

  return new Response(transformed, {
    status: response.status,
    statusText: response.statusText,
    headers: { "Content-Type": "text/event-stream" },
  });
}

export function transformLiteKnowStream(
  response: Response,
  sessionId: string,
): Response {
  if (!response.body) return response;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const responseId = `response_${crypto.randomUUID()}`;
  const messageId = `msg_${crypto.randomUUID()}`;
  const createdAt = Math.floor(Date.now() / 1000);
  let sequence = 0;
  let buffer = "";
  let fullText = "";
  let started = false;
  let finished = false;
  let lastToken = "";
  let answerStarted = false;
  let reasoningText = "";
  let reasoningStarted = false;
  let reasoningCompleted = false;
  let reasoningSeen = false;
  let reasoningIndex = 0;
  let reasoningId = "";
  const outputMessages: Array<Record<string, unknown>> = [];
  const pushedMessageIds = new Set<string>();
  const tools = new Map<
    string,
    {
      callId: string;
      callMessageId: string;
      outputMessageId: string;
      name: string;
      arguments: string;
      output: string;
      outputMessage?: Record<string, unknown>;
    }
  >();

  const send = (
    controller: TransformStreamDefaultController<Uint8Array>,
    payload: Record<string, unknown>,
  ) => {
    controller.enqueue(
      encoder.encode(
        `data: ${JSON.stringify({
          sequence_number: sequence++,
          ...payload,
        })}\n\n`,
      ),
    );
  };

  const rememberOutput = (message: Record<string, unknown>) => {
    const id = String(message.id || "");
    if (!id) return;
    if (pushedMessageIds.has(id)) {
      const index = outputMessages.findIndex((item) => item.id === id);
      if (index >= 0) {
        outputMessages[index] = message;
      }
      return;
    }
    pushedMessageIds.add(id);
    outputMessages.push(message);
  };

  const startIfNeeded = (
    controller: TransformStreamDefaultController<Uint8Array>,
  ) => {
    if (started) return;
    started = true;
    send(controller, {
      object: "response",
      status: "created",
      error: null,
      id: responseId,
      created_at: createdAt,
      completed_at: null,
      output: null,
      usage: null,
      session_id: sessionId,
    });
    send(controller, {
      object: "response",
      status: "in_progress",
      error: null,
      id: responseId,
      created_at: createdAt,
      completed_at: null,
      output: null,
      usage: null,
      session_id: sessionId,
    });
  };

  const ensureAnswerStarted = (
    controller: TransformStreamDefaultController<Uint8Array>,
  ) => {
    if (answerStarted) return;
    answerStarted = true;
    send(
      controller,
      messagePayload(messageId, "message", "assistant", "in_progress", null),
    );
  };

  const textContent = (
    msgId: string,
    status: "in_progress" | "completed" | "failed",
    text: string,
    delta: boolean,
    index: number | null = null,
  ) => ({
    object: "content",
    status,
    error: status === "failed" ? { message: text } : null,
    type: "text",
    index,
    delta,
    msg_id: msgId,
    text,
  });

  const dataContent = (
    msgId: string,
    status: "in_progress" | "completed" | "failed",
    data: Record<string, unknown>,
  ) => ({
    object: "content",
    status,
    error: status === "failed" ? { message: String(data.output || "") } : null,
    type: "data",
    index: null,
    delta: false,
    msg_id: msgId,
    data,
  });

  function messagePayload(
    id: string,
    type: string,
    role: string,
    status: "in_progress" | "completed" | "failed",
    content: Array<Record<string, unknown>> | null,
    errorMessage?: string,
  ) {
    return {
      object: "message",
      status,
      error: status === "failed" ? { message: errorMessage || "" } : null,
      id,
      type,
      role,
      content,
      code: null,
      message: status === "failed" ? errorMessage || "" : null,
      usage: null,
      metadata: null,
    };
  }

  const finishToolOutputs = () => {
    for (const tool of tools.values()) {
      if (!tool.outputMessage) continue;
      const content = dataContent(tool.outputMessageId, "completed", {
        call_id: tool.callId,
        name: tool.name,
        output: tool.output,
      });
      tool.outputMessage = messagePayload(
        tool.outputMessageId,
        "plugin_call_output",
        "system",
        "completed",
        [content],
      );
      rememberOutput(tool.outputMessage);
    }
  };

  const completeReasoning = (
    controller: TransformStreamDefaultController<Uint8Array>,
  ) => {
    if (!reasoningStarted || reasoningCompleted) return;
    const finalContent = textContent(
      reasoningId,
      "completed",
      reasoningText,
      false,
    );
    const finalMessage = messagePayload(
      reasoningId,
      "reasoning",
      "assistant",
      "completed",
      [finalContent],
    );
    send(controller, finalMessage);
    rememberOutput(finalMessage);
    reasoningCompleted = true;
    reasoningStarted = false;
    reasoningText = "";
  };

  const finish = (
    controller: TransformStreamDefaultController<Uint8Array>,
    status: "completed" | "failed",
    text: string,
  ) => {
    if (finished) return;
    finished = true;
    startIfNeeded(controller);
    completeReasoning(controller);
    finishToolOutputs();

    const shouldSendAnswer = Boolean(
      text || status === "failed" || answerStarted,
    );
    const content = textContent(messageId, status, text, false);
    if (shouldSendAnswer) {
      ensureAnswerStarted(controller);
    }
    if (text || status === "failed") {
      send(controller, content);
    }
    const message = messagePayload(
      messageId,
      "message",
      "assistant",
      status,
      text || status === "failed" ? [content] : [],
      status === "failed" ? text : undefined,
    );
    if (shouldSendAnswer) {
      send(controller, message);
    }
    if (text || status === "failed") {
      rememberOutput(message);
    }
    send(controller, {
      object: "response",
      status,
      error: status === "failed" ? { message: text } : null,
      id: responseId,
      created_at: createdAt,
      completed_at: Math.floor(Date.now() / 1000),
      output: outputMessages.length
        ? outputMessages
        : shouldSendAnswer
        ? [message]
        : [],
      usage: null,
      session_id: sessionId,
    });
  };

  const handleThinking = (
    controller: TransformStreamDefaultController<Uint8Array>,
    delta: string,
  ) => {
    if (!delta) return;
    startIfNeeded(controller);
    reasoningSeen = true;
    if (!reasoningStarted) {
      reasoningIndex += 1;
      reasoningId = `reasoning_${messageId}_${reasoningIndex}`;
      reasoningText = "";
      reasoningStarted = true;
      reasoningCompleted = false;
      send(
        controller,
        messagePayload(
          reasoningId,
          "reasoning",
          "assistant",
          "in_progress",
          null,
        ),
      );
    }
    reasoningText += delta;
    send(
      controller,
      messagePayload(
        reasoningId,
        "reasoning",
        "assistant",
        "in_progress",
        [textContent(reasoningId, "in_progress", reasoningText, false)],
      ),
    );
  };

  const toolState = (toolName: string) => {
    const key = toolName || "unknown";
    let tool = tools.get(key);
    if (!tool) {
      const id = crypto.randomUUID();
      tool = {
        callId: `call_${id}`,
        callMessageId: `tool_call_${id}`,
        outputMessageId: `tool_output_${id}`,
        name: key,
        arguments: "",
        output: "",
      };
      tools.set(key, tool);
    }
    return tool;
  };

  const handleToolCall = (
    controller: TransformStreamDefaultController<Uint8Array>,
    payload: Record<string, unknown>,
  ) => {
    const event = String(payload.type || payload.event || "");
    const toolName = String(
      payload.toolCallName ||
        payload.toolName ||
        payload.tool_name ||
        "unknown",
    );
    const toolKey = String(
      payload.toolCallId || payload.tool_call_id || toolName,
    );
    const state = String(payload.state || "").toLowerCase();
    const status = String(
      payload.status ||
        (event === "TOOL_CALL_END" || event === "TOOL_RESULT_END"
          ? state || "completed"
          : "running"),
    );
    const delta = typeof payload.delta === "string" ? payload.delta : "";
    const dataDelta =
      event === "TOOL_RESULT_DATA_DELTA"
        ? payload.data ?? payload.delta ?? payload.value
        : undefined;
    const result =
      typeof payload.result === "string"
        ? payload.result
        : typeof payload.output === "string"
        ? payload.output
        : event === "TOOL_RESULT_TEXT_DELTA"
        ? delta
        : dataDelta !== undefined
        ? JSON.stringify(dataDelta)
        : "";
    const tool = toolState(toolKey);
    tool.name = toolName;
    if (event === "TOOL_CALL_DELTA" && delta) {
      tool.arguments += delta;
    }
    startIfNeeded(controller);
    completeReasoning(controller);

    const callContent = dataContent(tool.callMessageId, "completed", {
      call_id: tool.callId,
      id: tool.callId,
      name: tool.name,
      arguments: tool.arguments || "{}",
    });
    send(
      controller,
      messagePayload(
        tool.callMessageId,
        "plugin_call",
        "assistant",
        event === "TOOL_CALL_START" || event === "TOOL_CALL_DELTA" || status === "running"
          ? "in_progress"
          : "completed",
        [callContent],
      ),
    );
    rememberOutput(
      messagePayload(
        tool.callMessageId,
        "plugin_call",
        "assistant",
        "completed",
        [callContent],
      ),
    );

    if (result) {
      tool.output += result;
    }
    const toolCompleted =
      event === "TOOL_RESULT_END" ||
      status === "completed" ||
      status === "success" ||
      status === "done";
    if (result || toolCompleted || status === "called") {
      const outputStatus = toolCompleted ? "completed" : "in_progress";
      const outputContent = dataContent(tool.outputMessageId, outputStatus, {
        call_id: tool.callId,
        name: tool.name,
        output: tool.output,
      });
      tool.outputMessage = messagePayload(
        tool.outputMessageId,
        "plugin_call_output",
        "system",
        outputStatus,
        [outputContent],
      );
      send(controller, tool.outputMessage);
      if (outputStatus === "completed") {
        rememberOutput(tool.outputMessage);
      }
    }
  };

  const extractAgentResult = (payload: Record<string, unknown>) => {
    const result =
      payload.result && typeof payload.result === "object"
        ? (payload.result as Record<string, unknown>)
        : payload;
    const content = result.content;
    let text = "";
    let thinking = "";

    if (typeof content === "string") {
      text = content;
    } else if (Array.isArray(content)) {
      for (const part of content) {
        if (!part || typeof part !== "object") continue;
        const block = part as Record<string, unknown>;
        const blockType = String(block.type || block.object || "");
        if (
          blockType === "thinking" ||
          blockType === "THINKING_BLOCK" ||
          typeof block.thinking === "string"
        ) {
          thinking += String(block.thinking || block.text || "");
        } else if (
          blockType === "text" ||
          blockType === "TEXT_BLOCK" ||
          typeof block.text === "string"
        ) {
          text += String(block.text || "");
        }
      }
    }

    if (!text && typeof result.text === "string") {
      text = result.text;
    }
    if (!thinking && typeof result.thinking === "string") {
      thinking = result.thinking;
    }
    return { text, thinking };
  };

  const handleSseData = (
    controller: TransformStreamDefaultController<Uint8Array>,
    raw: string,
  ) => {
    if (finished) return;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      payload = { event: "token", content: raw };
    }

    const event = String(payload.event || payload.type || "");
    if (event === "turn_usage" || event === "rate_limited") {
      send(controller, payload);
      return;
    }
    if (event === "CUSTOM" && payload.name === "error") {
      const value =
        payload.value && typeof payload.value === "object"
          ? (payload.value as Record<string, unknown>)
          : {};
      finish(
        controller,
        "failed",
        String(value.message || payload.message || "Request failed"),
      );
      return;
    }
    if (event === "EXCEED_MAX_ITERS") {
      finish(controller, "failed", "Agent exceeded max iterations");
      return;
    }
    if (event === "THINKING_BLOCK_DELTA") {
      handleThinking(controller, String(payload.delta || ""));
      return;
    }
    if (event === "THINKING_BLOCK_END") {
      completeReasoning(controller);
      return;
    }
    if (
      event === "TOOL_CALL_START" ||
      event === "TOOL_CALL_DELTA" ||
      event === "TOOL_CALL_END" ||
      event === "TOOL_RESULT_START" ||
      event === "TOOL_RESULT_TEXT_DELTA" ||
      event === "TOOL_RESULT_DATA_DELTA" ||
      event === "TOOL_RESULT_END"
    ) {
      handleToolCall(controller, payload);
      return;
    }
    if (event === "AGENT_RESULT") {
      const result = extractAgentResult(payload);
      if (result.thinking && !reasoningSeen) {
        handleThinking(controller, result.thinking);
      }
      finish(controller, "completed", fullText || result.text);
      return;
    }
    if (event === "AGENT_END") {
      finish(controller, "completed", fullText);
      return;
    }
    if (event === "error" || payload.error) {
      finish(
        controller,
        "failed",
        String(payload.error || payload.content || "Request failed"),
      );
      return;
    }
    if (
      event === "done" ||
      payload.done === true ||
      payload.finished === true
    ) {
      finish(
        controller,
        "completed",
        fullText || String(payload.content || ""),
      );
      return;
    }
    if (event === "thinking") {
      handleThinking(controller, String(payload.content || ""));
      return;
    }
    if (event === "tool_call") {
      handleToolCall(controller, payload);
      return;
    }

    // 智能路由事件 — dispatch_meta：路由元信息，handoff_message：转交告知消息
    if (event === "dispatch_meta") {
      // 将 dispatch_meta 作为元事件透传（不修改消息流）
      send(controller, { object: "dispatch_meta", ...payload });
      return;
    }
    if (event === "handoff_message") {
      // 将 handoff_message 包装为 system 角色消息
      const handoffMsgId = `handoff_${messageId}`;
      const textCont = {
        object: "content",
        status: "completed",
        type: "text",
        index: 0,
        delta: false,
        text: String(payload.content || ""),
      };
      send(controller, {
        object: "message",
        status: "completed",
        id: handoffMsgId,
        type: "message",
        role: "system",
        content: [textCont],
        metadata: { targetType: payload.targetType, targetName: payload.targetName },
      });
      return;
    }

    const token =
      typeof payload.delta === "string" && event === "TEXT_BLOCK_DELTA"
        ? payload.delta
        : typeof payload.content === "string"
        ? payload.content
        : typeof payload.data === "string"
        ? payload.data
        : "";
    if (!token || token === lastToken) {
      // 未识别的 payload — 若有 message 字段则视为错误信息
      if (payload.message && !finished) {
        finish(controller, "failed", String(payload.message));
      }
      return;
    }
    lastToken = token;

    startIfNeeded(controller);
    completeReasoning(controller);
    ensureAnswerStarted(controller);
    fullText += token;
    send(controller, textContent(messageId, "in_progress", token, true, 0));
  };

  const transformed = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const dataLines = part
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length) {
            handleSseData(controller, dataLines.join("\n"));
          }
        }
      },
      flush(controller) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const dataLines = buffer
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length) {
            handleSseData(controller, dataLines.join("\n"));
          }
        }
        if (!finished && started) {
          finish(controller, "completed", fullText);
        } else if (!finished && !started) {
          // 流结束时无任何输出 — 显示通用错误
          finish(controller, "failed", "请求处理失败，请稍后重试");
        }
      },
    }),
  );

  return new Response(transformed, {
    status: response.status,
    statusText: response.statusText,
    headers: { "Content-Type": "text/event-stream" },
  });
}

export function localEmptyHistory(): ChatHistory {
  return { messages: [], status: "idle" };
}

export function mapLiteKnowSession(
  agentId: string,
  session: {
    sessionId: string;
    title?: string;
    messageCount?: number;
    createdAt?: string;
    updatedAt?: string;
    pinned?: boolean;
  },
): Session & { realId?: string } {
  return {
    id: session.sessionId,
    session_id: session.sessionId,
    user_id: "default",
    channel: "console",
    name: session.title || "新会话",
    created_at: session.createdAt || null,
    updated_at: session.updatedAt || null,
    meta: { agentId, messageCount: session.messageCount },
    status: "idle",
    pinned: session.pinned ?? false,
    realId: session.sessionId,
  };
}

export function userMessage(content: string): Message {
  return { role: "user", content };
}

export function assistantMessage(content: string): Message {
  return { role: "assistant", content };
}
