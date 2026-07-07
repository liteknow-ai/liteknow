package com.ailite.service;

import java.util.Map;

/**
 * 分块服务 - 仅作为数据载体和 token 估算器
 *
 * 注意：文本分块逻辑已完全移至 ai-service，提供更强大的能力：
 * - 智能分割（表格感知、标题继承）
 * - 溯源元数据（document_name, update_time, heading, heading_context）
 * - 多种策略（smart/table/semantic）
 *
 * 此接口仅保留：
 * - ChunkResult: 分块结果数据载体（由 ai-service 返回）
 * - estimateTokens: Token 估算（用于数据库统计）
 */
public interface ChunkService {

    /**
     * 分块结果数据类
     * 由 ai-service 返回，包含内容、索引、字符数、Token数和元数据
     */
    record ChunkResult(
        String content,
        int chunkIndex,
        int charCount,
        int tokenCount,
        Map<String, Object> metadata
    ) {}

    /**
     * 估算文本 Token 数量
     * 中文 ~1.5 字符/token，英文 ~4 字符/token
     *
     * @param text 待估算的文本
     * @return Token 数量
     */
    int estimateTokens(String text);
}