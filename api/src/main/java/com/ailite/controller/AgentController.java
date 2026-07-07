package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import org.springframework.beans.BeanUtils;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.HarnessAgentService;
import com.ailite.harness.agentscope.HarnessAgentService.ReActContext;
import com.ailite.harness.prompt.PromptRenderService;
import com.ailite.model.entity.*;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.ailite.service.AgentSessionService;
import com.ailite.service.AiAgentInteractionService;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiPositionService;
import com.ailite.service.KnowledgeBaseService;
import com.ailite.service.McpAgentBindingService;
import com.ailite.service.McpPluginInstanceService;
import com.ailite.service.StorageService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import io.agentscope.core.event.CustomEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.apache.tika.metadata.Metadata;
import org.apache.tika.metadata.TikaCoreProperties;
import org.apache.tika.parser.AutoDetectParser;
import org.apache.tika.parser.ParseContext;
import org.apache.tika.sax.BodyContentHandler;
import reactor.core.publisher.Flux;
import reactor.core.publisher.FluxSink;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.*;

/**
 * 智能体控制器 - 智能体管理与调用
 *
 * 功能:
 * 1. 智能体 CRUD: 创建、查询、更新、删除
 * 2. 资源绑定: 绑定知识库和插件
 * 3. 智能体调用: 通过 HarnessAgentService 统一编排
 *
 * 异常处理:
 * - 业务异常（资源不存在、参数错误）: 抛出 BusinessException
 * - 所有异常由 GlobalExceptionHandler 统一处理，返回标准化 Result
 */
@Slf4j
@RestController
@RequestMapping("/ai/agent")
@RequiredArgsConstructor
@RequirePermission("qa")
public class AgentController {

    private static final String ATTACHMENT_CONTEXT_PROMPT_CODE = "agent.attachment-context";
    /** 最大附件文件数 */
    private static final int MAX_ATTACHMENT_COUNT = 3;
    /** 附件总 token 预算（含 system prompt + history + output 后剩余给附件的部分） */
    private static final int MAX_ATTACHMENT_TOKENS = 1500;
    /** 单文件 token 上限 */
    private static final int MAX_ATTACHMENT_TOKENS_PER_FILE = 800;

    private final AiEmployeeService agentService;
    private final AiAgentInteractionService interactionService;
    private final AiPositionService aiPositionService;
    private final KnowledgeBaseService knowledgeBaseService;
    private final McpPluginInstanceService mcpPluginInstanceService;
    private final McpAgentBindingService mcpAgentBindingService;
    private final StorageService storageService;
    private final PromptRenderService promptRenderService;
    private final HarnessAgentService harnessAgentService;
    private final AgentSessionService agentSessionService;

    @GetMapping
    public Result<IPage<AiAgentVO>> listAgents(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Long userId = getCurrentUserId();
        Page<AiEmployee> pageParam = new Page<>(page, size);
        IPage<AiEmployee> agentPage = agentService.getList(userId, pageParam);
        IPage<AiAgentVO> resultPage = agentPage.convert(this::convertToVO);
        return Result.success(resultPage);
    }

    @GetMapping("/{agentId}")
    public Result<AiAgentVO> getAgent(@PathVariable Long agentId) {
        AiEmployee agent = agentService.getDetail(agentId);
        if (agent == null) {
            throw BusinessException.notFound("智能体", agentId);
        }
        return Result.success(convertToVO(agent));
    }

    @PostMapping
    @OperationLog("创建智能体")
    public Result<AiAgentVO> createAgent(@RequestBody AIAgentCreateDTO dto) {
        Long userId = getCurrentUserId();
        AiEmployee agent = new AiEmployee();
        BeanUtils.copyProperties(dto, agent, "knowledgeSpaceIds", "openingQuestions", "aiPositionId", "role");
        agent.setRole(dto.role() != null ? dto.role() : "助手");
        agent.setKnowledgeSpaceIds(dto.knowledgeSpaceIds() != null ? String.join(",", dto.knowledgeSpaceIds()) : "");
        if (dto.openingQuestions() != null) {
            agent.setOpeningQuestions(String.join("|||", dto.openingQuestions()));
        }
        if (dto.aiPositionId() != null) {
            agent.setAiPositionId(Long.valueOf(dto.aiPositionId()));
        }
        // 关联岗位时，如果未显式传入 promptTemplateCode，则从岗位继承
        if (dto.promptTemplateCode() == null && dto.aiPositionId() != null) {
            Long posId = Long.valueOf(dto.aiPositionId());
            AiPosition position = aiPositionService.getById(posId);
            if (position != null && position.getPromptTemplateCode() != null) {
                agent.setPromptTemplateCode(position.getPromptTemplateCode());
            }
        }
        AiEmployee saved = agentService.create(agent, userId);
        syncMcpBindings(saved.getId(), dto.mcpBindings());
        return Result.success(convertToVO(saved));
    }

    @PutMapping("/{agentId}")
    @OperationLog("更新智能体")
    public Result<AiAgentVO> updateAgent(@PathVariable Long agentId, @RequestBody AIAgentUpdateDTO dto) {
        // 验证智能体存在
        AiEmployee existing = agentService.getById(agentId);
        if (existing == null) {
            throw BusinessException.notFound("智能体", agentId);
        }
        AiEmployee agent = new AiEmployee();
        BeanUtils.copyProperties(dto, agent, "knowledgeSpaceIds", "openingQuestions", "aiPositionId");
        if (dto.knowledgeSpaceIds() != null) {
            agent.setKnowledgeSpaceIds(String.join(",", dto.knowledgeSpaceIds()));
        }
        if (dto.openingQuestions() != null) {
            List<String> questions = dto.openingQuestions();
            agent.setOpeningQuestions(questions.isEmpty() ? null : String.join("|||", questions));
        }
        if (dto.aiPositionId() != null) {
            agent.setAiPositionId(Long.valueOf(dto.aiPositionId()));
        }
        if (dto.status() != null) {
            agent.setStatus(dto.status());
        }
        AiEmployee updated = agentService.update(agentId, agent);
        // 更新MCP绑定关系
        syncMcpBindings(agentId, dto.mcpBindings());
        return Result.success(convertToVO(updated));
    }

    @DeleteMapping("/{agentId}")
    @OperationLog("删除智能体")
    public Result<Void> deleteAgent(@PathVariable Long agentId) {
        // 验证智能体存在
        AiEmployee existing = agentService.getById(agentId);
        if (existing == null) {
            throw BusinessException.notFound("智能体", agentId);
        }
        agentService.delete(agentId);
        return Result.success();
    }

    @PostMapping("/{agentId}/bind-resource")
    @OperationLog("绑定智能体资源")
    public Result<AiAgentVO> bindResource(@PathVariable Long agentId, @RequestBody ResourceBindDTO dto) {
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            throw BusinessException.notFound("智能体", agentId);
        }

        if (dto.knowledgeSpaceIds() != null) {
            agent.setKnowledgeSpaceIds(String.join(",", dto.knowledgeSpaceIds()));
        }
        // MCP 绑定同步
        syncMcpBindings(agentId, dto.mcpBindings());
        agent = agentService.getById(agentId);
        return Result.success(convertToVO(agent));
    }

    /**
     * 调用智能体 - RAG问答（非流式）
     *
     * 处理流程:
     * 1. 验证智能体存在
     * 2. 解析绑定的知识库ID
     * 3. 执行 ReAct 循环（Spring AI ChatModel + MCP 工具）
     * 4. 返回智能体回答
     */
    @PostMapping("/{agentId}/call")
    @OperationLog("调用智能体")
    public Result<AIAgentCallResultVO> callAgent(@PathVariable Long agentId, @RequestBody AIAgentCallDTO dto) {
        long startTime = System.currentTimeMillis();

        // 1. 验证智能体存在
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            throw BusinessException.notFound("智能体", agentId);
        }

        // 2. 收集有效知识库
        List<Long> validKbIds = new ArrayList<>();
        if (agent.getKnowledgeSpaceIds() != null && !agent.getKnowledgeSpaceIds().isEmpty()) {
            for (String spaceIdStr : Arrays.asList(agent.getKnowledgeSpaceIds().split(","))) {
                try {
                    Long spaceId = Long.parseLong(spaceIdStr.trim());
                    if (knowledgeBaseService.getById(spaceId) != null) {
                        validKbIds.add(spaceId);
                    }
                } catch (NumberFormatException e) {
                    log.warn("无效的知识库ID: {}", spaceIdStr);
                }
            }
        }

        Long userId = getCurrentUserId();
        String sessionId = dto.sessionId();
        if (sessionId == null || sessionId.isBlank()) {
            sessionId = UUID.randomUUID().toString();
        }
        agentSessionService.recordSession(String.valueOf(userId), agentId, sessionId, dto.input());
        String userInput = buildUserInputWithAttachments(agent, dto);

        ReActContext reactResult = harnessAgentService.call(
                new HarnessAgentService.ExecuteRequest(
                        agentId, userInput, sessionId,
                        dto.modelConfigId(),
                        agent.getRole(), renderAgentPrompt(agent, userInput), userId, validKbIds));

        return Result.success(new AIAgentCallResultVO(String.valueOf(agentId),
                reactResult.finalAnswer() != null ? reactResult.finalAnswer()
                        : generateRoleBasedResponse(agent, dto.input()),
                reactResult.thinking(),
                List.of(), List.of(), reactResult.intent(),
                System.currentTimeMillis() - startTime, "completed", 0,
                null, null, null));
    }

    /**
     * 流式调用智能体 - SSE 响应
     *
     * @param agentId 智能体ID
     * @param dto 调用参数
     * @return Flux<ServerSentEvent<String>> SSE 流式响应
     */
    @PostMapping(value = "/{agentId}/call/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<String>> callAgentStream(
            @PathVariable Long agentId,
            @RequestBody AIAgentCallDTO dto) {

        // 验证智能体存在
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            CustomEvent errorEvent = new CustomEvent("error", Map.of(
                    "message", "Agent not found",
                    "code", 3007
            ));
            return Flux.just(ServerSentEvent.<String>builder()
                    .event(errorEvent.getType().getValue())
                    .data(JSON.toJSONString(errorEvent))
                    .build());
        }

        // 收集有效知识库
        List<Long> validKbIds = new ArrayList<>();
        if (agent.getKnowledgeSpaceIds() != null && !agent.getKnowledgeSpaceIds().isEmpty()) {
            for (String spaceIdStr : Arrays.asList(agent.getKnowledgeSpaceIds().split(","))) {
                try {
                    Long spaceId = Long.parseLong(spaceIdStr.trim());
                    if (knowledgeBaseService.getById(spaceId) != null) {
                        validKbIds.add(spaceId);
                    }
                } catch (NumberFormatException e) {
                    // Skip
                }
            }
        }

        Long userId = getCurrentUserId();
        String sessionId = dto.sessionId();
        if (sessionId == null || sessionId.isBlank()) {
            sessionId = UUID.randomUUID().toString();
        }
        agentSessionService.recordSession(String.valueOf(userId), agentId, sessionId, dto.input());
        String userInput = buildUserInputWithAttachments(agent, dto);

        return harnessAgentService.stream(
                        new HarnessAgentService.ExecuteRequest(
                                agentId, userInput, sessionId,
                                dto.modelConfigId(),
                                agent.getRole(), renderAgentPrompt(agent, userInput), userId, validKbIds))
                .map(event -> ServerSentEvent.<String>builder()
                        .event(event.getType() != null ? event.getType().getValue() : "CUSTOM")
                        .data(JSON.toJSONString(event))
                        .build());
            // 先发送 thinking 事件（如有）
    }

    /**
     * 将文本分拆为 SSE token 事件流
     */
    private void emitTokenStream(FluxSink<ServerSentEvent<String>> sink, String text) {
        if (text == null || text.isEmpty()) return;
        // 按句子/标点分拆，兼顾中文
        String[] parts = text.split("(?<=[。！？，.,!?;；])");
        for (String part : parts) {
            if (part.isBlank()) continue;
            JSONObject tokenData = new JSONObject();
            tokenData.put("event", "token");
            tokenData.put("content", part);
            sink.next(ServerSentEvent.<String>builder()
                    .event("token")
                    .data(tokenData.toJSONString())
                    .build());
        }
    }

    /**
     * 查询智能体开场白信息
     *
     * 返回开场白内容和是否应该显示的判断结果。
     * shouldShow = true 的条件：
     * 1. 开场白功能已启用
     * 2. 满足以下任一条件：
     *    a) 用户从未与该智能体交互过（首次访问）
     *    b) 已开启推送引导且距离上次交互超过 12 小时
     */
    @GetMapping("/{agentId}/opening")
    public Result<AgentOpeningVO> getAgentOpening(@PathVariable Long agentId) {
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            throw BusinessException.notFound("智能体", agentId);
        }

        boolean shouldShow = false;
        String reason = null;

        if (Boolean.TRUE.equals(agent.getOpeningGreetingEnabled())) {
            Long userId = getCurrentUserId();
            AiAgentInteraction interaction = interactionService.getByAgentIdAndUserId(agentId, userId);

            if (interaction == null) {
                shouldShow = true;
                reason = "first_visit";
            } else if (Boolean.TRUE.equals(agent.getPushOpeningGuidance())) {
                LocalDateTime lastTime = interaction.getLastInteractTime();
                if (lastTime != null) {
                    LocalDateTime twelveHoursAgo = LocalDateTime.now().minusHours(12);
                    if (lastTime.isBefore(twelveHoursAgo)) {
                        shouldShow = true;
                        reason = "timeout_12h";
                    }
                }
            }
        }

        // 解析开场问题
        List<String> questions = parseOpeningQuestions(agent.getOpeningQuestions());

        return Result.success(new AgentOpeningVO(
                shouldShow,
                agent.getOpeningWelcome(),
                questions,
                reason
        ));
    }

    /**
     * 记录用户与智能体的交互时间
     * 每次用户打开对话时调用，用于 12h 超时检测
     */
    @PostMapping("/{agentId}/interaction")
    @OperationLog("记录智能体交互")
    public Result<Void> recordInteraction(@PathVariable Long agentId) {
        Long userId = getCurrentUserId();
        AiAgentInteraction interaction = interactionService.getByAgentIdAndUserId(agentId, userId);

        if (interaction == null) {
            interaction = new AiAgentInteraction();
            interaction.setAgentId(agentId);
            interaction.setUserId(userId);
            interaction.setLastInteractTime(LocalDateTime.now());
            interactionService.save(interaction);
        } else {
            interaction.setLastInteractTime(LocalDateTime.now());
            interactionService.updateById(interaction);
        }

        return Result.success();
    }

    /**
     * 上传智能体对话文件
     * <p>
     * 文件存储到对象存储服务（本地/S3），返回文件ID和访问URL
     */
    @PostMapping("/{agentId}/upload")
    @OperationLog("上传智能体对话文件")
    public Result<AgentFileUploadVO> uploadFile(
            @PathVariable Long agentId,
            @RequestParam("file") MultipartFile file) {
        // 验证智能体存在
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            throw BusinessException.notFound("智能体", agentId);
        }

        // 验证附件功能已启用
        if (!Boolean.TRUE.equals(agent.getAttachmentEnabled())) {
            throw new BusinessException(ResultCode.FAIL, "该智能体未启用附件上传功能");
        }

        // 验证文件不为空
        if (file == null || file.isEmpty()) {
            throw new BusinessException(ResultCode.FAIL, "请选择要上传的文件");
        }

        String originalFilename = file.getOriginalFilename();
        long fileSize = file.getSize();
        String contentType = file.getContentType();

        // 验证文件类型
        if (agent.getAttachmentAllowedTypes() != null && !agent.getAttachmentAllowedTypes().isEmpty()) {
            String allowedTypes = agent.getAttachmentAllowedTypes();
            String extension = "";
            if (originalFilename != null && originalFilename.contains(".")) {
                extension = originalFilename.substring(originalFilename.lastIndexOf(".")).toLowerCase();
            }
            String extensionWithoutDot = extension.startsWith(".") ? extension.substring(1) : extension;
            boolean allowed = false;
            for (String allowedExt : allowedTypes.split(",")) {
                String normalizedAllowedExt = allowedExt.trim().toLowerCase();
                if (normalizedAllowedExt.startsWith(".")) {
                    normalizedAllowedExt = normalizedAllowedExt.substring(1);
                }
                if (extensionWithoutDot.equals(normalizedAllowedExt)) {
                    allowed = true;
                    break;
                }
            }
            if (!allowed) {
                throw new BusinessException(ResultCode.FAIL, "不支持的文件类型: " + extension);
            }
        }

        // 验证文件大小
        long maxSize = agent.getAttachmentMaxSize() != null ? agent.getAttachmentMaxSize() : 20L;
        if (fileSize > maxSize * 1024 * 1024) {
            throw new BusinessException(ResultCode.FAIL, "文件大小超过限制(" + maxSize + "MB)");
        }

        try {
            // 保存到临时文件
            Path tempFile = Files.createTempFile("agent-upload-", ".tmp");
            file.transferTo(tempFile.toFile());

            try {
                // 上传到存储服务
                String objectKey = storageService.uploadAgentFile(agentId, originalFilename, tempFile, contentType);
                String fileUrl = storageService.presignedGetUrl(objectKey, 3600);

                // 生成文件ID（使用 objectKey）
                String fileId = objectKey;

                log.info("智能体文件上传成功: agentId={}, fileId={}, originalName={}, size={}",
                        agentId, fileId, originalFilename, fileSize);

                return Result.success(new AgentFileUploadVO(fileId, originalFilename, fileSize, contentType, fileUrl));
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            log.error("智能体文件上传失败: agentId={}", agentId, e);
            throw new BusinessException(ResultCode.FAIL, "文件上传失败: " + e.getMessage());
        }
    }

    /**
     * 查询历史会话列表。
     */
    @GetMapping("/{agentId}/sessions")
    public Result<IPage<SessionVO>> listSessions(
            @PathVariable Long agentId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Long userId = getCurrentUserId();
        var sessionPage = agentSessionService.listSessions(String.valueOf(userId), agentId, page, size);
        IPage<SessionVO> voPage = sessionPage.convert(s -> new SessionVO(
                s.getSessionId(), s.getTitle(), s.getMessageCount(),
                s.getCreatedAt(), s.getUpdatedAt()));
        return Result.success(voPage);
    }

    /**
     * 删除历史会话。
     */
    @DeleteMapping("/{agentId}/sessions/{sessionId}")
    public Result<Void> deleteSession(@PathVariable Long agentId, @PathVariable String sessionId) {
        Long userId = getCurrentUserId();
        agentSessionService.deleteSession(String.valueOf(userId), agentId, sessionId);
        return Result.success();
    }

    private List<String> parseOpeningQuestions(String openingQuestions) {
        if (openingQuestions == null || openingQuestions.isBlank()) {
            return List.of();
        }
        return Arrays.asList(openingQuestions.split("\\|\\|\\|"));
    }

    private String generateRoleBasedResponse(AiEmployee agent, String input) {
        String role = agent.getRole() != null ? agent.getRole() : "助手";
        return "您好！我是" + role + "。已收到您的问题「" + input + "」，我会尽力为您提供帮助。如需更准确的回答，建议为智能体绑定相关知识库或MCP工具。";
    }

    /**
     * 通过 PromptRenderService 渲染 Agent 系统提示词。
     * promptTemplateCode 为 null 时返回角色名作为兜底。
     */
    private String renderAgentPrompt(AiEmployee agent, String userInput) {
        String code = agent.getPromptTemplateCode();
        if (code == null || code.isBlank()) {
            return agent.getRole() != null ? agent.getRole() : "助手";
        }
        Map<String, String> variables = new HashMap<>();
        variables.put("user_query", userInput);
        variables.put("agent_role", agent.getRole() != null ? agent.getRole() : "助手");
        String rendered = promptRenderService.render(code, agent.getId(), variables);
        return rendered != null && !rendered.isBlank() ? rendered : (agent.getRole() != null ? agent.getRole() : "助手");
    }

    private String buildUserInputWithAttachments(AiEmployee agent, AIAgentCallDTO dto) {
        String userInput = dto.input() != null ? dto.input() : "";
        String attachmentContext = extractAttachmentContext(agent.getId(), dto.fileIds());
        if (attachmentContext.isBlank()) {
            return userInput;
        }

        Map<String, String> variables = new HashMap<>();
        variables.put("user_query", userInput);
        variables.put("attachment_context", attachmentContext);
        String rendered = promptRenderService.render(ATTACHMENT_CONTEXT_PROMPT_CODE, agent.getId(), variables);
        if (rendered == null || rendered.isBlank()) {
            log.warn("Agent attachment context prompt missing, attachments ignored: agentId={}", agent.getId());
            return userInput;
        }
        return rendered;
    }

    private String extractAttachmentContext(Long agentId, List<String> fileIds) {
        if (fileIds == null || fileIds.isEmpty()) {
            return "";
        }

        String agentPrefix = "agent-files/" + agentId + "/";
        StringBuilder context = new StringBuilder();
        Set<String> uniqueFileIds = new LinkedHashSet<>(fileIds);
        int handled = 0;
        // 用 token 计数控制总预算
        int totalTokensUsed = 0;
        // 预留 512 chars 给文件名/分隔符开销的 token
        int overheadChars = fileIds.size() * 128;
        int totalCharBudget = tokensToChars(MAX_ATTACHMENT_TOKENS) - overheadChars;
        int perFileCharBudget = tokensToChars(MAX_ATTACHMENT_TOKENS_PER_FILE);

        for (String fileId : uniqueFileIds) {
            if (fileId == null || fileId.isBlank()) {
                continue;
            }
            String objectKey = fileId.trim().replace('\\', '/');
            if (!objectKey.startsWith(agentPrefix) || objectKey.contains("..")) {
                log.warn("Skip invalid agent attachment: agentId={}, fileId={}", agentId, fileId);
                continue;
            }
            if (handled >= MAX_ATTACHMENT_COUNT || totalTokensUsed >= MAX_ATTACHMENT_TOKENS) {
                break;
            }

            Path tempFile = null;
            try {
                tempFile = storageService.downloadToTempFile(objectKey);
                String text = extractAttachmentText(tempFile, objectKey);
                if (text.isBlank()) {
                    continue;
                }
                int remainingBudget = totalCharBudget - context.length();
                if (remainingBudget <= 0) {
                    break;
                }
                // 按 token 预算缩小截断长度
                int allowedChars = Math.min(perFileCharBudget, remainingBudget);
                String truncated = truncate(text, allowedChars);
                // 追加后检查实际 token 数是否超限
                String segment = "\n\n[File: " + objectKey + "]\n" + truncated;
                context.append(segment);
                totalTokensUsed = estimateTokens(context.toString());
                if (totalTokensUsed >= MAX_ATTACHMENT_TOKENS) {
                    log.debug("Attachment context reached token budget ({}), truncating early", totalTokensUsed);
                    break;
                }
                handled++;
            } catch (Exception e) {
                log.warn("Failed to read agent attachment: agentId={}, fileId={}", agentId, objectKey, e);
            } finally {
                if (tempFile != null) {
                    try {
                        Files.deleteIfExists(tempFile);
                    } catch (Exception e) {
                        log.debug("Failed to delete temp attachment file: {}", tempFile, e);
                    }
                }
            }
        }
        return context.toString().trim();
    }

    private String extractAttachmentText(Path tempFile, String objectKey) {
        // 将 Tika handler 缓冲限制在 token 预算对应字符数的 2x（安全余量）
        int maxChars = tokensToChars(MAX_ATTACHMENT_TOKENS_PER_FILE) + 4096;
        BodyContentHandler handler = new BodyContentHandler(maxChars);
        Metadata metadata = new Metadata();
        metadata.set(TikaCoreProperties.RESOURCE_NAME_KEY, objectKey);
        try (InputStream stream = Files.newInputStream(tempFile)) {
            new AutoDetectParser().parse(stream, handler, metadata, new ParseContext());
        } catch (Exception e) {
            String partial = handler.toString();
            if (partial != null && !partial.isBlank()) {
                return partial;
            }
            log.warn("Attachment text extraction failed: fileId={}", objectKey, e);
            return "";
        }
        return handler.toString();
    }

    private String truncate(String value, int maxChars) {
        if (value == null || value.length() <= maxChars) {
            return value != null ? value : "";
        }
        return value.substring(0, maxChars);
    }

    /**
     * 估算文本 token 数（保守估算：混合中英文 ~2 chars/token）。
     * 英文约 4 chars/token，中文约 1.5 chars/token，取 2 作为安全估值。
     */
    private int estimateTokens(String text) {
        if (text == null || text.isEmpty()) return 0;
        return text.length() / 2 + 1;
    }

    /** token 预算 → 字符数（保守估算） */
    private int tokensToChars(int tokens) {
        return tokens * 2;
    }

    private AiAgentVO convertToVO(AiEmployee agent) {
        if (agent == null) {
            return null;
        }
        List<String> knowledgeSpaceIds = agent.getKnowledgeSpaceIds() != null && !agent.getKnowledgeSpaceIds().isEmpty()
                ? Arrays.asList(agent.getKnowledgeSpaceIds().split(",")) : List.of();

        // 查询 MCP 绑定详情（按 instanceId 查找实例名称）
        List<McpBindingVO> mcpBindings = new ArrayList<>();
        if (agent.getId() != null) {
            var bindings = mcpAgentBindingService.getByAgentId(agent.getId());
            for (var binding : bindings) {
                McpPluginInstance inst = mcpPluginInstanceService.getById(binding.getInstanceId());
                String instanceName = inst != null ? inst.getName() : String.valueOf(binding.getInstanceId());
                boolean isAllTools = binding.getToolIds() == null || binding.getToolIds().isBlank();
                List<String> toolIdList = isAllTools ? null : Arrays.asList(binding.getToolIds().split(","));
                mcpBindings.add(new McpBindingVO(
                        String.valueOf(binding.getInstanceId()),
                        instanceName,
                        toolIdList,
                        isAllTools,
                        binding.getIsEnabled() == 1
                ));
            }
        }

        // Opening data with position fallback (if agent has no opening data, inherit from position)
        String openingWelcome = agent.getOpeningWelcome();
        List<String> openingQuestions = parseOpeningQuestions(agent.getOpeningQuestions());

        if ((openingWelcome == null || openingWelcome.isBlank())
                && (openingQuestions == null || openingQuestions.isEmpty())
                && agent.getAiPositionId() != null) {
            AiPosition position = aiPositionService.getById(agent.getAiPositionId());
            if (position != null) {
                if (openingWelcome == null || openingWelcome.isBlank()) {
                    openingWelcome = position.getOpeningWelcome();
                }
                if (openingQuestions == null || openingQuestions.isEmpty()) {
                    openingQuestions = parseOpeningQuestions(position.getOpeningQuestions());
                }
            }
        }

        return new AiAgentVO(
                String.valueOf(agent.getId()),
                agent.getName(),
                agent.getEmployeeNo() != null ? String.valueOf(agent.getEmployeeNo()) : "",
                agent.getRole(),
                agent.getDescription(),
                agent.getPromptTemplate(),
                agent.getPromptTemplateCode(),
                agent.getAvatar(),
                knowledgeSpaceIds,
                agent.getStatus(),
                String.valueOf(agent.getCreatorId()),
                agent.getCreatedAt() != null ? agent.getCreatedAt().toString() : "",
                agent.getUpdatedAt() != null ? agent.getUpdatedAt().toString() : "",
                agent.getOpeningGreetingEnabled(),
                openingWelcome,
                openingQuestions,
                agent.getPushOpeningGuidance(),
                agent.getAttachmentEnabled(),
                agent.getAttachmentAllowedTypes(),
                agent.getAttachmentMaxSize(),
                agent.getModelConfigId() != null ? String.valueOf(agent.getModelConfigId()) : null,
                agent.getAiPositionId() != null ? String.valueOf(agent.getAiPositionId()) : null,
                mcpBindings
        );
    }

    // ==================== MCP 绑定同步 ====================

    /**
     * 同步 Agent-MCP 绑定关系（先清后建）
     */
    private void syncMcpBindings(Long agentId, List<McpBindingDTO> mcpBindings) {
        if (mcpBindings == null || mcpBindings.isEmpty()) return;

        // 1. 清除旧绑定
        var oldBindings = mcpAgentBindingService.getByAgentId(agentId);
        for (var binding : oldBindings) {
            mcpAgentBindingService.unbind(binding.getId());
        }

        // 2. 创建新绑定
        for (McpBindingDTO binding : mcpBindings) {
            String toolIdsStr = binding.toolIds() != null
                    ? String.join(",", binding.toolIds())
                    : null;
            mcpAgentBindingService.bind(agentId, binding.instanceId(), toolIdsStr);
        }
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }


    public record McpBindingDTO(Long instanceId, List<String> toolIds) {}
    public record McpBindingVO(String instanceId, String instanceName, List<String> toolIds,
                               Boolean isAllTools, Boolean isEnabled) {}

    // ==================== 智能体类型 ====================

    public record AiAgentVO(String id, String name, String employeeNo, String role, String description, String promptTemplate,
                            String promptTemplateCode, String avatar, List<String> knowledgeSpaceIds, String status,
                            String creatorId, String createTime, String updateTime,
                            Boolean openingGreetingEnabled, String openingWelcome,
                            List<String> openingQuestions, Boolean pushOpeningGuidance,
                            Boolean attachmentEnabled, String attachmentAllowedTypes,
                            Long attachmentMaxSize, String modelConfigId,
                            String aiPositionId,
                            List<McpBindingVO> mcpBindings) {}

    public record AIAgentCreateDTO(String name, String role, String description, String promptTemplate,
                                   String promptTemplateCode, List<String> knowledgeSpaceIds, String avatar,
                                   Boolean openingGreetingEnabled, String openingWelcome,
                                   List<String> openingQuestions, Boolean pushOpeningGuidance,
                                   Boolean attachmentEnabled, String attachmentAllowedTypes,
                                   Long attachmentMaxSize, Long modelConfigId,
                                   Long aiPositionId,
                                   List<McpBindingDTO> mcpBindings) {
        public AIAgentCreateDTO {
            if (openingGreetingEnabled == null) openingGreetingEnabled = false;
            if (pushOpeningGuidance == null) pushOpeningGuidance = false;
            if (attachmentEnabled == null) attachmentEnabled = false;
            if (attachmentAllowedTypes == null) attachmentAllowedTypes = "";
            if (attachmentMaxSize == null) attachmentMaxSize = 20L;
        }
    }

    public record AIAgentUpdateDTO(String name, String role, String description, String promptTemplate,
                                   String promptTemplateCode, List<String> knowledgeSpaceIds, String avatar,
                                   Boolean openingGreetingEnabled, String openingWelcome,
                                   List<String> openingQuestions, Boolean pushOpeningGuidance,
                                   Boolean attachmentEnabled, String attachmentAllowedTypes,
                                   Long attachmentMaxSize, Long modelConfigId, String status,
                                   Long aiPositionId,
                                   List<McpBindingDTO> mcpBindings) {}

    public record ResourceBindDTO(List<String> knowledgeSpaceIds,
                                  List<McpBindingDTO> mcpBindings) {}

    public record AIAgentCallDTO(String input, String context, Integer maxTokens, Double temperature,
                                 Integer maxIterations, List<String> fileIds, String modelConfigId,
                                 String sessionId) {}

    public record AIAgentCallResultVO(String agentId, String response, String thought,
                                      Object toolCalls, Object sources, String intent,
                                      long executionTime, String finishReason, Integer iterations,
                                      Object retrievedChunks, Object retrievalLogs, Object debugInfo) {}

    public record AgentOpeningVO(boolean shouldShow, String welcome, List<String> questions, String reason) {}

    public record AgentFileUploadVO(String fileId, String fileName, long fileSize, String fileType, String fileUrl) {}

    public record SessionVO(String sessionId, String title, Integer messageCount,
                            LocalDateTime createdAt, LocalDateTime updatedAt) {}
}
