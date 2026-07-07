package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.model.entity.KbDocument;
import com.ailite.service.DocumentService;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/documents")
@RequiredArgsConstructor
@RequirePermission("document")
public class DocumentController {

    private final DocumentService documentService;

    @PostMapping("/upload")
    @OperationLog("上传文档")
    public Result<KbDocument> upload(
            @RequestParam Long knowledgeBaseId,
            @RequestParam("file") MultipartFile file) {
        Long userId = getCurrentUserId();
        return Result.success(documentService.upload(knowledgeBaseId, file, userId));
    }

    @GetMapping
    public Result<Page<KbDocument>> list(
            @RequestParam(required = false) Long knowledgeBaseId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        return Result.success(documentService.getList(knowledgeBaseId, page, size));
    }

    @DeleteMapping("/{id}")
    @OperationLog("删除文档")
    public Result<Void> delete(@PathVariable Long id) {
        documentService.delete(id);
        return Result.success();
    }

    @PostMapping("/{id}/reparse")
    @OperationLog("重新解析文档")
    public Result<Void> reparse(@PathVariable Long id) {
        documentService.reparse(id);
        return Result.success();
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return (Long) authentication.getPrincipal();
    }
}
