package com.ailite.dto;

import lombok.Data;

import java.util.List;

@Data
public class ChunkUpdateDTO {
    private String content;
    private String status;
    private List<String> keywords;
}
