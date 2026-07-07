package com.ailite.service.impl;

import com.ailite.service.StorageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/**
 * 本地文件存储服务 (开发环境)
 *
 * 文件命名策略:
 * - 存储文件名使用 UUID，避免中文乱码和文件名冲突
 * - 数据库中保留原始文件名用于展示
 *
 * objectKey 格式: documents/{kbId}/{UUID}.{ext}
 */
@Slf4j
@Service
@Profile("!prod")
public class LocalStorageServiceImpl implements StorageService {

    private final Path storageRoot;

    public LocalStorageServiceImpl(@Value("${ailite.upload.path}") String uploadPath) {
        this.storageRoot = Paths.get(uploadPath).resolve("storage").normalize();
        try {
            Files.createDirectories(this.storageRoot);
        } catch (IOException e) {
            throw new RuntimeException("无法创建本地存储目录: " + this.storageRoot, e);
        }
        log.info("本地存储初始化, 根目录: {}", this.storageRoot.toAbsolutePath());
    }

    /**
     * 上传文件到本地存储
     * 使用文件路径上传，避免内存占用，支持大文件
     */
    @Override
    public String uploadFromFile(Long kbId, String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = String.format("documents/%d/%s", kbId, uuidFilename);
            Path targetPath = this.storageRoot.resolve(objectKey).normalize();

            Files.createDirectories(targetPath.getParent());
            // 使用文件复制，避免内存占用
            Files.copy(filePath, targetPath, StandardCopyOption.REPLACE_EXISTING);

            long fileSize = Files.size(targetPath);
            log.info("本地存储上传成功: path={}, originalName={}, size={}", targetPath, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("本地存储上传失败: {}", e.getMessage(), e);
            throw new RuntimeException("文件上传到本地存储失败: " + e.getMessage());
        }
    }

    /**
     * 上传插件 JAR 到本地存储
     * objectKey 格式: mcpplugins/{UUID}.{ext}
     */
    @Override
    public String uploadPlugin(String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = "mcpplugins/" + uuidFilename;
            Path targetPath = this.storageRoot.resolve(objectKey).normalize();

            Files.createDirectories(targetPath.getParent());
            Files.copy(filePath, targetPath, StandardCopyOption.REPLACE_EXISTING);

            long fileSize = Files.size(targetPath);
            log.info("插件 JAR 上传成功: path={}, originalName={}, size={}", targetPath, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("插件 JAR 上传失败: {}", e.getMessage(), e);
            throw new RuntimeException("插件 JAR 上传失败: " + e.getMessage());
        }
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return "";
        }
        return filename.substring(filename.lastIndexOf("."));
    }

    @Override
    public String presignedGetUrl(String objectKey, int expirySeconds) {
        return "/api/storage/" + objectKey;
    }

    @Override
    public void delete(String objectKey) {
        try {
            Path targetPath = this.storageRoot.resolve(objectKey).normalize();
            Files.deleteIfExists(targetPath);
            log.info("本地存储删除成功: path={}", targetPath);
        } catch (Exception e) {
            log.warn("本地存储删除文件失败: {}", objectKey, e);
        }
    }

    @Override
    public byte[] download(String objectKey) {
        try {
            Path targetPath = this.storageRoot.resolve(objectKey).normalize();
            if (!Files.exists(targetPath)) {
                throw new RuntimeException("文件不存在: " + objectKey);
            }
            return Files.readAllBytes(targetPath);
        } catch (IOException e) {
            throw new RuntimeException("下载文件失败: " + objectKey, e);
        }
    }

    @Override
    public Path downloadToTempFile(String objectKey) {
        try {
            Path sourcePath = this.storageRoot.resolve(objectKey).normalize();
            if (!Files.exists(sourcePath)) {
                throw new RuntimeException("文件不存在: " + objectKey);
            }

            // 获取文件扩展名
            String extension = "";
            String filename = objectKey;
            if (filename.contains("/")) {
                filename = filename.substring(filename.lastIndexOf('/') + 1);
            }
            if (filename.contains(".")) {
                extension = filename.substring(filename.lastIndexOf("."));
            }

            // 创建临时文件并复制
            Path tempFile = Files.createTempFile("download-", extension);
            Files.copy(sourcePath, tempFile, StandardCopyOption.REPLACE_EXISTING);

            log.info("下载到临时文件成功: objectKey={}, tempPath={}, size={}",
                    objectKey, tempFile, Files.size(tempFile));
            return tempFile;
        } catch (IOException e) {
            throw new RuntimeException("下载文件到临时文件失败: " + objectKey, e);
        }
    }

    /**
     * 上传智能体对话文件到本地存储
     * objectKey 格式: agent-files/{agentId}/{UUID}.{ext}
     */
    @Override
    public String uploadAgentFile(Long agentId, String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = String.format("agent-files/%d/%s", agentId, uuidFilename);
            Path targetPath = this.storageRoot.resolve(objectKey).normalize();

            Files.createDirectories(targetPath.getParent());
            Files.copy(filePath, targetPath, StandardCopyOption.REPLACE_EXISTING);

            long fileSize = Files.size(targetPath);
            log.info("智能体文件上传成功: path={}, originalName={}, size={}", targetPath, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("智能体文件上传失败: {}", e.getMessage(), e);
            throw new RuntimeException("智能体文件上传失败: " + e.getMessage());
        }
    }
}