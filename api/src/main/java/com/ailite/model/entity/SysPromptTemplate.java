package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("sys_prompt_template")
public class SysPromptTemplate {
    private Long id;
    private String code;
    private String name;
    private String displayName;
    private String description;
    private String category;
    /** 模板内容（从 sys_prompt_i18n 加载，不持久化到此表） */
    @TableField(exist = false)
    private String content;
    private String variables;
    private String tags;
    private Integer version;
    private String status;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
