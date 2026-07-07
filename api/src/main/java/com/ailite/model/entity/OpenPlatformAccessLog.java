package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 开放平台访问日志实体
 *
 * 记录第三方平台访问的详细日志，包括用户信息、操作内容、
 * 响应结果等，用于审计追溯和安全分析。
 */
@Data
@TableName("open_platform_access_log")
public class OpenPlatformAccessLog {

    /**
     * 日志ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 访问时间
     */
    private LocalDateTime accessTime;

    /**
     * 来源平台：feishu-飞书，wecom-企业微信，wechat-微信
     */
    private String platform;

    /**
     * 用户类型：internal-内部员工，external-外部客户
     */
    private String userType;

    /**
     * 用户ID（平台侧ID）
     */
    private String userId;

    /**
     * 用户名称
     */
    private String userName;

    /**
     * 来源IP地址
     */
    private String sourceIp;

    /**
     * 操作类型：chat-智能对话，knowledge_query-知识检索，
     * workflow_trigger-流程触发，agent_call-智能体调用，data_query-数据查询
     */
    private String action;

    /**
     * 访问资源ID
     */
    private String resourceId;

    /**
     * 访问资源名称
     */
    private String resourceName;

    /**
     * 请求内容
     */
    private String requestContent;

    /**
     * 响应内容
     */
    private String responseContent;

    /**
     * 执行状态：success-成功，error-失败，blocked-已拦截
     */
    private String status;

    /**
     * 执行耗时（毫秒）
     */
    private Long duration;

    /**
     * 调用的工具列表（JSON数组）
     */
    private String toolsCalled;

    /**
     * 是否涉及敏感信息：0-否，1-是
     */
    private Integer isSensitive;

    /**
     * 检测到的敏感词列表（JSON数组）
     */
    private String sensitiveWords;

    /**
     * API密钥ID
     */
    private Long apiKeyId;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}