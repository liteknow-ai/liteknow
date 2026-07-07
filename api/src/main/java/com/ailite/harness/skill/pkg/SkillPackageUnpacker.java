package com.ailite.harness.skill.pkg;

import com.ailite.model.entity.Skill;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Skill 包解包器：将 .skill.zip 导入为 DB + 文件系统（S3 + 工作区）。
 * <p>
 * 导入流程只解析 SKILL.md 提取元数据；其他文件（scripts/、assets/ 等）保留在原始 zip 中，由 LLM 按需读取。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillPackageUnpacker {

    private final SkillService skillService;
    private final SkillPackageValidator validator;
    private final SkillStorageService skillStorageService;

    /** YAML frontmatter 正则：---\n...\n--- */
    private static final Pattern FRONTMATTER_PATTERN =
            Pattern.compile("^---\\s*\\n(.*?)\\n---\\s*\\n(.*)", Pattern.DOTALL);

    /**
     * 解包并导入 Skill。
     *
     * @param data             ZIP 字节数组
     * @param conflictStrategy 冲突策略: skip/override/rename
     * @return 导入结果
     */
    public SkillImportResult unpack(byte[] data, String conflictStrategy) {
        SkillPackageContent pkg = extractZip(data);

        // 校验
        List<SkillPackageValidator.ValidationIssue> issues = validator.validate(pkg);
        boolean hasError = issues.stream().anyMatch(i -> "error".equals(i.severity()));

        if (hasError && "skip".equals(conflictStrategy)) {
            return new SkillImportResult(false, "导入校验失败", issues, null);
        }

        // 检查命名冲突
        Skill existing = skillService.lambdaQuery()
                .eq(Skill::getName, pkg.name()).one();

        if (existing != null) {
            switch (conflictStrategy) {
                case "skip" -> {
                    issues.add(new SkillPackageValidator.ValidationIssue(
                            "name_exists", "Skill '" + pkg.name() + "' 已存在，已跳过", "warning"));
                    return new SkillImportResult(false, "已跳过（命名冲突）", issues, null);
                }
                case "override" -> {
                    updateExistingSkill(existing.getId(), pkg, data);
                    return new SkillImportResult(true, "导入成功（覆盖）", issues, existing.getId());
                }
                default -> { // rename
                    String newName = pkg.name() + "_imported_" + System.currentTimeMillis();
                    pkg = new SkillPackageContent(newName, pkg.displayName(), pkg.description(),
                            pkg.category(), pkg.promptHint(), pkg.toolIds(),
                            pkg.skillMarkdown());
                    log.info("重命名 Skill: {} -> {}", pkg.name(), newName);
                }
            }
        }

        // 创建 DB 记录（仅元数据）
        Skill skill = new Skill();
        skill.setName(pkg.name());
        skill.setDisplayName(pkg.displayName());
        skill.setDescription(pkg.description());
        skill.setCategory(pkg.category());
        skill.setPromptHint(pkg.promptHint());
        skill.setProvenance("import");
        skill.setState("draft");
        skill = skillService.createSkill(skill);
        Long skillId = skill.getId();

        // 保存原始 ZIP 到工作区
        String packagePath = skillStorageService.saveOriginalPackage(skillId, data);

        // 解压文件到工作区 {workspace}/skills/{skillId}/
        writeToWorkspace(skillId, pkg);

        // 更新 DB 存储路径
        skill.setStoragePath(skillStorageService.getRelativePath(skillId, null));
        skill.setPackageKey(packagePath);
        skillService.updateSkill(skill);

        // 绑定工具
        if (!pkg.toolIds().isEmpty()) {
            skillService.bindTools(skill.getId(), pkg.toolIds());
        }

        log.info("Skill 导入成功: id={}, name={}, path={}", skill.getId(), skill.getName(), skill.getPackageKey());
        return new SkillImportResult(true, "导入成功", issues, skill.getId());
    }

    // ==================== ZIP 解包 ====================

    private SkillPackageContent extractZip(byte[] data) {
        String name = null, displayName = null, description = null;
        String category = null, promptHint = null, skillContent = null;
        List<Long> toolIds = new ArrayList<>();

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(data))) {
            // 检测公共根目录前缀（GitHub 下载的 zip 形如 "repo-master/..."）
            String prefix = detectCommonPrefix(data);

            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String entryName = entry.getName();
                if (prefix != null && entryName.startsWith(prefix)) {
                    entryName = entryName.substring(prefix.length());
                }

                if ("SKILL.md".equals(entryName)) {
                    skillContent = new String(zis.readAllBytes(), StandardCharsets.UTF_8);
                    var fm = parseFrontmatter(skillContent);
                    if (fm != null) {
                        if (name == null) name = fm.name;
                        if (displayName == null) displayName = fm.displayName;
                        if (description == null) description = fm.description;
                        if (category == null) category = fm.category;
                        if (promptHint == null) promptHint = fm.promptHint;
                    }
                }
                zis.closeEntry();
            }
        } catch (Exception e) {
            throw new RuntimeException("解包 Skill 包失败", e);
        }

        return new SkillPackageContent(name, displayName, description, category, promptHint,
                toolIds, skillContent);
    }

    /** 检测 zip 中所有非目录条目是否共享同一个顶层目录前缀 */
    private String detectCommonPrefix(byte[] data) {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(data))) {
            String prefix = null;
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;
                String name = entry.getName();
                int slash = name.indexOf('/');
                if (slash < 0) return null; // 有文件在根目录
                String top = name.substring(0, slash + 1);
                if (prefix == null) {
                    prefix = top;
                } else if (!prefix.equals(top)) {
                    return null; // 多个不同顶层目录
                }
            }
            return prefix;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * 从 SKILL.md 中解析 YAML frontmatter。
     *
     * @return frontmatter 中的元数据，无 frontmatter 返回 null
     */
    private Frontmatter parseFrontmatter(String raw) {
        Matcher matcher = FRONTMATTER_PATTERN.matcher(raw);
        if (!matcher.matches()) return null;
        String fm = matcher.group(1);
        return new Frontmatter(
                extract(fm, "name"),
                extract(fm, "display_name"),
                extract(fm, "description"),
                extract(fm, "category"),
                extract(fm, "prompt_hint")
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

    private record Frontmatter(
            String name, String displayName,
            String description, String category, String promptHint) {}

    // ==================== 工作区写入 ====================

    private void writeToWorkspace(Long skillId, SkillPackageContent pkg) {
        String md = pkg.skillMarkdown() != null ? pkg.skillMarkdown() : pkg.promptHint();
        if (md != null) {
            skillStorageService.saveSkillMarkdown(skillId, md);
        }
    }

    // ==================== 覆盖更新 ====================

    private void updateExistingSkill(Long skillId, SkillPackageContent pkg, byte[] rawZipData) {
        Skill skill = skillService.getDetail(skillId);
        if (pkg.displayName() != null) skill.setDisplayName(pkg.displayName());
        if (pkg.description() != null) skill.setDescription(pkg.description());
        if (pkg.category() != null) skill.setCategory(pkg.category());
        if (pkg.promptHint() != null) skill.setPromptHint(pkg.promptHint());
        skillService.updateSkill(skill);


        // 先清理旧文件再写入，saveOriginalPackage 放在最后写 package.skill.zip
        skillStorageService.deleteSkillDir(skillId);
        writeToWorkspace(skillId, pkg);
        String newPackagePath = skillStorageService.saveOriginalPackage(skillId, rawZipData);


        // 更新存储路径（共用路径）
        skill.setStoragePath(skillStorageService.getRelativePath(skillId, null));
        skill.setPackageKey(newPackagePath);
        skillService.updateSkill(skill);

        if (!pkg.toolIds().isEmpty()) {
            skillService.bindTools(skillId, pkg.toolIds());
        }
    }
}
