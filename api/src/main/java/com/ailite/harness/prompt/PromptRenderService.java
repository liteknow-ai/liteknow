package com.ailite.harness.prompt;

import com.ailite.mapper.SysPromptI18nMapper;
import com.ailite.mapper.SysPromptOverrideMapper;
import com.ailite.mapper.SysPromptTemplateMapper;
import com.ailite.mapper.SysPromptVersionMapper;
import com.ailite.model.entity.*;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Prompt 模板渲染服务。
 * 支持变量替换、Agent 级覆盖、版本管理。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PromptRenderService {

    private static final Pattern VAR_PATTERN = Pattern.compile("\\{\\{\\s*(\\w+)\\s*}}|\\{(\\w+)}");
    private static final Pattern FRAG_PATTERN = Pattern.compile("\\{frag:(\\w+)}");

    private final PromptTemplateCache cache;
    private final SysPromptTemplateMapper templateMapper;
    private final SysPromptI18nMapper i18nMapper;
    private final SysPromptVersionMapper versionMapper;
    private final SysPromptOverrideMapper overrideMapper;
    private final ObjectMapper objectMapper;

    /**
     * 按模板名渲染，无 Agent 覆盖。
     */
    public String render(String templateName, Map<String, String> variables) {
        return render(templateName, null, variables);
    }

    /**
     * 按模板名渲染，支持 Agent 级覆盖。
     *
     * @param templateName 模板名称
     * @param agentId      Agent ID（可为 null）
     * @param variables   模板变量
     * @return 渲染后的文本
     */
    public String render(String templateName, Long agentId, Map<String, String> variables) {
        SysPromptTemplate template = cache.getTemplate(templateName);
        if (template == null) {
            log.warn("Prompt 模板未找到: {}", templateName);
            return "";
        }

        String content = template.getContent();
        if(!StringUtils.hasText(content)){
            log.warn("Prompt 模板内容未找到: {}", templateName);
            return "";
        }

        // Agent 级覆盖
        if (agentId != null) {
            String overrideContent = resolveOverride(template.getId(), agentId);
            if (overrideContent != null) {
                content = overrideContent;
            }
        }

        // 片段注入 {frag:xxx}（非递归单层替换，片段内容可含 {{var}} 变量）
        content = resolveFragments(content);

        // 变量替换
        if (variables != null && !variables.isEmpty()) {
            content = replaceVariables(content, variables);
        }

        return content;
    }

    /**
     * 获取模板详情（含已解析的变量列表）。
     */
    public RenderedTemplate getTemplate(String templateName, Long agentId) {
        SysPromptTemplate template = cache.getTemplate(templateName);
        if (template == null) return null;

        String content = template.getContent();
        List<String> resolvedVars = extractVariables(content);

        // Agent 覆盖
        String overrideContent = null;
        if (agentId != null) {
            overrideContent = resolveOverride(template.getId(), agentId);
        }

        return new RenderedTemplate(
                template.getId(), template.getName(), template.getDisplayName(),
                template.getDescription(), template.getCategory(),
                overrideContent != null ? overrideContent : content,
                resolvedVars, template.getVersion(), template.getStatus()
        );
    }

    /**
     * 创建新版本（发布时调用）。
     */
    @Transactional
    public SysPromptVersion publishVersion(Long templateId) {
        SysPromptTemplate template = templateMapper.selectById(templateId);
        if (template == null) throw new IllegalArgumentException("模板不存在: " + templateId);

        int newVersion = template.getVersion() + 1;

        // 从 sys_prompt_i18n 加载内容用于版本快照
        SysPromptI18n i18n = i18nMapper.selectOne(
                new LambdaQueryWrapper<SysPromptI18n>()
                        .eq(SysPromptI18n::getTemplateId, templateId)
                        .eq(SysPromptI18n::getLocale, "default"));

        // 保存版本快照
        SysPromptVersion version = new SysPromptVersion();
        version.setTemplateId(templateId);
        version.setVersion(newVersion);
        version.setContent(i18n != null ? i18n.getContent() : null);
        version.setVariables(template.getVariables());
        version.setCreatedAt(LocalDateTime.now());
        versionMapper.insert(version);

        // 更新模板版本号+状态
        template.setVersion(newVersion);
        template.setStatus("published");
        template.setUpdatedAt(LocalDateTime.now());
        templateMapper.updateById(template);

        // 失效缓存
        cache.invalidateTemplate(template.getName());

        return version;
    }

    /**
     * 回滚到指定版本。
     */
    @Transactional
    public SysPromptTemplate rollback(Long templateId, int targetVersion) {
        SysPromptTemplate template = templateMapper.selectById(templateId);
        if (template == null) throw new IllegalArgumentException("模板不存在: " + templateId);

        SysPromptVersion version = versionMapper.selectOne(
                new LambdaQueryWrapper<SysPromptVersion>()
                        .eq(SysPromptVersion::getTemplateId, templateId)
                        .eq(SysPromptVersion::getVersion, targetVersion));
        if (version == null) throw new IllegalArgumentException("版本不存在: " + targetVersion);

        // 回滚内容到 sys_prompt_i18n
        SysPromptI18n i18n = i18nMapper.selectOne(
                new LambdaQueryWrapper<SysPromptI18n>()
                        .eq(SysPromptI18n::getTemplateId, templateId)
                        .eq(SysPromptI18n::getLocale, "default"));
        if (i18n != null) {
            i18n.setContent(version.getContent());
            i18nMapper.updateById(i18n);
        } else {
            SysPromptI18n newI18n = new SysPromptI18n();
            newI18n.setTemplateId(templateId);
            newI18n.setLocale("default");
            newI18n.setContent(version.getContent());
            newI18n.setCreatedAt(LocalDateTime.now());
            i18nMapper.insert(newI18n);
        }

        template.setVariables(version.getVariables());
        template.setVersion(targetVersion);
        template.setUpdatedAt(LocalDateTime.now());
        templateMapper.updateById(template);

        cache.invalidateTemplate(template.getName());
        return template;
    }

    // ==================== 内部方法 ====================

    private String resolveOverride(Long templateId, Long agentId) {
        SysPromptOverride override = overrideMapper.selectOne(
                new LambdaQueryWrapper<SysPromptOverride>()
                        .eq(SysPromptOverride::getTemplateId, templateId)
                        .eq(SysPromptOverride::getAgentId, agentId)
                        .eq(SysPromptOverride::getIsEnabled, 1));
        return override != null ? override.getContent() : null;
    }

    /**
     * 解析 {frag:xxx} 片段引用（非递归单层）。
     * 片段内容中可包含 {{var}} 变量，由后续 replaceVariables 统一处理。
     */
    private String resolveFragments(String content) {
        Matcher matcher = FRAG_PATTERN.matcher(content);
        if (!matcher.find()) {
            return content;
        }
        matcher.reset();

        StringBuffer sb = new StringBuffer();
        while (matcher.find()) {
            String fragName = matcher.group(1);
            SysPromptFragment fragment = cache.getFragment(fragName);
            if (fragment != null && fragment.getContent() != null) {
                matcher.appendReplacement(sb, Matcher.quoteReplacement(fragment.getContent()));
            } else {
                log.debug("Fragment 未找到: {}", fragName);
                matcher.appendReplacement(sb, Matcher.quoteReplacement(matcher.group(0)));
            }
        }
        matcher.appendTail(sb);
        return sb.toString();
    }

    private String replaceVariables(String template, Map<String, String> variables) {
        StringBuilder result = new StringBuilder();
        Matcher matcher = VAR_PATTERN.matcher(template);
        int lastEnd = 0;

        while (matcher.find()) {
            result.append(template, lastEnd, matcher.start());
            String varName = matcher.group(1) != null ? matcher.group(1) : matcher.group(2);
            String value = variables.getOrDefault(varName, matcher.group(0));
            result.append(value);
            lastEnd = matcher.end();
        }
        result.append(template.substring(lastEnd));
        return result.toString();
    }

    private List<String> extractVariables(String content) {
        List<String> vars = new java.util.ArrayList<>();
        Matcher matcher = VAR_PATTERN.matcher(content);
        while (matcher.find()) {
            String varName = matcher.group(1) != null ? matcher.group(1) : matcher.group(2);
            vars.add(varName);
        }
        return vars;
    }

    // ==================== 内部类型 ====================

    public record RenderedTemplate(
            Long id, String name, String displayName,
            String description, String category,
            String content, List<String> variables,
            int version, String status) {}
}
