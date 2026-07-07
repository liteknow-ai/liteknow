# LiteKnow Architecture Guide

## Module Structure

```
liteknow/
├── api/               # Spring Boot 3.5 backend (ailite-api, port 8080)
│   └── src/main/java/com/ailite/
│       ├── controller/      # REST controllers
│       ├── orchestration/   # Agent 编排 (ReAct loop, sub-agent, knowledge injector)
│       ├── intent/          # 意图识别 (keyword → embedding → LLM)
│       ├── memory/          # 记忆系统 (L1 short-term, L2 long-term, L3 conversation)
│       ├── prompt/          # Prompt 模板系统 (PromptRenderService)
│       ├── mcp/             # MCP 客户端 (McpToolEngine, McpClientManager)
│       ├── skill/           # Skill 运行时
│       └── service/client/  # ai-client 调用层
├── ai-client/         # Shared DTOs + AiService interface (独立 jar)
├── mcp-jhost/         # Java plugin host (port 8089, Spring AI MCP Server)
├── mcp-jplugins/      # Java MCP plugin 模块集合
│   ├── jplugin-common/     # 插件 SPI + 基类
│   └── jplugins/           # 各个插件实现
└── docs/              # 设计文档
```

## Core Architecture Rules

### 1. Prompt 管理 — 绝对禁止硬编码

- **ALL** LLM prompts → `sys_prompt_template` 表（元数据），通过 `PromptRenderService.render(code, variables)` 渲染
- `sys_prompt_template` 只存元数据（code, name, version, status 等），**无 content 列**
- Prompt **内容**存在 `sys_prompt_i18n` 表（template_id, locale, content），`PromptTemplateCache` 运行时加载
- 业务表通过 `prompt_template_code`（FK → sys_prompt_template.code）引用 prompt，**禁止内联存储 prompt 文本**
- `SysPromptTemplate.content` 标记为 `@TableField(exist = false)`，运行时由 cache 从 i18n 填充
- 模板变量使用 `{{varName}}` 语法，支持 `{frag:xxx}` 片段引用
- system prompt 和 user message 中的 prompt 文本都走 DB 模板
- 模板缺失时：log.warn + 优雅降级（返回 0/跳过/默认结果），但**不保留硬编码副本**

### 2. MCP 工具 — jplugin + Core Tool 双通道

- 所有第三方/集成类工具（DB查询、HTTP请求、消息通知等）通过 MCP Server 调用，实现为 jplugin 模块（plugin-datetime, plugin-dbquery, plugin-httpclient 等）
- Agent Core 级别工具（knowledge_retrieve, context_get, plan_create/update, schedule_list/stop）直接注册到 Toolkit，不走 MCP
- 插件通过 HTTP POST 回调 `InternalToolController`（携带 `X-Internal-Token` 认证）
- 调用链路：`LLM → api.callTool() → McpSyncClient → jhost MCP Server → Plugin @Tool → InternalToolController → 业务 service`

### 3. 配置管理

- `@ConfigurationProperties(prefix="ailite.xxx")` 统一管理配置，字段带默认值
- `application.yml` 中按 prefix 分层组织
- 不要在代码中用 `@Value` 或 hardcoded constants
- **所有 YAML 配置项必须有行内注释**，解释用途、单位、默认值，方便运维理解和调整

### 4. 依赖注入

- 统一使用 `@RequiredArgsConstructor`（Lombok 构造器注入）
- 不要用 `@Autowired` 字段注入
- 所有组件标注 `@Component` / `@Service` 等明确注解

### 5. JSON 处理

- 统一使用 `com.alibaba.fastjson2.JSON`
- DTO 类放在 `ai-client` 模块的 `com.ailite.dto` 包

### 6. LLM 调用

- 统一通过 `AiService.chatJsonWithHistory()` 接口
- 参数：`(query, kbIds, topK, agentRole, customPrompt, messages, modelConfigId, tools)`
- DTO：`ChatMessage(role, content)`, `RagResponse(content, toolCallsJson)`
- AI 客户端本身在 `ai-client` 模块中定义为 interface

### 7. 记忆系统

- L1（短期）：`ConcurrentHashMap<String, List<Message>>`，Token 超限时 bookend 压缩
- L2（长期）：MySQL `agent_long_term_memory` 表，全量注入 prompt
- L3（会话）：MySQL `agent_conversation_memory` 表 + FULLTEXT 索引
- 过期会话在 TTL 清理前必须先 `memoryExtractor.extractFromConversation()` + `endSession()` 持久化

### 8. Controller 入参出参 — 禁止使用 Map

- **ALL** Controller 端点 `@RequestBody` 必须使用具体 DTO/Record，禁止 `Map<String, Object>`（含义不清晰）
- **ALL** 响应类型必须使用 `Result<T>` + 具体 T，禁止 `Result<Map>` 或 `Map<String, Object>`
- 入参字段命名与 JSON 字段一一对应，Jackson 自动绑定
- DTO 可用 Java 16+ inner record 声明，专属于 Controller 的放在同一文件末尾

### 9. 统一 Result 与全局异常处理

- **ALL** Controller 必须使用 `Result<T>` 返回类型，禁止返回 `Map<String, Object>` 或其他自定义格式
- **异常统一由 `GlobalExceptionHandler` 处理**，禁止在端点方法中 try-catch 后 return error map
- 参数校验失败使用 `throw BusinessException.paramMissing(name)` / `BusinessException.paramError(msg)`
- 资源不存在使用 `throw BusinessException.notFound(type, id)`
- `ok()` / `error()` 等手动构建响应的辅助方法禁止在 Controller 中出现
- `Result.java` 包含 `isOk()` / `getMessage()` Jackson getter 以保证与 mcp-jplugin 的 `{ok, message, data}` 格式兼容

### 10. DTO → Entity 转换 — 禁止手写一行行赋值

- **ALL** DTO/Record → Entity 的字段拷贝必须使用 `BeanUtils.copyProperties(source, target, ignoreProperties...)`
- 禁止逐行 `agent.setXxx(dto.xxx())` 赋值，字段增减时极易遗漏
- 仅当涉及**类型转换**（如 `List<String>` → 逗号分隔 `String`、`String` → `Long`）或**业务默认值**时，才在 `BeanUtils.copyProperties` 之后手动处理
- 示例：
  ```java
  AiEmployee agent = new AiEmployee();
  BeanUtils.copyProperties(dto, agent, "knowledgeSpaceIds", "openingQuestions", "aiPositionId");
  if (dto.knowledgeSpaceIds() != null) {
      agent.setKnowledgeSpaceIds(String.join(",", dto.knowledgeSpaceIds()));
  }
  ```

### 11. 审计日志 — 所有业务操作必需记录

- **ALL** 面向用户的业务操作（增、删、改、查）必须通过 `@OperationLog` 注解记录审计日志
- Controller 方法上标注 `@OperationLog("操作描述")`，描述使用中文，清晰表达业务含义
- 审计日志由 `OperationLogAspect` 自动拦截，记录操作用户、IP、方法、参数、耗时
- 查询类操作也可视需要记录（如导出、批量查询等敏感操作）

### 12. 国际化 — 面向用户的文本必需支持 i18n

- **ALL** 前端面向用户的界面文本（按钮、标签、提示、校验消息等）必须使用 `useTranslation()` / `t()` 或 `react-i18next` 提取为翻译 key
- **ALL** 后端面向用户的反馈消息（异常提示、校验失败、业务提示等）必须使用 `ResultCode` 枚举的 code + message 机制，或 `BusinessException` 携带 messageKey
- 禁止在代码中硬编码中文/英文面向用户文本 —— 所有用户可见文本走 i18n 资源文件
- 日志、异常堆栈、内部告警等开发者面向的文本不受此限制

### 13. Controller 层禁止直接使用 Mapper

- **ALL** Controller 层禁止注入任何 `XxxMapper`，所有数据访问必须通过 Service 层
- 即便是最简单的 `getById` 查询，也必须走 `XxxService.getById()`（MyBatis-Plus IService 默认提供），而不是 `xxxMapper.selectById()`
- 每个实体都应有对应的 Service 接口（`extends IService<Entity>`）和实现（`extends ServiceImpl<Mapper, Entity>`）
- Controller 只注入 Service，不感知 Mapper 的存在
- Service 接口中自定义业务方法时保持职责清晰，通用 CRUD 由 IService 继承提供

### 14. 代码风格

- Java 17, Spring Boot 3.5, MyBatis-Plus 3.5
- 包名：`com.ailite.{module}`
- 文件名与 public class 名一致
- 接口类必须使用 Javadoc 注释（说明接口职责、每个方法的参数和返回值）；实现类不需要 Javadoc，除非逻辑不直观
- 不要提前抽象，三个重复再考虑提取
- 关键逻辑需要增加必要的log

### 15. SQL 脚本规划

- SQL 脚本命名：`NN__description.sql`，`NN` 为两位数字序号（01, 02, 03...）
- 同一版本内 DDL 和数据分离：`01__init_ddl.sql`（建表/索引/ALTER TABLE）、`02__init_data.sql`（INSERT 初始化数据）
- **初装脚本**：`db/install/<version>/<dbtype>/`，从头搭建数据库，包含完整 DDL + 种子数据
- **升级脚本**：`db/upgrade/<version>/<dbtype>/`，从上一版本升级到当前版本，只含增量变更
- 每个版本独立目录，不跨版本混用
- 禁止在 DDL 脚本中混入 DML 语句（反之亦然）

## Key Classes Reference

| Class | Path | Role |
|-------|------|------|
| `PromptRenderService` | `api/.../prompt/` | 模板渲染（DB → cache → 变量替换 → fragment 注入） |
| `PromptTemplateCache` | `api/.../prompt/` | Caffeine 缓存，30s 轮询刷新 |
| `McpToolEngine` | `api/.../mcp/` | MCP 工具调用路由（无 LOCAL handler） |
| `InternalToolController` | `api/.../controller/` | jplugin 回调内部端点 |
| `AgentController` | `api/.../controller/` | 生产 ReAct 循环入口（非 ReActLoopExecutor） |
| `AiService` | `ai-client/.../service/client/` | LLM 调用统一接口 |
