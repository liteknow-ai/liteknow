package com.ailite.service.impl;

import com.ailite.mapper.SysPermissionMapper;
import com.ailite.mapper.SysRolePermissionMapper;
import com.ailite.mapper.SysUserMapper;
import com.ailite.model.entity.SysPermission;
import com.ailite.model.entity.SysRolePermission;
import com.ailite.model.entity.SysUser;
import com.ailite.service.PermissionService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * 权限服务实现类
 * 处理权限的业务逻辑，包括CRUD操作
 */
@Service
@RequiredArgsConstructor
public class PermissionServiceImpl implements PermissionService {

    private final SysPermissionMapper permissionMapper;
    private final SysRolePermissionMapper rolePermissionMapper;
    private final SysUserMapper userMapper;

    /**
     * 用户权限码缓存 — 用户权限变更频率低，5 分钟过期即可。
     */
    private final Cache<Long, Set<String>> permissionCodeCache = Caffeine.newBuilder()
            .expireAfterWrite(5, TimeUnit.MINUTES)
            .maximumSize(1000)
            .build();

    /**
     * 根据ID获取权限详情
     */
    @Override
    public SysPermission getPermissionById(Long id) {
        return permissionMapper.selectById(id);
    }

    /**
     * 获取所有权限列表
     */
    @Override
    public List<SysPermission> getAllPermissions() {
        return permissionMapper.selectList(null);
    }

    /**
     * 根据角色ID获取权限列表
     */
    @Override
    public List<SysPermission> getPermissionsByRoleId(Long roleId) {
        List<SysRolePermission> rolePermissions = rolePermissionMapper.selectList(
                new LambdaQueryWrapper<SysRolePermission>().eq(SysRolePermission::getRoleId, roleId)
        );
        
        List<Long> permissionIds = rolePermissions.stream()
                .map(SysRolePermission::getPermissionId)
                .toList();
        
        if (permissionIds.isEmpty()) {
            return List.of();
        }
        
        return permissionMapper.selectBatchIds(permissionIds);
    }

    /**
     * 获取用户的菜单权限
     */
    @Override
    public List<SysPermission> getMenuPermissions(Long userId) {
        Set<String> codes = getPermissionCodesByUserId(userId);
        if (codes.isEmpty()) {
            return List.of();
        }
        return permissionMapper.selectList(
                new LambdaQueryWrapper<SysPermission>()
                        .in(SysPermission::getCode, codes)
                        .orderByAsc(SysPermission::getSortOrder)
        );
    }

    /**
     * 根据用户 ID 获取其拥有的所有权限码。
     * 查询链路：sys_user → sys_role_permission → sys_permission
     * 结果缓存 5 分钟，避免每次请求都查库。
     */
    @Override
    public Set<String> getPermissionCodesByUserId(Long userId) {
        return permissionCodeCache.get(userId, this::loadPermissionCodesByUserId);
    }

    private Set<String> loadPermissionCodesByUserId(Long userId) {
        SysUser user = userMapper.selectById(userId);
        if (user == null || user.getRoleId() == null) {
            return Set.of();
        }

        List<SysRolePermission> rolePermissions = rolePermissionMapper.selectList(
                new LambdaQueryWrapper<SysRolePermission>().eq(SysRolePermission::getRoleId, user.getRoleId())
        );

        if (rolePermissions.isEmpty()) {
            return Set.of();
        }

        List<Long> permissionIds = rolePermissions.stream()
                .map(SysRolePermission::getPermissionId)
                .toList();

        List<SysPermission> permissions = permissionMapper.selectBatchIds(permissionIds);

        return permissions.stream()
                .map(SysPermission::getCode)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    /**
     * 清除指定用户的权限码缓存（权限/角色变更后调用）。
     */
    public void evictPermissionCache(Long userId) {
        permissionCodeCache.invalidate(userId);
    }

    /**
     * 清除所有用户的权限码缓存。
     */
    public void evictAllPermissionCache() {
        permissionCodeCache.invalidateAll();
    }

    /**
     * 创建新权限
     */
    @Override
    public SysPermission createPermission(SysPermission permission) {
        permissionMapper.insert(permission);
        evictAllPermissionCache();
        return permission;
    }

    /**
     * 更新权限信息
     */
    @Override
    public SysPermission updatePermission(Long id, SysPermission permission) {
        permission.setId(id);
        permissionMapper.updateById(permission);
        evictAllPermissionCache();
        return permission;
    }

    /**
     * 删除权限
     */
    @Override
    @Transactional
    public void deletePermission(Long id) {
        // 删除角色权限关联
        rolePermissionMapper.delete(
                new LambdaQueryWrapper<SysRolePermission>().eq(SysRolePermission::getPermissionId, id)
        );
        // 删除权限
        permissionMapper.deleteById(id);
        evictAllPermissionCache();
    }
}