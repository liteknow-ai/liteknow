package com.ailite.model.vo;

import lombok.Data;

import java.util.List;

@Data
public class StorageConfigVO {

    // 存储类型
    private String storageType;
    private String storageTypeDisplay;

    // 存储配置
    private String endpoint;
    private String bucket;
    private String accessKey;
    private String secretKey;
    private String localPath;

    // 存储统计
    private long totalSpace;
    private long usedSpace;
    private long freeSpace;
    private double usagePercent;

    // 文件统计
    private long documentCount;
    private long totalFileSize;

    // 状态
    private String status;
    private String statusMessage;
}