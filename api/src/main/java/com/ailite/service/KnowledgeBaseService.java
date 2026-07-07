package com.ailite.service;

import com.ailite.dto.KnowledgeBaseDTO;
import com.ailite.model.entity.KbKnowledgeBase;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import java.util.List;

public interface KnowledgeBaseService {

    KbKnowledgeBase getById(Long id);

    Page<KbKnowledgeBase> getList(Long userId, String keyword, int page, int size);

    KbKnowledgeBase create(KnowledgeBaseDTO dto, Long userId);

    KbKnowledgeBase update(Long id, KnowledgeBaseDTO dto);

    void updateById(KbKnowledgeBase kb);

    void delete(Long id);

    KbKnowledgeBase getDetail(Long id);

    long count();

    List<KbKnowledgeBase> list();
}
