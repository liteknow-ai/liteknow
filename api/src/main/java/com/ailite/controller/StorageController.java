package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.ResultCode;
import com.ailite.model.vo.BackupRecordVO;
import com.ailite.model.vo.StorageConfigVO;
import com.ailite.service.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.*;
import java.net.URLConnection;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * 存储与备份管理 Controller
 *
 * 功能:
 * 1. 存储配置管理: 查看和配置存储方式
 * 2. 存储统计: 显示存储使用情况
 * 3. 备份管理: 创建、查看、恢复备份
 * 4. 数据清理: 清理无用数据
 * 5. 图片上传: 文档解析提取的图片上传
 */
@Slf4j
@RestController
@RequestMapping("/storage")
@RequiredArgsConstructor
@RequirePermission("document")
public class StorageController {

    private final StorageService storageService;

    @Value("${ailite.upload.path:./uploads}")
    private String uploadPath;

    @Value("${spring.datasource.url}")
    private String datasourceUrl;

    @Value("${ailite.s3.endpoint:}")
    private String s3Endpoint;

    @Value("${ailite.s3.bucket:}")
    private String s3Bucket;

    // 存储配置缓存（模拟，实际应存数据库）
    private Map<String, String> storageConfig = new HashMap<>() {{
        put("storageType", "local");
        put("autoBackup", "true");
        put("backupCycle", "daily");
        put("retentionCount", "7");
        put("fileSizeLimit", "100");
    }};

    /**
     * 获取存储配置信息
     */
    @GetMapping("/config")
    public Result<StorageConfigVO> getStorageConfig() {
        StorageConfigVO vo = new StorageConfigVO();

        String storageType = storageConfig.getOrDefault("storageType", "local");
        vo.setStorageType(storageType);
        vo.setStorageTypeDisplay(getStorageTypeDisplay(storageType));

        if ("local".equals(storageType)) {
            vo.setLocalPath(uploadPath);
            vo.setEndpoint("local");
            vo.setBucket(uploadPath);

            // 计算存储空间
            try {
                Path storageRoot = Paths.get(uploadPath).resolve("storage").normalize();
                File storageDir = storageRoot.toFile();
                if (storageDir.exists()) {
                    long totalSpace = storageDir.getTotalSpace();
                    long freeSpace = storageDir.getFreeSpace();
                    long usedSpace = totalSpace - freeSpace;

                    vo.setTotalSpace(totalSpace);
                    vo.setUsedSpace(usedSpace);
                    vo.setFreeSpace(freeSpace);
                    vo.setUsagePercent(((double) usedSpace / totalSpace) * 100);

                    // 统计文件数量和大小
                    long[] fileStats = countFiles(storageRoot);
                    vo.setDocumentCount(fileStats[0]);
                    vo.setTotalFileSize(fileStats[1]);
                }
            } catch (Exception e) {
                log.error("计算存储空间失败", e);
                // 存储空间计算失败不应阻断整个请求，但需要记录日志
                // 设置默认值避免前端显示异常
                vo.setTotalSpace(0);
                vo.setUsedSpace(0);
                vo.setFreeSpace(0);
                vo.setUsagePercent(0);
                vo.setDocumentCount(0);
                vo.setTotalFileSize(0);
            }

            vo.setStatus("connected");
            vo.setStatusMessage("storage.connected");

        } else if ("s3".equals(storageType) || "minio".equals(storageType)) {
            vo.setEndpoint(s3Endpoint);
            vo.setBucket(s3Bucket);
            vo.setStatus("connected");
            vo.setStatusMessage("storage.connected");
        }

        return Result.success(vo);
    }

    /**
     * 获取存储配置参数
     */
    @GetMapping("/settings")
    public Result<Map<String, String>> getStorageSettings() {
        return Result.success(storageConfig);
    }

    @GetMapping("/**")
    public ResponseEntity<byte[]> downloadObject(HttpServletRequest request) {
        String objectKey = resolveObjectKey(request);
        if (objectKey.isBlank() || objectKey.contains("..") || objectKey.startsWith("/") || objectKey.startsWith("\\")) {
            throw BusinessException.paramError("storage.invalidObjectKey");
        }

        byte[] content = storageService.download(objectKey);
        String contentType = URLConnection.guessContentTypeFromName(objectKey);
        if (contentType == null || contentType.isBlank()) {
            contentType = MediaType.APPLICATION_OCTET_STREAM_VALUE;
        }

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + Paths.get(objectKey).getFileName() + "\"")
                .contentType(MediaType.parseMediaType(contentType))
                .body(content);
    }

    /**
     * 保存存储配置参数
     */
    @PostMapping("/settings")
    @OperationLog("保存存储配置")
    public Result<Void> saveStorageSettings(@RequestBody Map<String, String> settings) {
        storageConfig.putAll(settings);
        log.info("存储配置已更新: {}", settings);
        return Result.success();
    }

    /**
     * 上传图片（通用文件上传接口）
     * 用于文档解析提取的图片存储
     *
     * 使用MultipartFile上传，服务端保存到临时文件后流式上传，避免OOM
     *
     * @param documentId 文档ID，用于存储路径分类
     * @param imageId    图片唯一标识
     * @param file       上传的文件
     * @return 图片访问URL
     */
    @PostMapping("/upload-image")
    public Result<String> uploadImage(
            @RequestParam Long documentId,
            @RequestParam String imageId,
            @RequestParam("file") MultipartFile file) {

        if (file.isEmpty()) {
            throw new BusinessException(ResultCode.BAD_REQUEST, "storage.fileEmpty");
        }

        String originalFilename = file.getOriginalFilename();
        String contentType = file.getContentType();
        if (contentType == null || contentType.isEmpty()) {
            contentType = "application/octet-stream";
        }

        Path tempFile = null;
        try {
            // 保存到临时文件，避免OOM
            String extension = getFileExtension(originalFilename);
            tempFile = Files.createTempFile("upload-", extension);
            file.transferTo(tempFile);

            // 使用文件路径上传
            String objectKey = storageService.uploadFromFile(documentId, originalFilename, tempFile, contentType);

            // 获取访问URL（30天有效）
            String accessUrl = storageService.presignedGetUrl(objectKey, 3600 * 24 * 30);

            long fileSize = Files.size(tempFile);
            log.info("图片上传成功: documentId={}, imageId={}, objectKey={}, size={}",
                    documentId, imageId, objectKey, fileSize);

            return Result.success(accessUrl);

        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.error("图片上传失败: documentId={}, imageId={}", documentId, imageId, e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "storage.imageUploadFailed");
        } finally {
            // 清理临时文件
            if (tempFile != null) {
                try {
                    Files.deleteIfExists(tempFile);
                    log.debug("临时文件已清理: {}", tempFile);
                } catch (Exception e) {
                    log.warn("临时文件清理失败: {}", tempFile, e);
                }
            }
        }
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return ".tmp";
        }
        return filename.substring(filename.lastIndexOf("."));
    }

    private String resolveObjectKey(HttpServletRequest request) {
        String prefix = request.getContextPath() + "/storage/";
        String uri = request.getRequestURI();
        if (!uri.startsWith(prefix)) {
            return "";
        }
        return URLDecoder.decode(uri.substring(prefix.length()), StandardCharsets.UTF_8);
    }

    /**
     * 获取备份记录列表
     */
    @GetMapping("/backups")
    public Result<List<BackupRecordVO>> getBackupList() {
        List<BackupRecordVO> backups = new ArrayList<>();

        // 扫描备份目录
        try {
            Path backupDir = Paths.get(uploadPath).resolve("backups").normalize();
            if (Files.exists(backupDir)) {
                Files.list(backupDir)
                    .filter(Files::isRegularFile)
                    .forEach(path -> {
                        BackupRecordVO vo = new BackupRecordVO();
                        File file = path.toFile();
                        vo.setId(file.getName());
                        vo.setName(file.getName());
                        vo.setType(file.getName().contains("auto") ? "automatic" : "manual");
                        vo.setSize(file.length());
                        vo.setSizeFormatted(formatFileSize(file.length()));
                        vo.setStatus("success");
                        vo.setPath(path.toString());

                        // 从文件名解析创建时间
                        String filename = file.getName();
                        if (filename.contains("_")) {
                            try {
                                String timeStr = filename.substring(filename.lastIndexOf("_") + 1, filename.lastIndexOf("."));
                                vo.setCreatedAt(LocalDateTime.parse(timeStr, DateTimeFormatter.ofPattern("yyyyMMddHHmmss")));
                            } catch (Exception e) {
                                // 时间解析失败不影响整体列表显示，使用默认时间
                                vo.setCreatedAt(LocalDateTime.now());
                            }
                        } else {
                            vo.setCreatedAt(LocalDateTime.now());
                        }
                        backups.add(vo);
                    });
            }
        } catch (Exception e) {
            log.error("扫描备份目录失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "storage.backupListFailed");
        }
        return Result.success(backups);
    }

    /**
     * 创建手动备份
     */
    @PostMapping("/backup")
    @OperationLog("创建数据备份")
    public Result<BackupRecordVO> createBackup(@RequestParam(required = false) String description) {
        BackupRecordVO vo = new BackupRecordVO();

        try {
            String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMddHHmmss"));
            String backupName = "backup_manual_" + timestamp + ".zip";

            Path backupDir = Paths.get(uploadPath).resolve("backups").normalize();
            Files.createDirectories(backupDir);

            Path backupFile = backupDir.resolve(backupName);

            // 实际备份逻辑：将数据库和文件打包
            long backupSize = createActualBackup(backupFile);

            vo.setId(backupName);
            vo.setName(backupName);
            vo.setType("manual");
            vo.setSize(backupSize);
            vo.setSizeFormatted(formatFileSize(backupSize));
            vo.setDescription(description != null ? description : "手动创建备份");
            vo.setCreatedAt(LocalDateTime.now());
            vo.setStatus("success");
            vo.setPath(backupFile.toString());

            log.info("备份创建成功: {}, 大小: {}", backupName, formatFileSize(backupSize));
            return Result.success(vo);
        } catch (Exception e) {
            log.error("备份创建失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "storage.backupCreateFailed");
        }
    }

    /**
     * 执行实际备份操作
     * 将数据库文件和上传文件打包为ZIP
     */
    private long createActualBackup(Path backupFile) throws IOException {
        long totalSize = 0;

        try (ZipOutputStream zos = new ZipOutputStream(new FileOutputStream(backupFile.toFile()))) {
            // 1. 备份SQLite数据库文件
            if (datasourceUrl != null && datasourceUrl.contains("sqlite")) {
                String dbPath = extractDbPath(datasourceUrl);
                if (dbPath != null) {
                    Path dbFile = Paths.get(dbPath);
                    if (Files.exists(dbFile)) {
                        addFileToZip(zos, dbFile, "database/ailite.db");
                        totalSize += dbFile.toFile().length();
                        log.info("已备份数据库文件: {}", dbPath);
                    }
                }
            }

            // 2. 备份uploads目录中的重要文件
            Path uploadsDir = Paths.get(uploadPath).normalize();
            if (Files.exists(uploadsDir)) {
                Path storageDir = uploadsDir.resolve("storage");
                if (Files.exists(storageDir)) {
                    totalSize += addDirectoryToZip(zos, storageDir, "uploads/storage");
                    log.info("已备份上传文件目录");
                }
            }

            // 3. 添加备份元信息
            String metadata = String.format(
                    "backup_time=%s\nbackup_type=manual\nbackup_size=%d\n",
                    LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME),
                    totalSize
            );
            ZipEntry metaEntry = new ZipEntry("backup_metadata.txt");
            zos.putNextEntry(metaEntry);
            zos.write(metadata.getBytes());
            zos.closeEntry();
        }

        return backupFile.toFile().length();
    }

    /**
     * 从SQLite JDBC URL提取数据库文件路径
     */
    private String extractDbPath(String jdbcUrl) {
        if (jdbcUrl == null) return null;
        // jdbc:sqlite:./data/ailite.db 或 jdbc:sqlite:/path/to/db.db
        String prefix = "jdbc:sqlite:";
        if (jdbcUrl.startsWith(prefix)) {
            return jdbcUrl.substring(prefix.length());
        }
        return null;
    }

    /**
     * 将单个文件添加到ZIP
     */
    private void addFileToZip(ZipOutputStream zos, Path file, String entryName) throws IOException {
        ZipEntry entry = new ZipEntry(entryName);
        zos.putNextEntry(entry);
        Files.copy(file, zos);
        zos.closeEntry();
    }

    /**
     * 将目录递归添加到ZIP
     */
    private long addDirectoryToZip(ZipOutputStream zos, Path directory, String baseEntryName) throws IOException {
        long totalSize = 0;
        if (!Files.exists(directory)) return totalSize;

        Files.walk(directory)
                .filter(Files::isRegularFile)
                .forEach(path -> {
                    try {
                        String relativePath = directory.relativize(path).toString();
                        String entryName = baseEntryName + "/" + relativePath.replace('\\', '/');
                        addFileToZip(zos, path, entryName);
                    } catch (IOException e) {
                        log.warn("无法备份文件: {}", path, e);
                    }
                });

        // 计算总大小
        totalSize = Files.walk(directory)
                .filter(Files::isRegularFile)
                .mapToLong(p -> p.toFile().length())
                .sum();

        return totalSize;
    }

    /**
     * 删除备份
     */
    @DeleteMapping("/backup/{id}")
    @OperationLog("删除备份")
    public Result<Void> deleteBackup(@PathVariable String id) {
        try {
            Path backupFile = Paths.get(uploadPath).resolve("backups").resolve(id);

            if (!Files.exists(backupFile)) {
                log.warn("备份文件不存在: {}", id);
                throw new BusinessException(ResultCode.NOT_FOUND, "storage.backupNotFound");
            }

            Files.delete(backupFile);
            log.info("备份删除成功: {}", id);
            return Result.success();
        } catch (Exception e) {
            log.error("备份删除失败: {}", id, e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "storage.backupDeleteFailed");
        }
    }

    /**
     * 获取数据清理统计
     */
    @GetMapping("/cleanup/stats")
    public Result<Map<String, Object>> getCleanupStats() {
        Map<String, Object> stats = new HashMap<>();

        try {
            // 计算临时文件数量和大小
            Path tempDir = Paths.get(uploadPath).resolve("temp").normalize();
            if (Files.exists(tempDir)) {
                long[] tempStats = countFiles(tempDir);
                stats.put("tempFiles", tempStats[0]);
                stats.put("tempFilesSize", tempStats[1]);
            } else {
                stats.put("tempFiles", 0);
                stats.put("tempFilesSize", 0L);
            }

            // 其他可清理项（实际应从数据库查询）
            stats.put("expiredDocuments", 0);
            stats.put("oldVersions", 0);
            stats.put("orphanFiles", 0);
            stats.put("estimatedSize", stats.get("tempFilesSize"));

        } catch (Exception e) {
            log.error("获取清理统计失败", e);
            throw new BusinessException(ResultCode.SYSTEM_ERROR, "storage.cleanupStatsFailed");
        }

        return Result.success(stats);
    }

    /**
     * 执行数据清理
     */
    @PostMapping("/cleanup")
    @OperationLog("执行数据清理")
    public Result<Map<String, Object>> executeCleanup(@RequestBody Map<String, Boolean> options) {
        Map<String, Object> result = new HashMap<>();
        long totalCleaned = 0;
        List<String> errors = new ArrayList<>();

        if (Boolean.TRUE.equals(options.get("tempFiles"))) {
            try {
                totalCleaned += cleanTempFiles();
            } catch (Exception e) {
                log.error("清理临时文件失败", e);
                errors.add("storage.tempCleanFailed");
            }
        }
        if (Boolean.TRUE.equals(options.get("expiredDocuments"))) {
            try {
                totalCleaned += cleanExpiredDocuments();
            } catch (Exception e) {
                log.error("清理过期文档失败", e);
                errors.add("storage.expiredCleanFailed");
            }
        }

        result.put("cleanedSize", totalCleaned);
        result.put("cleanedSizeFormatted", formatFileSize(totalCleaned));
        result.put("cleanedAt", LocalDateTime.now());

        if (!errors.isEmpty()) {
            result.put("errors", errors);
            log.warn("数据清理部分失败: {}", errors);
        }

        log.info("数据清理完成，清理大小: {}", formatFileSize(totalCleaned));

        if (!errors.isEmpty()) {
            return Result.fail("storage.cleanupPartialFailed");
        }
        return Result.success(result);
    }

    // 辅助方法

    private String getStorageTypeDisplay(String type) {
        return "storage." + type + "Storage";
    }

    private long[] countFiles(Path directory) throws Exception {
        long count = 0;
        long totalSize = 0;
        if (Files.exists(directory)) {
            count = Files.walk(directory)
                .filter(Files::isRegularFile)
                .count();
            totalSize = Files.walk(directory)
                .filter(Files::isRegularFile)
                .mapToLong(p -> p.toFile().length())
                .sum();
        }
        return new long[]{count, totalSize};
    }

    private String formatFileSize(long size) {
        if (size < 1024) return size + " B";
        if (size < 1024 * 1024) return (size / 1024) + " KB";
        if (size < 1024 * 1024 * 1024) return (size / (1024 * 1024)) + " MB";
        return (size / (1024 * 1024 * 1024)) + " GB";
    }

    private long cleanTempFiles() throws Exception {
        long cleaned = 0;
        Path tempDir = Paths.get(uploadPath).resolve("temp").normalize();
        if (Files.exists(tempDir)) {
            List<Path> filesToDelete = new ArrayList<>();
            Files.walk(tempDir)
                .filter(Files::isRegularFile)
                .forEach(filesToDelete::add);

            for (Path p : filesToDelete) {
                long size = p.toFile().length();
                Files.delete(p);
                cleaned += size;
            }
        }
        return cleaned;
    }

    private long cleanExpiredDocuments() {
        // 实际实现需要查询数据库删除过期文档
        return 0;
    }
}
