package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("skill_stats")
public class SkillStats {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;

    private Integer useCount;
    private Integer successCount;
    private Integer avgDurationMs;
    private LocalDateTime lastUsedAt;

    private BigDecimal lastEvalScore;
    private Long lastEvalId;
    private LocalDateTime lastEvalAt;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    public BigDecimal getSuccessRate() {
        if (useCount == null || useCount == 0) return null;
        if (successCount == null) return BigDecimal.ZERO;
        return BigDecimal.valueOf(successCount)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(useCount), 2, java.math.RoundingMode.HALF_UP);
    }
}
