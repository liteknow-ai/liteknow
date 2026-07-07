package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 微调训练数据集实体
 *
 * 存储微调训练使用的数据集信息。
 * 支持JSON/JSONL格式数据集，用于LoRA/QLoRA微调训练。
 */
@Data
@TableName("ft_dataset")
public class FtDataset {

    /**
     * 数据集ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 数据集名称
     */
    private String name;

    /**
     * 数据集描述
     */
    private String description;

    /**
     * 文件存储路径
     */
    private String filePath;

    /**
     * 数据条数统计
     */
    private Integer dataCount;

    /**
     * 数据格式：json/jsonl
     */
    private String format;

    /**
     * 所属用户ID
     */
    private Long userId;

    /**
     * 数据集状态：0-待验证，1-可用，2-有错误
     */
    private Integer status;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 更新时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    /**
     * 创建者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}