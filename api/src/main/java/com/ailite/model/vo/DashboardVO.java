package com.ailite.model.vo;

import lombok.Data;

@Data
public class DashboardVO {

    private Long userCount;
    private Long knowledgeBaseCount;
    private Long documentCount;
    private Long conversationCount;
    private Long finetuneTaskCount;
    private double cpuUsage;
    private double memoryUsage;
    private double diskUsage;
}
