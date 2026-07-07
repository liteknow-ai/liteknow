package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("sys_prompt_override")
public class SysPromptOverride {
    private Long id;
    private Long templateId;
    private Long agentId;
    private String content;
    private String variables;
    private Integer isEnabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
