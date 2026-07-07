package com.ailite.dto;

import lombok.Data;

@Data
public class ChunkConfigDTO {
    private String chunkStrategy;
    private Integer chunkSize;
    private Integer overlapSize;
    private String separator;
    private String searchMode;
    private Double similarityThreshold;
    private Integer topK;
    private Boolean enableCleaning;
    private Boolean removeHeadersFooters;
    private Boolean removeEmptyLines;
    private Boolean mergeShortParagraphs;
}
