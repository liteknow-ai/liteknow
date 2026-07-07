package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("skill_auto_discovery")
public class SkillAutoDiscovery {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private String sessionId;
    private Long agentId;
    private String triggerType;

    private String discoveredName;
    private String discoveredDesc;
    private String toolSequence;
    private String executionPath;
    private BigDecimal successMetric;

    private Integer draftGenerated;
    private Long draftSkillId;
    private Integer approved;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
