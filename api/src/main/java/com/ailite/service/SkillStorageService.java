package com.ailite.service;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.AgentScopeConfig;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * 技能文件存储服务。
 * <p>
 * 工作区路径分两层：
 * <ul>
 *   <li><b>共用</b> — {@code {workspace}/skills/{skillId}/}（企业级技能，全员生效）</li>
 *   <li><b>用户隔离</b> — {@code {workspace}/users/{userId}/skills/{skillId}/}（个人技能）</li>
 * </ul>
 * <p>
 * 原始 .skill.zip（ZIP 导入来源）存 StorageService（S3/Local）；
 * Git 来源的技能原始文件留在 Git，不走 S3。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SkillStorageService {

    private final AgentScopeConfig agentScopeConfig;
    private final StorageService storageService;

    /** 共用技能在工作区中的目录名 */
    private static final String SKILLS_DIR = "skills";
    /** 用户隔离技能路径前缀 */
    private static final String USERS_DIR = "users";

    @PostConstruct
    void init() {
        try {
            Files.createDirectories(getSharedSkillsRoot());
            log.info("技能共用目录已初始化: {}", getSharedSkillsRoot().toAbsolutePath());
        } catch (Exception e) {
            log.warn("技能共用目录初始化失败: {}", e.getMessage());
        }
    }

    // ==================== 路径解析 ====================

    /** 工作区共用 skills 根目录: {workspace}/skills/ */
    Path getSharedSkillsRoot() {
        return agentScopeConfig.getWorkspacePath().resolve(SKILLS_DIR);
    }

    /** 工作区用户隔离 skills 根目录: {workspace}/users/{userId}/skills/ */
    Path getUserSkillsRoot(Long userId) {
        return agentScopeConfig.getWorkspacePath()
                .resolve(USERS_DIR)
                .resolve(String.valueOf(userId))
                .resolve(SKILLS_DIR);
    }

    /**
     * 获取技能目录。userId 为 null 时走共用路径，否则走用户隔离路径。
     */
    private Path resolveSkillDir(Long skillId, Long userId) {
        Path root = userId != null ? getUserSkillsRoot(userId) : getSharedSkillsRoot();
        return root.resolve(String.valueOf(skillId));
    }

    /** SKILL.md 文件路径 */
    private Path resolveSkillMarkdownPath(Long skillId, Long userId) {
        return resolveSkillDir(skillId, userId).resolve("SKILL.md");
    }

    /**
     * 获取技能目录相对工作区的路径（用于 DB 的 storage_path 字段）。
     * <p>
     * <ul>
     *   <li>共用: {@code skills/{skillId}/}</li>
     *   <li>用户隔离: {@code users/{userId}/skills/{skillId}/}</li>
     * </ul>
     */
    public String getRelativePath(Long skillId, Long userId) {
        if (userId != null) {
            return USERS_DIR + "/" + userId + "/" + SKILLS_DIR + "/" + skillId + "/";
        }
        return SKILLS_DIR + "/" + skillId + "/";
    }

    // ==================== SKILL.md 操作（共用路径） ====================

    public void saveSkillMarkdown(Long skillId, String content) {
        saveSkillMarkdown(skillId, null, content);
    }

    public void saveSkillMarkdown(Long skillId, Long userId, String content) {
        Path target = resolveSkillMarkdownPath(skillId, userId);
        try {
            Files.createDirectories(target.getParent());
            Files.writeString(target, content);
            log.debug("SKILL.md 已保存: {}", target);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存 SKILL.md 失败");
        }
    }

    public Optional<String> readSkillMarkdown(Long skillId) {
        return readSkillMarkdown(skillId, null);
    }

    public Optional<String> readSkillMarkdown(Long skillId, Long userId) {
        Path target = resolveSkillMarkdownPath(skillId, userId);
        if (!Files.isRegularFile(target)) return Optional.empty();
        try {
            return Optional.of(Files.readString(target));
        } catch (IOException e) {
            log.warn("读取 SKILL.md 失败: {}", target, e);
            return Optional.empty();
        }
    }

    public boolean skillMarkdownExists(Long skillId, Long userId) {
        return Files.isRegularFile(resolveSkillMarkdownPath(skillId, userId));
    }

    // ==================== 技能目录文件操作（共用路径） ====================

    public void saveSkillFile(Long skillId, String relativePath, byte[] content) {
        saveSkillFile(skillId, null, relativePath, content);
    }

    public void saveSkillFile(Long skillId, Long userId, String relativePath, byte[] content) {
        Path baseDir = resolveSkillDir(skillId, userId);
        Path target = baseDir.resolve(relativePath).normalize();
        assertWithinDir(target, baseDir);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, content);
            log.debug("技能文件已保存: {}", target);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存技能文件失败: " + relativePath);
        }
    }

    public void deleteSkillDir(Long skillId) {
        deleteSkillDir(skillId, null);
    }

    public void deleteSkillDir(Long skillId, Long userId) {
        Path dir = resolveSkillDir(skillId, userId);
        if (!Files.isDirectory(dir)) return;
        try {
            try (Stream<Path> walk = Files.walk(dir)) {
                walk.sorted(java.util.Comparator.reverseOrder())
                        .forEach(p -> {
                            try {
                                Files.deleteIfExists(p);
                            } catch (IOException e) {
                                log.warn("删除失败: {}", p, e);
                            }
                        });
            }
            log.info("技能目录已删除: {}", dir);
        } catch (IOException e) {
            log.warn("删除技能目录失败: {}", dir, e);
        }
    }

    public List<SkillFileEntry> collectAllFiles(Long skillId) {
        return collectAllFiles(skillId, null);
    }

    public List<SkillFileEntry> collectAllFiles(Long skillId, Long userId) {
        Path baseDir = resolveSkillDir(skillId, userId);
        if (!Files.isDirectory(baseDir)) return List.of();

        List<SkillFileEntry> entries = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(baseDir)) {
            walk.filter(Files::isRegularFile)
                    .forEach(p -> {
                        String relative = baseDir.relativize(p).toString().replace("\\", "/");
                        try {
                            entries.add(new SkillFileEntry(relative, Files.readAllBytes(p)));
                        } catch (IOException e) {
                            log.warn("读取技能文件失败: {}", p, e);
                        }
                    });
        } catch (IOException e) {
            log.warn("遍历技能目录失败: {}", baseDir, e);
        }
        return entries;
    }

    // ==================== 原始 ZIP 包存储 ====================

    /** 原始 .skill.zip 在工作区中的文件名 */
    private static final String PACKAGE_ZIP_NAME = "package.skill.zip";

    /**
     * 保存原始 .skill.zip 到工作区目录（仅 ZIP 导入来源需要）。
     * Git 来源的技能不走此路径，原始文件在 Git 仓库中。
     */
    public String saveOriginalPackage(Long skillId, byte[] zipBytes) {
        return saveOriginalPackage(skillId, null, zipBytes);
    }

    public String saveOriginalPackage(Long skillId, Long userId, byte[] zipBytes) {
        Path dir = resolveSkillDir(skillId, userId);
        Path target = dir.resolve(PACKAGE_ZIP_NAME).normalize();
        assertWithinDir(target, dir);
        try {
            Files.createDirectories(dir);
            Files.write(target, zipBytes);
            log.info("原始技能包已保存: {}", target);
            return target.toAbsolutePath().toString();
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存原始技能包失败");
        }
    }

    /** 读取原始 .skill.zip 字节 */
    public byte[] readOriginalPackage(Long skillId) {
        return readOriginalPackage(skillId, null);
    }

    public byte[] readOriginalPackage(Long skillId, Long userId) {
        Path dir = resolveSkillDir(skillId, userId);
        Path target = dir.resolve(PACKAGE_ZIP_NAME).normalize();
        assertWithinDir(target, dir);
        if (!Files.isRegularFile(target)) return null;
        try {
            return Files.readAllBytes(target);
        } catch (IOException e) {
            log.warn("读取原始技能包失败: {}", target, e);
            return null;
        }
    }

    /** 删除工作区中的原始包文件 */
    public void deleteOriginalPackage(Long skillId) {
        deleteOriginalPackage(skillId, null);
    }

    public void deleteOriginalPackage(Long skillId, Long userId) {
        Path dir = resolveSkillDir(skillId, userId);
        Path target = dir.resolve(PACKAGE_ZIP_NAME).normalize();
        try {
            Files.deleteIfExists(target);
        } catch (IOException e) {
            log.warn("删除原始技能包失败: {}", target, e);
        }
    }

    // ==================== 路径穿越防护 ====================

    private void assertWithinDir(Path target, Path baseDir) {
        Path normalized = target.normalize();
        Path base = baseDir.normalize();
        if (!normalized.startsWith(base)) {
            throw BusinessException.paramError("路径越界: " + target.getFileName());
        }
    }

    // ==================== DTO ====================

    public record SkillFileEntry(String relativePath, byte[] content) {}
}
