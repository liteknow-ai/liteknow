package com.ailite.service;

import com.ailite.model.entity.KbDocument;
import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collection;
import java.util.List;

public interface DocumentService {

    KbDocument upload(Long knowledgeBaseId, MultipartFile file, Long userId);

    Page<KbDocument> getList(Long knowledgeBaseId, int page, int size);

    void delete(Long id);

    void reparse(Long id);

    void updateParseStatus(Long id, Integer status, String error);

    KbDocument getById(Long id);

    void updateById(KbDocument document);

    Page<KbDocument> page(Page<KbDocument> page, Wrapper<KbDocument> wrapper);

    List<KbDocument> listByIds(Collection<? extends Long> idList);
}
