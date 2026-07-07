# LiteKnow Agent Memory

This file is the persistent project memory for Codex and other coding agents working in this repository.
Keep it updated as the project evolves. Prefer adding concrete rules, current decisions, and known workflows over long narrative notes.

## Project Shape

LiteKnow is a lightweight private AI platform for enterprise use.

Repository modules:

- `api/`: Spring Boot 3.5 backend, package root `com.ailite`, port `8080`.
- `ai-client/`: shared DTOs and `AiService` client interfaces, packaged as an independent jar.
- `mcp-jhost/`: Java MCP plugin host, Spring AI MCP server, port `8089`.
- `mcp-jplugins/`: Java MCP plugin modules.
- `mcp-pyhost/` and `mcp-pyplugins/`: Python MCP host and plugins.
- `ai/`: Python AI/RAG services.
- `web/`: frontend application.
- `docs/`: product and technical design documents.
- `data/`, `uploads/`, `models/`, `finetune_output/`: local runtime and generated assets; avoid committing accidental runtime churn.

Important backend areas:

- `api/src/main/java/com/ailite/controller`: REST controllers.
- `api/src/main/java/com/ailite/orchestration`: agent orchestration, ReAct loop, sub-agent execution, knowledge injection.
- `api/src/main/java/com/ailite/intent`: intent recognition.
- `api/src/main/java/com/ailite/memory`: L1/L2/L3 memory system.
- `api/src/main/java/com/ailite/prompt`: prompt rendering and cache.
- `api/src/main/java/com/ailite/mcp`: MCP tool routing and clients.
- `api/src/main/java/com/ailite/skill`: skill runtime.
- `api/src/main/java/com/ailite/service/client`: AI client call layer.

## Hard Architecture Rules

### Prompt Management

- Never hardcode LLM prompts in Java, Python, frontend code, or config.
- All LLM prompt text must be rendered through `PromptRenderService.render(code, variables)`.
- Prompt metadata lives in `sys_prompt_template`; prompt content lives in `sys_prompt_i18n`.
- `sys_prompt_template` stores metadata only and must not have a `content` column.
- `SysPromptTemplate.content` is runtime-only and must remain `@TableField(exist = false)`.
- Business tables reference prompts by `prompt_template_code`, not inline prompt text.
- Template variables use `{{varName}}`; prompt fragments use `{frag:xxx}`.
- Missing templates should log `warn` and degrade gracefully. Do not keep hardcoded fallback prompt copies.

### MCP Tools

- Built-in tools that need external service integration (DB query, HTTP request, notification, etc.) are implemented as jplugin modules such as `plugin-datetime`, `plugin-dbquery`, `plugin-httpclient`, `plugin-contact`, `plugin-orchestration`, etc.
- Agent core tools (knowledge_retrieve, context_get, plan_create/update, schedule_list/stop) are registered directly into the Toolkit and bypass MCP.
- Plugins call back into `InternalToolController` over HTTP POST with `X-Internal-Token`.
- Expected tool chain: `LLM -> api.callTool() -> McpSyncClient -> jhost MCP Server -> Plugin @Tool -> InternalToolController -> business service`.
- Do not add local special-case tool handlers in the API layer.

### Configuration

- Use `@ConfigurationProperties(prefix = "ailite.xxx")` for configuration.
- Configuration fields should have safe defaults.
- Keep `application.yml` organized by prefix.
- Do not use `@Value` or scattered hardcoded constants for configuration.
- Every YAML configuration property MUST have an inline comment explaining its purpose, unit, and default value, so operators can understand and adjust it without reading code.

### Dependency Injection

- Use Lombok constructor injection with `@RequiredArgsConstructor`.
- Do not use field injection with `@Autowired`.
- Components must have explicit Spring stereotypes such as `@Component`, `@Service`, `@Configuration`, or `@RestController`.

### JSON and DTOs

- Use `com.alibaba.fastjson2.JSON` consistently for JSON handling.
- Shared DTOs belong in `ai-client` under `com.ailite.dto`.

### LLM Calls

- Use `AiService.chatJsonWithHistory()` as the unified LLM call path.
- Signature: `(query, kbIds, topK, agentRole, customPrompt, messages, modelConfigId, tools)`.
- Common DTOs: `ChatMessage(role, content)` and `RagResponse(content, toolCallsJson)`.
- The AI client itself is defined as an interface in `ai-client`.

### Memory System

- L1 short-term memory: `ConcurrentHashMap<String, List<Message>>`; use bookend compression when token limits are exceeded.
- L2 long-term memory: MySQL `agent_long_term_memory`; inject all relevant long-term memory into prompts.
- L3 conversation memory: MySQL `agent_conversation_memory` with FULLTEXT index.
- Before TTL cleanup of expired sessions, call `memoryExtractor.extractFromConversation()` and `endSession()` to persist memory.

## Controller Rules

- Every controller response must be `Result<T>` with a concrete `T`.
- Do not return `Map<String, Object>`, raw `Map`, or custom response envelopes.
- Every `@RequestBody` must be a concrete DTO or record. Do not accept `Map<String, Object>`.
- Controller-specific DTOs may be Java records at the end of the controller file.
- Do not catch exceptions inside endpoints just to return error maps.
- Global errors are handled by `GlobalExceptionHandler`.
- Validation errors should throw `BusinessException.paramMissing(name)` or `BusinessException.paramError(msg)`.
- Missing resources should throw `BusinessException.notFound(type, id)`.
- Do not add controller helper methods such as `ok()` or `error()`.
- Controllers must not inject mappers. All data access goes through service interfaces.
- Every entity should have a service interface extending `IService<Entity>` and an implementation extending `ServiceImpl<Mapper, Entity>`.
- User-facing business operations should have `@OperationLog(...)` with a clear Chinese business-operation description.

## DTO to Entity Mapping

- Use `BeanUtils.copyProperties(source, target, ignoreProperties...)` for DTO/record to entity copies.
- Do not write repetitive one-line setter copies.
- Manual assignments are allowed after `copyProperties` only for type conversion or business defaults, such as `List<String>` to comma-separated `String` or `String` to `Long`.

## Internationalization

- Frontend user-facing text must use `useTranslation()` / `t()` or `react-i18next`.
- Backend user-facing messages must use `ResultCode` code/message or `BusinessException` with message keys.
- Do not hardcode user-visible Chinese or English text in application logic.
- Logs, stack traces, and internal developer diagnostics are not subject to this i18n rule.

## Java Style

- Java 17, Spring Boot 3.5, MyBatis-Plus 3.5.
- Package names follow `com.ailite.{module}`.
- File names must match public class names.
- Avoid javadocs unless the logic is genuinely non-obvious.
- Do not introduce abstractions early; consider extraction after three meaningful repetitions.
- Add concise logs around important business or integration logic.

## Frontend Notes

- Keep UI language Chinese unless a feature explicitly requires otherwise.
- Follow existing frontend patterns in `web/`.
- UI text must go through i18n resources.
- Prefer practical SaaS/admin UI density over marketing-style landing pages.
- Use existing component and icon libraries where available.
- Avoid unrelated redesigns when implementing a functional change.

## Key Classes

| Class | Path | Role |
| --- | --- | --- |
| `PromptRenderService` | `api/.../prompt/` | DB prompt rendering, variables, fragments |
| `PromptTemplateCache` | `api/.../prompt/` | Caffeine cache, periodic refresh |
| `McpToolEngine` | `api/.../mcp/` | MCP tool routing |
| `InternalToolController` | `api/.../controller/` | Internal jplugin callback endpoints |
| `AgentController` | `api/.../controller/` | Production ReAct entry |
| `AiService` | `ai-client/.../service/client/` | Unified LLM client interface |

## Working Practices

- Read relevant code before changing behavior.
- Keep edits scoped to the request.
- Preserve user or other-agent changes in the working tree.
- Prefer `rg` / `rg --files` for searches.
- Use Maven or existing package scripts for verification when feasible.
- Do not commit generated runtime data, local databases, `__pycache__`, model files, uploads, or Chroma data unless explicitly requested.

## Updating This Memory

Update this file when:

- A new architectural rule becomes mandatory.
- A module is added, removed, or significantly repurposed.
- A workflow changes in a way future agents must know.
- A recurring project-specific bug pattern is discovered.
- A decision supersedes an older rule in this file.

Keep updates short and actionable. If a rule is temporary, include the date and removal condition.
