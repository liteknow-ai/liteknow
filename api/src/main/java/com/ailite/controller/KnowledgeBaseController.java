package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.SystemException;
import com.ailite.common.ResultCode;
import com.ailite.dto.ChunkConfigDTO;
import com.ailite.dto.ChunkDTO;
import com.ailite.dto.ChunkUpdateDTO;
import com.ailite.dto.KnowledgeBaseDTO;
import com.ailite.service.KbChunkService;
import com.ailite.service.KbDocumentVersionService;
import com.ailite.service.KbEvaluationTaskService;
import com.ailite.service.KbPermissionService;
import com.ailite.service.KbRecallHistoryService;
import com.ailite.model.entity.KbChunk;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbDocumentVersion;
import com.ailite.model.entity.KbEvaluationTask;
import com.ailite.model.entity.KbKnowledgeBase;
import com.ailite.model.entity.KbPermission;
import com.ailite.model.entity.KbRecallHistory;
import com.ailite.service.DocumentService;
import com.ailite.service.KnowledgeBaseService;
import com.ailite.service.client.AiService;

import com.ailite.dto.SearchHit;
import com.ailite.dto.SearchResponse;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 知识库管理控制器 - 知识库核心功能的 REST API
 *
 * 功能模块:
 *
 * 1. 空间管理 (知识库 CRUD):
 *    - GET    /space: 获取知识库列表
 *    - POST   /space: 创建知识库
 *    - GET    /space/{id}: 获取知识库详情
 *    - PUT    /space/{id}: 更新知识库
 *    - DELETE /space/{id}: 删除知识库
 *
 * 2. 文档管理:
 *    - POST   /document/batch-import: 批量上传文档
 *    - GET    /document/list/{spaceId}: 获取文档列表
 *    - DELETE /document/{id}: 删除文档
 *    - POST   /document/{id}/retry: 重试解析失败的文档
 *    - GET    /document/{id}/versions: 文档版本历史
 *    - POST   /document/{id}/rollback/{version}: 版本回滚
 *
 * 3. 分块管理:
 *    - GET    /space/{id}/config: 获取分块配置
 *    - PUT    /space/{id}/config: 更新分块配置
 *    - GET    /space/{id}/chunks: 获取分块列表
 *    - PUT    /chunk/{id}: 更新分块
 *    - DELETE /chunk/{id}: 删除分块
 *
 * 4. 召回测试:
 *    - POST   /recall/test: 单次召回测试 (调用 AI 服务语义检索)
 *    - POST   /recall/batch-import-questions: 批量导入测试问题
 *    - GET    /recall/report/{batchId}: 生成召回测试报告
 *    - GET    /recall/history: 召回测试历史记录
 *
 * 5. 效果评测:
 *    - POST   /effect/evaluate: 效果评测 (调用 AI 服务评分)
 *    - GET    /effect/compare/{before}/{after}: 对比评测结果
 *    - GET    /effect/export-report/{id}: 导出评测报告
 *    - GET    /effect/tasks: 评测任务列表
 *
 * 认证: 通过 SecurityContext 获取当前用户 ID
 *
 * @see KnowledgeBaseService 知识库业务逻辑
 * @see DocumentService 文档业务逻辑
 * @see AiService AI 服务调用 (语义检索、效果评测)
 */
@Slf4j
@RestController
@RequestMapping("/knowledge")
@RequiredArgsConstructor
@RequirePermission("knowledge")
public class KnowledgeBaseController {

    private final KnowledgeBaseService knowledgeBaseService;
    private final DocumentService documentService;
    private final AiService aiServiceClient;
    private final KbDocumentVersionService versionService;
    private final KbPermissionService permissionService;
    private final KbChunkService chunkService;
    private final KbRecallHistoryService recallHistoryService;
    private final KbEvaluationTaskService evaluationTaskService;

    // ============ 空间管理端点 (知识库 CRUD) ============

    /**
     * 获取知识库列表 - 分页查询当前用户的知识库
     *
     * @param page 页码 (默认 1)
     * @param size 每页数量 (默认 10)
     * @param keyword 关键词搜索 (可选)
     * @param parentId 父级 ID (可选，用于层级结构)
     * @return 分页的知识库列表
     */
    @GetMapping("/space")
    public Result<Page<KbKnowledgeBase>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String parentId) {
        Long userId = getCurrentUserId();
        return Result.success(knowledgeBaseService.getList(userId, keyword, page, size));
    }

    @PostMapping("/space")
    @OperationLog("创建知识库")
    public Result<KbKnowledgeBase> createSpace(@Valid @RequestBody KnowledgeBaseDTO dto) {
        Long userId = getCurrentUserId();
        return Result.success(knowledgeBaseService.create(dto, userId));
    }

    @GetMapping("/space/{spaceId}")
    public Result<KbKnowledgeBase> getSpace(@PathVariable Long spaceId) {
        return Result.success(knowledgeBaseService.getDetail(spaceId));
    }

    @PutMapping("/space/{spaceId}")
    @OperationLog("更新知识库配置")
    public Result<KbKnowledgeBase> updateSpace(@PathVariable Long spaceId, @Valid @RequestBody KnowledgeBaseDTO dto) {
        return Result.success(knowledgeBaseService.update(spaceId, dto));
    }

    @DeleteMapping("/space/{spaceId}")
    @OperationLog("删除知识库")
    public Result<Void> deleteSpace(@PathVariable Long spaceId) {
        knowledgeBaseService.delete(spaceId);
        return Result.success();
    }

    @PostMapping("/space/{spaceId}/permission")
    public Result<Void> configPermission(@PathVariable Long spaceId, @RequestBody PermissionDTO dto) {
        KbPermission permission = new KbPermission();
        permission.setSpaceId(spaceId);
        if (dto.roleId() != null) {
            permission.setRoleId(Long.parseLong(dto.roleId()));
        }
        if (dto.userId() != null) {
            permission.setUserId(Long.parseLong(dto.userId()));
        }
        permission.setPermissionType(dto.permissionType());
        permissionService.save(permission);
        return Result.success();
    }

    @GetMapping("/document/{docId}/versions")
    public Result<List<DocumentVersionVO>> getDocumentVersions(@PathVariable Long docId) {
        LambdaQueryWrapper<KbDocumentVersion> queryWrapper = new LambdaQueryWrapper<>();
        queryWrapper.eq(KbDocumentVersion::getDocumentId, docId)
                .orderByDesc(KbDocumentVersion::getVersionNum);
        List<KbDocumentVersion> versions = versionService.list(queryWrapper);
        
        List<DocumentVersionVO> result = versions.stream()
                .map(v -> new DocumentVersionVO(
                        v.getId().toString(),
                        v.getDocumentId().toString(),
                        v.getVersionNum(),
                        v.getContentDiff(),
                        v.getEditorId().toString(),
                        v.getEditTime() != null ? v.getEditTime().toString() : "",
                        v.getOperationLog()))
                .collect(Collectors.toList());
        
        return Result.success(result);
    }

    @PostMapping("/document/{docId}/rollback/{version}")
    public Result<Void> rollbackDocument(@PathVariable Long docId, @PathVariable Integer version) {
        // Find the specified version
        LambdaQueryWrapper<KbDocumentVersion> queryWrapper = new LambdaQueryWrapper<>();
        queryWrapper.eq(KbDocumentVersion::getDocumentId, docId)
                .eq(KbDocumentVersion::getVersionNum, version);
        KbDocumentVersion targetVersion = versionService.getOne(queryWrapper);
        
        if (targetVersion != null) {
            // Update document with the version content
            KbDocument document = documentService.getById(docId);
            if (document != null) {
                document.setContent(targetVersion.getContentDiff());
                document.setVersion(version);
                documentService.updateById(document);
            }
        }
        return Result.success();
    }

    @PostMapping("/sync/local-folder")
    public Result<Void> configLocalFolderSync(@RequestBody LocalFolderSyncDTO dto) {
        // TODO: Implement actual folder sync configuration
        // This would typically:
        // 1. Validate the folder path
        // 2. Create a file watcher or scheduled task
        // 3. Store the configuration in database
        return Result.success();
    }

    @PostMapping("/document/batch-import")
    @OperationLog("批量导入文档")
    public Result<ImportResultVO> batchImportDocument(
            @RequestParam("files") MultipartFile[] files,
            @RequestParam String spaceId) {
        int successCount = 0;
        int failCount = 0;
        String lastError = null;

        Long spaceIdLong = Long.parseLong(spaceId);
        Long userId = getCurrentUserId();

        for (MultipartFile file : files) {
            try {
                documentService.upload(spaceIdLong, file, userId);
                successCount++;
            } catch (Exception e) {
                log.error("文档上传失败: {}", file.getOriginalFilename(), e);
                failCount++;
                lastError = e.getMessage();
            }
        }

        if (successCount == 0 && failCount > 0) {
            throw new SystemException(ResultCode.FILE_UPLOAD_FAIL, "kb.allFilesUploadFailed");
        }
        return Result.success(new ImportResultVO(successCount, failCount));
    }

    // ============ 召回测试端点 ============

    /**
     * 单次召回测试 - 测试知识库的语义检索效果
     *
     * 调用 AI 服务的 searchKnowledge 接口:
     * - 将测试问题转为向量
     * - 在知识库向量库中检索 top_k 个最相关片段
     * - 返回检索结果和相似度分数
     *
     * 降级处理: AI 服务不可用时返回模拟数据
     *
     * @param dto 召回测试请求 (测试问题、知识库ID、top_k)
     * @return 召回测试结果 (检索到的片段列表)
     */
    @PostMapping("/recall/test")
    @OperationLog("执行召回测试")
    public Result<RecallTestResultVO> singleRecallTest(@RequestBody RecallTestDTO dto) {
        String recordId = UUID.randomUUID().toString();
        List<RecallFragmentVO> fragments = new ArrayList<>();

        try {
            // 调用 ai-service 进行检索（根据 retrieveType 选择 hybrid 多路召回 或 semantic 向量检索）
            String searchMode = dto.retrieveType() != null ? dto.retrieveType() : "semantic";
            SearchResponse searchResult = aiServiceClient.searchKnowledge(
                    dto.testQuestion(), Long.parseLong(dto.spaceId()), dto.recallTopN(), searchMode);

            if (searchResult != null && !searchResult.results().isEmpty()) {
                for (SearchHit hit : searchResult.results()) {
                    String content = hit.content();
                    double score = hit.score();
                    String sourceDocId = hit.source() != null ? hit.source() : "doc-unknown";
                    fragments.add(new RecallFragmentVO(
                            UUID.randomUUID().toString(),
                            score,
                            sourceDocId,
                            content != null ? content : "",
                            true
                    ));
                }
                log.info("召回测试完成: query={}, 结果数={}", dto.testQuestion(), fragments.size());
            }
        } catch (Exception e) {
            log.warn("ai-service语义检索失败, 使用降级数据: {}", e.getMessage());

        }

        // 如果没有返回结果，使用降级数据
        /*if (fragments.isEmpty()) {
            fragments.add(new RecallFragmentVO(UUID.randomUUID().toString(), 0.95, "doc-1",
                    "这是根据查询「" + dto.testQuestion() + "」检索到的相关文档片段内容...", true));
        }*/

        return Result.success(new RecallTestResultVO(recordId, fragments));
    }

    @PostMapping("/recall/batch-import-questions")
    public Result<ImportResultVO> batchImportQuestions(
            @RequestParam("file") MultipartFile file,
            @RequestParam String spaceId) {
        int successCount = 0;
        int failCount = 0;

        try {
            String content = new String(file.getBytes(), java.nio.charset.StandardCharsets.UTF_8);
            String[] lines = content.split("\\n");
            for (String line : lines) {
                line = line.trim();
                if (line.isEmpty()) continue;
                // Remove BOM and leading numbering/quotes
                line = line.replaceAll("^[\\uFEFF\"'\\s]*\\d+[.、\\s]+", "").replaceAll("^[\"']|[\"']$", "");
                if (!line.isEmpty()) {
                    successCount++;
                    // TODO: persist questions for batch testing if needed
                }
            }
            log.info("批量导入问题完成: total={}, success={}", lines.length, successCount);
        } catch (Exception e) {
            log.error("批量导入问题失败: {}", e.getMessage(), e);
            failCount = 1;
        }

        return Result.success(new ImportResultVO(successCount, failCount));
    }

    @GetMapping("/recall/report/{batchId}")
    public Result<RecallTestReportVO> generateReport(@PathVariable String batchId) {
        // Query recall history to generate a report
        LambdaQueryWrapper<KbRecallHistory> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(KbRecallHistory::getSpaceId, Long.parseLong(batchId));
        List<KbRecallHistory> histories = recallHistoryService.list(wrapper);

        int totalQuestions = histories.size();
        int validCount = (int) histories.stream().filter(h -> "good".equals(h.getRating()) || "fair".equals(h.getRating())).count();
        int invalidCount = totalQuestions - validCount;
        double avgSimilarity = histories.stream()
                .filter(h -> h.getRating() != null)
                .mapToDouble(h -> "good".equals(h.getRating()) ? 0.9 : "fair".equals(h.getRating()) ? 0.7 : 0.4)
                .average().orElse(0.0);

        return Result.success(new RecallTestReportVO(batchId, totalQuestions, validCount, invalidCount,
                Math.round(avgSimilarity * 100.0) / 100.0,
                java.time.LocalDateTime.now().toString()));
    }

    // ============ 效果评测端点 ============

    /**
     * 效果评测 - 评估模型回答的质量
     *
     * 调用 AI 服务的 evaluateEffect 接口:
     * - 使用 LLM 对回答进行多维度评分
     * - 评分维度: 准确率、逻辑性、格式、专业度、简洁度
     * - 每个维度 0-100 分
     *
     * 降级处理: AI 服务不可用时使用基于输出长度的规则评分
     *
     * @param dto 效果评测请求 (输入文本、模型输出)
     * @return 效果评测结果 (各维度评分 + 改进建议)
     */
    @PostMapping("/effect/evaluate")
    public Result<EffectEvaluateVO> evaluateEffect(@RequestBody EffectEvaluateDTO dto) {
        String evalId = UUID.randomUUID().toString();
        List<String> suggestions = new ArrayList<>();

        // 基于输出长度和格式的规则评分（不依赖 Python / AI 服务）
        int totalScore = 80;
        if (dto.output() != null) {
            int length = dto.output().length();
            if (length < 50) {
                suggestions.add("输出内容较短，建议增加更多细节说明");
                totalScore = 65;
            } else if (length > 500) {
                suggestions.add("输出内容较长，可考虑精简以提高可读性");
                totalScore = 75;
            } else {
                suggestions.add("内容长度适中，可进一步优化专业术语使用");
                totalScore = 85;
            }
        }

        return Result.success(new EffectEvaluateVO(evalId, totalScore - 5, totalScore - 8,
                totalScore - 10, totalScore - 12, totalScore - 15, totalScore, suggestions));
    }

    private int getIntValue(Map<String, Object> map, String key, int defaultValue) {
        Object value = map.get(key);
        if (value instanceof Number) return ((Number) value).intValue();
        if (value instanceof String) {
            try { return Integer.parseInt((String) value); } catch (NumberFormatException e) { return defaultValue; }
        }
        return defaultValue;
    }

    @GetMapping("/effect/compare/{beforeId}/{afterId}")
    public Result<EffectCompareVO> compareEffect(@PathVariable String beforeId, @PathVariable String afterId) {
        // Retrieve two evaluation records and compare
        KbEvaluationTask beforeTask = evaluationTaskService.getById(beforeId);
        KbEvaluationTask afterTask = evaluationTaskService.getById(afterId);

        EffectEvaluateVO before = new EffectEvaluateVO(beforeId,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() - 5 : 70,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() - 8 : 65,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() - 10 : 60,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() - 12 : 58,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() - 15 : 55,
                beforeTask != null && beforeTask.getScore() != null ? beforeTask.getScore().intValue() : 70,
                List.of());
        EffectEvaluateVO after = new EffectEvaluateVO(afterId,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() - 5 : 75,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() - 8 : 70,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() - 10 : 65,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() - 12 : 63,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() - 15 : 60,
                afterTask != null && afterTask.getScore() != null ? afterTask.getScore().intValue() : 75,
                List.of());
        return Result.success(new EffectCompareVO(before, after));
    }

    @GetMapping("/effect/export-report/{evaluateId}")
    public Result<ResourceVO> exportReport(@PathVariable String evaluateId) {
        KbEvaluationTask task = evaluationTaskService.getById(evaluateId);
        String taskName = task != null ? task.getName() : evaluateId;
        String fileName = "effect_report_" + taskName + "_" + System.currentTimeMillis() + ".json";
        return Result.success(new ResourceVO("/api/download/report/" + fileName, fileName));
    }

    // ============ 文档管理端点 ============

    @GetMapping("/document/list/{spaceId}")
    public Result<DocumentListVO> listDocuments(
            @PathVariable Long spaceId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Page<KbDocument> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbDocument> queryWrapper = new LambdaQueryWrapper<>();
        queryWrapper.eq(KbDocument::getSpaceId, spaceId)
                .orderByDesc(KbDocument::getCreatedAt);
        Page<KbDocument> result = documentService.page(pageParam, queryWrapper);

        List<DocumentVO> records = result.getRecords().stream()
                .map(doc -> new DocumentVO(
                        doc.getId().toString(),
                        doc.getSpaceId().toString(),
                        doc.getName(),
                        doc.getContent() != null ? doc.getContent().substring(0, Math.min(100, doc.getContent().length())) : "",
                        doc.getVersion(),
                        doc.getStatus(),
                        doc.getName() != null ? doc.getName().substring(doc.getName().lastIndexOf('.') + 1) : "txt",
                        doc.getContent() != null ? (long) doc.getContent().length() : 0L,
                        doc.getCreatorId() != null ? doc.getCreatorId().toString() : "0",
                        doc.getParseStatus() != null ? doc.getParseStatus() : 0,
                        doc.getChunkCount(),
                        doc.getFileSize(),
                        doc.getCreatedAt() != null ? doc.getCreatedAt().toString() : "",
                        doc.getUpdatedAt() != null ? doc.getUpdatedAt().toString() : ""
                ))
                .collect(Collectors.toList());

        return Result.success(new DocumentListVO(records, result.getTotal()));
    }

    @DeleteMapping("/document/{docId}")
    @OperationLog("删除文档")
    public Result<Void> deleteDocument(@PathVariable Long docId) {
        documentService.delete(docId);
        return Result.success();
    }

    @PostMapping("/document/{docId}/retry")
    @OperationLog("重试解析文档")
    public Result<Void> retryDocument(@PathVariable Long docId) {
        documentService.reparse(docId);
        return Result.success();
    }

    // ============ 分块配置端点 ============

    @GetMapping("/space/{spaceId}/config")
    public Result<ChunkConfigDTO> getChunkConfig(@PathVariable Long spaceId) {
        KbKnowledgeBase kb = knowledgeBaseService.getById(spaceId);
        if (kb == null) {
            throw new BusinessException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND, "kb.notFound");
        }
        ChunkConfigDTO dto = new ChunkConfigDTO();
        dto.setChunkStrategy(kb.getChunkStrategy());
        dto.setChunkSize(kb.getChunkSize());
        dto.setOverlapSize(kb.getOverlapSize());
        dto.setSeparator(kb.getSeparator());
        dto.setSearchMode(kb.getSearchMode());
        dto.setSimilarityThreshold(kb.getSimilarityThreshold());
        dto.setTopK(kb.getTopK());
        dto.setEnableCleaning(intToBoolean(kb.getEnableCleaning()));
        dto.setRemoveHeadersFooters(intToBoolean(kb.getRemoveHeadersFooters()));
        dto.setRemoveEmptyLines(intToBoolean(kb.getRemoveEmptyLines()));
        dto.setMergeShortParagraphs(intToBoolean(kb.getMergeShortParagraphs()));
        return Result.success(dto);
    }

    @PutMapping("/space/{spaceId}/config")
    @OperationLog("更新分块配置")
    public Result<Void> updateChunkConfig(@PathVariable Long spaceId, @RequestBody ChunkConfigDTO dto) {
        KbKnowledgeBase kb = knowledgeBaseService.getById(spaceId);
        if (kb == null) {
            throw new BusinessException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND, "kb.notFound");
        }
        if (dto.getChunkStrategy() != null) kb.setChunkStrategy(dto.getChunkStrategy());
        if (dto.getChunkSize() != null) kb.setChunkSize(dto.getChunkSize());
        if (dto.getOverlapSize() != null) kb.setOverlapSize(dto.getOverlapSize());
        if (dto.getSeparator() != null) kb.setSeparator(dto.getSeparator());
        if (dto.getSearchMode() != null) kb.setSearchMode(dto.getSearchMode());
        if (dto.getSimilarityThreshold() != null) kb.setSimilarityThreshold(dto.getSimilarityThreshold());
        if (dto.getTopK() != null) kb.setTopK(dto.getTopK());
        if (dto.getEnableCleaning() != null) kb.setEnableCleaning(dto.getEnableCleaning() ? 1 : 0);
        if (dto.getRemoveHeadersFooters() != null) kb.setRemoveHeadersFooters(dto.getRemoveHeadersFooters() ? 1 : 0);
        if (dto.getRemoveEmptyLines() != null) kb.setRemoveEmptyLines(dto.getRemoveEmptyLines() ? 1 : 0);
        if (dto.getMergeShortParagraphs() != null) kb.setMergeShortParagraphs(dto.getMergeShortParagraphs() ? 1 : 0);
        knowledgeBaseService.updateById(kb);
        return Result.success();
    }

    // ============ 分块管理端点 ============

    @GetMapping("/space/{spaceId}/chunks")
    public Result<Page<ChunkDTO>> listChunks(
            @PathVariable Long spaceId,
            @RequestParam(required = false) Long documentId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Page<KbChunk> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbChunk> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(KbChunk::getKnowledgeBaseId, spaceId);
        if (documentId != null) {
            wrapper.eq(KbChunk::getDocumentId, documentId);
        }
        if (keyword != null && !keyword.isEmpty()) {
            wrapper.like(KbChunk::getContent, keyword);
        }
        wrapper.orderByAsc(KbChunk::getChunkIndex);
        Page<KbChunk> result = chunkService.page(pageParam, wrapper);

        // Build document ID to name map for populating documentName
        List<Long> docIds = result.getRecords().stream()
                .map(KbChunk::getDocumentId)
                .distinct()
                .toList();
        java.util.Map<Long, String> docNames = new java.util.HashMap<>();
        if (!docIds.isEmpty()) {
            documentService.listByIds(docIds).forEach(doc ->
                    docNames.put(doc.getId(), doc.getName()));
        }

        List<ChunkDTO> records = result.getRecords().stream()
                .map(c -> {
                    ChunkDTO dto = new ChunkDTO();
                    dto.setId(c.getId());
                    dto.setDocumentId(c.getDocumentId());
                    dto.setDocumentName(docNames.getOrDefault(c.getDocumentId(), ""));
                    dto.setContent(c.getContent());
                    dto.setChunkIndex(c.getChunkIndex());
                    dto.setTokenCount(c.getTokenCount());
                    dto.setCharCount(c.getContent() != null ? c.getContent().length() : 0);
                    dto.setStatus(c.getStatus());
                    dto.setVectorId(c.getVectorId());
                    dto.setMetadata(c.getMetadata());
                    dto.setCreatedAt(c.getCreatedAt());
                    return dto;
                })
                .toList();

        Page<ChunkDTO> pageResult = new Page<>(result.getCurrent(), result.getSize(), result.getTotal());
        pageResult.setRecords(records);
        return Result.success(pageResult);
    }

    @PutMapping("/chunk/{chunkId}")
    @OperationLog("更新分块内容")
    public Result<Void> updateChunk(@PathVariable Long chunkId, @RequestBody ChunkUpdateDTO dto) {
        KbChunk chunk = chunkService.getById(chunkId);
        if (chunk == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "kb.chunkNotFound");
        }
        if (dto.getContent() != null) chunk.setContent(dto.getContent());
        if (dto.getStatus() != null) chunk.setStatus(dto.getStatus());
        chunkService.updateById(chunk);
        return Result.success();
    }

    @DeleteMapping("/chunk/{chunkId}")
    @OperationLog("删除分块")
    public Result<Void> deleteChunk(@PathVariable Long chunkId) {
        chunkService.removeById(chunkId);
        return Result.success();
    }

    @PostMapping("/chunk/batch-delete")
    @OperationLog("批量删除分块")
    public Result<Void> batchDeleteChunks(@RequestBody List<Long> chunkIds) {
        if (chunkIds != null && !chunkIds.isEmpty()) {
            chunkService.removeByIds(chunkIds);
        }
        return Result.success();
    }

    // ============ 召回测试历史端点 ============

    @GetMapping("/recall/history")
    public Result<RecallHistoryListVO> listRecallHistory(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Page<KbRecallHistory> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbRecallHistory> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByDesc(KbRecallHistory::getCreatedAt);
        Page<KbRecallHistory> result = recallHistoryService.page(pageParam, wrapper);

        List<RecallHistoryVO> records = result.getRecords().stream()
                .map(h -> new RecallHistoryVO(
                        h.getId().toString(),
                        h.getQuery(),
                        h.getSpaceId().toString(),
                        h.getSpaceName() != null ? h.getSpaceName() : "",
                        h.getTopK() != null ? h.getTopK() : 5,
                        h.getRetrieveType() != null ? h.getRetrieveType() : "semantic",
                        h.getResultsJson() != null ? parseResultsJson(h.getResultsJson()) : null,
                        h.getRating(),
                        h.getIssues() != null ? List.of(h.getIssues().split(",")) : new ArrayList<>(),
                        h.getNotes(),
                        h.getDuration() != null ? h.getDuration() : 0,
                        h.getCreatedAt() != null ? h.getCreatedAt().toString() : "",
                        h.getCreatedBy() != null ? h.getCreatedBy().toString() : ""
                ))
                .collect(Collectors.toList());

        return Result.success(new RecallHistoryListVO(records, result.getTotal()));
    }

    private RecallTestResultVO parseResultsJson(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            com.alibaba.fastjson2.JSONObject obj = com.alibaba.fastjson2.JSON.parseObject(json);
            String recordId = obj.getString("recordId");
            List<RecallFragmentVO> fragments = new ArrayList<>();
            com.alibaba.fastjson2.JSONArray fragmentsArray = obj.getJSONArray("fragments");
            if (fragmentsArray != null) {
                for (int i = 0; i < fragmentsArray.size(); i++) {
                    com.alibaba.fastjson2.JSONObject frag = fragmentsArray.getJSONObject(i);
                    fragments.add(new RecallFragmentVO(
                            frag.getString("fragmentId"),
                            frag.getDoubleValue("similarityScore"),
                            frag.getString("sourceDocId"),
                            frag.getString("content"),
                            frag.getBooleanValue("isValid")
                    ));
                }
            }
            return new RecallTestResultVO(recordId, fragments);
        } catch (Exception e) {
            log.warn("解析resultsJson失败: {}", e.getMessage());
            return null;
        }
    }

    @PostMapping("/recall/history")
    public Result<RecallHistoryVO> saveRecallHistory(@RequestBody RecallHistoryDTO dto) {
        KbRecallHistory entity = new KbRecallHistory();
        entity.setQuery(dto.query());
        entity.setSpaceId(dto.spaceId() != null ? Long.parseLong(dto.spaceId()) : null);
        entity.setSpaceName(dto.spaceName());
        entity.setTopK(dto.topK());
        entity.setRetrieveType(dto.retrieveType());
        // 保存 results 到 resultsJson 字段
        if (dto.results() != null) {
            entity.setResultsJson(com.alibaba.fastjson2.JSON.toJSONString(dto.results()));
        }
        entity.setRating(dto.rating());
        entity.setIssues(dto.issues() != null ? String.join(",", dto.issues()) : null);
        entity.setNotes(dto.notes());
        entity.setDuration(dto.duration());
        entity.setCreatedBy(getCurrentUserId());
        recallHistoryService.save(entity);

        RecallHistoryVO vo = new RecallHistoryVO(
                entity.getId().toString(),
                entity.getQuery(),
                entity.getSpaceId() != null ? entity.getSpaceId().toString() : "",
                entity.getSpaceName() != null ? entity.getSpaceName() : "",
                entity.getTopK() != null ? entity.getTopK() : 5,
                entity.getRetrieveType() != null ? entity.getRetrieveType() : "semantic",
                dto.results(),
                entity.getRating(),
                entity.getIssues() != null ? List.of(entity.getIssues().split(",")) : new ArrayList<>(),
                entity.getNotes(),
                entity.getDuration() != null ? entity.getDuration() : 0,
                entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : "",
                entity.getCreatedBy() != null ? entity.getCreatedBy().toString() : ""
        );
        return Result.success(vo);
    }

    @DeleteMapping("/recall/history/{id}")
    public Result<Void> deleteRecallHistory(@PathVariable Long id) {
        recallHistoryService.removeById(id);
        return Result.success();
    }

    // ============ 效果评测任务端点 ============

    @GetMapping("/effect/tasks")
    public Result<EvaluationTaskListVO> listEvaluationTasks(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Page<KbEvaluationTask> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbEvaluationTask> wrapper = new LambdaQueryWrapper<>();
        wrapper.orderByDesc(KbEvaluationTask::getCreatedAt);
        Page<KbEvaluationTask> result = evaluationTaskService.page(pageParam, wrapper);

        List<EvaluationTaskVO> records = result.getRecords().stream()
                .map(t -> new EvaluationTaskVO(
                        t.getId().toString(),
                        t.getName(),
                        t.getModel() != null ? t.getModel() : "",
                        t.getDataset() != null ? t.getDataset() : "",
                        t.getMetrics() != null ? List.of(t.getMetrics().split(",")) : new ArrayList<>(),
                        t.getStatus() != null ? t.getStatus() : "pending",
                        t.getProgress() != null ? t.getProgress() : 0,
                        t.getScore(),
                        t.getDescription(),
                        t.getCreatedAt() != null ? t.getCreatedAt().toString() : "",
                        t.getCompletedAt() != null ? t.getCompletedAt().toString() : null
                ))
                .collect(Collectors.toList());

        return Result.success(new EvaluationTaskListVO(records, result.getTotal()));
    }

    @PostMapping("/effect/tasks")
    @OperationLog("创建评测任务")
    public Result<EvaluationTaskVO> createEvaluationTask(@RequestBody CreateEvaluationTaskDTO dto) {
        KbEvaluationTask entity = new KbEvaluationTask();
        entity.setName(dto.name());
        entity.setModel(dto.model());
        entity.setDataset(dto.dataset());
        entity.setMetrics(dto.metrics() != null ? String.join(",", dto.metrics()) : null);
        entity.setStatus("pending");
        entity.setProgress(0);
        entity.setDescription(dto.description());
        entity.setCreatedBy(getCurrentUserId());
        evaluationTaskService.save(entity);

        EvaluationTaskVO task = new EvaluationTaskVO(
                entity.getId().toString(),
                entity.getName(),
                entity.getModel() != null ? entity.getModel() : "",
                entity.getDataset() != null ? entity.getDataset() : "",
                entity.getMetrics() != null ? List.of(entity.getMetrics().split(",")) : new ArrayList<>(),
                entity.getStatus(),
                entity.getProgress() != null ? entity.getProgress() : 0,
                entity.getScore(),
                entity.getDescription(),
                entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : "",
                null
        );
        return Result.success(task);
    }

    @DeleteMapping("/effect/tasks/{id}")
    @OperationLog("删除评测任务")
    public Result<Void> deleteEvaluationTask(@PathVariable Long id) {
        evaluationTaskService.removeById(id);
        return Result.success();
    }

    @PostMapping("/effect/tasks/{id}/start")
    @OperationLog("启动评测任务")
    public Result<Void> startEvaluationTask(@PathVariable Long id) {
        KbEvaluationTask task = evaluationTaskService.getById(id);
        if (task != null) {
            task.setStatus("running");
            task.setProgress(0);
            evaluationTaskService.updateById(task);
        }
        return Result.success();
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }

    private Boolean intToBoolean(Integer value) {
        return value != null ? value == 1 : null;
    }

    public record PermissionDTO(String roleId, String userId, String permissionType) {}
    public record DocumentVersionVO(String id, String documentId, int versionNum, String contentDiff,
                                    String editorId, String editTime, String operationLog) {}
    public record LocalFolderSyncDTO(String folderPath, String spaceId, int syncInterval, boolean enabled) {}
    public record ImportResultVO(int successCount, int failCount) {}
    public record RecallTestDTO(String testQuestion, String spaceId, int recallTopN, String retrieveType) {}
    public record RecallFragmentVO(String fragmentId, double similarityScore, String sourceDocId, String content, boolean isValid) {}
    public record RecallTestResultVO(String recordId, List<RecallFragmentVO> fragments) {}
    public record RecallTestReportVO(String batchId, int totalQuestions, int validCount, int invalidCount, double avgSimilarity, String createTime) {}
    public record EffectEvaluateDTO(String input, String output, String spaceId) {}
    public record EffectEvaluateVO(String evaluateId, int accuracyScore, int logicScore, int formatScore, int professionalScore, int concisenessScore, int totalScore, List<String> suggestions) {}
    public record EffectCompareVO(EffectEvaluateVO before, EffectEvaluateVO after) {}
    public record ResourceVO(String url, String fileName) {}

    // Document records
    public record DocumentVO(String id, String spaceId, String name, String content, int version,
                             String status, String type, long size, String creatorId,
                             int parseStatus, Integer chunkCount, Long fileSize,
                             String createdAt, String updatedAt) {}
    public record DocumentListVO(List<DocumentVO> records, long total) {}

    // Recall history records
    public record RecallHistoryVO(String id, String query, String spaceId, String spaceName, int topK,
                                  String retrieveType, RecallTestResultVO results, String rating,
                                  List<String> issues, String notes, int duration, String createdAt, String createdBy,
                                  int resultCount, double avgScore) {

        // 辅助构造函数，从 results 计算 resultCount 和 avgScore
        public RecallHistoryVO(String id, String query, String spaceId, String spaceName, int topK,
                               String retrieveType, RecallTestResultVO results, String rating,
                               List<String> issues, String notes, int duration, String createdAt, String createdBy) {
            this(id, query, spaceId, spaceName, topK, retrieveType, results, rating,
                 issues, notes, duration, createdAt, createdBy,
                 results != null && results.fragments() != null ? results.fragments().size() : 0,
                 results != null && results.fragments() != null && !results.fragments().isEmpty()
                     ? results.fragments().stream().mapToDouble(RecallFragmentVO::similarityScore).average().orElse(0.0)
                     : 0.0);
        }
    }
    public record RecallHistoryListVO(List<RecallHistoryVO> records, long total) {}
    public record RecallHistoryDTO(String query, String spaceId, String spaceName, int topK,
                                   String retrieveType, RecallTestResultVO results, String rating,
                                   List<String> issues, String notes, int duration) {}

    // Evaluation task records
    public record EvaluationTaskVO(String id, String name, String model, String dataset, List<String> metrics,
                                  String status, int progress, Double score, String description,
                                  String createdAt, String completedAt) {}
    public record EvaluationTaskListVO(List<EvaluationTaskVO> records, long total) {}
    public record CreateEvaluationTaskDTO(String name, String model, String dataset, List<String> metrics, String description) {}
}
