package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.DispatchRule;
import com.ailite.service.DispatchRuleService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

/**
 * 路由规则管理 — Admin 后台 CRUD。
 */
@Slf4j
@RestController
@RequestMapping("/dispatch")
@RequiredArgsConstructor
@RequirePermission("admin")
public class DispatchController {

    private final DispatchRuleService dispatchRuleService;

    @GetMapping("/rules")
    public Result<IPage<DispatchRule>> listRules(
            @RequestParam(required = false) String domain,
            @RequestParam(required = false) String scenario,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        Page<DispatchRule> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<DispatchRule> wrapper = new LambdaQueryWrapper<DispatchRule>()
                .eq(domain != null && !domain.isEmpty(), DispatchRule::getDomain, domain)
                .eq(scenario != null && !scenario.isEmpty(), DispatchRule::getScenario, scenario)
                .eq(status != null && !status.isEmpty(), DispatchRule::getStatus, status)
                .orderByDesc(DispatchRule::getPriority);
        return Result.success(dispatchRuleService.page(pageParam, wrapper));
    }

    @PostMapping("/rules")
    @OperationLog("新增路由规则")
    public Result<DispatchRule> createRule(@RequestBody DispatchRule rule) {
        if (rule.getTargetType() == null || rule.getTargetId() == null) {
            throw BusinessException.paramMissing("targetType 和 targetId 不能为空");
        }
        if (rule.getPriority() == null) {
            rule.setPriority(0);
        }
        if (rule.getStatus() == null) {
            rule.setStatus("active");
        }
        dispatchRuleService.save(rule);
        return Result.success(rule);
    }

    @PutMapping("/rules/{id}")
    @OperationLog("更新路由规则")
    public Result<DispatchRule> updateRule(@PathVariable Long id, @RequestBody DispatchRule rule) {
        DispatchRule existing = dispatchRuleService.getById(id);
        if (existing == null) {
            throw BusinessException.notFound("路由规则", id);
        }
        rule.setId(id);
        dispatchRuleService.updateById(rule);
        return Result.success(dispatchRuleService.getById(id));
    }

    @DeleteMapping("/rules/{id}")
    @OperationLog("删除路由规则")
    public Result<Void> deleteRule(@PathVariable Long id) {
        if (dispatchRuleService.getById(id) == null) {
            throw BusinessException.notFound("路由规则", id);
        }
        dispatchRuleService.removeById(id);
        return Result.success();
    }
}
