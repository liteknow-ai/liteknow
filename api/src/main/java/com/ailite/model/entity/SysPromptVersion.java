package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("sys_prompt_version")
public class SysPromptVersion {
    private Long id;
    private Long templateId;
    private Integer version;
    private String content;
    private String variables;
    private Long createdBy;
    private LocalDateTime createdAt;
}
