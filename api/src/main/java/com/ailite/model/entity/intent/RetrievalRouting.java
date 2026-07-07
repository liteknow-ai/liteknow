package com.ailite.model.entity.intent;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 检索路由规则实体 — sys_retrieval_routing 表。
 */
@Data
@TableName("sys_retrieval_routing")
public class RetrievalRouting {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String domain;
    private String scenario;
    private String retrievalLevel;
    private Integer priority;
    private Integer topK;
    private String injectPosition;
    private String l1Hint;
    private Integer negationCheck;
    private String negationAction;
    private String provenance;
    private String state;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
