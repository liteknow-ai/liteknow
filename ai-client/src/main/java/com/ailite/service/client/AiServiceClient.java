package com.ailite.service.client;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.ExternalServiceException;
import com.ailite.dto.*;
import com.ailite.interceptor.LoggingInterceptor;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.util.*;

/**
 * AI 服务 HTTP 客户端 - 后端与 Python AI 服务的通信桥梁
 *
 * 主要功能:
 * 1. 向量嵌入: embedTexts() - 文本转向量 (bge-small-zh-v1.5, 384维)
 * 2. 向量索引: indexChunks() - 分块入库到 Milvus/ChromaDB
 * 3. 向量删除: deleteIndex(), deleteDocumentVectors()
 * 4. 语义检索: searchKnowledge() - 基于向量相似度的知识搜索
 * 5. 文档解析: parseDocumentWithTables(), parseDocumentFromFile() - 含自动分块
 * 6. 效果评测: evaluateEffect() - 模型输出质量评估
 * 7. 模型微调: startFinetune(), stopFinetune()
 *
 * 注意: LLM 调用已全部迁移至 Spring AI ChatModel（见 ReActLoopExecutor），
 * 不再经过此客户端。
 *
 * 异常处理策略:
 * - 网络调用失败: 抛出 ExternalServiceException (AI_SERVICE_ERROR)
 * - 调用超时: 抛出 ExternalServiceException (AI_SERVICE_TIMEOUT)
 * - 服务不可用: 抛出 ExternalServiceException (AI_SERVICE_UNAVAILABLE)
 * - 内部错误: 抛出 SystemException
 *
 * 配置:
 * - ailite.ai-service.url: AI 服务地址 (如 http://localhost:8000)
 * - 连接超时: 10秒
 * - 读取超时: 180秒 (向量计算耗时较长，模型首次加载需要时间)
 */
@Slf4j
@Component
public class AiServiceClient implements AiService {

    @Value("${ailite.ai-service.url}")
    protected String aiServiceUrl;

    /** 通用RestTemplate: 10s连接 + 180s读取超时 */
    protected RestTemplate restTemplate;

    /** 文档解析专用RestTemplate: 10s连接 + 1800s(30min)读取超时 */
    protected RestTemplate parseRestTemplate;

    // ========== 异步文档解析（轮询模式） ==========

    /**
     * 异步解析文档 + 自动分块（轮询模式，适用于大文档）。
     * 提交任务后定期轮询 AI 服务获取结果，避免 HTTP 回调依赖。
     */
    @SuppressWarnings("unchecked")
    public ParseWithTablesResult parseDocumentFromFileAsync(
            java.nio.file.Path filePath, String fileName, Long documentId, long timeoutMs) {
        String url = getFullUrl("/api/rag/parse-with-tables-async");
        String taskId = java.util.UUID.randomUUID().toString();

        try {
            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            body.add("file", new FileSystemResource(filePath));
            if (fileName != null && !fileName.isEmpty()) {
                body.add("document_name", fileName);
            }
            if (documentId != null) {
                body.add("document_id", String.valueOf(documentId));
            }
            body.add("task_id", taskId);

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.MULTIPART_FORM_DATA);

            org.springframework.http.HttpEntity<MultiValueMap<String, Object>> requestEntity =
                    new org.springframework.http.HttpEntity<>(body, headers);

            Map<String, Object> acceptResponse = parseRestTemplate.postForObject(url, requestEntity, Map.class);
            if (acceptResponse == null || !"accepted".equals(acceptResponse.get("status"))) {
                throw new ExternalServiceException(
                        ResultCode.AI_SERVICE_ERROR,
                        "文档解析任务提交失败: " + fileName);
            }

            // 使用服务端返回的 task_id（如果有）
            if (acceptResponse.get("task_id") instanceof String respTaskId) {
                taskId = respTaskId;
            }

            log.info("文档解析任务已提交: taskId={}, fileName={}", taskId, fileName);

            // 轮询等待结果
            long deadline = System.currentTimeMillis() + timeoutMs;
            long pollInterval = 2000;

            while (System.currentTimeMillis() < deadline) {
                Thread.sleep(pollInterval);

                String pollUrl = aiServiceUrl + "/api/rag/parse-result/" + taskId;
                Map<String, Object> result = parseRestTemplate.getForObject(pollUrl, Map.class);

                if (result == null) continue;

                String status = (String) result.get("status");
                if ("processing".equals(status) || "pending".equals(status)) {
                    pollInterval = Math.min(pollInterval + 1000, 5000);
                    continue;
                }

                if ("error".equals(status)) {
                    String error = (String) result.getOrDefault("error", "未知错误");
                    throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
                            "文档解析失败: " + error);
                }

                // 解析完成 — 处理结果
                if (result.containsKey("task_id") && result.containsKey("total")) {
                    String resultTaskId = (String) result.get("task_id");
                    int total = ((Number) result.get("total")).intValue();
                    log.info("解析完成，分批拉取分块: taskId={}, total={}", resultTaskId, total);

                    List<Map<String, Object>> allChunks = fetchChunksBatched(resultTaskId, total);
                    log.info("分批拉取完成: taskId={}, total={}, actual={}", taskId, total, allChunks.size());

                    // 清理服务端缓存
                    try {
                        parseRestTemplate.delete(aiServiceUrl + "/api/rag/parse-result/" + resultTaskId);
                    } catch (Exception e) {
                        log.warn("清理parse-result失败(非关键): taskId={}", resultTaskId, e);
                    }

                    return buildParseResult(allChunks, fileName);
                }

                return convertAsyncParseResult(result, fileName);
            }

            // 超时
            log.error("文档解析超时: taskId={}, fileName={}, timeoutMs={}", taskId, fileName, timeoutMs);
            throw new ExternalServiceException(
                    ResultCode.AI_SERVICE_TIMEOUT,
                    "文档解析超时(" + (timeoutMs / 1000) + "s): " + fileName);

        } catch (ExternalServiceException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ExternalServiceException(ResultCode.AI_SERVICE_ERROR,
                    "文档解析被中断: " + fileName);
        } catch (Exception e) {
            throw new ExternalServiceException(
                    ResultCode.AI_SERVICE_ERROR,
                    "AI-Service", url, "文档异步解析失败: " + fileName, e);
        }
    }

    /**
     * 分批拉取分块结果
     */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> fetchChunksBatched(String taskId, int total) {
        List<Map<String, Object>> allChunks = new ArrayList<>(total);
        int batchSize = 1000;
        int offset = 0;

        while (offset < total) {
            String fetchUrl = aiServiceUrl + "/api/rag/parse-result/" + taskId
                    + "?offset=" + offset + "&limit=" + batchSize;
            log.info("拉取分块批次: offset={}, limit={}", offset, batchSize);

            Map<String, Object> batchResponse = parseRestTemplate.getForObject(fetchUrl, Map.class);
            if (batchResponse == null) {
                log.warn("批次响应为空: offset={}", offset);
                break;
            }

            List<Map<String, Object>> batchChunks = (List<Map<String, Object>>) batchResponse.get("chunks");
            if (batchChunks == null || batchChunks.isEmpty()) {
                log.warn("批次分块为空: offset={}", offset);
                break;
            }

            allChunks.addAll(batchChunks);
            offset += batchSize;
            log.info("拉取分块批次完成: offset={}, 累计={}/{}", offset, allChunks.size(), total);
        }

        return allChunks;
    }

    /**
     * 从分块列表构建 ParseWithTablesResult
     */
    private ParseWithTablesResult buildParseResult(List<Map<String, Object>> chunks, String fileName) {
        String chunkStrategyUsed = null;

        if (!chunks.isEmpty()) {
            Map<String, Object> first = chunks.get(0);
            if (first.containsKey("metadata") && first.get("metadata") instanceof Map) {
                Map<String, Object> meta = (Map<String, Object>) first.get("metadata");
                if (meta.containsKey("chunk_strategy")) {
                    chunkStrategyUsed = (String) meta.get("chunk_strategy");
                }
            }
        }

        log.info("文档解析+分块完成(异步分批): fileName={}, chunkCount={}, strategy={}",
                fileName, chunks.size(), chunkStrategyUsed);

        return new ParseWithTablesResult("", new ArrayList<>(), chunks, chunkStrategyUsed, null);
    }

    /**
     * 将 AI 服务返回的 Map 结果转换为 ParseWithTablesResult（异步回调单次返回）
     */
    @SuppressWarnings("unchecked")
    private ParseWithTablesResult convertAsyncParseResult(Map<String, Object> result, String fileName) {
        String text = (String) result.getOrDefault("text_content", "");
        List<Map<String, Object>> tableBlocksRaw = (List<Map<String, Object>>) result.get("table_blocks");
        List<TableBlock> tableBlocks = new ArrayList<>();
        if (tableBlocksRaw != null) {
            for (Map<String, Object> tb : tableBlocksRaw) {
                TableBlock block = new TableBlock();
                block.setHeader((String) tb.get("header"));
                block.setRows((List<String>) tb.get("rows"));
                block.setSheetName((String) tb.get("sheet_name"));
                block.setTableIndex(tb.get("table_index") != null ? ((Number) tb.get("table_index")).intValue() : 0);
                tableBlocks.add(block);
            }
        }

        List<Map<String, Object>> chunks = null;
        String chunkStrategyUsed = null;
        Map<String, Integer> titleLevelDistribution = null;

        if (result.containsKey("chunks")) {
            chunks = (List<Map<String, Object>>) result.get("chunks");
        }
        if (result.containsKey("chunk_strategy_used")) {
            chunkStrategyUsed = (String) result.get("chunk_strategy_used");
        }
        if (result.containsKey("title_level_distribution")) {
            Map<String, Object> rawDist = (Map<String, Object>) result.get("title_level_distribution");
            titleLevelDistribution = new HashMap<>();
            if (rawDist != null) {
                for (Map.Entry<String, Object> entry : rawDist.entrySet()) {
                    if (entry.getValue() instanceof Number) {
                        titleLevelDistribution.put(entry.getKey(), ((Number) entry.getValue()).intValue());
                    }
                }
            }
        }

        log.info("文档解析+自动分块完成(异步): fileName={}, textLen={}, tableCount={}, chunkCount={}, strategy={}",
                fileName, text.length(), tableBlocks.size(),
                chunks != null ? chunks.size() : 0, chunkStrategyUsed);

        return new ParseWithTablesResult(text, tableBlocks, chunks, chunkStrategyUsed, titleLevelDistribution);
    }

    @jakarta.annotation.PostConstruct
    public void initRestTemplates() {
        this.restTemplate = createRestTemplate(10000, 180000);
        this.parseRestTemplate = createRestTemplate(10000, 1800000);
    }

    protected static RestTemplate createRestTemplate(int connectTimeout, int readTimeout) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(connectTimeout);
        factory.setReadTimeout(readTimeout);
        RestTemplate template = new RestTemplate(factory);
        template.getInterceptors().add(new LoggingInterceptor());
        return template;
    }

    /**
     * 获取完整的服务URL（用于异常日志）
     */
    protected String getFullUrl(String path) {
        return aiServiceUrl + path;
    }

    /**
     * 创建外部服务异常（统一异常创建方法）
     */
    protected ExternalServiceException createAiServiceException(String operation, String url, Exception cause) {
        return ExternalServiceException.aiServiceError(operation, url, cause);
    }

    // ========== 文档解析接口 ==========

    /**
     * 调用AI服务解析文档 - 使用 OCR 提取图片文本
     *
     * @param fileBytes 文件原始字节
     * @param fileName 文件名
     * @param contentType MIME类型
     * @return 解析后的文本内容
     * @throws ExternalServiceException OCR服务调用失败
     */
    @SuppressWarnings("unchecked")
    public String parseDocumentWithOCR(byte[] fileBytes, String fileName, String contentType) {
        String url = getFullUrl("/api/rag/parse");
        try {
            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            ByteArrayResource resource = new ByteArrayResource(fileBytes) {
                @Override
                public String getFilename() {
                    return fileName;
                }
            };
            body.add("file", resource);

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.MULTIPART_FORM_DATA);

            org.springframework.http.HttpEntity<MultiValueMap<String, Object>> requestEntity =
                    new org.springframework.http.HttpEntity<>(body, headers);

            Map<String, Object> result = restTemplate.postForObject(url, requestEntity, Map.class);
            if (result != null && result.containsKey("text_content")) {
                String text = (String) result.get("text_content");
                log.info("OCR文档解析完成: fileName={}, textLen={}", fileName, text.length());
                return text;
            }
            log.warn("OCR解析返回空结果: fileName={}", fileName);
            return "";
        } catch (RestClientException e) {
            log.error("OCR服务调用失败: fileName={}, url={}", fileName, url, e);
            throw new ExternalServiceException(ResultCode.OCR_SERVICE_ERROR,
                    "AI-Service", url, "OCR文档解析失败: " + fileName, e);
        }
    }

    /**
     * 调用AI服务解析文档 + 自动分块
     *
     * @param fileBytes 文件原始字节
     * @param fileName 文件名
     * @param documentId 文档ID（用于图片上传）
     * @return ParseWithTablesResult
     * @throws ExternalServiceException 文档解析服务调用失败
     */
    @SuppressWarnings("unchecked")
    public ParseWithTablesResult parseDocumentWithTables(byte[] fileBytes, String fileName, Long documentId) {
        String url = getFullUrl("/api/rag/parse-with-tables");
        try {
            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            ByteArrayResource resource = new ByteArrayResource(fileBytes) {
                @Override
                public String getFilename() {
                    return fileName;
                }
            };
            body.add("file", resource);

            if (documentId != null) {
                body.add("document_id", String.valueOf(documentId));
            }

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.MULTIPART_FORM_DATA);

            org.springframework.http.HttpEntity<MultiValueMap<String, Object>> requestEntity =
                    new org.springframework.http.HttpEntity<>(body, headers);

            Map<String, Object> result = parseRestTemplate.postForObject(url, requestEntity, Map.class);
            if (result != null) {
                String text = (String) result.getOrDefault("text_content", "");
                List<Map<String, Object>> tableBlocksRaw = (List<Map<String, Object>>) result.get("table_blocks");
                List<TableBlock> tableBlocks = new ArrayList<>();
                if (tableBlocksRaw != null) {
                    for (Map<String, Object> tb : tableBlocksRaw) {
                        TableBlock block = new TableBlock();
                        block.setHeader((String) tb.get("header"));
                        block.setRows((List<String>) tb.get("rows"));
                        block.setSheetName((String) tb.get("sheet_name"));
                        block.setTableIndex(tb.get("table_index") != null ? ((Number) tb.get("table_index")).intValue() : 0);
                        tableBlocks.add(block);
                    }
                }

                List<Map<String, Object>> chunks = null;
                String chunkStrategyUsed = null;
                Map<String, Integer> titleLevelDistribution = null;

                if (result.containsKey("chunks")) {
                    chunks = (List<Map<String, Object>>) result.get("chunks");
                }
                if (result.containsKey("chunk_strategy_used")) {
                    chunkStrategyUsed = (String) result.get("chunk_strategy_used");
                }
                if (result.containsKey("title_level_distribution")) {
                    Map<String, Object> rawDist = (Map<String, Object>) result.get("title_level_distribution");
                    titleLevelDistribution = new HashMap<>();
                    if (rawDist != null) {
                        for (Map.Entry<String, Object> entry : rawDist.entrySet()) {
                            if (entry.getValue() instanceof Number) {
                                titleLevelDistribution.put(entry.getKey(), ((Number) entry.getValue()).intValue());
                            }
                        }
                    }
                }

                log.info("文档解析+自动分块完成: fileName={}, textLen={}, tableCount={}, chunkCount={}, strategy={}",
                        fileName, text.length(), tableBlocks.size(),
                        chunks != null ? chunks.size() : 0, chunkStrategyUsed);

                return new ParseWithTablesResult(text, tableBlocks, chunks, chunkStrategyUsed, titleLevelDistribution);
            }
            log.warn("文档解析返回空结果: fileName={}", fileName);
            return new ParseWithTablesResult("", new ArrayList<>());
        } catch (RestClientException e) {
            log.error("文档解析服务调用失败: fileName={}, url={}", fileName, url, e);
            throw createAiServiceException("文档解析(含分块)", url, e);
        }
    }

    /**
     * 调用AI服务解析文档 + 自动分块（使用文件路径，避免大文件OOM）
     */
    @SuppressWarnings("unchecked")
    public ParseWithTablesResult parseDocumentFromFile(java.nio.file.Path filePath, String fileName, Long documentId) {
        String url = getFullUrl("/api/rag/parse-with-tables");
        try {
            MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
            org.springframework.core.io.FileSystemResource resource =
                    new org.springframework.core.io.FileSystemResource(filePath);
            body.add("file", resource);

            if (fileName != null && !fileName.isEmpty()) {
                body.add("document_name", fileName);
            }
            if (documentId != null) {
                body.add("document_id", String.valueOf(documentId));
            }

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.MULTIPART_FORM_DATA);

            org.springframework.http.HttpEntity<MultiValueMap<String, Object>> requestEntity =
                    new org.springframework.http.HttpEntity<>(body, headers);

            Map<String, Object> result = parseRestTemplate.postForObject(url, requestEntity, Map.class);
            if (result != null) {
                String text = (String) result.getOrDefault("text_content", "");
                List<Map<String, Object>> tableBlocksRaw = (List<Map<String, Object>>) result.get("table_blocks");
                List<TableBlock> tableBlocks = new ArrayList<>();
                if (tableBlocksRaw != null) {
                    for (Map<String, Object> tb : tableBlocksRaw) {
                        TableBlock block = new TableBlock();
                        block.setHeader((String) tb.get("header"));
                        block.setRows((List<String>) tb.get("rows"));
                        block.setSheetName((String) tb.get("sheet_name"));
                        block.setTableIndex(tb.get("table_index") != null ? ((Number) tb.get("table_index")).intValue() : 0);
                        tableBlocks.add(block);
                    }
                }

                List<Map<String, Object>> chunks = null;
                String chunkStrategyUsed = null;
                Map<String, Integer> titleLevelDistribution = null;

                if (result.containsKey("chunks")) {
                    chunks = (List<Map<String, Object>>) result.get("chunks");
                }
                if (result.containsKey("chunk_strategy_used")) {
                    chunkStrategyUsed = (String) result.get("chunk_strategy_used");
                }
                if (result.containsKey("title_level_distribution")) {
                    Map<String, Object> rawDist = (Map<String, Object>) result.get("title_level_distribution");
                    titleLevelDistribution = new HashMap<>();
                    if (rawDist != null) {
                        for (Map.Entry<String, Object> entry : rawDist.entrySet()) {
                            if (entry.getValue() instanceof Number) {
                                titleLevelDistribution.put(entry.getKey(), ((Number) entry.getValue()).intValue());
                            }
                        }
                    }
                }

                log.info("文档解析+自动分块完成(文件路径): fileName={}, textLen={}, tableCount={}, chunkCount={}, strategy={}",
                        fileName, text.length(), tableBlocks.size(),
                        chunks != null ? chunks.size() : 0, chunkStrategyUsed);

                return new ParseWithTablesResult(text, tableBlocks, chunks, chunkStrategyUsed, titleLevelDistribution);
            }
            log.warn("文档解析返回空结果: fileName={}", fileName);
            return new ParseWithTablesResult("", new ArrayList<>());
        } catch (RestClientException e) {
            log.error("文档解析服务调用失败: fileName={}, url={}", fileName, url, e);
            throw createAiServiceException("文档解析(含分块)", url, e);
        }
    }

    /**
     * 判断文件类型是否需要使用 OCR 解析
     */
    public boolean needsOCR(String fileName) {
        if (fileName == null) return false;
        String ext = fileName.toLowerCase();
        return ext.endsWith(".jpg") || ext.endsWith(".jpeg") || ext.endsWith(".png")
                || ext.endsWith(".gif") || ext.endsWith(".webp") || ext.endsWith(".bmp");
    }

    // ========== 模型引擎管理接口 ==========

    /**
     * 通知 ai-service 重新加载引擎配置
     */
    public boolean reloadModelEngine() {
        String url = getFullUrl("/api/models/reload");
        try {
            Map<String, Object> result = restTemplate.postForObject(url, null, Map.class);
            boolean success = result != null && Boolean.TRUE.equals(result.get("success"));
            log.info("通知 ai-service 重载引擎: success={}", success);
            return success;
        } catch (RestClientException e) {
            log.warn("通知 ai-service 重载引擎失败: url={}, error={}", url, e.getMessage());
            return false;
        }
    }

    // ========== 检索相关接口 ==========

    /**
     * 语义检索 - 基于向量相似度搜索知识库
     */
    @SuppressWarnings("unchecked")
    public SearchResponse searchKnowledge(String query, Long knowledgeBaseId, int topK, String searchMode) {
        String url = getFullUrl("/api/rag/search");
        try {
            Map<String, Object> params = new java.util.HashMap<>();
            params.put("query", query);
            params.put("knowledge_base_id", String.valueOf(knowledgeBaseId));
            params.put("top_k", topK);
            if (searchMode != null) {
                params.put("search_mode", searchMode);
            }
            Map<String, Object> result = restTemplate.postForObject(url, params, Map.class);
            log.info("语义检索完成, query: {}, kbId: {}", query, knowledgeBaseId);
            return convertToSearchResponse(result);
        } catch (RestClientException e) {
            log.error("语义检索调用失败: kbId={}, url={}", knowledgeBaseId, url, e);
            throw ExternalServiceException.vectorStoreError("语义检索", e);
        }
    }

    public SearchResponse searchKnowledge(String query, Long knowledgeBaseId, int topK) {
        return searchKnowledge(query, knowledgeBaseId, topK, null);
    }

    // ========== 微调相关接口 ==========

    @SuppressWarnings("unchecked")
    public FinetuneResult startFinetune(FinetuneConfig config) {
        String url = getFullUrl("/api/finetune/start");
        try {
            Map<String, Object> configMap = new HashMap<>();
            configMap.put("model_name", config.modelName());
            configMap.put("dataset_path", config.datasetPath());
            configMap.put("output_dir", config.outputDir());
            configMap.put("epochs", config.epochs());
            configMap.put("learning_rate", config.learningRate());
            Map<String, Object> result = restTemplate.postForObject(url, configMap, Map.class);
            log.info("启动微调任务: {}", configMap);
            return convertToFinetuneResult(result);
        } catch (RestClientException e) {
            log.error("启动微调任务失败: url={}", url, e);
            throw createAiServiceException("启动微调", url, e);
        }
    }

    public void stopFinetune(Long taskId) {
        String url = getFullUrl("/api/finetune/" + taskId + "/stop");
        try {
            restTemplate.postForObject(url, null, Map.class);
            log.info("停止微调任务: {}", taskId);
        } catch (RestClientException e) {
            log.error("停止微调任务失败: taskId={}, url={}", taskId, url, e);
            throw createAiServiceException("停止微调", url, e);
        }
    }

    // ========== 向量索引接口 ==========

    @SuppressWarnings("unchecked")
    public IndexResult indexChunks(Long knowledgeBaseId, List<ChunkItem> chunks, String source) {
        String url = getFullUrl("/api/rag/index");
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("knowledge_base_id", String.valueOf(knowledgeBaseId));
            body.put("chunks", convertChunkItemsToMaps(chunks));
            body.put("source", source);

            Map<String, Object> result = restTemplate.postForObject(url, body, Map.class);
            log.info("索引分块完成, kbId={}, chunks={}, source={}", knowledgeBaseId, chunks.size(), source);
            return convertToIndexResult(result);
        } catch (RestClientException e) {
            log.error("索引分块失败: kbId={}, url={}", knowledgeBaseId, url, e);
            throw ExternalServiceException.vectorStoreError("向量索引", e);
        }
    }

    /**
     * 删除知识库的全部向量索引
     */
    public void deleteIndex(Long knowledgeBaseId) {
        String url = getFullUrl("/api/rag/index/" + knowledgeBaseId);
        try {
            restTemplate.delete(url);
            log.info("删除向量索引完成, kbId={}", knowledgeBaseId);
        } catch (RestClientException e) {
            log.warn("删除向量索引失败(非关键): kbId={}, url={}, error={}", knowledgeBaseId, url, e.getMessage());
        }
    }

    /**
     * 删除指定文档的向量索引
     */
    public void deleteDocumentVectors(Long knowledgeBaseId, String source) {
        String url = getFullUrl("/api/rag/index/" + knowledgeBaseId + "/documents/" + source);
        try {
            restTemplate.delete(url);
            log.info("删除文档向量完成, kbId={}, source={}", knowledgeBaseId, source);
        } catch (RestClientException e) {
            log.warn("删除文档向量失败(非关键): kbId={}, source={}, url={}, error={}",
                    knowledgeBaseId, source, url, e.getMessage());
        }
    }

    // ========== 向量化接口 ==========

    @SuppressWarnings("unchecked")
    private List<float[]> embedTextsBatch(List<String> texts) {
        if (texts == null || texts.isEmpty()) {
            return Collections.emptyList();
        }
        String url = getFullUrl("/api/rag/embedding");
        try {
            JSONObject requestBody = new JSONObject();
            requestBody.put("texts", texts);

            String response = restTemplate.postForObject(url, requestBody, String.class);
            JSONObject json = JSON.parseObject(response);

            if (json == null) {
                log.warn("Embedding response is null");
                return texts.stream().map(t -> new float[0]).toList();
            }

            List<List<Number>> rawEmbeddings;
            if (json.containsKey("data")) {
                rawEmbeddings = json.getList("data", JSONObject.class).stream()
                        .map(item -> item.getList("embedding", Number.class))
                        .toList();
            } else if (json.containsKey("embeddings")) {
                rawEmbeddings = (List<List<Number>>) (List<?>) json.getList("embeddings", List.class);
            } else {
                log.warn("Unknown embedding response format: {}", json);
                return texts.stream().map(t -> new float[0]).toList();
            }

            List<float[]> result = new ArrayList<>();
            for (List<Number> embedding : rawEmbeddings) {
                float[] vec = new float[embedding.size()];
                for (int i = 0; i < embedding.size(); i++) {
                    vec[i] = embedding.get(i).floatValue();
                }
                result.add(vec);
            }
            return result;
        } catch (RestClientException e) {
            log.error("向量化批次调用失败: url={}", url, e);
            throw createAiServiceException("文本向量化", url, e);
        }
    }

    /**
     * 文本向量化 - 支持自动分批
     */
    public List<float[]> embedTexts(List<String> texts) {
        if (texts == null || texts.isEmpty()) {
            return Collections.emptyList();
        }

        int batchSize = 64;
        List<float[]> allResults = new ArrayList<>();

        try {
            for (int i = 0; i < texts.size(); i += batchSize) {
                int end = Math.min(i + batchSize, texts.size());
                List<String> batch = texts.subList(i, end);
                log.info("向量化批次 {}/{}: {} texts", i / batchSize + 1,
                        (texts.size() + batchSize - 1) / batchSize, batch.size());

                List<float[]> batchResult = embedTextsBatch(batch);
                allResults.addAll(batchResult);

                if (batchResult.size() != batch.size()) {
                    log.warn("批次向量化结果数量不匹配: expected={}, got={}", batch.size(), batchResult.size());
                }
            }

            log.info("向量化完成: totalTexts={}, dim={}",
                    texts.size(), allResults.isEmpty() ? 0 : allResults.get(0).length);
            return allResults;
        } catch (ExternalServiceException e) {
            throw e;
        } catch (Exception e) {
            log.error("向量化调用失败: {}", e.getMessage(), e);
            throw createAiServiceException("文本批量向量化", aiServiceUrl + "/api/rag/embedding", e);
        }
    }

    // ========== 分块接口 ==========

    @SuppressWarnings("unchecked")
    public List<ChunkItem> chunkTexts(String text, String knowledgeBaseId,
                                       String chunkStrategy, Integer chunkSize, Integer chunkOverlap) {
        return chunkTexts(text, knowledgeBaseId, chunkStrategy, chunkSize, chunkOverlap, null);
    }

    @SuppressWarnings("unchecked")
    public List<ChunkItem> chunkTexts(String text, String knowledgeBaseId,
                                       String chunkStrategy, Integer chunkSize, Integer chunkOverlap,
                                       List<TableBlock> tableBlocks) {
        String url = getFullUrl("/api/rag/chunk-text");
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("text", text);
            body.put("chunk_strategy", chunkStrategy != null ? chunkStrategy : "smart");
            body.put("chunk_size", chunkSize != null ? chunkSize : 1500);
            body.put("chunk_overlap", chunkOverlap != null ? chunkOverlap : 200);
            body.put("metadata", Map.of("knowledge_base_id", knowledgeBaseId));

            if (tableBlocks != null && !tableBlocks.isEmpty()) {
                List<Map<String, Object>> tableBlocksData = new ArrayList<>();
                for (TableBlock tb : tableBlocks) {
                    tableBlocksData.add(tb.toMap());
                }
                body.put("table_blocks", tableBlocksData);
                log.info("传入 {} 个预解析表格块到分块接口", tableBlocks.size());
            }

            Map<String, Object> response = restTemplate.postForObject(url, body, Map.class);
            if (response == null || !response.containsKey("chunks")) {
                log.warn("AI服务分块返回空结果");
                return List.of();
            }
            List<Map<String, Object>> chunks = (List<Map<String, Object>>) response.get("chunks");
            log.info("AI服务分块完成: total={}, strategy={}, size={}, overlap={}",
                    chunks.size(), chunkStrategy, chunkSize, chunkOverlap);
            return convertToChunkItems(chunks);
        } catch (RestClientException e) {
            log.error("AI服务分块调用失败: url={}", url, e);
            throw createAiServiceException("文本分块", url, e);
        }
    }

    // ========== 模型管理接口 ==========

    @SuppressWarnings("unchecked")
    public ModelTestResult testModelConnection(String type, String provider, String apiEndpoint,
                                                String apiKey, String modelName, String modelPath) {
        String url = getFullUrl("/api/models/test");
        try {
            Map<String, Object> body = new HashMap<>();
            body.put("type", type);
            body.put("provider", provider);
            body.put("apiEndpoint", apiEndpoint);
            body.put("apiKey", apiKey);
            body.put("modelName", modelName);
            body.put("modelPath", modelPath);

            Map<String, Object> result = restTemplate.postForObject(url, body, Map.class);
            log.info("模型连接测试完成: type={}, provider={}", type, provider);
            return convertToModelTestResult(result);
        } catch (RestClientException e) {
            log.error("模型连接测试失败: url={}", url, e);
            throw new ExternalServiceException(ResultCode.LLM_SERVICE_ERROR,
                    "AI-Service", url, "模型连接测试失败", e);
        }
    }

    // ========== 硬件检测与模型推荐 ==========

    @SuppressWarnings("unchecked")
    public HardwareInfo detectHardware() {
        String url = getFullUrl("/api/models/hardware");
        try {
            Map<String, Object> result = restTemplate.getForObject(url, Map.class);
            log.info("硬件检测完成");
            return convertToHardwareInfo(result);
        } catch (RestClientException e) {
            log.error("硬件检测失败: url={}", url, e);
            return new HardwareInfo(false, null, null, null, null, null);
        }
    }

    @SuppressWarnings("unchecked")
    public RecommendedModelsResponse getRecommendedModels() {
        String url = getFullUrl("/api/models/recommend");
        try {
            Map<String, Object> result = restTemplate.getForObject(url, Map.class);
            log.info("获取推荐模型列表完成");
            return convertToRecommendedModelsResponse(result);
        } catch (RestClientException e) {
            log.error("获取推荐模型列表失败: url={}", url, e);
            return new RecommendedModelsResponse(false, List.of(), 0);
        }
    }

    @SuppressWarnings("unchecked")
    public EngineStatusResponse getEngineStatus() {
        String url = getFullUrl("/api/models/engine/status");
        try {
            Map<String, Object> result = restTemplate.getForObject(url, Map.class);
            log.info("获取引擎状态完成");
            return convertToEngineStatusResponse(result);
        } catch (RestClientException e) {
            log.error("获取引擎状态失败: url={}", url, e);
            return new EngineStatusResponse(false, null, null, List.of());
        }
    }

    @SuppressWarnings("unchecked")
    public InstallResult startEngineInstall(String engine) {
        String url = getFullUrl("/api/models/engine/install");
        try {
            Map<String, Object> requestBody = new HashMap<>();
            requestBody.put("engine", engine);
            Map<String, Object> result = restTemplate.postForObject(url, requestBody, Map.class);
            log.info("引擎安装请求完成: engine={}, result={}", engine, result);
            return convertToInstallResult(result, engine);
        } catch (RestClientException e) {
            log.error("引擎安装请求失败: engine={}, url={}", engine, url, e);
            return new InstallResult(false, null, engine);
        }
    }

    @SuppressWarnings("unchecked")
    public InstallStatus getEngineInstallStatus(String aiTaskId) {
        String url = getFullUrl("/api/models/engine/install/status/" + aiTaskId);
        try {
            Map<String, Object> result = restTemplate.getForObject(url, Map.class);
            return convertToInstallStatus(result);
        } catch (RestClientException e) {
            log.error("查询引擎安装进度失败: aiTaskId={}, url={}", aiTaskId, url, e);
            return null;
        }
    }

    // ========================================================================
    // 内部转换方法 — Map → DTO
    // ========================================================================

    @SuppressWarnings("unchecked")
    private SearchResponse convertToSearchResponse(Map<String, Object> result) {
        if (result == null) return new SearchResponse(List.of(), "");
        String contexts = result.containsKey("contexts") ? result.get("contexts").toString() : "";
        List<SearchHit> hits = new ArrayList<>();
        if (result.get("results") instanceof List) {
            for (Map<String, Object> item : (List<Map<String, Object>>) result.get("results")) {
                hits.add(new SearchHit(
                        (String) item.getOrDefault("content", ""),
                        item.containsKey("score") ? ((Number) item.get("score")).doubleValue() : 0.0,
                        (String) item.getOrDefault("source", ""),
                        item.containsKey("document_id") ? ((Number) item.get("document_id")).longValue() : null
                ));
            }
        }
        return new SearchResponse(hits, contexts);
    }

    @SuppressWarnings("unchecked")
    private List<ChunkItem> convertToChunkItems(List<Map<String, Object>> chunks) {
        if (chunks == null) return List.of();
        return chunks.stream().map(m -> new ChunkItem(
                (String) m.getOrDefault("content", ""),
                m.containsKey("chunk_index") ? ((Number) m.get("chunk_index")).intValue() : 0,
                (String) m.getOrDefault("knowledge_base_id", ""),
                (String) m.getOrDefault("source", ""),
                (String) m.getOrDefault("document_name", "")
        )).toList();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> convertChunkItemsToMaps(List<ChunkItem> items) {
        if (items == null) return List.of();
        List<Map<String, Object>> maps = new ArrayList<>();
        for (ChunkItem item : items) {
            Map<String, Object> m = new HashMap<>();
            m.put("content", item.content());
            m.put("chunk_index", item.chunkIndex());
            m.put("knowledge_base_id", item.knowledgeBaseId());
            m.put("source", item.source());
            m.put("document_name", item.documentName());
            maps.add(m);
        }
        return maps;
    }

    private IndexResult convertToIndexResult(Map<String, Object> result) {
        if (result == null) return new IndexResult(false, 0);
        boolean success = Boolean.TRUE.equals(result.get("success"));
        int count = result.containsKey("indexed_count") ? ((Number) result.get("indexed_count")).intValue() : 0;
        return new IndexResult(success, count);
    }

    private ModelTestResult convertToModelTestResult(Map<String, Object> result) {
        if (result == null) return new ModelTestResult(false, "无响应");
        boolean success = Boolean.TRUE.equals(result.get("success"));
        String message = (String) result.getOrDefault("message", success ? "连接成功" : "连接失败");
        return new ModelTestResult(success, message);
    }

    @SuppressWarnings("unchecked")
    private HardwareInfo convertToHardwareInfo(Map<String, Object> result) {
        if (result == null) return new HardwareInfo(false, null, null, null, null, null);
        boolean success = Boolean.TRUE.equals(result.get("success"));
        String os = (String) result.getOrDefault("os", null);
        String cpu = (String) result.getOrDefault("cpu", null);
        String memory = (String) result.getOrDefault("memory", null);
        String gpu = (String) result.getOrDefault("gpu", null);
        String pythonVersion = (String) result.getOrDefault("python_version", null);
        return new HardwareInfo(success, os, cpu, memory, gpu, pythonVersion);
    }

    @SuppressWarnings("unchecked")
    private EngineStatusResponse convertToEngineStatusResponse(Map<String, Object> result) {
        if (result == null || !Boolean.TRUE.equals(result.get("success"))) {
            return new EngineStatusResponse(false, null, null, List.of());
        }
        Map<String, Object> data = (Map<String, Object>) result.get("data");
        if (data == null) return new EngineStatusResponse(true, null, null, List.of());
        String defaultEngine = (String) data.getOrDefault("default_engine", null);
        String currentEngine = (String) data.getOrDefault("current_engine", null);
        List<EngineInfo> engines = new ArrayList<>();
        if (data.get("engines") instanceof List) {
            for (Map<String, Object> e : (List<Map<String, Object>>) data.get("engines")) {
                engines.add(new EngineInfo(
                        (String) e.getOrDefault("name", ""),
                        (String) e.getOrDefault("status", ""),
                        (String) e.getOrDefault("version", null)
                ));
            }
        }
        return new EngineStatusResponse(true, defaultEngine, currentEngine, engines);
    }

    private InstallResult convertToInstallResult(Map<String, Object> result, String engine) {
        if (result == null) return new InstallResult(false, null, engine);
        boolean success = Boolean.TRUE.equals(result.get("success"));
        String taskId = (String) result.get("task_id");
        return new InstallResult(success, taskId, engine);
    }

    @SuppressWarnings("unchecked")
    private InstallStatus convertToInstallStatus(Map<String, Object> result) {
        if (result == null) return null;
        boolean success = Boolean.TRUE.equals(result.get("success"));
        int total = result.containsKey("total") ? ((Number) result.get("total")).intValue() : 0;
        int completed = result.containsKey("completed") ? ((Number) result.get("completed")).intValue() : 0;
        String status = (String) result.getOrDefault("status", "");
        int progress = result.containsKey("progress") ? ((Number) result.get("progress")).intValue() : 0;
        return new InstallStatus(success, total, completed, status, progress);
    }

    @SuppressWarnings("unchecked")
    private RecommendedModelsResponse convertToRecommendedModelsResponse(Map<String, Object> result) {
        if (result == null || !Boolean.TRUE.equals(result.get("success"))) {
            return new RecommendedModelsResponse(false, List.of(), 0);
        }
        int total = result.containsKey("total") ? ((Number) result.get("total")).intValue() : 0;
        List<ModelInfo> models = new ArrayList<>();
        if (result.get("models") instanceof List) {
            for (Map<String, Object> m : (List<Map<String, Object>>) result.get("models")) {
                models.add(new ModelInfo(
                        (String) m.getOrDefault("name", ""),
                        (String) m.getOrDefault("type", ""),
                        (String) m.getOrDefault("size", null),
                        (String) m.getOrDefault("description", ""),
                        (String) m.getOrDefault("quantization", null),
                        m.containsKey("context_length") ? ((Number) m.get("context_length")).intValue() : 0
                ));
            }
        }
        return new RecommendedModelsResponse(true, models, total);
    }

    @SuppressWarnings("unchecked")
    private FinetuneResult convertToFinetuneResult(Map<String, Object> result) {
        if (result == null) return new FinetuneResult(false, null);
        boolean success = Boolean.TRUE.equals(result.get("success"));
        String taskId = (String) result.get("task_id");
        return new FinetuneResult(success, taskId);
    }

}

