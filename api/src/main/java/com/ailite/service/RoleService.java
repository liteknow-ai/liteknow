package com.ailite.service;

import com.ailite.model.entity.SysRole;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

import java.util.List;

public interface RoleService {

    Page<SysRole> getRoleList(int page, int size, String keyword);

    SysRole getRoleById(Long id);

    SysRole createRole(SysRole role);

    SysRole updateRole(Long id, SysRole role);

    void deleteRole(Long id);

    void assignPermissions(Long roleId, List<Long> permissionIds);

    List<SysRole> getAllRoles();
}