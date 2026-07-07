package com.ailite.harness.skill.loader;

import com.ailite.mapper.SkillMapper;
import com.ailite.mapper.SkillToolMapper;
import com.ailite.mapper.McpMyToolMapper;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillTool;
import com.ailite.model.entity.McpMyTool;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 从 DB 加载 Skill 定义及其关联的工具信息。
 * <p>
 * 与 SkillManager 的区别：SkillLoader 关注「加载 Skill 的完整定义」，
 * 而 SkillManager 关注「运行时给 Agent 注入 Skill 能力」。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillLoader {

    private final SkillMapper skillMapper;
    private final SkillToolMapper skillToolMapper;
    private final McpMyToolMapper myToolMapper;

    /**
     * 按 ID 加载 Skill（含工具列表）
     */
    public SkillDef loadById(Long skillId) {
        Skill skill = skillMapper.selectById(skillId);
        if (skill == null) return null;
        return toSkillDef(skill);
    }

    /**
     * 按名称加载 Skill
     */
    public SkillDef loadByName(String name) {
        Skill skill = skillMapper.selectOne(
                new LambdaQueryWrapper<Skill>().eq(Skill::getName, name));
        if (skill == null) return null;
        return toSkillDef(skill);
    }

    /**
     * 加载所有已发布的 Skill
     */
    public List<SkillDef> loadAllPublished() {
        List<Skill> skills = skillMapper.selectList(
                new LambdaQueryWrapper<Skill>().eq(Skill::getState, "published"));
        return skills.stream().map(this::toSkillDef).collect(Collectors.toList());
    }

    private SkillDef toSkillDef(Skill skill) {
        List<SkillTool> stList = skillToolMapper.selectList(
                new LambdaQueryWrapper<SkillTool>()
                        .eq(SkillTool::getSkillId, skill.getId())
                        .orderByAsc(SkillTool::getSortOrder));

        List<Long> toolIds = stList.stream().map(SkillTool::getToolId).collect(Collectors.toList());
        List<McpMyTool> tools = toolIds.isEmpty() ? List.of() : myToolMapper.selectBatchIds(toolIds);

        return new SkillDef(skill, stList, tools);
    }

    /**
     * Skill 完整定义（含关联的工具信息）
     */
    public record SkillDef(Skill skill, List<SkillTool> toolBindings, List<McpMyTool> tools) {
    }
}
