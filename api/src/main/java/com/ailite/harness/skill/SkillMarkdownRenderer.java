package com.ailite.harness.skill;

import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillTool;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * SKILL.md 渲染/解析。
 * <p>
 * 每个 Skill 可以对外暴露一个 SKILL.md 格式的描述文件，
 * 便于其他 Agent 或开发者理解该 Skill 的能力范围。
 */
@Component
public class SkillMarkdownRenderer {

    /**
     * 将 Skill 信息渲染为 Markdown 格式
     */
    public String render(Skill skill, List<SkillTool> tools) {
        StringBuilder md = new StringBuilder();

        md.append("# ").append(skill.getDisplayName() != null ? skill.getDisplayName() : skill.getName()).append("\n\n");

        if (skill.getDescription() != null) {
            md.append("> ").append(skill.getDescription()).append("\n\n");
        }

        md.append("## 基本信息\n");
        md.append("- **名称**: ").append(skill.getName()).append("\n");
        md.append("- **分类**: ").append(skill.getCategory() != null ? skill.getCategory() : "未分类").append("\n");
        md.append("- **状态**: ").append(skill.getState()).append("\n");
        if (skill.getVersion() != null) {
            md.append("- **版本**: v").append(skill.getVersion()).append("\n");
        }
        md.append("\n");

        if (skill.getPromptHint() != null) {
            md.append("## 使用场景\n");
            md.append(skill.getPromptHint()).append("\n\n");
        }

        if (tools != null && !tools.isEmpty()) {
            md.append("## 包含工具 (").append(tools.size()).append("个)\n\n");
            for (SkillTool st : tools) {
                md.append("- `tool_").append(st.getToolId()).append("`");
                if (st.getUsageHint() != null) {
                    md.append(": ").append(st.getUsageHint());
                }
                md.append("\n");
            }
        }

        return md.toString();
    }

    /**
     * 简短的 One-Liner 描述
     */
    public String renderOneLiner(Skill skill) {
        StringBuilder sb = new StringBuilder();
        sb.append(skill.getDisplayName() != null ? skill.getDisplayName() : skill.getName());
        if (skill.getVersion() != null) {
            sb.append(" (v").append(skill.getVersion()).append(")");
        }
        return sb.toString();
    }
}
