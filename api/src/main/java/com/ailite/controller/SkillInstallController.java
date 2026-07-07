package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.EffectiveSkill;
import com.ailite.model.entity.SkillBinding;
import com.ailite.model.entity.SkillInstallLog;
import com.ailite.service.SkillBindingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Skill 两级绑定（企业/个人）安装与审核端点。
 * <p>
 * 替代旧 /skill/{skillId}/agents/{agentId} 系列端点。
 * 路径前缀 /skill/install，与 SkillController 同源。
 */
@Slf4j
@RestController
@RequestMapping("/skill/install")
@RequiredArgsConstructor
@RequirePermission("skill")
public class SkillInstallController {

    private final SkillBindingService bindingService;

    // ==================== 安装 / 卸载 / 配置 ====================

    @PostMapping
    @OperationLog("安装技能")
    @RequiresRole({"admin", "operator", "user"})
    public Result<SkillBinding> install(@RequestBody InstallRequest req) {
        Long operatedBy = getCurrentUserId();
        Long userId = "personal".equals(req.provenance()) ? req.userId() : null;
        return Result.success(bindingService.install(req.skillId(), req.provenance(),
                userId, req.configJson(), operatedBy));
    }

    @DeleteMapping("/{bindingId}")
    @OperationLog("卸载技能")
    @RequiresRole({"admin", "operator", "user"})
    public Result<Void> uninstall(@PathVariable Long bindingId) {
        bindingService.uninstall(bindingId, getCurrentUserId());
        return Result.success();
    }

    @PutMapping("/{bindingId}/config")
    @OperationLog("更新技能配置")
    @RequiresRole({"admin", "operator", "user"})
    public Result<SkillBinding> updateConfig(@PathVariable Long bindingId,
                                                 @RequestBody UpdateConfigRequest req) {
        return Result.success(bindingService.updateConfig(bindingId, req.configJson(), getCurrentUserId()));
    }

    // ==================== 查询 ====================

    @GetMapping("/installed")
    public Result<List<SkillBinding>> listInstalled(
            @RequestParam(required = false) String provenance,
            @RequestParam(required = false) Long userId) {
        return Result.success(bindingService.listInstalled(provenance, userId));
    }

    @GetMapping("/effective/{userId}")
    public Result<List<EffectiveSkill>> listEffective(@PathVariable Long userId) {
        return Result.success(bindingService.listEffectiveByUser(userId));
    }

    // ==================== 审核流程（本地占位） ====================

    @PostMapping("/submit-review")
    @OperationLog("提交技能升级审核")
    @RequiresRole({"admin", "operator", "user"})
    public Result<SkillInstallLog> submitReview(@RequestBody SubmitReviewRequest req) {
        return Result.success(bindingService.submitReview(req.bindingId(), req.reason(), getCurrentUserId()));
    }

    @GetMapping("/reviews")
    @RequiresRole({"admin", "operator"})
    public Result<List<SkillInstallLog>> listReviews(
            @RequestParam(required = false, defaultValue = "pending") String status) {
        return Result.success(bindingService.listReviewRequests(status));
    }

    @PostMapping("/reviews/{logId}/approve")
    @OperationLog("通过技能升级审核")
    @RequiresRole({"admin", "operator"})
    public Result<SkillInstallLog> approve(@PathVariable Long logId,
                                               @RequestBody(required = false) ReviewActionRequest req) {
        String comment = req != null ? req.comment() : null;
        return Result.success(bindingService.approveReview(logId, getCurrentUserId(), comment));
    }

    @PostMapping("/reviews/{logId}/reject")
    @OperationLog("拒绝技能升级审核")
    @RequiresRole({"admin", "operator"})
    public Result<SkillInstallLog> reject(@PathVariable Long logId,
                                              @RequestBody(required = false) ReviewActionRequest req) {
        String comment = req != null ? req.comment() : null;
        return Result.success(bindingService.rejectReview(logId, getCurrentUserId(), comment));
    }

    // ==================== DTO ====================

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            throw BusinessException.paramMissing("用户上下文");
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long uid) return uid;
        if (principal instanceof String s) {
            try { return Long.parseLong(s); } catch (NumberFormatException e) {
                throw BusinessException.paramError("用户上下文无效");
            }
        }
        throw BusinessException.paramError("用户上下文无效");
    }

    /**
     * 安装请求体
     */
    public record InstallRequest(
            Long skillId,
            String provenance,        // enterprise / personal
            Long userId,              // personal 必填
            String configJson         // 可选
    ) {}

    public record UpdateConfigRequest(String configJson) {}

    public record SubmitReviewRequest(Long bindingId, String reason) {}

    public record ReviewActionRequest(String comment) {}
}
