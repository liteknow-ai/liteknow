package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * AI 数字员工实体（原 ai_agent）
 *
 * 存储 AI 数字员工的配置信息，包括角色定义、提示模板、知识库关联等。
 * 员工是基于岗位创建的 AI 实例，可配置知识库和插件。
 */
@Data
@TableName("ai_employee")
public class AiEmployee {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 数字员工名称 */
    private String name;

    /** 员工编号（纯数字短序号，如 1001） */
    private Integer employeeNo;

    /** 角色/类型 */
    private String role;

    /** 数字员工描述 */
    private String description;

    /** 系统提示模板，定义员工行为（DB 列已删除，保留字段兼容旧数据反序列化） */
    @TableField(exist = false)
    private String promptTemplate;

    /** 关联的 sys_prompt_template.code，程序化查找模板 */
    private String promptTemplateCode;

    /** 关联的知识库ID列表，逗号分隔 */
    private String knowledgeSpaceIds;

    /** 头像图标名称（如 Bot、Brain、Zap 等） */
    private String avatar;

    /** 是否启用开场白 */
    private Boolean openingGreetingEnabled;

    /** 欢迎语内容 */
    private String openingWelcome;

    /** 推荐问题列表(JSON) */
    private String openingQuestions;

    /** 是否启用12h推送开场引导 */
    private Boolean pushOpeningGuidance;

    /** 是否启用附件上传 */
    private Boolean attachmentEnabled;

    /** 允许上传的文件类型扩展名列表，逗号分隔 */
    private String attachmentAllowedTypes;

    /** 单个文件最大大小（MB） */
    private Long attachmentMaxSize;

    /** 关联的模型配置 ID */
    private Long modelConfigId;

    /** 所属 AI 岗位 ID（ai_position.id） */
    private Long aiPositionId;

    /** 唯一标识码（DEFAULT=默认Agent，null=普通员工） */
    private String code;

    /** 员工状态：active-活跃，inactive-停用 */
    private String status;

    /** 创建者用户ID */
    private Long creatorId;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}
