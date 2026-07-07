package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.ResultCode;
import com.ailite.model.entity.SysPermission;
import com.ailite.model.entity.SysRole;
import com.ailite.service.PermissionService;
import com.ailite.service.RoleService;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 角色管理控制器
 */
@RestController
@RequestMapping("/role")
@RequiredArgsConstructor
@RequirePermission("user:manage")
public class RoleController {

    private final RoleService roleService;
    private final PermissionService permissionService;

    /**
     * 获取角色列表（支持分页）
     */
    @GetMapping
    public Result<Page<SysRole>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword) {
        return Result.success(roleService.getRoleList(page, size, keyword));
    }

    /**
     * 获取所有角色（不分页）
     */
    @GetMapping("/all")
    public Result<List<SysRole>> listAll() {
        return Result.success(roleService.getAllRoles());
    }

    /**
     * 根据ID获取角色详情
     */
    @GetMapping("/{id}")
    public Result<SysRole> getRole(@PathVariable Long id) {
        return Result.success(roleService.getRoleById(id));
    }

    /**
     * 创建新角色
     */
    @PostMapping
    @OperationLog("创建角色")
    public Result<SysRole> create(@RequestBody SysRole role) {
        return Result.success(roleService.createRole(role));
    }

    /**
     * 更新角色信息
     */
    @PutMapping("/{id}")
    @OperationLog("更新角色信息")
    public Result<SysRole> update(@PathVariable Long id, @RequestBody SysRole role) {
        return Result.success(roleService.updateRole(id, role));
    }

    /**
     * 删除角色
     */
    @DeleteMapping("/{id}")
    @OperationLog("删除角色")
    public Result<Void> delete(@PathVariable Long id) {
        roleService.deleteRole(id);
        return Result.success();
    }

    /**
     * 获取角色的权限列表
     */
    @GetMapping("/{id}/permissions")
    public Result<List<SysPermission>> getRolePermissions(@PathVariable Long id) {
        return Result.success(permissionService.getPermissionsByRoleId(id));
    }

    /**
     * 为角色分配权限
     */
    @PostMapping("/{id}/permissions")
    @OperationLog("分配角色权限")
    public Result<Void> assignPermissions(@PathVariable Long id, @RequestBody Object body) {
        List<Long> permissionIds;
        if (body instanceof List) {
            @SuppressWarnings("unchecked")
            List<Object> rawList = (List<Object>) body;
            permissionIds = rawList.stream()
                    .map(v -> v instanceof Number ? ((Number) v).longValue() : Long.parseLong(v.toString()))
                    .toList();
        } else if (body instanceof Map) {
            @SuppressWarnings("unchecked")
            Map<String, Object> map = (Map<String, Object>) body;
            Object ids = map.get("permissionIds");
            if (ids instanceof List) {
                permissionIds = ((List<?>) ids).stream()
                        .map(v -> v instanceof Number ? ((Number) v).longValue() : Long.parseLong(v.toString()))
                        .toList();
            } else {
                throw new BusinessException(ResultCode.PARAM_FORMAT_ERROR, "role.permissionIdsFormatError");
            }
        } else {
            throw new BusinessException(ResultCode.PARAM_FORMAT_ERROR, "role.bodyFormatError");
        }
        roleService.assignPermissions(id, permissionIds);
        return Result.success();
    }
}