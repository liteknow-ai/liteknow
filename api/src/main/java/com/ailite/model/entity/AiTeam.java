package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * AI 团队实体（原 agent_expert_team）
 *
 * type=template 时为团队模板：定义岗位协作流程（角色只绑岗位，不绑具体员工）
 * type=team 时为具体团队：从模板创建，每个角色绑定了具体员工
 */
@Data
@TableName("ai_team")
public class AiTeam {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /** 团队名称 */
    private String name;

    /** 团队描述 */
    private String description;

    /** 分类: template=AI团队模板, team=AI团队 */
    private String type;

    /** 来源模板 ID（type=team 时指向创建来源的 ai_team.id） */
    private Long sourceTemplateId;

    private String category;
    private String icon;

    /** 团队配置(JSON): 角色列表/协作模式/执行策略 */
    private String teamConfig;

    /** 执行模式: serial/parallel/hybrid */
    private String executionMode;

    /** 是否可作为路由目标 */
    private Boolean dispatchEnabled;

    /** 路由分类（匹配 IntentResult.domain） */
    private String dispatchCategory;

    /** 是否启用 */
    private Integer isEnabled;

    /** 使用次数 */
    private Integer useCount;

    /** 平均评分 */
    private BigDecimal avgScore;

    private Long createdBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
