package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("skill")
public class Skill {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String name;
    private String displayName;
    private String description;
    private String category;
    private String icon;
    private String promptHint;
    private String executionRules;   // JSON
    private String categoryPath;
    private String tags;             // JSON

    /** 来源: manual/agent/import/system */
    private String provenance;
    private Long createdByAgentId;
    /** draft/published/stale/archived */
    private String state;
    private Long approvedBy;
    private LocalDateTime approvedAt;

    /** 是否置顶(不受自动归档影响) */
    private Integer pinned;
    private LocalDateTime staleAt;
    private LocalDateTime archivedAt;
    private String archiveReason;

    /** 当前版本号 */
    private Integer version;
    private String changelog;

    private Long ownerId;

    /** 是否默认安装到企业(1=新装平台时自动绑定 enterprise) */
    private Integer globalDefault;

    /** 安装次数统计(企业+个人合计) */
    private Integer installCount;

    /** 文件系统工作区路径，相对路径如 skills/{id}/ */
    private String storagePath;

    /** 原始 .skill.zip 在对象存储中的 key */
    private String packageKey;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    // ========== 非持久化字段 ==========

    /** 自动归档前的 JSON 快照 */
    @TableField(exist = false)
    private String snapshotBackup;

    @TableField(exist = false)
    private SkillStats stats;

    public BigDecimal getSuccessRate() {
        return stats != null ? stats.getSuccessRate() : null;
    }
}
