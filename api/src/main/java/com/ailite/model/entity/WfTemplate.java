package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工作流模板实体
 *
 * 存储自动化工作流的预定义模板，用户可从模板快速创建工作流。
 */
@Data
@TableName("sys_workflow_template")
public class WfTemplate {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String name;

    private String description;

    private String category;

    private String tags;

    /**
     * 默认工作流配置 JSON
     */
    private String config;

    private String prompt;

    private String icon;

    private String iconBg;

    private String iconColor;

    private Integer usageCount;

    private String status;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
