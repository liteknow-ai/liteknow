package com.ailite.dto;

public record SearchHit(String content, double score, String source, Long documentId) {}
