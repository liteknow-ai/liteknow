package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库权限实体
 *
 * 存储知识库的访问权限配置。
 * 支持用户级和角色级权限控制，包括读、写、管理权限。
 */
@Data
@TableName("kb_permission")
public class KbPermission {

    /**
     * 权限ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 知识库ID，关联kb_knowledge_base表
     */
    private Long knowledgeBaseId;

    /**
     * 用户ID，用户级权限
     */
    private Long userId;

    /**
     * 权限角色：owner-所有者，editor-编辑者，viewer-查看者
     */
    private String role;

    /**
     * 空间ID（与knowledgeBaseId相同）
     */
    private Long spaceId;

    /**
     * 系统角色ID，角色级权限
     */
    private Long roleId;

    /**
     * 权限类型：user-用户权限，role-角色权限
     */
    private String permissionType;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 软删除标记：0-正常，1-已删除
     */
    @TableLogic
    private Integer deleted;

    /**
     * 创建者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}