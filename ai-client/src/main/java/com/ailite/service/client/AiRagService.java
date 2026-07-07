package com.ailite.service.client;

import com.ailite.dto.ChunkItem;
import com.ailite.dto.IndexResult;
import com.ailite.dto.SearchResponse;
import com.ailite.dto.TableBlock;

import java.util.List;

/**
 * RAG 基础设施服务 — 向量检索、嵌入、索引、分块。
 *
 * <p>负责知识库的语义检索、文本向量化、索引管理和文本分块。
 * LLM 对话调用已全部迁移至 Spring AI ChatModel（见 ReActLoopExecutor），
 * 此接口仅保留 Python 端的基础设施操作。
 */
public interface AiRagService {

    // ========================================================================
    // 语义检索
    // ========================================================================

    /**
     * 对指定知识库执行语义检索。
     *
     * @param query            搜索关键词
     * @param knowledgeBaseId  目标知识库 ID
     * @param topK             返回的最大结果数
     * @param searchMode       检索模式（如 "semantic" / "hybrid" / "keyword"）
     * @return 检索结果，包含命中的文档片段列表
     */
    SearchResponse searchKnowledge(String query, Long knowledgeBaseId, int topK, String searchMode);

    /**
     * 对指定知识库执行语义检索，使用默认检索模式。
     *
     * @param query            搜索关键词
     * @param knowledgeBaseId  目标知识库 ID
     * @param topK             返回的最大结果数
     * @return 检索结果，包含命中的文档片段列表
     */
    SearchResponse searchKnowledge(String query, Long knowledgeBaseId, int topK);

    // ========================================================================
    // 向量嵌入
    // ========================================================================

    /**
     * 将文本列表批量转换为向量嵌入。
     *
     * @param texts 待向量化的文本列表
     * @return 每个文本对应的浮点向量，顺序与输入一致
     */
    List<float[]> embedTexts(List<String> texts);

    // ========================================================================
    // 向量索引
    // ========================================================================

    /**
     * 将文档分块结果写入向量索引。
     *
     * @param knowledgeBaseId 知识库 ID
     * @param chunks          文档分块列表
     * @param source          来源标识（如文件名、文档 ID）
     * @return 索引操作结果，包含成功/失败的分块数量
     */
    IndexResult indexChunks(Long knowledgeBaseId, List<ChunkItem> chunks, String source);

    /**
     * 删除指定知识库的全部向量索引。
     *
     * @param knowledgeBaseId 知识库 ID
     */
    void deleteIndex(Long knowledgeBaseId);

    /**
     * 删除指定知识库中特定来源的文档向量。
     *
     * @param knowledgeBaseId 知识库 ID
     * @param source          来源标识（需与 indexChunks 传入的 source 一致）
     */
    void deleteDocumentVectors(Long knowledgeBaseId, String source);

    // ========================================================================
    // 文本分块
    // ========================================================================

    /**
     * 将文本按指定策略分块。
     *
     * @param text           待分块的原始文本
     * @param knowledgeBaseId 知识库 ID（用于读取分块配置）
     * @param chunkStrategy  分块策略（如 "fixed" / "recursive" / "semantic"）
     * @param chunkSize      每块的目标字符数
     * @param chunkOverlap   相邻块之间的重叠字符数
     * @return 分块结果列表
     */
    List<ChunkItem> chunkTexts(String text, String knowledgeBaseId,
                               String chunkStrategy, Integer chunkSize, Integer chunkOverlap);

    /**
     * 将文本按指定策略分块，同时处理表格块。
     *
     * @param text           待分块的原始文本
     * @param knowledgeBaseId 知识库 ID（用于读取分块配置）
     * @param chunkStrategy  分块策略（如 "fixed" / "recursive" / "semantic"）
     * @param chunkSize      每块的目标字符数
     * @param chunkOverlap   相邻块之间的重叠字符数
     * @param tableBlocks    预先识别的表格块列表；分块时会保留表格结构完整
     * @return 分块结果列表
     */
    List<ChunkItem> chunkTexts(String text, String knowledgeBaseId,
                               String chunkStrategy, Integer chunkSize, Integer chunkOverlap,
                               List<TableBlock> tableBlocks);
}
