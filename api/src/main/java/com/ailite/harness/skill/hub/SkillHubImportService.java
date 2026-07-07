package com.ailite.harness.skill.hub;

import com.ailite.common.exception.BusinessException;
import com.ailite.config.SkillHubConfig;
import com.ailite.harness.skill.pkg.SkillImportResult;
import com.ailite.harness.skill.pkg.SkillPackageValidator;
import com.ailite.model.entity.Skill;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 技能市场 Hub 导入服务。
 * <p>
 * 从外部 URL 获取 SKILL.md（含 YAML frontmatter），解析后导入。
 * 支持 skip/override/rename 三种冲突策略。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SkillHubImportService {

    private final SkillService skillService;
    private final SkillStorageService skillStorageService;
    private final SkillPackageValidator validator;
    private final SkillHubConfig hubConfig;

    private final WebClient webClient = WebClient.builder()
            .codecs(c -> c.defaultCodecs().maxInMemorySize(1024 * 1024))
            .build();

    /** YAML frontmatter 正则：---\n...\n--- */
    private static final Pattern FRONTMATTER_PATTERN =
            Pattern.compile("^---\\s*\\n(.*?)\\n---\\s*\\n(.*)", Pattern.DOTALL);

    /**
     * 预检：从 URL 获取 SKILL.md 并解析元数据（不写入）。
     */
    public HubImportPreview preview(String url) {
        checkUrl(url);

        String raw = fetchUrl(url);
        SkillFile skill = parseRawContent(raw);

        boolean nameExists = skill.name() != null && skillService.lambdaQuery()
                .eq(Skill::getName, skill.name()).count() > 0;

        return new HubImportPreview(skill.name(), skill.displayName(),
                skill.description(), skill.category(), nameExists);
    }

    /**
     * 安装：从 URL 获取 SKILL.md，解析后导入 DB + 工作区。
     */
    public SkillImportResult install(String url, String conflictStrategy) {
        checkUrl(url);

        String raw = fetchUrl(url);
        SkillFile skill = parseRawContent(raw);

        if (skill.name() == null || skill.name().isBlank()) {
            var issue = List.of(new SkillPackageValidator.ValidationIssue(
                    "missing_name", "SKILL.md 缺少 name 字段", "error"));
            return new SkillImportResult(false, "缺少 name 字段", issue, null);
        }

        // 冲突检测
        Skill existing = skillService.lambdaQuery()
                .eq(Skill::getName, skill.name()).one();

        if (existing != null) {
            switch (conflictStrategy != null ? conflictStrategy : "skip") {
                case "skip" -> {
                    var issue = List.of(new SkillPackageValidator.ValidationIssue(
                            "name_exists", "Skill '" + skill.name() + "' 已存在，已跳过", "warning"));
                    return new SkillImportResult(false, "已跳过（命名冲突）", issue, null);
                }
                case "override" -> {
                    updateSkill(existing, skill, raw);
                    return new SkillImportResult(true, "导入成功（覆盖）", List.of(), existing.getId());
                }
                default -> { // rename
                    String newName = skill.name() + "_hub_" + System.currentTimeMillis();
                    skill = new SkillFile(newName, skill.displayName(),
                            skill.description(), skill.category(), skill.promptHint(), skill.content());
                }
            }
        }

        // 创建新技能
        Skill newSkill = new Skill();
        newSkill.setName(skill.name());
        newSkill.setDisplayName(skill.displayName());
        newSkill.setDescription(skill.description());
        newSkill.setCategory(skill.category());
        newSkill.setPromptHint(skill.promptHint());
        newSkill.setProvenance("hub");
        newSkill.setState("draft");
        newSkill = skillService.createSkill(newSkill);

        // 保存 SKILL.md 到工作区
        skillStorageService.saveSkillMarkdown(newSkill.getId(), raw);

        log.info("Hub Skill 导入成功: name={}, id={}", skill.name(), newSkill.getId());
        return new SkillImportResult(true, "导入成功", List.of(), newSkill.getId());
    }

    private void updateSkill(Skill existing, SkillFile skill, String rawContent) {
        existing.setDisplayName(skill.displayName());
        existing.setDescription(skill.description());
        existing.setCategory(skill.category());
        existing.setPromptHint(skill.promptHint());
        skillService.updateSkill(existing);
        skillStorageService.saveSkillMarkdown(existing.getId(), rawContent);
    }

    /**
     * 校验 URL 是否在白名单内。
     */
    private void checkUrl(String url) {
        if (url == null || url.isBlank()) {
            throw BusinessException.paramMissing("url");
        }
        List<String> allowed = hubConfig.getAllowedPrefixes();
        if (allowed != null && !allowed.isEmpty()) {
            boolean matched = allowed.stream().anyMatch(url::startsWith);
            if (!matched) {
                throw BusinessException.paramError("URL 不在允许的域名白名单内: " + url);
            }
        }
    }

    // ==================== HTTP 获取 ====================

    private String fetchUrl(String url) {
        try {
            return webClient.get()
                    .uri(url)
                    .retrieve()
                    .bodyToMono(String.class)
                    .timeout(Duration.ofSeconds(hubConfig.getTimeoutSec()))
                    .block();
        } catch (Exception e) {
            throw new RuntimeException("获取远程 SKILL.md 失败: " + url, e);
        }
    }

    // ==================== YAML Frontmatter 解析 ====================

    private SkillFile parseRawContent(String raw) {
        Matcher matcher = FRONTMATTER_PATTERN.matcher(raw);
        if (!matcher.matches()) {
            return new SkillFile(null, null, null, null, raw, raw);
        }
        String fm = matcher.group(1);
        String body = matcher.group(2).strip();

        return new SkillFile(
                extract(fm, "name"),
                extract(fm, "display_name"),
                extract(fm, "description"),
                extract(fm, "category"),
                extract(fm, "prompt_hint"),
                body
        );
    }

    private String extract(String frontmatter, String key) {
        Pattern p = Pattern.compile("^" + key + "\\s*:\\s*(.*)$", Pattern.MULTILINE);
        Matcher m = p.matcher(frontmatter);
        if (m.find()) {
            String val = m.group(1).strip();
            if (val.startsWith("\"") && val.endsWith("\"")) {
                val = val.substring(1, val.length() - 1);
            }
            return val.isBlank() ? null : val;
        }
        return null;
    }

    // ==================== 内部类型 ====================

    public record SkillFile(
            String name, String displayName, String description,
            String category, String promptHint, String content) {}

    public record HubImportPreview(
            String name, String displayName, String description,
            String category, boolean nameExists) {}
}
