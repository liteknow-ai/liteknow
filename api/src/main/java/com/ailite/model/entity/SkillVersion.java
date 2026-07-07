package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("skill_version")
public class SkillVersion {

    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    private Long skillId;
    private Integer version;
    private String snapshotJson;     // 该版本的完整快照 JSON
    private String changelog;
    private Long createdBy;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;
}
