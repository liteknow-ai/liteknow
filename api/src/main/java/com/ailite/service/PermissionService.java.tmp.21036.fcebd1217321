package com.ailite.service;

import com.ailite.model.entity.SysPermission;

import java.util.List;
import java.util.Set;

public interface PermissionService {

    List<SysPermission> getAllPermissions();

    List<SysPermission> getPermissionsByRoleId(Long roleId);

    SysPermission getPermissionById(Long id);

    SysPermission createPermission(SysPermission permission);

    SysPermission updatePermission(Long id, SysPermission permission);

    void deletePermission(Long id);

    List<SysPermission> getMenuPermissions(Long userId);

    /**
     * 根据用户 ID 获取其拥有的所有权限码。
     * 通过用户角色关联的权限列表查询。
     */
    Set<String> getPermissionCodesByUserId(Long userId);

    /** 清除指定用户的权限码缓存（权限/角色变更后调用）。 */
    void evictPermissionCache(Long userId);

    /** 清除所有用户的权限码缓存。 */
    void evictAllPermissionCache();
}