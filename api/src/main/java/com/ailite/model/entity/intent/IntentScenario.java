package com.ailite.model.entity.intent;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 意图场景定义实体 — sys_intent_scenario 表。
 */
@Data
@TableName("sys_intent_scenario")
public class IntentScenario {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String domain;
    private String scenario;
    private String displayName;
    private String description;

    /** JSON 数组字符串 */
    private String keywordsMust;
    private String keywordsShould;
    private String keywordsExclude;

    private Integer keywordThreshold;
    private String exampleQueries;
    private String matchStrategy;
    private Double minConfidence;
    private String provenance;
    private String state;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
