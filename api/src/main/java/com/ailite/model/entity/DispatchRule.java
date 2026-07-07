package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 智能路由规则实体。
 * <p>
 * 管理员配置的意图→目标映射规则，DispatchService 按优先级匹配后路由到对应专家或团队。
 */
@Data
@TableName("sys_dispatch_rule")
public class DispatchRule {

    @TableId(type = IdType.AUTO)
    private Long id;

    /** 优先级（越大越优先） */
    private Integer priority;

    /** 匹配 domain（null=匹配所有） */
    private String domain;

    /** 匹配 scenario（null=匹配 domain 下所有） */
    private String scenario;

    /** 额外关键词，逗号分隔 */
    private String keywords;

    /** 路由目标类型: agent / team */
    private String targetType;

    /** 目标专家ID或团队ID */
    private Long targetId;

    /** 是否为该类别的降级规则 */
    private Boolean fallback;

    /** active / inactive */
    private String status;

    /** 规则说明 */
    private String description;

    private String createdBy;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
