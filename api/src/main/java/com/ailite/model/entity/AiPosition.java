package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * AI 岗位实体（原 ai_agent_template）
 *
 * 定义一种岗位的职责、角色定位、基础 prompt、分类。
 * 系统预置岗位和用户自定义岗位共享此表，通过 isSystem 区分。
 */
@Data
@TableName("ai_position")
public class AiPosition {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 岗位名称 */
    private String name;

    /** 角色/类型 */
    private String role;

    /** 岗位描述 */
    private String description;

    /** 关联的 sys_prompt_template.code，程序化查找模板 */
    private String promptTemplateCode;

    /** 岗位分类：knowledge/support/analyst/it/hr/sales/document/code */
    private String category;

    /** 图标标识 */
    private String icon;

    /** 标签，逗号分隔 */
    private String tags;

    /** 是否启用开场白 */
    private Boolean openingGreetingEnabled;

    /** 欢迎语内容 */
    private String openingWelcome;

    /** 推荐问题列表(JSON) */
    private String openingQuestions;

    /** 是否启用12h推送开场引导 */
    private Boolean pushOpeningGuidance;

    /** 是否系统预置：true-系统预置，false-用户自定义 */
    private Boolean isSystem;

    /** 创建者用户ID，系统预置为null */
    private Long creatorId;

    /** 使用次数统计 */
    private Integer usageCount;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    @TableField(fill = FieldFill.INSERT_UPDATE, exist = false)
    private Long updatedBy;
}
