package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.dto.UserDTO;
import com.ailite.model.entity.SysRole;
import com.ailite.model.entity.SysUser;
import com.ailite.model.vo.UserVO;
import com.ailite.service.RoleService;
import com.ailite.service.UserService;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

/**
 * 用户管理控制器
 * 提供用户的CRUD操作、状态管理、密码修改等接口
 */
@RestController
@RequestMapping("/user")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final RoleService roleService;

    /**
     * 获取用户列表（支持分页和关键词搜索）
     * 
     * @param page 页码，默认1
     * @param size 每页数量，默认10
     * @param keyword 搜索关键词（支持用户名、昵称、邮箱模糊匹配）
     * @return 分页用户列表
     */
    @GetMapping
    @RequirePermission("user:manage")
    public Result<Page<UserVO>> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword) {
        return Result.success(userService.getUserList(page, size, keyword));
    }

    /**
     * 根据ID获取单个用户信息
     * 
     * @param id 用户ID
     * @return 用户详情
     */
    @GetMapping("/{id}")
    @RequirePermission("user:manage")
    public Result<UserVO> getUser(@PathVariable Long id) {
        return Result.success(userService.getUserById(id));
    }

    /**
     * 创建新用户
     *
     * @param dto 用户创建请求体
     * @return 创建成功的用户信息
     */
    @PostMapping
    @OperationLog("创建用户")
    @RequirePermission("user:create")
    public Result<UserVO> create(@Valid @RequestBody UserDTO dto) {
        userService.createUser(dto);
        return Result.success();
    }

    /**
     * 更新用户信息
     *
     * @param id 用户ID
     * @param dto 用户更新请求体
     * @return 更新后的用户信息
     */
    @PutMapping("/{id}")
    @OperationLog("更新用户信息")
    @RequirePermission("user:update")
    public Result<UserVO> update(@PathVariable Long id, @RequestBody UserDTO dto) {
        userService.updateUser(id, dto);
        return Result.success();
    }

    /**
     * 删除用户
     *
     * @param id 用户ID
     * @return 操作结果
     */
    @DeleteMapping("/{id}")
    @OperationLog("删除用户")
    @RequirePermission("user:delete")
    public Result<Void> delete(@PathVariable Long id) {
        userService.deleteUser(id);
        return Result.success();
    }

    /**
     * 更新用户状态
     *
     * @param id 用户ID
     * @param status 状态值（1-启用，0-禁用）
     * @return 操作结果
     */
    @PutMapping("/{id}/status")
    @OperationLog("更新用户状态")
    @RequirePermission("user:update")
    public Result<Void> updateStatus(@PathVariable Long id, @RequestParam Integer status) {
        userService.updateStatus(id, status);
        return Result.success();
    }

    /**
     * 获取当前登录用户信息
     * 从SecurityContext中获取当前认证用户的ID，然后查询用户详情
     * 
     * @return 当前用户信息
     */
    @GetMapping("/current")
    public Result<UserVO> getCurrentUser() {
        // 获取当前认证信息
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            throw new IllegalArgumentException("未登录");
        }
        // 从Principal中提取用户ID（登录时设置）
        Long userId = (Long) authentication.getPrincipal();
        return Result.success(userService.getUserById(userId));
    }

    /**
     * 修改用户密码
     * 验证原密码后更新新密码
     *
     * @param id 用户ID
     * @param dto 密码更新请求体（包含原密码和新密码）
     * @return 操作结果
     */
    @PutMapping("/{id}/password")
    @OperationLog("修改用户密码")
    public Result<Void> updatePassword(@PathVariable Long id, @RequestBody PasswordUpdateDTO dto) {
        userService.updatePassword(id, dto.oldPassword(), dto.newPassword());
        return Result.success();
    }

    /**
     * 管理员重置用户密码
     * 无需原密码，重置后用户首次登录需强制改密
     *
     * @param id 用户ID
     * @param dto 重置密码请求体（包含新密码）
     * @return 操作结果
     */
    @PutMapping("/{id}/reset-password")
    @OperationLog("重置用户密码")
    @RequirePermission("user:resetPwd")
    public Result<Void> adminResetPassword(@PathVariable Long id, @RequestBody ResetPasswordDTO dto) {
        userService.adminResetPassword(id, dto.newPassword());
        return Result.success();
    }

    /**
     * 密码更新请求DTO
     */
    public record PasswordUpdateDTO(
            String oldPassword,  // 原密码
            String newPassword   // 新密码
    ) {}

    /**
     * 重置密码请求DTO
     */
    public record ResetPasswordDTO(
            String newPassword  // 新密码
    ) {}
}