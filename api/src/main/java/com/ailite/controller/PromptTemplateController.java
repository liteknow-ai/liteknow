package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.model.entity.*;
import com.ailite.harness.prompt.PromptRenderService;
import com.ailite.harness.prompt.PromptTemplateCache;
import com.ailite.service.SysPromptEvalService;
import com.ailite.service.SysPromptFragmentService;
import com.ailite.service.SysPromptI18nService;
import com.ailite.service.SysPromptOverrideService;
import com.ailite.service.SysPromptTemplateService;
import com.ailite.service.SysPromptVersionService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * Prompt 模板管理 API。
 */
@RestController
@RequestMapping("/prompt-templates")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class PromptTemplateController {

    private final SysPromptTemplateService templateService;
    private final SysPromptI18nService i18nService;
    private final SysPromptVersionService versionService;
    private final SysPromptOverrideService overrideService;
    private final SysPromptEvalService evalService;
    private final SysPromptFragmentService fragmentService;
    private final PromptRenderService renderService;
    private final PromptTemplateCache cache;

    // ==================== 模板 CRUD ====================

    @GetMapping
    public Result<IPage<SysPromptTemplate>> list(
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        var wrapper = new LambdaQueryWrapper<SysPromptTemplate>();
        if (category != null && !category.isBlank()) {
            wrapper.eq(SysPromptTemplate::getCategory, category);
        }
        wrapper.orderByDesc(SysPromptTemplate::getUpdatedAt);
        return Result.success(templateService.page(new Page<>(page, size), wrapper));
    }

    @GetMapping("/{id}")
    public Result<SysPromptTemplate> getById(@PathVariable Long id) {
        return Result.success(templateService.getById(id));
    }

    @PostMapping
    @RequiresRole({"admin", "operator"})
    public Result<SysPromptTemplate> create(@RequestBody SysPromptTemplate template) {
        template.setVersion(1);
        template.setStatus("draft");
        template.setCreatedAt(LocalDateTime.now());
        template.setUpdatedAt(LocalDateTime.now());

        // 保存模板元数据（content 字段有 @TableField(exist=false)，不会写入 DB）
        templateService.save(template);

        // 内容保存到 sys_prompt_i18n
        if (template.getContent() != null && !template.getContent().isBlank()) {
            SysPromptI18n i18n = new SysPromptI18n();
            i18n.setTemplateId(template.getId());
            i18n.setLocale("default");
            i18n.setContent(template.getContent());
            i18n.setCreatedAt(LocalDateTime.now());
            i18nService.save(i18n);
        }

        cache.invalidateAll();
        return Result.success(template);
    }

    @PutMapping("/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<Void> update(@PathVariable Long id, @RequestBody SysPromptTemplate template) {
        template.setId(id);
        template.setUpdatedAt(LocalDateTime.now());
        templateService.updateById(template);

        // 更新 i18n 内容
        if (template.getContent() != null) {
            SysPromptI18n i18n = i18nService.getOne(
                    new LambdaQueryWrapper<SysPromptI18n>()
                            .eq(SysPromptI18n::getTemplateId, id)
                            .eq(SysPromptI18n::getLocale, "default"));
            if (i18n != null) {
                i18n.setContent(template.getContent());
                i18nService.updateById(i18n);
            } else if (!template.getContent().isBlank()) {
                SysPromptI18n newI18n = new SysPromptI18n();
                newI18n.setTemplateId(id);
                newI18n.setLocale("default");
                newI18n.setContent(template.getContent());
                newI18n.setCreatedAt(LocalDateTime.now());
                i18nService.save(newI18n);
            }
        }

        cache.invalidateAll();
        return Result.success();
    }

    @DeleteMapping("/{id}")
    @RequiresRole({"admin"})
    public Result<Void> delete(@PathVariable Long id) {
        templateService.removeById(id);
        cache.invalidateAll();
        return Result.success();
    }

    // ==================== 渲染 ====================

    @PostMapping("/render/{name}")
    public Result<String> render(@PathVariable String name,
                                  @RequestParam(required = false) Long agentId,
                                  @RequestBody(required = false) Map<String, String> variables) {
        String result = renderService.render(name, agentId, variables);
        return Result.success(result);
    }

    @GetMapping("/render/{name}")
    public Result<PromptRenderService.RenderedTemplate> getRendered(
            @PathVariable String name,
            @RequestParam(required = false) Long agentId) {
        PromptRenderService.RenderedTemplate result = renderService.getTemplate(name, agentId);
        if (result == null) {
            return Result.fail("模板不存在: " + name);
        }
        return Result.success(result);
    }

    // ==================== 版本管理 ====================

    @PostMapping("/{id}/publish")
    @RequiresRole({"admin", "operator"})
    public Result<SysPromptVersion> publish(@PathVariable Long id) {
        return Result.success(renderService.publishVersion(id));
    }

    @GetMapping("/{id}/versions")
    public Result<List<SysPromptVersion>> versions(@PathVariable Long id) {
        return Result.success(versionService.list(
                new LambdaQueryWrapper<SysPromptVersion>()
                        .eq(SysPromptVersion::getTemplateId, id)
                        .orderByDesc(SysPromptVersion::getVersion)));
    }

    @PostMapping("/{id}/rollback/{version}")
    @RequiresRole({"admin", "operator"})
    public Result<SysPromptTemplate> rollback(@PathVariable Long id, @PathVariable int version) {
        return Result.success(renderService.rollback(id, version));
    }

    // ==================== 国际化 ====================

    @GetMapping("/{id}/i18n")
    public Result<List<SysPromptI18n>> getI18n(@PathVariable Long id) {
        return Result.success(i18nService.list(
                new LambdaQueryWrapper<SysPromptI18n>()
                        .eq(SysPromptI18n::getTemplateId, id)));
    }

    @PutMapping("/{id}/i18n")
    @RequiresRole({"admin", "operator"})
    public Result<Void> saveI18n(@PathVariable Long id, @RequestBody List<SysPromptI18n> items) {
        i18nService.remove(new LambdaQueryWrapper<SysPromptI18n>().eq(SysPromptI18n::getTemplateId, id));
        for (SysPromptI18n item : items) {
            item.setTemplateId(id);
            item.setCreatedAt(LocalDateTime.now());
            i18nService.save(item);
        }
        return Result.success();
    }

    // ==================== Agent 覆盖 ====================

    @GetMapping("/{templateId}/override/{agentId}")
    public Result<SysPromptOverride> getOverride(@PathVariable Long templateId, @PathVariable Long agentId) {
        SysPromptOverride override = overrideService.getOne(
                new LambdaQueryWrapper<SysPromptOverride>()
                        .eq(SysPromptOverride::getTemplateId, templateId)
                        .eq(SysPromptOverride::getAgentId, agentId));
        return Result.success(override);
    }

    @PutMapping("/{templateId}/override/{agentId}")
    @RequiresRole({"admin", "operator"})
    public Result<Void> saveOverride(@PathVariable Long templateId, @PathVariable Long agentId,
                                      @RequestBody SysPromptOverride override) {
        override.setTemplateId(templateId);
        override.setAgentId(agentId);
        override.setUpdatedAt(LocalDateTime.now());

        SysPromptOverride existing = overrideService.getOne(
                new LambdaQueryWrapper<SysPromptOverride>()
                        .eq(SysPromptOverride::getTemplateId, templateId)
                        .eq(SysPromptOverride::getAgentId, agentId));
        if (existing != null) {
            override.setId(existing.getId());
            overrideService.updateById(override);
        } else {
            override.setCreatedAt(LocalDateTime.now());
            overrideService.save(override);
        }
        return Result.success();
    }

    // ==================== 评测 ====================

    @GetMapping("/{id}/evals")
    public Result<List<SysPromptEval>> getEvals(@PathVariable Long id) {
        return Result.success(evalService.list(
                new LambdaQueryWrapper<SysPromptEval>()
                        .eq(SysPromptEval::getTemplateId, id)
                        .orderByDesc(SysPromptEval::getCreatedAt)));
    }

    @PostMapping("/{id}/evals")
    @RequiresRole({"admin", "operator"})
    public Result<SysPromptEval> addEval(@PathVariable Long id, @RequestBody SysPromptEval eval) {
        eval.setTemplateId(id);
        eval.setCreatedAt(LocalDateTime.now());
        evalService.save(eval);
        return Result.success(eval);
    }

    // ==================== 片段 ====================

    @GetMapping("/fragments")
    public Result<List<SysPromptFragment>> listFragments(
            @RequestParam(required = false) String category) {
        var wrapper = new LambdaQueryWrapper<SysPromptFragment>();
        if (category != null && !category.isBlank()) {
            wrapper.eq(SysPromptFragment::getCategory, category);
        }
        wrapper.orderByDesc(SysPromptFragment::getUpdatedAt);
        return Result.success(fragmentService.list(wrapper));
    }

    @PostMapping("/fragments")
    @RequiresRole({"admin", "operator"})
    public Result<SysPromptFragment> createFragment(@RequestBody SysPromptFragment fragment) {
        fragment.setCreatedAt(LocalDateTime.now());
        fragment.setUpdatedAt(LocalDateTime.now());
        fragmentService.save(fragment);
        cache.invalidateAll();
        return Result.success(fragment);
    }

    @DeleteMapping("/fragments/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<Void> deleteFragment(@PathVariable Long id) {
        fragmentService.removeById(id);
        cache.invalidateAll();
        return Result.success();
    }

    // ==================== 缓存管理 ====================

    @PostMapping("/cache/reload")
    @RequiresRole({"admin"})
    public Result<Void> reloadCache() {
        cache.reload();
        return Result.success();
    }
}
