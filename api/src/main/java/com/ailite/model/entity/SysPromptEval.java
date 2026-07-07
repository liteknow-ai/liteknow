package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@TableName("sys_prompt_eval")
public class SysPromptEval {
    private Long id;
    private Long templateId;
    private Integer version;
    private String inputText;
    private String outputText;
    private BigDecimal score;
    private String feedback;
    private Long createdBy;
    private LocalDateTime createdAt;
}
