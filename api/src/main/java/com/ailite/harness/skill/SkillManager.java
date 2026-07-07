package com.ailite.harness.skill;

import com.ailite.mapper.AiEmployeeMapper;
import com.ailite.mapper.SkillBindingMapper;
import com.ailite.mapper.SkillMapper;
import com.ailite.mapper.SkillToolMapper;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillBinding;
import com.ailite.model.entity.SkillTool;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Skill 运行时管理器。
 * <p>
 * 职责：根据用户加载其有效 Skill 列表（enterprise + personal 两级合并），
 * 将 Skill 中的工具信息注入到 LLM 工具列表中。
 * <p>
 * 历史版本基于 mcp_agent_skill（agent_id 绑定），V075 起改为 skill_binding（user_id 绑定）。
 * 旧的 agentId 入参方法保留为兼容入口，内部通过 ai_employee.creator_id 转换为 userId。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillManager {

    private final SkillMapper skillMapper;
    private final SkillToolMapper skillToolMapper;
    private final SkillBindingMapper bindingMapper;
    private final AiEmployeeMapper aiEmployeeMapper;
    private final ObjectMapper objectMapper;

    /**
     * 获取用户的有效 Skill 列表（enterprise + personal 合并，personal 覆盖 enterprise）。
     */
    public List<Skill> getEffectiveSkills(Long userId) {
        List<EffectiveBinding> merged = getMergedBindings(userId);
        if (merged.isEmpty()) return List.of();

        List<Long> skillIds = merged.stream().map(EffectiveBinding::skillId).toList();
        Map<Long, Skill> skillById = skillMapper.selectBatchIds(skillIds).stream()
                .filter(s -> "published".equals(s.getState()))
                .collect(Collectors.toMap(Skill::getId, s -> s));

        return merged.stream()
                .map(b -> skillById.get(b.skillId()))
                .filter(Objects::nonNull)
                .collect(Collectors.toList());
    }

    /**
     * 获取用户的有效工具 ID 列表（去重，按 sort_order）。
     */
    public Set<Long> getEffectiveToolIds(Long userId) {
        List<Skill> skills = getEffectiveSkills(userId);
        if (skills.isEmpty()) return Set.of();
        List<Long> skillIds = skills.stream().map(Skill::getId).toList();
        return skillToolMapper.selectList(
                new LambdaQueryWrapper<SkillTool>().in(SkillTool::getSkillId, skillIds)
        ).stream().map(SkillTool::getToolId).collect(Collectors.toSet());
    }

    // ==================== 兼容入口（agentId → userId 转换） ====================

    /**
     * 兼容旧调用方：通过 agentId 查 effective skills。
     * 内部用 ai_employee.creator_id 作为 userId。
     */
    public List<Skill> getAgentSkills(Long agentId) {
        Long userId = resolveUserIdByAgent(agentId);
        if (userId == null) return List.of();
        return getEffectiveSkills(userId);
    }

    /**
     * 兼容旧调用方：通过 agentId 查 effective tool ids。
     */
    public Set<Long> getAgentToolIds(Long agentId) {
        Long userId = resolveUserIdByAgent(agentId);
        if (userId == null) return Set.of();
        return getEffectiveToolIds(userId);
    }

    // ==================== 单 Skill 工具与 system.core ====================

    /**
     * 获取 Skill 的工具 ID 列表
     */
    public List<Long> getSkillToolIds(Long skillId) {
        return skillToolMapper.selectList(
                new LambdaQueryWrapper<SkillTool>()
                        .eq(SkillTool::getSkillId, skillId)
                        .orderByAsc(SkillTool::getSortOrder)
        ).stream().map(SkillTool::getToolId).collect(Collectors.toList());
    }

    /**
     * 构建给 LLM 的 Skill 描述前缀
     */
    public String buildSkillPrompt(Long agentId) {
        List<Skill> skills = getAgentSkills(agentId);
        if (skills.isEmpty()) return "";
        StringBuilder sb = new StringBuilder("\n## 可用能力分组\n");
        for (Skill s : skills) {
            String icon = s.getIcon() != null ? s.getIcon() : "•";
            sb.append("- ").append(icon).append(" ")
                    .append(s.getDisplayName() != null ? s.getDisplayName() : s.getName());
            if (s.getDescription() != null) sb.append("：").append(s.getDescription());
            sb.append("\n");
        }
        return sb.toString();
    }

    /**
     * 获取 system.core skill 的工具 ID（所有 Agent 默认可用）
     */
    public List<Long> getSystemCoreToolIds() {
        Skill skill = skillMapper.selectOne(
                new LambdaQueryWrapper<Skill>().eq(Skill::getName, "system.core"));
        if (skill == null) return List.of();
        return getSkillToolIds(skill.getId());
    }

    public boolean isSystemCoreTool(Long toolId) {
        if (toolId == null) return false;
        return getSystemCoreToolIds().contains(toolId);
    }

    public Optional<Skill> findSkillByToolId(Long toolId) {
        SkillTool st = skillToolMapper.selectOne(
                new LambdaQueryWrapper<SkillTool>().eq(SkillTool::getToolId, toolId));
        if (st == null) return Optional.empty();
        return Optional.ofNullable(skillMapper.selectById(st.getSkillId()));
    }

    // ==================== 内部：合并 enterprise + personal ====================

    /**
     * 收集 enterprise + personal 绑定，按 skillId 合并（personal 覆盖 enterprise）。
     * personal 的 config_json 为空时，回退到 enterprise 的 config。
     */
    private List<EffectiveBinding> getMergedBindings(Long userId) {
        List<SkillBinding> enterprise = bindingMapper.selectEnterprise();
        List<SkillBinding> personal = userId != null
                ? bindingMapper.selectPersonalByUserId(userId)
                : List.of();

        Map<Long, SkillBinding> merged = new LinkedHashMap<>();
        for (SkillBinding b : enterprise) merged.put(b.getSkillId(), b);
        for (SkillBinding b : personal) {
            SkillBinding ent = merged.get(b.getSkillId());
            if (ent == null) {
                merged.put(b.getSkillId(), b);
            } else {
                // personal 覆盖 enterprise，config 局部合并
                ent.setConfigJson(mergeConfig(ent.getConfigJson(), b.getConfigJson()));
                ent.setProvenance("personal");
            }
        }
        return merged.values().stream()
                .map(b -> new EffectiveBinding(b.getSkillId(), b.getConfigJson(), b.getProvenance()))
                .toList();
    }

    /**
     * JSON Merge Patch (RFC 7386) 简化版：personal 字段覆盖 enterprise，未涉及字段保留。
     */
    @SuppressWarnings("unchecked")
    private String mergeConfig(String enterpriseConfig, String personalConfig) {
        if (personalConfig == null || personalConfig.isBlank()) return enterpriseConfig;
        if (enterpriseConfig == null || enterpriseConfig.isBlank()) return personalConfig;
        try {
            Map<String, Object> base = objectMapper.readValue(enterpriseConfig, Map.class);
            Map<String, Object> patch = objectMapper.readValue(personalConfig, Map.class);
            base.putAll(patch);
            return objectMapper.writeValueAsString(base);
        } catch (Exception e) {
            log.warn("合并 config_json 失败，回退用 personal: {}", e.getMessage());
            return personalConfig;
        }
    }

    /**
     * 通过 agentId 查 ai_employee.creator_id 作为 userId。
     */
    private Long resolveUserIdByAgent(Long agentId) {
        if (agentId == null) return null;
        AiEmployee emp = aiEmployeeMapper.selectById(agentId);
        if (emp == null) {
            log.warn("agent 不存在: agentId={}", agentId);
            return null;
        }
        return emp.getCreatorId();
    }

    /**
     * 合并后的绑定内部表示。
     */
    private record EffectiveBinding(Long skillId, String configJson, String provenance) {}
}
