package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.model.entity.McpApproval;
import com.ailite.service.McpApprovalService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/**
 * 审批管理 API
 */
@RestController
@RequestMapping("/approval")
@RequiredArgsConstructor
@RequirePermission("approval:manage")
public class ApprovalController {

    private final McpApprovalService approvalService;

    /**
     * 待审批列表
     */
    @GetMapping("/pending")
    public Result<IPage<McpApproval>> pending(
            @RequestParam(required = false) Long approverId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.success(approvalService.getPendingApprovals(approverId, page, size));
    }

    /**
     * 审批历史
     */
    @GetMapping("/history")
    public Result<IPage<McpApproval>> history(
            @RequestParam Long userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.success(approvalService.getHistory(userId, page, size));
    }

    /**
     * 查询某次会话的审批记录
     */
    @GetMapping("/session/{sessionId}")
    public Result<?> bySession(@PathVariable String sessionId) {
        return Result.success(approvalService.getBySession(sessionId));
    }

    /**
     * 审批通过
     */
    @PostMapping("/{id}/approve")
    @RequiresRole({"admin", "operator"})
    public Result<Void> approve(@PathVariable Long id,
                                 @RequestParam Long approverId,
                                 @RequestParam(required = false) String comment) {
        approvalService.approve(id, approverId, comment);
        return Result.success();
    }

    /**
     * 拒绝
     */
    @PostMapping("/{id}/reject")
    @RequiresRole({"admin", "operator"})
    public Result<Void> reject(@PathVariable Long id,
                                @RequestParam Long approverId,
                                @RequestParam(required = false) String comment) {
        approvalService.reject(id, approverId, comment);
        return Result.success();
    }
}
