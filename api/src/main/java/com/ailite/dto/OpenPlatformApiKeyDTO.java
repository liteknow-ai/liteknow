package com.ailite.dto;

import lombok.Data;

import java.time.LocalDateTime;

/**
 * 开放平台API密钥DTO
 */
@Data
public class OpenPlatformApiKeyDTO {

    /**
     * 密钥名称
     */
    private String name;

    /**
     * 是否启用：0-禁用，1-启用
     */
    private Integer enabled;

    /**
     * 过期时间
     */
    private LocalDateTime expireTime;
}