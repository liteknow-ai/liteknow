package com.ailite.harness.skill;

import com.ailite.model.entity.Skill;
import com.ailite.service.SkillStorageService;
import io.agentscope.core.skill.AgentSkill;
import io.agentscope.core.skill.repository.AgentSkillRepository;
import io.agentscope.core.skill.repository.AgentSkillRepositoryInfo;
import io.agentscope.core.skill.util.SkillUtil;
import lombok.extern.slf4j.Slf4j;

import java.util.ArrayList;
import java.util.List;

/**
 * {@link AgentSkillRepository} 的 LiteKnow DB 实现。
 * <p>
 * 将 LiteKnow 数据库中按 agent 绑定的 Skill 包装为 AgentScope 的 AgentSkill 对象，
 * 通过 HarnessAgent.Builder.skillRepository() 注册后，由 AgentScope 的
 * HarnessSkillMiddleware 自动注入到 system prompt 中（无需 PromptInjectMiddleware 手动拼接）。
 * <p>
 * 每个 {@code agentId} 对应一个独立的 repository 实例（由 AgentFactory 创建）。
 */
@Slf4j
public class LiteKnowSkillRepository implements AgentSkillRepository {

    private final SkillManager skillManager;
    private final SkillStorageService skillStorageService;
    private final Long agentId;
    private final String source;

    public LiteKnowSkillRepository(SkillManager skillManager, SkillStorageService skillStorageService, Long agentId) {
        this(skillManager, skillStorageService, agentId, "liteknow");
    }

    public LiteKnowSkillRepository(SkillManager skillManager, SkillStorageService skillStorageService,
                                   Long agentId, String source) {
        this.skillManager = skillManager;
        this.skillStorageService = skillStorageService;
        this.agentId = agentId;
        this.source = source != null ? source : "liteknow";
    }

    @Override
    public List<AgentSkill> getAllSkills() {
        List<Skill> skills = skillManager.getAgentSkills(agentId);
        if (skills.isEmpty()) {
            return List.of();
        }

        List<AgentSkill> result = new ArrayList<>(skills.size());
        for (Skill skill : skills) {
            try {
                AgentSkill agentSkill = toAgentSkill(skill);
                if (agentSkill != null) {
                    result.add(agentSkill);
                }
            } catch (Exception e) {
                log.warn("Skill 转 AgentSkill 失败: skillId={}, name={}", skill.getId(), skill.getName(), e);
            }
        }
        return result;
    }

    @Override
    public AgentSkill getSkill(String name) {
        if (name == null || name.isBlank()) return null;
        return getAllSkills().stream()
                .filter(s -> name.equals(s.getName()))
                .findFirst()
                .orElse(null);
    }

    @Override
    public List<String> getAllSkillNames() {
        return getAllSkills().stream().map(AgentSkill::getName).toList();
    }

    @Override
    public boolean skillExists(String name) {
        return getSkill(name) != null;
    }

    @Override
    public boolean save(List<AgentSkill> skills, boolean force) {
        log.warn("LiteKnowSkillRepository is read-only, save ignored");
        return false;
    }

    @Override
    public boolean delete(String skillName) {
        log.warn("LiteKnowSkillRepository is read-only, delete ignored");
        return false;
    }

    @Override
    public void setWriteable(boolean writeable) {
        // always read-only
    }

    @Override
    public boolean isWriteable() {
        return false;
    }

    @Override
    public String getSource() {
        return source;
    }

    @Override
    public AgentSkillRepositoryInfo getRepositoryInfo() {
        return new AgentSkillRepositoryInfo("db", "liteknow/" + agentId, false);
    }

    /**
     * 将 LiteKnow Skill 实体转为 AgentScope AgentSkill。
     * <p>
     * 优先读取工作区中的原始 SKILL.md（含 YAML frontmatter），
     * 取不到时从 DB 字段直接构造（name + description + promptHint 作为 body）。
     */
    private AgentSkill toAgentSkill(Skill skill) {
        // 尝试从工作区读取原始 SKILL.md
        var rawOpt = skillStorageService.readSkillMarkdown(skill.getId());
        if (rawOpt.isPresent()) {
            try {
                return SkillUtil.createFrom(rawOpt.get(), null, source);
            } catch (Exception e) {
                log.debug("SKILL.md 含无效 frontmatter，回退到 DB 字段: skillId={}", skill.getId());
            }
        }

        // 降级：从 DB 字段直接构造
        String name = skill.getName();
        String description = skill.getDescription() != null ? skill.getDescription() : "";
        String body = skill.getPromptHint() != null ? skill.getPromptHint() : description;
        return new AgentSkill(name, description, body, null, source);
    }
}
