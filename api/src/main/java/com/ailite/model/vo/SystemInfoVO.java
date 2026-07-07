package com.ailite.model.vo;

import lombok.Data;

@Data
public class SystemInfoVO {

    // 版本信息
    private String version;
    private String buildTime;
    private String javaVersion;
    private String springVersion;

    // 许可证信息
    private String licenseType;
    private String licenseStatus;
    private String expireDate;

    // 运行环境
    private String osName;
    private String osVersion;
    private String osArch;
    private String hostname;
    private long uptimeMillis;
    private String uptimeFormatted;

    // 统计数据
    private long userCount;
    private long knowledgeBaseCount;
    private long documentCount;
    private long conversationCount;
    private long agentCount;

    // 系统资源
    private double cpuUsage;
    private int cpuCores;
    private double memoryUsage;
    private long memoryTotal;
    private long memoryUsed;
    private double diskUsage;
    private long diskTotal;
    private long diskUsed;

    // 数据库信息
    private String databaseType;
    private String databaseVersion;
    private String databaseStatus;

    // 存储信息
    private String storageType;
    private String storageStatus;
}