package com.ailite.service.impl;

import com.ailite.mapper.SysPermissionMapper;
import com.ailite.mapper.SysRoleMapper;
import com.ailite.mapper.SysRolePermissionMapper;
import com.ailite.model.entity.SysPermission;
import com.ailite.model.entity.SysRole;
import com.ailite.model.entity.SysRolePermission;
import com.ailite.service.RoleService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * 角色服务实现类
 * 处理角色的业务逻辑，包括CRUD、权限分配等
 */
@Service
@RequiredArgsConstructor
public class RoleServiceImpl implements RoleService {

    private final SysRoleMapper roleMapper;
    private final SysPermissionMapper permissionMapper;
    private final SysRolePermissionMapper rolePermissionMapper;

    /**
     * 根据ID获取角色详情
     */
    @Override
    public SysRole getRoleById(Long id) {
        return roleMapper.selectById(id);
    }

    /**
     * 获取角色列表（支持分页）
     */
    @Override
    public Page<SysRole> getRoleList(int page, int size, String keyword) {
        Page<SysRole> pageParam = new Page<>(page, size);
        return roleMapper.selectPage(pageParam, null);
    }

    /**
     * 获取所有角色（不分页）
     */
    @Override
    public List<SysRole> getAllRoles() {
        return roleMapper.selectList(null);
    }

    /**
     * 创建新角色
     */
    @Override
    public SysRole createRole(SysRole role) {
        roleMapper.insert(role);
        return role;
    }

    /**
     * 更新角色信息
     */
    @Override
    public SysRole updateRole(Long id, SysRole role) {
        role.setId(id);
        roleMapper.updateById(role);
        return role;
    }

    /**
     * 删除角色
     */
    @Override
    @Transactional
    public void deleteRole(Long id) {
        // 删除角色权限关联
        rolePermissionMapper.delete(
                new LambdaQueryWrapper<SysRolePermission>().eq(SysRolePermission::getRoleId, id)
        );
        // 删除角色
        roleMapper.deleteById(id);
    }

    /**
     * 为角色分配权限
     */
    @Override
    @Transactional
    public void assignPermissions(Long roleId, List<Long> permissionIds) {
        // 清空原有权限
        rolePermissionMapper.delete(
                new LambdaQueryWrapper<SysRolePermission>().eq(SysRolePermission::getRoleId, roleId)
        );

        // 添加新权限
        if (permissionIds != null && !permissionIds.isEmpty()) {
            List<SysRolePermission> rolePermissions = new ArrayList<>();
            for (Long permissionId : permissionIds) {
                SysRolePermission rp = new SysRolePermission();
                rp.setRoleId(roleId);
                rp.setPermissionId(permissionId);
                rolePermissions.add(rp);
            }
            for (SysRolePermission rp : rolePermissions) {
                rolePermissionMapper.insert(rp);
            }
        }
    }
}