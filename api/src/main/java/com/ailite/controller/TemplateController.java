package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.model.entity.WfTemplate;
import com.ailite.service.TemplateService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 工作流模板控制器
 *
 * 提供模板列表查询和使用计数接口。
 */
@Slf4j
@RestController
@RequestMapping("/templates")
@RequiredArgsConstructor
public class TemplateController {

    private final TemplateService templateService;

    @GetMapping
    public Result<List<WfTemplate>> listTemplates(
            @RequestParam(required = false) String category) {
        List<WfTemplate> templates = templateService.getTemplates(category);
        return Result.success(templates);
    }

    @GetMapping("/{id}")
    public Result<WfTemplate> getTemplate(@PathVariable Long id) {
        WfTemplate template = templateService.getById(id);
        if (template == null) {
            return Result.fail("模板不存在");
        }
        return Result.success(template);
    }

    @PostMapping("/{id}/usage")
    public Result<Void> recordUsage(@PathVariable Long id) {
        templateService.recordUsage(id);
        return Result.success();
    }
}
