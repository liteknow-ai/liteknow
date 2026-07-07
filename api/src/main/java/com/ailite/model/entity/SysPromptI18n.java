package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("sys_prompt_i18n")
public class SysPromptI18n {
    private Long id;
    private Long templateId;
    private String locale;
    private String content;
    private LocalDateTime createdAt;
}
