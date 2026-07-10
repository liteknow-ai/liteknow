package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillTool;
import com.ailite.model.entity.SkillVersion;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.SkillService;
import com.ailite.service.SkillBindingService;
import com.ailite.service.SkillStorageService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@Slf4j
@RestController
@RequestMapping("/skill")
@RequiredArgsConstructor
@RequirePermission("skill")
public class SkillController {

    private final SkillService skillService;
    private final AiEmployeeService agentService;
    private final SkillBindingService bindingService;
    private final SkillStorageService skillStorageService;

    // ========== CRUD ==========

    @GetMapping("/list")
    public Result<IPage<Skill>> list(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String state,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.success(skillService.getList(keyword, category, state, new Page<>(page, size)));
    }

    @GetMapping("/{id}")
    public Result<Skill> detail(@PathVariable Long id) {
        return Result.success(skillService.getDetail(id));
    }

    @GetMapping("/{id}/readme")
    public Result<String> getReadme(@PathVariable Long id) {
        Optional<String> readme = skillStorageService.readSkillMarkdown(id);
        return Result.success(readme.orElse(""));
    }

    @PostMapping
    @RequiresRole({"admin", "operator"})
    public Result<Skill> create(@RequestBody Skill skill) {
        return Result.success(skillService.createSkill(skill));
    }

    @PutMapping("/{id}")
    @RequiresRole({"admin", "operator"})
    public Result<Skill> update(@PathVariable Long id, @RequestBody Skill skill) {
        skill.setId(id);
        return Result.success(skillService.updateSkill(skill));
    }

    @DeleteMapping("/{id}")
    @RequiresRole({"admin"})
    public Result<Void> delete(@PathVariable Long id) {
        skillService.deleteSkill(id);
        return Result.success();
    }

    // ========== 状态管理 ==========

    @PostMapping("/{id}/publish")
    @RequiresRole({"admin", "operator"})
    public Result<Void> publish(@PathVariable Long id,
                                @RequestParam(required = false) String changelog) {
        skillService.publish(id, changelog);
        return Result.success();
    }

    @PostMapping("/{id}/archive")
    @RequiresRole({"admin", "operator"})
    public Result<Void> archive(@PathVariable Long id,
                                @RequestParam(required = false) String reason) {
        skillService.archive(id, reason);
        return Result.success();
    }

    @PostMapping("/{id}/stale")
    @RequiresRole({"admin", "operator"})
    public Result<Void> markStale(@PathVariable Long id) {
        skillService.markStale(id);
        return Result.success();
    }

    // ========== 工具关联 ==========

    @GetMapping("/{id}/tools")
    public Result<List<SkillTool>> getTools(@PathVariable Long id) {
        return Result.success(skillService.getBoundTools(id));
    }

    @PostMapping("/{id}/tools")
    @RequiresRole({"admin", "operator"})
    public Result<Void> bindTools(@PathVariable Long id, @RequestBody Map<String, List<Long>> body) {
        skillService.bindTools(id, body.get("toolIds"));
        return Result.success();
    }

    @DeleteMapping("/{skillId}/tools/{toolId}")
    @RequiresRole({"admin", "operator"})
    public Result<Void> unbindTool(@PathVariable Long skillId, @PathVariable Long toolId) {
        skillService.unbindTool(skillId, toolId);
        return Result.success();
    }

    // ========== Agent 绑定（已废弃，迁移到 SkillInstallController） ==========
    // 旧 /skill/{skillId}/agents/{agentId} 与 /skill/{id}/agents 端点在 V075 后已移除，
    // 请改用 /v1/skill/install 系列端点（SkillInstallController）。
    // 仅保留 /skill/by-agent/{agentId} 用于运行时按 agent 查 effective skills。

    @GetMapping("/by-agent/{agentId}")
    public Result<List<Skill>> getByAgent(@PathVariable Long agentId) {
        return Result.success(bindingService.listEffectiveByAgent(agentId));
    }

    // ========== 版本管理 ==========

    @GetMapping("/{id}/versions")
    public Result<List<SkillVersion>> getVersions(@PathVariable Long id) {
        return Result.success(skillService.getVersions(id));
    }

    @PostMapping("/{id}/rollback")
    @RequiresRole({"admin", "operator"})
    public Result<Void> rollback(@PathVariable Long id, @RequestParam Integer version) {
        skillService.rollback(id, version);
        return Result.success();
    }

    // ========== 统计 ==========

    @PostMapping("/{id}/record-call")
    public Result<Void> recordCall(@PathVariable Long id,
                                   @RequestParam boolean success,
                                   @RequestParam long durationMs) {
        skillService.recordCall(id, success, durationMs);
        return Result.success();
    }

    private void ensureCanManageAgent(Long agentId) {
        if (hasRole("admin") || hasRole("operator")) {
            return;
        }
        AiEmployee agent = agentService.getById(agentId);
        if (agent == null) {
            throw BusinessException.notFound("agent", agentId);
        }
        Long userId = getCurrentUserId();
        if (userId == null || agent.getCreatorId() == null || !agent.getCreatorId().equals(userId)) {
            throw new BusinessException(ResultCode.OPERATION_FORBIDDEN, "agent.permissionDenied");
        }
    }

    private boolean hasRole(String role) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null) {
            return false;
        }
        return authentication.getAuthorities().stream()
                .anyMatch(a -> ("ROLE_" + role).equalsIgnoreCase(a.getAuthority()));
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return null;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }
}
