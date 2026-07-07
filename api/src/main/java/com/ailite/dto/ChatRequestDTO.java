package com.ailite.dto;

import lombok.Data;

@Data
public class ChatRequestDTO {

    private Long conversationId;

    private String content;

    private Long knowledgeBaseId;
}
