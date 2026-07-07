package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.dto.KnowledgeBaseDTO;
import com.ailite.mapper.KbChunkMapper;
import com.ailite.mapper.KbDocumentMapper;
import com.ailite.mapper.KbKnowledgeBaseMapper;
import com.ailite.model.entity.KbChunk;
import com.ailite.model.entity.KbDocument;
import com.ailite.model.entity.KbKnowledgeBase;
import com.ailite.service.KnowledgeBaseService;
import com.ailite.service.client.AiService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;

import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeBaseServiceImpl implements KnowledgeBaseService {

    private final KbKnowledgeBaseMapper knowledgeBaseMapper;
    private final KbDocumentMapper documentMapper;
    private final KbChunkMapper chunkMapper;
    private final AiService aiServiceClient;

    @Override
    public KbKnowledgeBase getById(Long id) {
        return knowledgeBaseMapper.selectById(id);
    }

    @Override
    public Page<KbKnowledgeBase> getList(Long userId, String keyword, int page, int size) {
        Page<KbKnowledgeBase> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<KbKnowledgeBase> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(KbKnowledgeBase::getUserId, userId);
        }
        if (keyword != null && !keyword.isEmpty()) {
            wrapper.like(KbKnowledgeBase::getName, keyword)
                    .or().like(KbKnowledgeBase::getDescription, keyword);
        }
        wrapper.orderByDesc(KbKnowledgeBase::getCreatedAt);
        return knowledgeBaseMapper.selectPage(pageParam, wrapper);
    }

    @Override
    public KbKnowledgeBase create(KnowledgeBaseDTO dto, Long userId) {
        KbKnowledgeBase kb = new KbKnowledgeBase();
        BeanUtils.copyProperties(dto, kb);
        kb.setUserId(userId);
        kb.setDocCount(0);
        kb.setChunkCount(0);
        kb.setStatus(1);

        // 设置知识库配置默认值（生产级参数）
        kb.setChunkStrategy("smart");
        kb.setChunkSize(1500);
        kb.setOverlapSize(200);
        kb.setSeparator("\n\n");
        kb.setSearchMode("hybrid");
        kb.setSimilarityThreshold(0.3);
        kb.setTopK(10);
        kb.setEnableCleaning(1);
        kb.setRemoveHeadersFooters(0);
        kb.setRemoveEmptyLines(1);
        kb.setMergeShortParagraphs(1);

        knowledgeBaseMapper.insert(kb);
        return kb;
    }

    @Override
    public KbKnowledgeBase update(Long id, KnowledgeBaseDTO dto) {
        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(id);
        if (kb == null) {
            throw new IllegalArgumentException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND.getMessage());
        }
        if (dto.getName() != null) {
            kb.setName(dto.getName());
        }
        if (dto.getDescription() != null) {
            kb.setDescription(dto.getDescription());
        }
        if (dto.getCategory() != null) {
            kb.setCategory(dto.getCategory());
        }
        knowledgeBaseMapper.updateById(kb);
        return kb;
    }

    @Override
    public void delete(Long id) {
        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(id);
        if (kb == null) {
            throw new IllegalArgumentException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND.getMessage());
        }

        // Delete all chunks for this KB
        chunkMapper.delete(new LambdaQueryWrapper<KbChunk>()
                .eq(KbChunk::getKnowledgeBaseId, id));

        // Delete all documents for this KB
        documentMapper.delete(new LambdaQueryWrapper<KbDocument>()
                .eq(KbDocument::getSpaceId, id));

        // Delete vector collection from ai-service (best effort)
        try {
            aiServiceClient.deleteIndex(id);
        } catch (Exception e) {
            log.warn("删除知识库向量索引失败: {}", e.getMessage());
        }

        knowledgeBaseMapper.deleteById(id);
    }

    @Override
    public KbKnowledgeBase getDetail(Long id) {
        KbKnowledgeBase kb = knowledgeBaseMapper.selectById(id);
        if (kb == null) {
            throw new IllegalArgumentException(ResultCode.KNOWLEDGE_BASE_NOT_FOUND.getMessage());
        }
        return kb;
    }

    @Override
    public void updateById(KbKnowledgeBase kb) {
        knowledgeBaseMapper.updateById(kb);
    }

    @Override
    public long count() {
        return knowledgeBaseMapper.selectCount(null);
    }

    @Override
    public List<KbKnowledgeBase> list() {
        return knowledgeBaseMapper.selectList(null);
    }
}
