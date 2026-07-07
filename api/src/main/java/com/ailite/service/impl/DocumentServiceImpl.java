package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.mapper.KbChunkMapper;
import com.ailite.mapper.KbDocumentMapper;
import com.ailite.mapper.KbKnowledgeBaseMapper;
import com.ailite.model.entity.KbChunk;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbKnowledgeBase;
import com.ailite.service.DocumentJobService;
import com.ailite.service.DocumentService;
import com.ailite.service.StorageService;
import com.ailite.service.client.AiService;
import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;

import java.util.Collection;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentServiceImpl implements DocumentService {

    private final KbDocumentMapper documentMapper;
    private final KbKnowledgeBaseMapper knowledgeBaseMapper;
    private final KbChunkMapper chunkMapper;
    private final StorageService storageService;
    private final DocumentJobService documentJobService;
    private final AiService aiServiceClient;

    @Override
    public KbDocument upload(Long knowledgeBaseId, MultipartFile file, Long userId) {
        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(knowledgeBaseId);
        if (kb == null) {
            throw new IllegalArgumentException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND.getMessage());
        }

        String originalFilename = file.getOriginalFilename();
        String fileType = getFileExtension(originalFilename);
        String contentType = file.getContentType();

        // 使用临时文件上传，避免大文件OOM
        Path tempFile = null;
        String objectKey;
        long fileSize;

        try {
            // 创建临时文件
            tempFile = Files.createTempFile("upload-", "." + fileType);
            file.transferTo(tempFile);

            fileSize = Files.size(tempFile);

            // 使用文件路径上传
            objectKey = storageService.uploadFromFile(knowledgeBaseId, originalFilename, tempFile, contentType);

            log.info("文档上传成功: name={}, objectKey={}, size={}", originalFilename, objectKey, fileSize);

        } catch (Exception e) {
            log.error("文档上传失败: {}", e.getMessage(), e);
            throw new RuntimeException("文档上传失败: " + e.getMessage());
        } finally {
            // 清理临时文件
            if (tempFile != null) {
                try {
                    Files.deleteIfExists(tempFile);
                } catch (Exception e) {
                    log.warn("临时文件清理失败: {}", tempFile, e);
                }
            }
        }

        KbDocument document = new KbDocument();
        document.setSpaceId(knowledgeBaseId);
        document.setName(originalFilename);  // 保留原始文件名用于展示
        document.setFilePath(objectKey);      // 存储路径使用 UUID 重命名
        document.setFileType(fileType);
        document.setFileSize(fileSize);
        document.setChunkCount(0);
        document.setParseStatus(1);  // 1 = pending (等待处理)，上传后进入向量化队列
        document.setStatus("active");
        document.setVersion(1);
        document.setUserId(userId);
        document.setCreatorId(userId);
        documentMapper.insert(document);

        kb.setDocCount(kb.getDocCount() + 1);
        knowledgeBaseMapper.updateById(kb);

        // Create a job for async processing (download → parse → chunk → embed)
        documentJobService.createJob(document);

        log.info("Document uploaded: id={}, name={}, s3Key={}, status=pending", document.getId(), originalFilename, objectKey);
        return document;
    }

    @Override
    public Page<KbDocument> getList(Long knowledgeBaseId, int page, int size) {
        Page<KbDocument> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbDocument> wrapper = new LambdaQueryWrapper<>();
        if (knowledgeBaseId != null) {
            wrapper.eq(KbDocument::getSpaceId, knowledgeBaseId);
        }
        wrapper.orderByDesc(KbDocument::getCreatedAt);
        return documentMapper.selectPage(pageParam, wrapper);
    }

    @Override
    public void delete(Long id) {
        KbDocument doc = documentMapper.selectById(id);
        if (doc == null) {
            throw new IllegalArgumentException("文档不存在");
        }

        // Delete from S3 storage
        if (doc.getFilePath() != null) {
            try {
                storageService.delete(doc.getFilePath());
            } catch (Exception e) {
                log.warn("S3删除文件失败: {}", doc.getFilePath(), e);
            }
        }

        // Delete associated chunks
        chunkMapper.delete(new LambdaQueryWrapper<KbChunk>()
                .eq(KbChunk::getDocumentId, id));

        // Get KB ID for downstream cleanup
        Long kbId = doc.getSpaceId() != null ? doc.getSpaceId() : doc.getKnowledgeBaseId();

        // Clean up vectors from vector store (best effort)
        if (kbId != null) {
            aiServiceClient.deleteDocumentVectors(kbId, String.valueOf(id));
        }

        // Update knowledge base counts
        if (kbId != null) {
            KbKnowledgeBase kb = knowledgeBaseMapper.selectById(kbId);
            if (kb != null) {
                if (kb.getDocCount() != null && kb.getDocCount() > 0) {
                    kb.setDocCount(kb.getDocCount() - 1);
                }
                knowledgeBaseMapper.updateById(kb);
            }
        }

        documentMapper.deleteById(id);
        log.info("Document deleted: id={}", id);
    }

    @Override
    public void reparse(Long id) {
        KbDocument doc = documentMapper.selectById(id);
        if (doc == null) {
            throw new IllegalArgumentException("文档不存在");
        }

        // Reset parse status
        doc.setParseStatus(0);
        doc.setParseError(null);
        doc.setChunkCount(0);
        documentMapper.updateById(doc);

        // Delete existing chunks
        chunkMapper.delete(new LambdaQueryWrapper<KbChunk>()
                .eq(KbChunk::getDocumentId, id));

        // Create a re-processing job
        documentJobService.createJob(doc);
        log.info("Document reparse queued: id={}", id);
    }

    @Override
    public void updateParseStatus(Long id, Integer status, String error) {
        KbDocument doc = documentMapper.selectById(id);
        if (doc == null) return;
        doc.setParseStatus(status);
        doc.setParseError(error);
        documentMapper.updateById(doc);
    }

    @Override
    public KbDocument getById(Long id) {
        return documentMapper.selectById(id);
    }

    @Override
    public void updateById(KbDocument document) {
        documentMapper.updateById(document);
    }

    @Override
    public Page<KbDocument> page(Page<KbDocument> page, Wrapper<KbDocument> wrapper) {
        return documentMapper.selectPage(page, wrapper);
    }

    @Override
    public List<KbDocument> listByIds(Collection<? extends Long> idList) {
        return documentMapper.selectBatchIds(idList);
    }

    private String getFileExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return "unknown";
        }
        return filename.substring(filename.lastIndexOf(".") + 1).toLowerCase();
    }
}
