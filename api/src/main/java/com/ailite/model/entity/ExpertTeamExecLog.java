package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("agent_expert_team_exec_log")
public class ExpertTeamExecLog {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long teamId;
    private Long agentId;
    private String sessionId;
    private String inputText;
    private String outputText;

    /** running / success / failed */
    private String status;

    private String executionMode;
    private Integer stepCount;
    private Integer durationMs;
    private String errorMessage;

    /** 各角色执行时解析到的员工 ID 快照，如 {"采集员": 38, "分析师": 42} */
    private String expertBindings;

    private BigDecimal score;
    private LocalDateTime startedAt;
    private LocalDateTime completedAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
