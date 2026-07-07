package com.ailite.service;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.AgentScopeConfig;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * 工作区文件操作服务。
 * <p>
 * 提供工作区 Markdown 文件和 memory 文件的 CRUD、zip 打包/上传、
 * 以及 system-prompt-files 元数据管理。路径通过 AgentScopeConfig 按用户和智能体隔离。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceFileService {

    private static final DateTimeFormatter DT_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss").withZone(ZoneId.systemDefault());

    /** 允许的扩展名 */
    private static final String MD_EXT = ".md";

    /** 用于记录 system-prompt-files 的元数据文件名（隐藏文件，不列在 files 列表中） */
    private static final String SYSTEM_PROMPT_FILES_META = ".system-prompt-files";

    /** Memory 子目录名 */
    private static final String MEMORY_DIR = "memory";

    private final AgentScopeConfig agentScopeConfig;

    // ==================== 核心文件操作 ====================

    /**
     * 获取 agent 工作区目录路径（含 IsolationScope.USER 命名空间）。
     */
    Path getWorkspaceDir(Long userId, Long agentId) {
        return agentScopeConfig.resolveUserWorkspace(userId, agentId);
    }

    // ==================== 工作区文件 ====================

    /**
     * 列出工作区下的所有 .md 文件（不含 memory 子目录）。
     * <p>
     * 仅返回磁盘上真实存在的文件，不创建虚拟桩。
     * 工作区文件在 Agent 首次使用时由 AgentFactory.initWorkspace() 初始化。
     */
    public List<MdFileInfo> listMdFiles(Long userId, Long agentId) {
        Path workspaceDir = getWorkspaceDir(userId, agentId);

        if (!Files.isDirectory(workspaceDir)) {
            return List.of();
        }

        try (Stream<Path> stream = Files.list(workspaceDir)) {
            List<MdFileInfo> result = stream
                    .filter(p -> !Files.isDirectory(p))
                    .filter(p -> p.getFileName().toString().endsWith(MD_EXT))
                    .map(this::toMdFileInfo)
                    .sorted((a, b) -> {
                        boolean aEmpty = a.size() == 0 && a.created_time().isEmpty();
                        boolean bEmpty = b.size() == 0 && b.created_time().isEmpty();
                        if (aEmpty != bEmpty) return aEmpty ? 1 : -1;
                        return b.modified_time().compareTo(a.modified_time());
                    })
                    .toList();
            return result;
        } catch (IOException e) {
            log.warn("列出工作区文件失败: workspace={}", workspaceDir, e);
            return List.of();
        }
    }

    /**
     * 读取工作区文件内容。
     */
    public MdFileContent readMdFile(Long userId, Long agentId, String fileName) {
        String safe = sanitizeMdName(fileName);
        Path filePath = getWorkspaceDir(userId, agentId).resolve(safe);
        assertWithinDir(filePath, getWorkspaceDir(userId, agentId));

        if (!Files.isRegularFile(filePath)) {
            throw BusinessException.notFound("文件", fileName);
        }

        try {
            String content = Files.readString(filePath, StandardCharsets.UTF_8);
            return new MdFileContent(content);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "读取文件失败: " + fileName);
        }
    }

    /**
     * 写入工作区文件。
     */
    public void writeMdFile(Long userId, Long agentId, String fileName, String content) {
        String safe = sanitizeMdName(fileName);
        Path filePath = getWorkspaceDir(userId, agentId).resolve(safe);
        assertWithinDir(filePath, getWorkspaceDir(userId, agentId));

        try {
            Files.createDirectories(filePath.getParent());
            Files.writeString(filePath, content, StandardCharsets.UTF_8);
            log.info("工作区文件已保存: {}", filePath);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存文件失败: " + fileName);
        }
    }

    // ==================== Memory 文件 ====================

    Path getMemoryDir(Long userId, Long agentId) {
        return getWorkspaceDir(userId, agentId).resolve(MEMORY_DIR);
    }

    /**
     * 列出 memory 子目录下的 .md 文件。
     */
    public List<MdFileInfo> listMemoryFiles(Long userId, Long agentId) {
        Path memoryDir = getMemoryDir(userId, agentId);
        if (!Files.isDirectory(memoryDir)) {
            return List.of();
        }

        try (Stream<Path> stream = Files.list(memoryDir)) {
            return stream
                    .filter(p -> !Files.isDirectory(p))
                    .filter(p -> p.getFileName().toString().endsWith(MD_EXT))
                    .map(this::toMdFileInfo)
                    .sorted((a, b) -> b.modified_time().compareTo(a.modified_time()))
                    .toList();
        } catch (IOException e) {
            log.warn("列出 memory 文件失败: memoryDir={}", memoryDir, e);
            return List.of();
        }
    }

    /**
     * 读取 memory 文件内容。
     */
    public MdFileContent readMemoryFile(Long userId, Long agentId, String fileName) {
        String safe = sanitizeMdName(fileName);
        Path filePath = getMemoryDir(userId, agentId).resolve(safe);
        assertFileExists(filePath);
        assertWithinDir(filePath, getMemoryDir(userId, agentId));

        try {
            String content = Files.readString(filePath, StandardCharsets.UTF_8);
            return new MdFileContent(content);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "读取 memory 文件失败: " + fileName);
        }
    }

    /**
     * 写入 memory 文件。
     */
    public void writeMemoryFile(Long userId, Long agentId, String fileName, String content) {
        String safe = sanitizeMdName(fileName);
        Path filePath = getMemoryDir(userId, agentId).resolve(safe);
        assertWithinDir(filePath, getMemoryDir(userId, agentId));

        try {
            Files.createDirectories(filePath.getParent());
            Files.writeString(filePath, content, StandardCharsets.UTF_8);
            log.info("Memory 文件已保存: {}", filePath);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存 memory 文件失败: " + fileName);
        }
    }

    // ==================== Zip 打包 / 上传 ====================

    /**
     * 下载整个工作区为 zip。
     */
    public byte[] downloadWorkspace(Long userId, Long agentId) {
        Path workspaceDir = getWorkspaceDir(userId, agentId);
        if (!Files.isDirectory(workspaceDir)) {
            throw new BusinessException(ResultCode.FAIL, "工作区不存在");
        }

        try (ByteArrayOutputStream baos = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(baos)) {
            Files.walkFileTree(workspaceDir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    String relative = workspaceDir.relativize(file).toString().replace("\\", "/");
                    try {
                        zos.putNextEntry(new ZipEntry(relative));
                        Files.copy(file, zos);
                        zos.closeEntry();
                    } catch (IOException e) {
                        log.warn("添加文件到 zip 失败: {}", file, e);
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                    String relative = workspaceDir.relativize(dir).toString().replace("\\", "/");
                    if (!relative.isEmpty()) {
                        zos.putNextEntry(new ZipEntry(relative + "/"));
                        zos.closeEntry();
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
            return baos.toByteArray();
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "打包工作区失败");
        }
    }

    /**
     * 上传 zip 并合并到工作区。
     */
    public void uploadWorkspace(Long userId, Long agentId, byte[] zipBytes) {
        Path workspaceDir = getWorkspaceDir(userId, agentId);

        try (ZipInputStream zis = new ZipInputStream(new java.io.ByteArrayInputStream(zipBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) continue;

                String name = entry.getName();
                // 路径穿越保护
                if (name.contains("..") || name.startsWith("/") || name.startsWith("\\")) {
                    throw new BusinessException(ResultCode.FAIL, "非法的文件路径: " + name);
                }

                Path target = workspaceDir.resolve(name).normalize();
                assertWithinDir(target, workspaceDir);

                Files.createDirectories(target.getParent());
                Files.copy(zis, target, StandardCopyOption.REPLACE_EXISTING);
                zis.closeEntry();
            }
            log.info("工作区 zip 已上传并解压: userId={}, agentId={}", userId, agentId);
        } catch (BusinessException e) {
            throw e;
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "解压工作区失败");
        }
    }

    // ==================== System Prompt Files ====================

    private Path getSystemPromptFilesPath(Long userId, Long agentId) {
        return getWorkspaceDir(userId, agentId).resolve(SYSTEM_PROMPT_FILES_META);
    }

    /**
     * 获取已启用的文件列表。
     */
    public List<String> getSystemPromptFiles(Long userId, Long agentId) {
        Path metaPath = getSystemPromptFilesPath(userId, agentId);
        if (!Files.isReadable(metaPath)) {
            return List.of();
        }
        try {
            String json = Files.readString(metaPath, StandardCharsets.UTF_8).trim();
            if (json.isEmpty()) return List.of();
            // 简单 JSON 数组解析：["a.md","b.md"]
            if (json.startsWith("[")) {
                List<String> result = new ArrayList<>();
                // 提取引号内的内容
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("\"([^\"]+)\"").matcher(json);
                while (m.find()) {
                    result.add(m.group(1));
                }
                return result;
            }
            return List.of();
        } catch (IOException e) {
            log.warn("读取 .system-prompt-files 失败", e);
            return List.of();
        }
    }

    /**
     * 更新已启用的文件列表（含顺序）。
     */
    public void setSystemPromptFiles(Long userId, Long agentId, List<String> files) {
        Path metaPath = getSystemPromptFilesPath(userId, agentId);
        try {
            String json = files.stream()
                    .map(f -> "\"" + f.replace("\"", "\\\"") + "\"")
                    .collect(Collectors.joining(",", "[", "]"));
            Files.createDirectories(metaPath.getParent());
            Files.writeString(metaPath, json, StandardCharsets.UTF_8);
            log.info(".system-prompt-files 已更新: {}", files);
        } catch (IOException e) {
            throw new BusinessException(ResultCode.FAIL, "保存 .system-prompt-files 失败");
        }
    }

    // ==================== 工具方法 ====================

    /**
     * 校验文件名：拒绝 .. 和路径分隔符，仅允许 .md 扩展名。
     */
    private String sanitizeMdName(String fileName) {
        if (fileName == null || fileName.isBlank()) {
            throw BusinessException.paramError("文件名不能为空");
        }
        String name = fileName.trim();
        if (name.contains("..")) {
            throw BusinessException.paramError("文件名不能包含 \"..\"");
        }
        if (name.contains("/") || name.contains("\\")) {
            throw BusinessException.paramError("文件名不能包含路径分隔符");
        }
        if (!name.endsWith(MD_EXT)) {
            throw BusinessException.paramError("仅支持 .md 文件");
        }
        return name;
    }

    private void assertFileExists(Path path) {
        if (!Files.isRegularFile(path)) {
            throw BusinessException.notFound("文件", path.getFileName().toString());
        }
    }

    /**
     * 确保路径在限定目录内（防止路径穿越）。
     */
    private void assertWithinDir(Path target, Path baseDir) {
        try {
            Path normalized = target.toRealPath();
            Path base = baseDir.toRealPath();
            if (!normalized.startsWith(base)) {
                throw BusinessException.paramError("路径越界: " + target.getFileName());
            }
        } catch (IOException e) {
            // toRealPath 可能失败（文件尚不存在），fallback 到 normalize
            Path normalized = target.normalize();
            Path base = baseDir.normalize();
            if (!normalized.startsWith(base)) {
                throw BusinessException.paramError("路径越界: " + target.getFileName());
            }
        }
    }

    private MdFileInfo toMdFileInfo(Path filePath) {
        try {
            BasicFileAttributes attrs = Files.readAttributes(filePath, BasicFileAttributes.class);
            String filename = filePath.getFileName().toString();
            String fullPath = filePath.toAbsolutePath().toString().replace("\\", "/");
            long size = attrs.size();
            String createdTime = DT_FMT.format(attrs.creationTime().toInstant());
            String modifiedTime = DT_FMT.format(attrs.lastModifiedTime().toInstant());
            return new MdFileInfo(filename, fullPath, size, createdTime, modifiedTime);
        } catch (IOException e) {
            String filename = filePath.getFileName().toString();
            return new MdFileInfo(filename, filePath.toAbsolutePath().toString(), 0, "", "");
        }
    }

    // ==================== DTO Records ====================

    public record MdFileInfo(String filename, String path, long size,
                             String created_time, String modified_time) {}

    public record MdFileContent(String content) {}
}
