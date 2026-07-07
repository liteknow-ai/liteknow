package com.ailite.harness.skill;

import com.ailite.model.entity.McpApproval;
import com.ailite.service.McpApprovalService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 审批引擎：判断工具调用是否需要审批，创建审批待办，查询审批状态。
 * <p>
 * 集成点在 {@code McpToolEngine.callTool()} 中：
 * 1. 检查工具是否需要审批（根据 Skill execution_rules 或工具自身配置）
 * 2. 如果需要则创建审批待办并返回 pending 状态
 * 3. 前端轮询或 SSE 推送审批结果，通过后继续执行
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class McpApprovalEngine {

    private final McpApprovalService approvalService;

    /**
     * 判断工具调用是否需要审批。
     * 规则来源（优先级从高到低）：
     * 1. Skill execution_rules 中的 approval 配置
     * 2. 特定工具名称匹配预设的高风险操作
     */
    public boolean needsApproval(Long skillId, String toolName, String executionRulesJson) {
        if (executionRulesJson != null && executionRulesJson.contains("\"approval\"")) {
            return true;
        }
        // 内置高风险工具名称匹配
        if (toolName != null) {
            String lower = toolName.toLowerCase();
            return lower.contains("delete") || lower.contains("drop")
                    || lower.contains("exec") || lower.contains("shell")
                    || lower.contains("write");
        }
        return false;
    }

    /**
     * 创建审批待办并返回 pending 审批记录。
     * 调用方应阻塞等待审批结果（通过轮询或回调）。
     */
    public McpApproval requestApproval(Long agentId, Long conversationId, String sessionId,
                                        Long toolInstanceId, String toolName, Long skillId,
                                        String inputJson, String reason, Long requestedBy) {
        return approvalService.createApproval(
                agentId, conversationId, sessionId,
                toolInstanceId, toolName, skillId,
                inputJson, reason, requestedBy, 300 // 默认 5 分钟超时
        );
    }

    /**
     * 查询审批状态。返回 null 表示记录不存在。
     */
    public McpApproval getApprovalStatus(Long approvalId) {
        return approvalService.getById(approvalId);
    }

    /**
     * 轮询审批结果直到完成或超时。
     *
     * @return "approved" / "rejected" / "expired" / "timeout"
     */
    public String waitForApproval(Long approvalId, long pollIntervalMs, long maxWaitMs) {
        long deadline = System.currentTimeMillis() + maxWaitMs;
        try {
            while (System.currentTimeMillis() < deadline) {
                McpApproval approval = approvalService.getById(approvalId);
                if (approval == null) return "expired";
                String status = approval.getStatus();
                if (!"pending".equals(status)) {
                    return status;
                }
                Thread.sleep(pollIntervalMs);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return "timeout";
    }
}
