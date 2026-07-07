package com.ailite.service;

import java.nio.file.Path;

/**
 * 存储服务接口
 *
 * 所有上传操作使用文件路径方式，避免大文件OOM问题
 */
public interface StorageService {

    /**
     * 上传文件到对象存储
     *
     * 使用文件路径上传，支持大文件，避免内存溢出
     *
     * @param kbId            知识库ID，用于存储路径前缀
     * @param originalFilename 原始文件名（用于提取扩展名）
     * @param filePath        本地文件路径
     * @param contentType     MIME类型
     * @return 对象存储路径（objectKey）
     */
    String uploadFromFile(Long kbId, String originalFilename, Path filePath, String contentType);

    /**
     * 上传插件 JAR 到对象存储
     * <p>
     * objectKey 格式: mcpplugins/{UUID}.{ext}
     *
     * @param originalFilename 原始文件名（用于提取扩展名）
     * @param filePath        本地文件路径
     * @param contentType     MIME类型
     * @return 对象存储路径（objectKey）
     */
    String uploadPlugin(String originalFilename, Path filePath, String contentType);

    /**
     * 生成预签名访问URL
     *
     * @param objectKey    对象存储路径
     * @param expirySeconds 过期时间（秒）
     * @return 访问URL
     */
    String presignedGetUrl(String objectKey, int expirySeconds);

    /**
     * 删除对象
     *
     * @param objectKey 对象存储路径
     */
    void delete(String objectKey);

    /**
     * 下载对象内容
     *
     * WARNING: 大文件可能导致OOM，建议使用 downloadToTempFile
     *
     * @param objectKey 对象存储路径
     * @return 文件字节内容
     */
    byte[] download(String objectKey);

    /**
     * 下载对象到临时文件 - 避免大文件OOM
     *
     * @param objectKey 对象存储路径
     * @return 临时文件路径（调用方负责删除）
     */
    Path downloadToTempFile(String objectKey);

    /**
     * 上传智能体对话文件到对象存储
     * <p>
     * objectKey 格式: agent-files/{agentId}/{UUID}.{ext}
     *
     * @param agentId         智能体ID
     * @param originalFilename 原始文件名（用于提取扩展名）
     * @param filePath        本地文件路径
     * @param contentType     MIME类型
     * @return 对象存储路径（objectKey）
     */
    String uploadAgentFile(Long agentId, String originalFilename, Path filePath, String contentType);
}