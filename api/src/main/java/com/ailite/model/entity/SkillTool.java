package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("skill_tool")
public class SkillTool {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private Long toolId;
    private Integer sortOrder;
    private Integer isRequired;
    private String usageHint;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
