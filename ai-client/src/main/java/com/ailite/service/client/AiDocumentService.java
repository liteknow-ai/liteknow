package com.ailite.service.client;

import com.ailite.dto.ParseWithTablesResult;

/**
 * 文档解析服务 — 涵盖 OCR 解析、保留表格结构的文档解析、以及大文档异步轮询解析。
 */
public interface AiDocumentService {

    /**
     * OCR 文档解析 — 对图片类文档执行 OCR 提取文字。
     */
    String parseDocumentWithOCR(byte[] fileBytes, String fileName, String contentType);

    /**
     * 解析文档并保留表格结构 — 适用于 PDF/Word 等复杂文档。
     * 返回分块结果（含表格块），AI 服务自动判断分块策略。
     */
    ParseWithTablesResult parseDocumentWithTables(byte[] fileBytes, String fileName, Long documentId);

    /**
     * 解析文档（文件路径版）— 避免大文件 OOM，直接从路径读取。
     */
    ParseWithTablesResult parseDocumentFromFile(java.nio.file.Path filePath, String fileName, Long documentId);

    /**
     * 异步解析文档 + 自动分块（轮询模式）。
     * 适用于大文档，提交任务后轮询 AI 服务获取解析结果。
     */
    ParseWithTablesResult parseDocumentFromFileAsync(
            java.nio.file.Path filePath, String fileName, Long documentId, long timeoutMs);

    /**
     * 判断文件名是否需要走 OCR 解析。
     */
    boolean needsOCR(String fileName);
}
