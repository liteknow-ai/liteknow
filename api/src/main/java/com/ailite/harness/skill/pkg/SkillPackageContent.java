package com.ailite.harness.skill.pkg;

import java.util.List;

/**
 * Skill 包内容（从 ZIP 解包后的内存表示）。
 * <p>
 * 元数据 → DB，SKILL.md → 工作区；其他文件（scripts/，assets/ 等）由 LLM 按需读取。
 */
public record SkillPackageContent(
        String name,
        String displayName,
        String description,
        String category,
        String promptHint,
        List<Long> toolIds,
        String skillMarkdown
) {}
