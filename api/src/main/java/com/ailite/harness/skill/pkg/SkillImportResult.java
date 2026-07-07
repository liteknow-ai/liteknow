package com.ailite.harness.skill.pkg;

import java.util.List;

/**
 * 导入结果。
 */
public record SkillImportResult(
        boolean success,
        String message,
        List<SkillPackageValidator.ValidationIssue> issues,
        Long skillId
) {}
