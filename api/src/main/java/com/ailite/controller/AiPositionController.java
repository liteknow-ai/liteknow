package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.service.AiPositionService;
import com.ailite.service.SysPromptI18nService;
import com.ailite.service.SysPromptTemplateService;
import org.springframework.beans.BeanUtils;
import com.ailite.model.entity.AiPosition;
import com.ailite.model.entity.SysPromptI18n;
import com.ailite.model.entity.SysPromptTemplate;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * AI 岗位 Controller
 *
 * 功能:
 * 1. 岗位列表查询：支持分类筛选、搜索（系统预置 + 用户自定义）
 * 2. 岗位创建：用户自定义岗位
 * 3. 岗位更新：修改自定义岗位
 * 4. 岗位删除：删除自定义岗位
 *
 * 系统预置岗位通过 Flyway 迁移 (R__agent_templates.sql) 导入数据库，
 * 使用 is_system = true 标记，创建者为 null。
 */
@Slf4j
@RestController
@RequestMapping("/ai/positions")
@RequiredArgsConstructor
public class AiPositionController {

    private final AiPositionService positionService;
    private final SysPromptTemplateService templateService;
    private final SysPromptI18nService i18nService;

    /**
     * 获取岗位列表（系统预置 + 当前用户的岗位）
     */
    @GetMapping
    public Result<List<Map<String, Object>>> listPositions(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String search) {

        Long userId = getCurrentUserId();

        LambdaQueryWrapper<AiPosition> systemWrapper = new LambdaQueryWrapper<>();
        systemWrapper.eq(AiPosition::getIsSystem, true);
        systemWrapper.orderByDesc(AiPosition::getUsageCount);
        List<AiPosition> systemPositions = positionService.list(systemWrapper);

        LambdaQueryWrapper<AiPosition> userWrapper = new LambdaQueryWrapper<>();
        userWrapper.eq(AiPosition::getIsSystem, false);
        userWrapper.eq(AiPosition::getCreatorId, userId);
        userWrapper.orderByDesc(AiPosition::getUsageCount);
        List<AiPosition> userPositions = positionService.list(userWrapper);

        List<Map<String, Object>> result = new ArrayList<>();
        for (AiPosition p : systemPositions) {
            result.add(entityToMap(p, true));
        }
        for (AiPosition p : userPositions) {
            result.add(entityToMap(p, false));
        }

        if (category != null && !category.isEmpty()) {
            String cat = category;
            result = result.stream()
                .filter(p -> cat.equals(p.get("category")))
                .collect(Collectors.toList());
        }

        if (search != null && !search.isEmpty()) {
            String s = search;
            result = result.stream()
                .filter(p -> {
                    String name = (String) p.get("name");
                    String desc = (String) p.get("description");
                    return (name != null && name.contains(s)) ||
                           (desc != null && desc.contains(s));
                })
                .collect(Collectors.toList());
        }

        return Result.success(result);
    }

    @GetMapping("/categories")
    public Result<List<Map<String, Object>>> getCategories() {
        List<AiPosition> allPositions = positionService.list(
            new LambdaQueryWrapper<AiPosition>()
                .select(AiPosition::getCategory, AiPosition::getIcon)
                .groupBy(AiPosition::getCategory)
        );

        if (!allPositions.isEmpty()) {
            List<Map<String, Object>> categories = allPositions.stream()
                .map(p -> {
                    Map<String, Object> map = new HashMap<>();
                    map.put("id", p.getCategory());
                    map.put("name", p.getCategory());
                    map.put("icon", p.getIcon() != null ? p.getIcon() : "FileText");
                    return map;
                })
                .collect(Collectors.toList());
            return Result.success(categories);
        }

        List<Map<String, Object>> defaultCategories = Arrays.asList(
            Map.of("id", "enterprise", "name", "企业管理", "icon", "Building2"),
            Map.of("id", "knowledge", "name", "知识管理", "icon", "BookOpen"),
            Map.of("id", "support", "name", "客户服务", "icon", "HeadphonesIcon"),
            Map.of("id", "analyst", "name", "数据分析", "icon", "BarChart3"),
            Map.of("id", "it", "name", "技术运维", "icon", "Server"),
            Map.of("id", "hr", "name", "人事行政", "icon", "Users"),
            Map.of("id", "finance", "name", "财务合规", "icon", "Receipt"),
            Map.of("id", "project", "name", "项目管理", "icon", "Kanban"),
            Map.of("id", "audit", "name", "合规审计", "icon", "Shield"),
            Map.of("id", "sales", "name", "销售营销", "icon", "TrendingUp"),
            Map.of("id", "document", "name", "文档写作", "icon", "FileText"),
            Map.of("id", "code", "name", "代码开发", "icon", "Code")
        );
        return Result.success(defaultCategories);
    }

    @GetMapping("/{id}")
    public Result<Map<String, Object>> getPosition(@PathVariable Long id) {
        AiPosition position = positionService.getById(id);
        if (position == null) {
            return Result.fail("岗位不存在");
        }
        return Result.success(entityToMap(position, position.getIsSystem()));
    }

    @PostMapping
    @OperationLog("创建AI岗位")
    public Result<Map<String, Object>> createPosition(@RequestBody PositionDTO dto) {
        Long userId = getCurrentUserId();

        AiPosition position = new AiPosition();
        BeanUtils.copyProperties(dto, position, "category", "icon");
        position.setCategory(dto.getCategory() != null ? dto.getCategory() : "custom");
        position.setIcon(dto.getIcon() != null ? dto.getIcon() : "FileText");
        position.setIsSystem(false);
        position.setCreatorId(userId);
        position.setUsageCount(0);
        positionService.save(position);

        // 创建对应的 sys_prompt_template + i18n 条目
        String code = "pos." + position.getId();
        SysPromptTemplate template = new SysPromptTemplate();
        template.setCode(code);
        template.setName(position.getName() + " 提示词");
        template.setDisplayName(position.getName() + " 提示词");
        template.setDescription(position.getDescription());
        template.setCategory(position.getCategory());
        template.setVersion(1);
        template.setStatus("published");
        template.setCreatedAt(LocalDateTime.now());
        template.setUpdatedAt(LocalDateTime.now());
        templateService.save(template);

        if (dto.getPromptTemplate() != null && !dto.getPromptTemplate().isBlank()) {
            SysPromptI18n i18n = new SysPromptI18n();
            i18n.setTemplateId(template.getId());
            i18n.setLocale("default");
            i18n.setContent(dto.getPromptTemplate());
            i18n.setCreatedAt(LocalDateTime.now());
            i18nService.save(i18n);
        }

        position.setPromptTemplateCode(code);
        positionService.updateById(position);

        log.info("创建AI岗位: {} (id={}, code={})", position.getName(), position.getId(), code);

        Map<String, Object> map = new HashMap<>();
        map.put("id", position.getId());
        map.put("name", position.getName());
        map.put("success", true);

        return Result.success(map);
    }

    @PutMapping("/{id}")
    @OperationLog("更新AI岗位")
    public Result<Void> updatePosition(@PathVariable Long id, @RequestBody PositionDTO dto) {
        Long userId = getCurrentUserId();

        AiPosition position = positionService.getById(id);
        if (position == null) {
            return Result.fail("岗位不存在");
        }
        if (position.getIsSystem()) {
            return Result.fail("系统预置岗位不可修改");
        }
        if (!position.getCreatorId().equals(userId)) {
            return Result.fail("无权限修改此岗位");
        }

        BeanUtils.copyProperties(dto, position);
        positionService.updateById(position);

        // 更新 sys_prompt_i18n 内容
        if (dto.getPromptTemplate() != null && position.getPromptTemplateCode() != null) {
            SysPromptTemplate tpl = templateService.getOne(
                    new LambdaQueryWrapper<SysPromptTemplate>()
                            .eq(SysPromptTemplate::getCode, position.getPromptTemplateCode()));
            if (tpl != null) {
                SysPromptI18n i18n = i18nService.getOne(
                        new LambdaQueryWrapper<SysPromptI18n>()
                                .eq(SysPromptI18n::getTemplateId, tpl.getId())
                                .eq(SysPromptI18n::getLocale, "default"));
                if (i18n != null) {
                    i18n.setContent(dto.getPromptTemplate());
                    i18nService.updateById(i18n);
                } else if (!dto.getPromptTemplate().isBlank()) {
                    SysPromptI18n newI18n = new SysPromptI18n();
                    newI18n.setTemplateId(tpl.getId());
                    newI18n.setLocale("default");
                    newI18n.setContent(dto.getPromptTemplate());
                    newI18n.setCreatedAt(LocalDateTime.now());
                    i18nService.save(newI18n);
                }
            }
        }

        log.info("更新AI岗位: {} (id={})", position.getName(), id);

        return Result.success();
    }

    @DeleteMapping("/{id}")
    @OperationLog("删除AI岗位")
    public Result<Void> deletePosition(@PathVariable Long id) {
        Long userId = getCurrentUserId();

        AiPosition position = positionService.getById(id);
        if (position == null) {
            return Result.fail("岗位不存在");
        }
        if (position.getIsSystem()) {
            return Result.fail("系统预置岗位不可删除");
        }
        if (!position.getCreatorId().equals(userId)) {
            return Result.fail("无权限删除此岗位");
        }

        positionService.removeById(id);
        log.info("删除AI岗位: id={}", id);

        return Result.success();
    }

    // ========== 辅助方法 ==========

    private Map<String, Object> entityToMap(AiPosition p, boolean isSystem) {
        Map<String, Object> map = new HashMap<>();
        map.put("id", p.getId());
        map.put("name", p.getName());
        map.put("role", p.getRole());
        map.put("description", p.getDescription());
        map.put("category", p.getCategory());
        map.put("icon", p.getIcon());
        map.put("tags", p.getTags());
        map.put("isSystem", isSystem);
        map.put("promptTemplateCode", p.getPromptTemplateCode());
        // 从 sys_prompt_i18n 解析 prompt 内容
        if (p.getPromptTemplateCode() != null) {
            SysPromptTemplate tpl = templateService.getOne(
                    new LambdaQueryWrapper<SysPromptTemplate>()
                            .eq(SysPromptTemplate::getCode, p.getPromptTemplateCode()));
            if (tpl != null) {
                SysPromptI18n i18n = i18nService.getOne(
                        new LambdaQueryWrapper<SysPromptI18n>()
                                .eq(SysPromptI18n::getTemplateId, tpl.getId())
                                .eq(SysPromptI18n::getLocale, "default"));
                map.put("promptTemplate", i18n != null ? i18n.getContent() : null);
            } else {
                map.put("promptTemplate", null);
            }
        } else {
            map.put("promptTemplate", null);
        }
        map.put("usageCount", p.getUsageCount());
        map.put("openingGreetingEnabled", p.getOpeningGreetingEnabled());
        map.put("openingWelcome", p.getOpeningWelcome());
        map.put("openingQuestions", p.getOpeningQuestions() != null
                ? Arrays.asList(p.getOpeningQuestions().split("\\|\\|\\|")) : List.of());
        map.put("pushOpeningGuidance", p.getPushOpeningGuidance());
        return map;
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

    @lombok.Data
    public static class PositionDTO {
        private String name;
        private String role;
        private String description;
        private String promptTemplate;
        private String category;
        private String icon;
        private String tags;
    }
}
