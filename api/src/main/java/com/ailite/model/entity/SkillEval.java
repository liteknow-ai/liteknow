package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("skill_eval")
public class SkillEval {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private String evalType;

    private BigDecimal accuracyScore;
    private BigDecimal completenessScore;
    private BigDecimal relevanceScore;
    private BigDecimal efficiencyScore;
    private BigDecimal overallScore;

    private String issues;
    private String suggestions;
    private String evalContext;
    private Long evaluatedBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
