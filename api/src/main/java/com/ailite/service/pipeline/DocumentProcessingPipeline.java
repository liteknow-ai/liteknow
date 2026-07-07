package com.ailite.service.pipeline;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.ExternalServiceException;
import com.ailite.mapper.KbChunkMapper;
import com.ailite.mapper.KbDocumentMapper;
import com.ailite.mapper.KbKnowledgeBaseMapper;
import com.ailite.model.entity.KbChunk;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbDocumentJob;
import com.ailite.model.entity.KbKnowledgeBase;
import com.ailite.service.ChunkService;
import com.ailite.service.DocumentJobService;
import com.ailite.service.StorageService;
import com.ailite.service.client.AiServiceClient;
import com.ailite.dto.ChunkItem;
import com.ailite.dto.ParseWithTablesResult;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 文档处理流水线 - 核心文档向量化处理组件
 *
 * 处理流程 (6个阶段):
 * 1. 从 S3/本地存储下载文件 (0-10%)
 * 2. 使用 AI 服务解析文档，保留表格结构 (10-40%)
 * 3. 按知识库配置进行文本分块 (40-60%)
 * 4. 通过 AI 服务生成向量嵌入 (60-90%)
 * 5. 存储分块数据到数据库 (90-95%)
 * 6. 向量索引到 Milvus/ChromaDB (95-100%)
 *
 * 支持的文档格式: PDF, Word, Excel, PPT, Markdown, CSV, HTML, RTF, TXT
 *
 * 注意：所有步骤均依赖 AI 服务，失败时不降级，等待下次 job 重试
 *
 * @see ChunkService 文本分块服务（仅用于 token 估算）
 * @see AiServiceClient AI 向量嵌入服务
 * @see StorageService 文件存储服务 (S3/本地)
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DocumentProcessingPipeline {

    private final StorageService storageService;
    private final ChunkService chunkService;
    private final AiServiceClient aiServiceClient;
    private final KbDocumentMapper documentMapper;
    private final KbKnowledgeBaseMapper knowledgeBaseMapper;
    private final KbChunkMapper chunkMapper;
    private final DocumentJobService jobService;

    @Value("${ailite.job.timeout-minutes:30}")
    private int timeoutMinutes;

    /**
     * 文档分块处理批次大小 - 控制内存中同时存留的向量数
     * 每批处理完立即embed+store+释放，避免全量向量驻留内存
     */
    private static final int BATCH_SIZE = 50;

    /**
     * 处理单个文档任务 - 完整流水线执行（分批处理防OOM）
     *
     * 流水线步骤（简化版）:
     * Step 1: 从存储服务下载文件到临时文件（避免OOM）
     * Step 2: 调用AI服务解析+自动分块（AI服务内部判断文档类型）
     * Step 3-5: 分批处理（每批embed+store+index+释放，避免全量向量驻留内存）
     *
     * 核心设计：
     * - Java端只上传文档，不关心分块策略
     * - AI服务自动判断：.docx/.pdf/.md→结构化分块，其他→SMART策略
     * - 所有分块结果统一携带元数据
     * - 使用临时文件处理大文档，避免内存溢出
     * - 分块按批处理，每批embed+store后立即释放向量内存
     *
     * @param job 文档处理任务，包含文档ID、知识库ID、文件路径
     * @throws Exception 任一步骤失败抛出异常
     */
    public void process(KbDocumentJob job) throws Exception {
        KbDocument document = documentMapper.selectById(job.getDocumentId());
        if (document == null) {
            throw new BusinessException(ResultCode.DOCUMENT_NOT_FOUND, "文档ID: " + job.getDocumentId());
        }

        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(job.getKnowledgeBaseId());
        if (kb == null) {
            throw new BusinessException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND, "知识库ID: " + job.getKnowledgeBaseId());
        }

        // 检查是否已有分块（服务重启恢复场景）
        long existingChunkCount = chunkMapper.selectCount(
                new LambdaQueryWrapper<KbChunk>()
                        .eq(KbChunk::getDocumentId, document.getId()));
        if (existingChunkCount > 0) {
            log.info("Pipeline resuming: {} existing chunks for documentId={}, skipping download+parse",
                    existingChunkCount, document.getId());
            jobService.updateProgress(job.getId(), 40, "从已有分块恢复，共 " + existingChunkCount + " 个分块");

            List<KbChunk> existingChunks = chunkMapper.selectList(
                    new LambdaQueryWrapper<KbChunk>()
                            .eq(KbChunk::getDocumentId, document.getId())
                            .orderByAsc(KbChunk::getChunkIndex));

            List<ChunkService.ChunkResult> allChunks = existingChunks.stream()
                    .map(c -> new ChunkService.ChunkResult(
                            c.getContent() != null ? c.getContent() : "",
                            c.getChunkIndex(),
                            c.getContent() != null ? c.getContent().length() : 0,
                            c.getTokenCount() != null ? c.getTokenCount() : 0,
                            new HashMap<>()
                    ))
                    .toList();

            processVectorization(document, kb, allChunks, job);
            return;
        }

        // 检查是否已取消
        checkNotCancelled(job);

        // 使用临时文件处理大文档，避免OOM
        java.nio.file.Path tempFile = null;

        try {
            // Step 1: Download from S3 to temp file (0-10%)
            log.info("Pipeline step 1: downloading from S3 to temp file, key={}", job.getFileKey());
            jobService.updateProgress(job.getId(), 2, "正在下载文件...");
            tempFile = storageService.downloadToTempFile(job.getFileKey());
            jobService.updateProgress(job.getId(), 10, "文件下载完成");
            log.info("Pipeline step 1 complete: tempFile={}, size={}", tempFile, java.nio.file.Files.size(tempFile));

            checkNotCancelled(job);

            // Step 2: Parse + Chunk via AI service (async callback mode, 10-60%)
            log.info("Pipeline step 2: parse+chunk via AI service (async, file={})", document.getName());
            jobService.updateProgress(job.getId(), 12, "正在提交解析任务...");
            // 使用异步解析模式：提交后 Python 立即返回，解析完成通过回调通知
            // 超时时间 = 任务超时时间（默认 30 分钟）
            long parseTimeoutMs = timeoutMinutes * 60 * 1000L;
            ParseWithTablesResult parseResult = aiServiceClient.parseDocumentFromFileAsync(
                    tempFile, document.getName(), document.getId(), parseTimeoutMs);

            // 直接使用AI服务返回的分块结果（无论结构化/非结构化）
            jobService.updateProgress(job.getId(), 40, "正在拆分文本分块...");
            List<ChunkService.ChunkResult> allChunks = convertChunks(parseResult.getChunks());
            if (allChunks.isEmpty()) {
                throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
                        "文档分块失败，请检查文档内容是否有效。文档: " + document.getName());
            }
            jobService.updateProgress(job.getId(), 60, "分块完成，共 " + allChunks.size() + " 个分块");

            log.info("分块完成: {} chunks, strategy={}", allChunks.size(), parseResult.getChunkStrategyUsed());

            checkNotCancelled(job);

            processVectorization(document, kb, allChunks, job);

        } finally {
            // 清理临时文件
            if (tempFile != null) {
                try {
                    java.nio.file.Files.deleteIfExists(tempFile);
                    log.info("清理临时文件: {}", tempFile);
                } catch (Exception e) {
                    log.warn("临时文件清理失败: {}", tempFile, e);
                }
            }
        }
    }

    /**
     * 向量化处理：嵌入 → 存储 → 索引
     *
     * 从已有分块恢复时直接调用此方法，跳过 download+parse 阶段。
     */
    private void processVectorization(
            KbDocument document,
            KbKnowledgeBase kb,
            List<ChunkService.ChunkResult> allChunks,
            KbDocumentJob job) throws Exception {

        // 先删除已有分块（支持重新处理），只执行一次
        chunkMapper.delete(new LambdaQueryWrapper<KbChunk>()
                .eq(KbChunk::getDocumentId, document.getId()));

        int totalChunks = allChunks.size();
        int totalBatches = (totalChunks + BATCH_SIZE - 1) / BATCH_SIZE;

        for (int batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
            checkNotCancelled(job);
            int start = batchIndex * BATCH_SIZE;
            int end = Math.min(start + BATCH_SIZE, totalChunks);
            List<ChunkService.ChunkResult> batch = allChunks.subList(start, end);

            long batchStartTime = System.currentTimeMillis();

            // 进度：从65%到95%，按批次均匀分配
            int progressStart = 65;
            int progressRange = 30;
            int batchProgress = progressStart + (batchIndex * progressRange / totalBatches);

            log.info("Pipeline batch {}/{}: processing {} chunks (indices {}-{})",
                    batchIndex + 1, totalBatches, batch.size(), start, end - 1);
            jobService.updateProgress(job.getId(), batchProgress,
                    String.format("正在处理批次 %d/%d (%d个分块)", batchIndex + 1, totalBatches, batch.size()));

            // Step 3: Embed batch (vectors只在当前批次存活)
            List<String> batchTexts = batch.stream()
                    .map(ChunkService.ChunkResult::content)
                    .toList();
            List<float[]> batchVectors = embedChunks(batchTexts);

            int embedProgress = batchProgress + (progressRange / totalBatches / 2);
            jobService.updateProgress(job.getId(), embedProgress,
                    String.format("批次 %d/%d 嵌入完成", batchIndex + 1, totalBatches));

            // Step 4: Store batch in database
            for (int j = 0; j < batch.size(); j++) {
                ChunkService.ChunkResult result = batch.get(j);
                KbChunk chunk = new KbChunk();
                chunk.setDocumentId(document.getId());
                chunk.setKnowledgeBaseId(kb.getId());
                chunk.setContent(result.content());
                chunk.setChunkIndex(result.chunkIndex());
                chunk.setTokenCount(result.tokenCount());
                chunk.setVectorId(UUID.randomUUID().toString());
                chunk.setStatus("active");
                chunkMapper.insert(chunk);
            }

            // Step 5: Index batch in vector store
            List<ChunkItem> chunkDataList = new ArrayList<>();
            for (ChunkService.ChunkResult chunk : batch) {
                chunkDataList.add(new ChunkItem(
                        chunk.content(),
                        chunk.chunkIndex(),
                        String.valueOf(kb.getId()),
                        String.valueOf(document.getId()),
                        document.getName()
                ));
            }
            aiServiceClient.indexChunks(kb.getId(), chunkDataList, String.valueOf(document.getId()));

            long batchElapsed = System.currentTimeMillis() - batchStartTime;
            log.info("Pipeline batch {}/{} complete: {} chunks in {}ms",
                    batchIndex + 1, totalBatches, batch.size(), batchElapsed);

            // batchVectors 出作用域，GC可回收
        }

        // 显式释放全部分块引用，辅助GC
        allChunks.clear();

        jobService.updateProgress(job.getId(), 95, "向量索引构建完成");

        // Update document status
        document.setParseStatus(2); // completed
        document.setChunkCount(totalChunks);
        documentMapper.updateById(document);

        jobService.updateProgress(job.getId(), 100, "处理完成");

        log.info("Pipeline complete: documentId={}, chunks={}",
                document.getId(), totalChunks);
    }

    /**
     * 转换AI服务分块结果为 ChunkResult
     *
     * @param chunks AI服务返回的分块列表
     * @return ChunkResult 列表
     */
    private List<ChunkService.ChunkResult> convertChunks(List<Map<String, Object>> chunks) {
        if (chunks == null || chunks.isEmpty()) {
            return new ArrayList<>();
        }

        List<ChunkService.ChunkResult> results = new ArrayList<>();
        for (Map<String, Object> chunk : chunks) {
            String content = (String) chunk.get("content");
            int chunkIndex = chunk.containsKey("chunk_index") ? ((Number) chunk.get("chunk_index")).intValue() : results.size();
            int charCount = content != null ? content.length() : 0;
            int tokenCount = chunkService.estimateTokens(content != null ? content : "");

            // 保留AI服务返回的完整metadata
            // 结构化文档: title, title_level, title_path, parent_titles
            // 非结构化文档: heading, heading_context, strategy
            Map<String, Object> metadata = new HashMap<>();
            if (chunk.containsKey("metadata") && chunk.get("metadata") instanceof Map) {
                @SuppressWarnings("unchecked")
                Map<String, Object> aiMetadata = (Map<String, Object>) chunk.get("metadata");
                metadata.putAll(aiMetadata);
            }

            results.add(new ChunkService.ChunkResult(
                    content != null ? content : "",
                    chunkIndex,
                    charCount,
                    tokenCount,
                    metadata
            ));
        }
        log.info("转换分块完成: {} chunks, 已保留AI服务元数据", results.size());
        return results;
    }

    /**
     * 检查任务是否已被取消，若取消则抛异常终止处理
     */
    private void checkNotCancelled(KbDocumentJob job) {
        if (!jobService.isJobProcessing(job.getId())) {
            log.warn("Job cancelled/interrupted, stopping pipeline: jobId={}", job.getId());
            throw new JobCancelledException("任务已被取消，终止处理");
        }
    }

    /**
     * 任务已取消异常 - 内部使用，不触发重试
     */
    private static class JobCancelledException extends RuntimeException {
        public JobCancelledException(String message) {
            super(message);
        }
    }

    /**
     * 调用 AI 服务生成向量嵌入
     * 使用 bge-small-zh-v1.5 模型 (384维)
     *
     * 注意：失败时抛出异常
     */
    private List<float[]> embedChunks(List<String> texts) {
        if (texts.isEmpty()) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "待嵌入文本列表为空，请先完成文档分块");
        }
        List<float[]> vectors = aiServiceClient.embedTexts(texts);
        log.debug("向量嵌入完成: {} vectors, dim={}", vectors.size(), vectors.isEmpty() ? 0 : vectors.get(0).length);
        return vectors;
    }
}