package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 知识库召回测试历史实体
 *
 * 存储知识库召回测试的历史记录。
 * 用于评估检索效果，支持人工评分和问题标注。
 */
@Data
@TableName("kb_recall_history")
public class KbRecallHistory {

    /**
     * 记录ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 测试查询语句
     */
    private String query;

    /**
     * 知识库ID
     */
    private Long spaceId;

    /**
     * 知识库名称
     */
    private String spaceName;

    /**
     * 返回结果数量(top_k)
     */
    private Integer topK;

    /**
     * 检索类型：semantic-语义检索，keyword-关键词检索，hybrid-混合检索
     */
    private String retrieveType;

    /**
     * 检索结果JSON
     */
    private String resultsJson;

    /**
     * 人工评分：good/bad/partial
     */
    private String rating;

    /**
     * 问题标注，JSON格式
     */
    private String issues;

    /**
     * 备注
     */
    private String notes;

    /**
     * 检索耗时（毫秒）
     */
    private Integer duration;

    /**
     * 创建者用户ID
     */
    private Long createdBy;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}