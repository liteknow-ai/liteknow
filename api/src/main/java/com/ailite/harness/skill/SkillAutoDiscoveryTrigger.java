package com.ailite.harness.skill;

import com.ailite.mapper.SkillAutoDiscoveryMapper;
import com.ailite.mapper.SkillMapper;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillAutoDiscovery;
import com.ailite.service.SkillService;
import com.ailite.mapper.SkillToolMapper;
import com.ailite.model.entity.SkillTool;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Skill 自动发现触发器
 * <p>
 * Agent 完成任务后自动检测是否可复用为 Skill。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillAutoDiscoveryTrigger {

    private final SkillAutoDiscoveryMapper discoveryMapper;
    private final SkillMapper skillMapper;
    private final SkillService skillService;
    private final SkillToolMapper skillToolMapper;

    /**
     * Agent 完成任务后调用（异步，不阻塞主流程）。
     */
    public void afterAgentCompletion(AgentSession session, AgentCompletionResult result) {
        List<String> triggers = new java.util.ArrayList<>();

        if (result.toolCallCount() >= 5 && result.allSuccess()) {
            triggers.add("complex_task");
        }
        if (result.repeatPatternCount() >= 3) {
            triggers.add("repeat_pattern");
        }
        if (result.hasUserFeedback() && result.userFeedback().isPositive()) {
            triggers.add("user_feedback");
        }
        if (result.isExplicitSaveRequest()) {
            triggers.add("explicit_save");
        }

        if (triggers.isEmpty()) return;

        // 异步生成 Skill 草案（不阻塞主流程）
        String triggerType = triggers.get(0);
        CompletableFuture.runAsync(() -> generateSkillDraft(session, result, triggerType));
    }

    private void generateSkillDraft(AgentSession session, AgentCompletionResult result,
                                    String triggerType) {
        try {
            // 1. 记录发现日志
            SkillAutoDiscovery discoveryLog = new SkillAutoDiscovery();
            discoveryLog.setSessionId(session.sessionId());
            discoveryLog.setAgentId(session.agentId());
            discoveryLog.setTriggerType(triggerType);
            discoveryLog.setToolSequence(com.alibaba.fastjson2.JSON.toJSONString(result.toolSequence()));
            discoveryLog.setSuccessMetric(java.math.BigDecimal.valueOf(result.successRate()));
            discoveryMapper.insert(discoveryLog);

            // 2. 从工具序列生成 Skill 名称和描述
            String skillName = "auto_" + triggerType + "_" + session.agentId() + "_" + discoveryLog.getId();
            String skillDesc = "Agent 自动发现的 Skill（触发类型: " + triggerType + "）";

            // 3. 创建 Skill 草案
            Skill draft = new Skill();
            draft.setName(skillName);
            draft.setDisplayName(skillName);
            draft.setDescription(skillDesc);
            draft.setCategory("auto_discovered");
            draft.setProvenance("agent");
            draft.setCreatedByAgentId(session.agentId());
            draft.setState("draft");
            draft.setVersion(1);
            draft.setOwnerId(session.agentId());
            skillMapper.insert(draft);

            // 4. 建立 Skill-工具关联
            List<Map<String, Object>> toolSeq = result.toolSequence();
            for (int i = 0; i < toolSeq.size(); i++) {
                SkillTool st = new SkillTool();
                st.setSkillId(draft.getId());
                Object toolId = toolSeq.get(i).get("toolId");
                if (toolId instanceof Number) {
                    st.setToolId(((Number) toolId).longValue());
                }
                st.setSortOrder(i);
                st.setIsRequired(0);
                skillToolMapper.insert(st);
            }

            // 5. 更新发现日志的 draft_skill_id
            discoveryLog.setDraftGenerated(1);
            discoveryLog.setDraftSkillId(draft.getId());
            discoveryMapper.updateById(discoveryLog);

            log.info("Skill 自动发现完成: discoveryId={}, skillId={}, trigger={}",
                    discoveryLog.getId(), draft.getId(), triggerType);
        } catch (Exception e) {
            log.error("生成 Skill 草案失败", e);
        }
    }

    /**
     * Agent 会话信息。
     */
    public record AgentSession(String sessionId, Long agentId, Long userId, Long tenantId) {}

    /**
     * Agent 执行结果。
     */
    public record AgentCompletionResult(
            int toolCallCount,
            boolean allSuccess,
            int repeatPatternCount,
            boolean hasUserFeedback,
            AgentUserFeedback userFeedback,
            boolean isExplicitSaveRequest,
            float successRate,
            List<Map<String, Object>> toolSequence) {}

    /**
     * 用户反馈信息。
     */
    public record AgentUserFeedback(boolean isPositive, String content) {}
}
