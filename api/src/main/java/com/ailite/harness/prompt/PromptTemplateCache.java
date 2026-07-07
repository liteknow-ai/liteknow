package com.ailite.harness.prompt;

import com.ailite.mapper.SysPromptFragmentMapper;
import com.ailite.mapper.SysPromptI18nMapper;
import com.ailite.mapper.SysPromptTemplateMapper;
import com.ailite.model.entity.SysPromptFragment;
import com.ailite.model.entity.SysPromptI18n;
import com.ailite.model.entity.SysPromptTemplate;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * Prompt 模板缓存 — Caffeine + 30s 轮询热加载。
 * 模板内容从 sys_prompt_i18n（locale='default'）加载。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PromptTemplateCache {

    private final SysPromptTemplateMapper templateMapper;
    private final SysPromptFragmentMapper fragmentMapper;
    private final SysPromptI18nMapper i18nMapper;

    /** 模板缓存：name/code → SysPromptTemplate */
    private Cache<String, SysPromptTemplate> templateCache;

    /** 片段缓存：name → SysPromptFragment */
    private Cache<String, SysPromptFragment> fragmentCache;

    /** 本地全量索引（用于轮询比对） */
    private volatile int lastTemplateCount;
    private volatile int lastFragmentCount;

    @PostConstruct
    public void init() {
        this.templateCache = Caffeine.newBuilder()
                .maximumSize(1500)
                .build();
        this.fragmentCache = Caffeine.newBuilder()
                .maximumSize(1200)
                .build();
        reload();
    }

    /**
     * 每 30 秒轮询加载变更。
     */
    @Scheduled(fixedRate = 30000)
    public void scheduledReload() {
        int templateCount = templateMapper.selectCount(null).intValue();
        int fragmentCount = fragmentMapper.selectCount(null).intValue();

        if (templateCount != lastTemplateCount || fragmentCount != lastFragmentCount) {
            log.info("Prompt 模板变更检测: templateCount={}→{}, fragmentCount={}→{}",
                    lastTemplateCount, templateCount, lastFragmentCount, fragmentCount);
            reload();
        }
    }

    /**
     * 全量重载缓存（从 sys_prompt_i18n 加载内容）。
     */
    public synchronized void reload() {
        List<SysPromptTemplate> templates = templateMapper.selectList(null);
        for (SysPromptTemplate t : templates) {
            // 从 sys_prompt_i18n 加载默认 locale 的内容
            String content = loadContent(t.getId());
            t.setContent(content);
            templateCache.put(t.getName(), t);
            if (t.getCode() != null && !t.getCode().isBlank()) {
                templateCache.put(t.getCode(), t);
            }
        }
        lastTemplateCount = templates.size();

        List<SysPromptFragment> fragments = fragmentMapper.selectList(null);
        for (SysPromptFragment f : fragments) {
            fragmentCache.put(f.getName(), f);
        }
        lastFragmentCount = fragments.size();

        log.info("Prompt 模板缓存加载完成: templates={}, fragments={}", lastTemplateCount, lastFragmentCount);
    }

    public SysPromptTemplate getTemplate(String name) {
        return templateCache.getIfPresent(name);
    }

    public List<SysPromptTemplate> getAllTemplates() {
        return templateCache.asMap().values().stream().collect(Collectors.toList());
    }

    public SysPromptFragment getFragment(String name) {
        return fragmentCache.getIfPresent(name);
    }

    public void invalidateTemplate(String name) {
        SysPromptTemplate t = templateCache.getIfPresent(name);
        templateCache.invalidate(name);
        if (t != null && t.getCode() != null && !t.getCode().isBlank()) {
            templateCache.invalidate(t.getCode());
        }
    }

    public void invalidateAll() {
        templateCache.invalidateAll();
        fragmentCache.invalidateAll();
    }

    /**
     * 从 sys_prompt_i18n 加载默认 locale 的模板内容。
     */
    private String loadContent(Long templateId) {
        if (templateId == null) return null;
        SysPromptI18n i18n = i18nMapper.selectOne(
                new LambdaQueryWrapper<SysPromptI18n>()
                        .eq(SysPromptI18n::getTemplateId, templateId)
                        .eq(SysPromptI18n::getLocale, "default"));
        return i18n != null ? i18n.getContent() : null;
    }
}
