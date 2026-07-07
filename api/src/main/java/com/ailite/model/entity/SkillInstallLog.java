package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Skill 安装操作日志 + 本地审批占位表。
 * <p>
 * action 取值：install / uninstall / config_change / submit_review / approve / reject
 * status 取值：pending / approved / rejected（仅 submit_review 用，其它固定 pending）
 */
@Data
@TableName("skill_install_log")
public class SkillInstallLog {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;

    /** enterprise / personal */
    private String provenance;

    private Long userId;

    /** install / uninstall / config_change / submit_review / approve / reject */
    private String action;

    /** pending / approved / rejected */
    private String status;

    private String detail;

    private String reviewComment;

    private Long reviewerId;

    private LocalDateTime reviewedAt;

    private Long operatedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
