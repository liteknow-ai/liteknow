package com.ailite.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ChunkDTO {
    private Long id;
    private Long documentId;
    private String documentName;
    private String content;
    private Integer chunkIndex;
    private Integer tokenCount;
    private Integer charCount;
    private String status;
    private String vectorId;
    private String metadata;
    private LocalDateTime createdAt;
}
