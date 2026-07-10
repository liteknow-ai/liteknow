package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("skill_git_repo")
public class SkillGitRepo {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 仓库显示名称 */
    private String name;

    /** Git 仓库地址 */
    private String url;

    /** 分支（为空则默认 main） */
    private String branch;

    /** 冲突策略: skip/override/rename（为空则默认 skip） */
    private String conflictStrategy;

    /** 是否启用：1-启用，0-停用 */
    private Integer enabled;

    private String description;

    /** 最近同步状态: success/error */
    private String lastSyncStatus;

    /** 最近同步消息 */
    private String lastSyncMessage;

    /** 最近同步时间 */
    private LocalDateTime lastSyncAt;

    private Long createdBy;
    private Long updatedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
