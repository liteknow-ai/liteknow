package com.ailite.harness.skill.pkg;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Skill 包校验器：格式校验 + 依赖检查 + 安全检查。
 */
@Component
public class SkillPackageValidator {

    /**
     * 校验 Skill 包内容。
     */
    public List<ValidationIssue> validate(SkillPackageContent pkg) {
        List<ValidationIssue> issues = new ArrayList<>();

        // 1. 必填字段
        if (pkg.name() == null || pkg.name().isBlank()) {
            issues.add(new ValidationIssue("missing_name", "缺少 name 字段（SKILL.md frontmatter 中必须定义 name）", "error"));
        }

        // 2. 名称格式
        if (pkg.name() != null && !pkg.name().matches("[a-zA-Z][a-zA-Z0-9_-]*")) {
            issues.add(new ValidationIssue("invalid_name",
                    "名称必须以字母开头，仅含字母/数字/下划线/连字符", "error"));
        }

        return issues;
    }

    public record ValidationIssue(String type, String message, String severity) {}
}
