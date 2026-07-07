package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.model.entity.SysPermission;
import com.ailite.service.PermissionService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 权限管理控制器
 * 提供权限的CRUD操作接口
 */
@RestController
@RequestMapping("/permission")
@RequiredArgsConstructor
@RequirePermission("user:manage")
public class PermissionController {

    private final PermissionService permissionService;

    /**
     * 获取所有权限列表
     */
    @GetMapping
    public Result<List<SysPermission>> list() {
        return Result.success(permissionService.getAllPermissions());
    }

    /**
     * 根据ID获取权限详情
     */
    @GetMapping("/{id}")
    public Result<SysPermission> getPermission(@PathVariable Long id) {
        return Result.success(permissionService.getPermissionById(id));
    }

    /**
     * 创建新权限
     */
    @PostMapping
    @OperationLog("创建权限")
    public Result<SysPermission> create(@RequestBody SysPermission permission) {
        return Result.success(permissionService.createPermission(permission));
    }

    /**
     * 更新权限信息
     */
    @PutMapping("/{id}")
    @OperationLog("更新权限")
    public Result<SysPermission> update(@PathVariable Long id, @RequestBody SysPermission permission) {
        return Result.success(permissionService.updatePermission(id, permission));
    }

    /**
     * 删除权限
     */
    @DeleteMapping("/{id}")
    @OperationLog("删除权限")
    public Result<Void> delete(@PathVariable Long id) {
        permissionService.deletePermission(id);
        return Result.success();
    }
}