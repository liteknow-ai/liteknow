package com.ailite.service.impl;

import com.ailite.service.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;

/**
 * S3 对象存储服务 (生产环境)
 *
 * 文件命名策略:
 * - 存储文件名使用 UUID，避免中文乱码和文件名冲突
 * - 数据库中保留原始文件名用于展示
 *
 * objectKey 格式: documents/{kbId}/{UUID}.{ext}
 */
@Slf4j
@Service
@Profile("prod")
@RequiredArgsConstructor
public class S3StorageServiceImpl implements StorageService {

    private final S3Client s3Client;
    private final String s3Bucket;

    /**
     * 上传文件到 S3 存储
     * 使用文件路径上传，避免内存占用，支持大文件
     */
    @Override
    public String uploadFromFile(Long kbId, String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = String.format("documents/%d/%s", kbId, uuidFilename);

            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .contentType(contentType != null ? contentType : "application/octet-stream")
                    .build();

            // 使用文件路径上传，避免内存占用
            s3Client.putObject(request, RequestBody.fromFile(filePath));

            long fileSize = java.nio.file.Files.size(filePath);
            log.info("S3 upload success: bucket={}, key={}, originalName={}, size={}", s3Bucket, objectKey, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("S3 upload failed: {}", e.getMessage(), e);
            throw new RuntimeException("文件上传到对象存储失败: " + e.getMessage());
        }
    }

    /**
     * 上传插件 JAR 到 S3 存储
     * objectKey 格式: mcpplugins/{UUID}.{ext}
     */
    @Override
    public String uploadPlugin(String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = "mcpplugins/" + uuidFilename;

            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .contentType(contentType != null ? contentType : "application/java-archive")
                    .build();

            s3Client.putObject(request, RequestBody.fromFile(filePath));

            long fileSize = java.nio.file.Files.size(filePath);
            log.info("插件 JAR S3 上传成功: bucket={}, key={}, originalName={}, size={}", s3Bucket, objectKey, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("插件 JAR S3 上传失败: {}", e.getMessage(), e);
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
        try (S3Presigner presigner = S3Presigner.builder()
                .endpointOverride(s3Client.serviceClientConfiguration().endpointOverride().orElse(null))
                .region(s3Client.serviceClientConfiguration().region())
                .credentialsProvider(s3Client.serviceClientConfiguration().credentialsProvider())
                .build()) {

            GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                    .getObjectRequest(b -> b.bucket(s3Bucket).key(objectKey))
                    .signatureDuration(Duration.ofSeconds(expirySeconds))
                    .build();

            return presigner.presignGetObject(presignRequest).url().toString();
        } catch (Exception e) {
            log.error("S3 presigned URL failed: {}", e.getMessage(), e);
            throw new RuntimeException("生成文件访问链接失败: " + e.getMessage());
        }
    }

    @Override
    public void delete(String objectKey) {
        try {
            DeleteObjectRequest request = DeleteObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .build();

            s3Client.deleteObject(request);
            log.info("S3 delete success: bucket={}, key={}", s3Bucket, objectKey);
        } catch (Exception e) {
            log.error("S3 delete failed: {}", e.getMessage(), e);
            throw new RuntimeException("删除文件失败: " + e.getMessage());
        }
    }

    @Override
    public byte[] download(String objectKey) {
        try {
            GetObjectRequest request = GetObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .build();

            return s3Client.getObjectAsBytes(request).asByteArray();
        } catch (Exception e) {
            log.error("S3 download failed: {}", e.getMessage(), e);
            throw new RuntimeException("下载文件失败: " + e.getMessage());
        }
    }

    @Override
    public Path downloadToTempFile(String objectKey) {
        try {
            // 获取文件扩展名
            String extension = "";
            String filename = objectKey;
            if (filename.contains("/")) {
                filename = filename.substring(filename.lastIndexOf('/') + 1);
            }
            if (filename.contains(".")) {
                extension = filename.substring(filename.lastIndexOf("."));
            }

            // 创建临时文件
            Path tempFile = java.nio.file.Files.createTempFile("download-", extension);

            GetObjectRequest request = GetObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .build();

            // 使用流式下载到文件，避免内存占用
            s3Client.getObject(request, software.amazon.awssdk.core.sync.ResponseTransformer.toFile(tempFile));

            log.info("S3下载到临时文件成功: objectKey={}, tempPath={}, size={}",
                    objectKey, tempFile, java.nio.file.Files.size(tempFile));
            return tempFile;
        } catch (Exception e) {
            log.error("S3下载到临时文件失败: {}", e.getMessage(), e);
            throw new RuntimeException("下载文件到临时文件失败: " + e.getMessage());
        }
    }

    /**
     * 上传智能体对话文件到 S3 存储
     * objectKey 格式: agent-files/{agentId}/{UUID}.{ext}
     */
    @Override
    public String uploadAgentFile(Long agentId, String originalFilename, Path filePath, String contentType) {
        try {
            String extension = getFileExtension(originalFilename);
            String uuidFilename = UUID.randomUUID().toString() + extension;
            String objectKey = String.format("agent-files/%d/%s", agentId, uuidFilename);

            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(s3Bucket)
                    .key(objectKey)
                    .contentType(contentType != null ? contentType : "application/octet-stream")
                    .build();

            s3Client.putObject(request, RequestBody.fromFile(filePath));

            long fileSize = java.nio.file.Files.size(filePath);
            log.info("智能体文件 S3 上传成功: bucket={}, key={}, originalName={}, size={}", s3Bucket, objectKey, originalFilename, fileSize);
            return objectKey;
        } catch (Exception e) {
            log.error("智能体文件 S3 上传失败: {}", e.getMessage(), e);
            throw new RuntimeException("智能体文件上传失败: " + e.getMessage());
        }
    }
}