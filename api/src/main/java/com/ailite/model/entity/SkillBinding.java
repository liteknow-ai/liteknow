package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * Skill 两级绑定表（替代 mcp_agent_skill）。
 * <p>
 * provenance=enterprise: 全企业可用, user_id 为 NULL, 每个 skill 最多一条
 * provenance=personal:   仅指定 user_id 可用, 每个 (skill_id, user_id) 最多一条
 * <p>
 * 唯一约束由 DB 层 generated column user_id_key + UNIQUE(skill_id, user_id_key) 保证
 * （enterprise 时 user_id_key 折算为 0，多者触发唯一冲突；personal 时 user_id_key=user_id）。
 */
@Data
@TableName("skill_binding")
public class SkillBinding {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;

    /** enterprise / personal */
    private String provenance;

    /** personal 时必填，enterprise 时为 NULL */
    private Long userId;

    /**
     * DB generated column：enterprise 折算为 0，personal 取 user_id。
     * 仅用于唯一索引，应用层不读不写。
     */
    @TableField(exist = false)
    private Long userIdKey;

    private String configJson;

    private Integer isEnabled;

    private Long createdBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
