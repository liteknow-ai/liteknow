package com.ailite.harness.orchestration;

import com.ailite.harness.agentscope.AgentFactory;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.TextBlock;
import io.agentscope.core.message.UserMessage;
import io.agentscope.harness.agent.HarnessAgent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Sub-Agent 执行器：将 sub_agent 作为工具调用。
 * 内部通过 AgentScope HarnessAgent 运行独立的 ReAct 循环（含 MCP 工具和记忆）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SubAgentExecutor {

    private final AgentFactory agentFactory;

    /**
     * 执行已注册的子 Agent（通过 AiEmployee ID）。
     * 内部通过 LiteKnowAgentFactory 获取/创建 HarnessAgent，执行 ReAct 循环。
     */
    public String execute(Long subAgentId, String task, Long parentAgentId) {
        log.info("SubAgent 执行: subAgentId={}, parentAgentId={}", subAgentId, parentAgentId);

        Long userId = resolveUserId();
        HarnessAgent agent = agentFactory.getOrCreateAgent(subAgentId, userId, null);
        RuntimeContext ctx = RuntimeContext.builder()
                .sessionId("sub-" + subAgentId + "-" + System.currentTimeMillis())
                .userId(String.valueOf(userId))
                .put("agentId", subAgentId)
                .build();

        return doCall(agent, task, ctx, subAgentId);
    }

    /**
     * Ad-hoc SubAgent 执行：无需预配置的 AiEmployee 记录，
     * 直接在内存中以角色描述创建临时 Agent 并运行 ReAct 循环。
     */
    public String executeAdhoc(String role, String task, Long parentAgentId, List<String> allowedTools) {
        log.info("SubAgent 临时执行: role={}, parentAgentId={}", role, parentAgentId);

        Long userId = resolveUserId();
        HarnessAgent agent = agentFactory.createAdhocAgent(role, userId, allowedTools);
        RuntimeContext ctx = RuntimeContext.builder()
                .sessionId("adhoc-" + System.currentTimeMillis())
                .userId(String.valueOf(userId))
                .build();
        return doCall(agent, task, ctx, null);
    }

    private String doCall(HarnessAgent agent, String task, RuntimeContext ctx, Long agentId) {
        try {
            Msg result = agent.call(
                    UserMessage.builder().textContent(task).build(), ctx).block();
            String text = extractText(result);
            log.debug("SubAgent 调用完成: agentId={}, responseLen={}", agentId, text.length());
            return text;
        } catch (Exception e) {
            log.error("SubAgent 执行失败: agentId={}", agentId, e);
            return (agentId != null ? "Agent " + agentId : "临时 Agent") + " 执行出错: " + e.getMessage();
        }
    }

    private String extractText(Msg msg) {
        if (msg == null) return "";
        var content = msg.getContent();
        if (content == null || content.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (var block : content) {
            if (block instanceof TextBlock tb && tb.getText() != null) {
                sb.append(tb.getText());
            }
        }
        return sb.toString();
    }

    private Long resolveUserId() {
        try {
            var auth = org.springframework.security.core.context.SecurityContextHolder
                    .getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() != null) {
                Object principal = auth.getPrincipal();
                if (principal instanceof Long id) return id;
                if (principal instanceof com.ailite.model.entity.SysUser user) return user.getId();
            }
        } catch (Exception e) {
            log.debug("无法从安全上下文获取用户ID，使用默认值");
        }
        return 1L;
    }
}
