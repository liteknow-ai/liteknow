package com.ailite.harness.agentscope;

import com.ailite.service.AiEmployeeService;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.TextBlock;
import io.agentscope.harness.agent.gateway.channel.InboundMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * IM 消息转换器 — 将 IM 入站消息（InboundMessage）转换为 HarnessAgentService.ExecuteRequest。
 * <p>
 * 解析 channelId（格式：agent_{agentId}_{platformType}）、IM 用户 ID 和消息文本，
 * 通过 HarnessSessionManager 管理会话，查找 Agent 的知识库绑定，构建执行请求。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ImRequestTransformer {

    private final HarnessSessionManager sessionManager;
    private final AiEmployeeService aiEmployeeService;

    /**
     * 将 IM 入站消息转换为 ExecuteRequest。
     *
     * @param inbound  通道入站消息
     * @return ExecuteRequest
     * @throws IllegalArgumentException 当 channelId 格式无法解析时抛出
     */
    public HarnessAgentService.ExecuteRequest transform(InboundMessage inbound) {
        // ① 解析 channelId → agentId + platformType
        AgentChannelInfo channelInfo = parseChannelId(inbound.channelId());
        Long agentId = channelInfo.agentId();

        // ② 提取 IM 用户 ID
        String imUserId = inbound.senderId() != null ? inbound.senderId() : inbound.peer().id();

        // ③ 提取纯文本消息内容（仅文本块，忽略图片/文件等）
        String textContent = extractText(inbound.messages());

        // ④ 获取或创建会话
        var sessionCtx = sessionManager.getOrCreateSession(
                inbound.channelId(), imUserId, agentId);

        // ⑤ 查找 Agent 的知识库 ID 列表
        List<Long> kbIds = resolveKbIds(agentId);

        // ⑥ 构建 ExecuteRequest
        return new HarnessAgentService.ExecuteRequest(
                agentId,
                textContent,
                sessionCtx.getSessionId(),
                null,   // modelConfigId — 使用 Agent 默认
                null,   // agentRole — 使用 Agent DB 配置
                null,   // systemPrompt — 使用 Agent DB 配置
                null,   // userId — IM 会话无需 LiteKnow userId
                kbIds
        );
    }

    /**
     * 解析 channelId（格式：agent_{agentId}_{platformType}）。
     */
    static AgentChannelInfo parseChannelId(String channelId) {
        if (channelId == null || !channelId.startsWith("agent_")) {
            throw new IllegalArgumentException("无效的 channelId 格式: " + channelId
                    + "，期望格式: agent_{agentId}_{platformType}");
        }
        String[] parts = channelId.split("_", 3);
        if (parts.length < 3) {
            throw new IllegalArgumentException("无效的 channelId 格式: " + channelId
                    + "，期望格式: agent_{agentId}_{platformType}");
        }
        try {
            Long agentId = Long.parseLong(parts[1]);
            String platformType = parts[2];
            return new AgentChannelInfo(channelId, agentId, platformType);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("无法从 channelId 解析 agentId: " + channelId, e);
        }
    }

    /**
     * 提取消息列表中的纯文本内容。
     */
    private String extractText(List<Msg> messages) {
        if (messages == null || messages.isEmpty()) return "";

        StringBuilder sb = new StringBuilder();
        for (Msg msg : messages) {
            var content = msg.getContent();
            if (content == null) continue;
            for (var block : content) {
                if (block instanceof TextBlock tb && tb.getText() != null) {
                    if (!sb.isEmpty()) sb.append("\n");
                    sb.append(tb.getText());
                }
            }
        }
        return sb.toString();
    }

    /**
     * 解析 Agent 绑定的知识库 ID 列表。
     * 当前通过 AiEmployee 查询知识库空间 ID。
     */
    private List<Long> resolveKbIds(Long agentId) {
        // AiEmployeeService 负责缓存，这里直接查询
        try {
            var aiEmployee = aiEmployeeService.getById(agentId);
            if (aiEmployee != null && aiEmployee.getKnowledgeSpaceIds() != null) {
                return java.util.Arrays.stream(aiEmployee.getKnowledgeSpaceIds().split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .map(Long::parseLong)
                        .toList();
            }
        } catch (Exception e) {
            log.warn("解析 Agent 知识库 ID 失败: agentId={}", agentId, e);
        }
        return List.of();
    }

    /**
     * channelId 解析结果。
     */
    public record AgentChannelInfo(
            String channelId,
            Long agentId,
            String platformType
    ) {}
}
