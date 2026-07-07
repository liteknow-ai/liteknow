package com.ailite.dto;

import lombok.Data;

import java.util.List;

/**
 * 对外能力 DTO
 */
@Data
public class OpenExternalCapabilityDTO {

    /**
     * 能力类型：agent-智能体，knowledge-知识库，workflow-工作流
     */
    private String type;

    /**
     * 对外服务名称
     */
    private String name;

    /**
     * 对外服务描述
     */
    private String description;

    /**
     * 源资源ID
     */
    private Long sourceId;

    /**
     * 发布渠道列表
     */
    private List<String> channels;

    /**
     * 是否允许匿名访问：0-否，1-是
     */
    private Integer allowAnonymous;

    /**
     * 速率限制（次/分钟）
     */
    private Integer rateLimit;

    /**
     * 响应模式：sync-同步，async-异步
     */
    private String responseMode;

    /**
     * 超时时间（秒）
     */
    private Integer timeout;
}
