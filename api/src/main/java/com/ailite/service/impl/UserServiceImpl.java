package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.dto.UserDTO;
import com.ailite.mapper.SysRoleMapper;
import com.ailite.mapper.SysUserMapper;
import com.ailite.model.entity.SysRole;
import com.ailite.model.entity.SysUser;
import com.ailite.model.vo.UserVO;
import com.ailite.service.UserService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 用户服务实现类
 * 处理用户的业务逻辑，包括CRUD、密码加密验证、角色关联等
 */
@Service
@RequiredArgsConstructor
public class UserServiceImpl implements UserService {

    private final SysUserMapper userMapper;
    private final SysRoleMapper roleMapper;
    private final PasswordEncoder passwordEncoder;

    /**
     * 根据ID获取用户详情
     * 查询用户信息并关联角色信息
     * 
     * @param id 用户ID
     * @return 用户VO对象（包含角色信息）
     * @throws IllegalArgumentException 用户不存在时抛出异常
     */
    @Override
    public UserVO getUserById(Long id) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        return toUserVO(user);
    }

    /**
     * 获取用户列表（支持分页和关键词搜索）
     * 搜索范围：用户名、昵称、邮箱
     * 
     * @param page 页码
     * @param size 每页数量
     * @param keyword 搜索关键词（可选）
     * @return 分页用户列表
     */
    @Override
    public Page<UserVO> getUserList(int page, int size, String keyword) {
        // Step 1: 构建分页参数
        Page<SysUser> pageParam = new Page<>(page, size);
        
        // Step 2: 构建查询条件
        LambdaQueryWrapper<SysUser> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isEmpty()) {
            wrapper.like(SysUser::getUsername, keyword)
                    .or().like(SysUser::getNickname, keyword)
                    .or().like(SysUser::getEmail, keyword);
        }
        wrapper.orderByDesc(SysUser::getCreatedAt);

        // Step 3: 执行分页查询
        Page<SysUser> userPage = userMapper.selectPage(pageParam, wrapper);

        // Step 4: 转换为VO并关联角色信息
        Page<UserVO> voPage = new Page<>(userPage.getCurrent(), userPage.getSize(), userPage.getTotal());
        List<UserVO> voList = userPage.getRecords().stream().map(this::toUserVO).toList();
        voPage.setRecords(voList);

        return voPage;
    }

    /**
     * 创建新用户
     * 1. 检查用户名是否已存在
     * 2. 密码加密处理（默认密码为123456）
     * 3. 设置默认状态为启用
     * 
     * @param dto 用户创建DTO
     * @throws IllegalArgumentException 用户已存在时抛出异常
     */
    @Override
    public void createUser(UserDTO dto) {
        // Step 1: 检查用户名唯一性
        Long count = userMapper.selectCount(
                new LambdaQueryWrapper<SysUser>().eq(SysUser::getUsername, dto.getUsername())
        );
        if (count > 0) {
            throw new IllegalArgumentException(ResultCode.USER_EXISTS.getMessage());
        }

        // Step 2: 构建用户实体
        SysUser user = new SysUser();
        BeanUtils.copyProperties(dto, user, "password", "status");
        String rawPwd = dto.getPassword() != null && !dto.getPassword().isEmpty()
                ? dto.getPassword() : "123456";
        user.setPassword(passwordEncoder.encode(rawPwd));
        user.setStatus(dto.getStatus() != null ? dto.getStatus() : 1);
        // 管理员创建的用户首次登录需强制改密
        user.setNeedPwdChange(1);

        // Step 3: 保存用户
        userMapper.insert(user);
    }

    /**
     * 更新用户信息
     * 只更新非空字段，密码字段单独处理
     * 
     * @param id 用户ID
     * @param dto 用户更新DTO
     * @throws IllegalArgumentException 用户不存在时抛出异常
     */
    @Override
    public void updateUser(Long id, UserDTO dto) {
        // Step 1: 查询用户
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }

        // Step 2: 更新非空字段
        if (dto.getNickname() != null) {
            user.setNickname(dto.getNickname());
        }
        if (dto.getEmail() != null) {
            user.setEmail(dto.getEmail());
        }
        if (dto.getPhone() != null) {
            user.setPhone(dto.getPhone());
        }
        if (dto.getAvatar() != null) {
            user.setAvatar(dto.getAvatar());
        }
        if (dto.getRoleId() != null) {
            user.setRoleId(dto.getRoleId());
        }
        if (dto.getStatus() != null) {
            user.setStatus(dto.getStatus());
        }
        // 密码字段单独处理（非空时才更新）
        if (dto.getPassword() != null && !dto.getPassword().isEmpty()) {
            user.setPassword(passwordEncoder.encode(dto.getPassword()));
        }

        // Step 3: 保存更新
        userMapper.updateById(user);
    }

    /**
     * 删除用户
     * 
     * @param id 用户ID
     * @throws IllegalArgumentException 用户不存在时抛出异常
     */
    @Override
    public void deleteUser(Long id) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        userMapper.deleteById(id);
    }

    /**
     * 更新用户状态
     * 
     * @param id 用户ID
     * @param status 状态值（1-启用，0-禁用）
     * @throws IllegalArgumentException 用户不存在时抛出异常
     */
    @Override
    public void updateStatus(Long id, Integer status) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        user.setStatus(status);
        userMapper.updateById(user);
    }

    /**
     * 修改密码
     * 1. 验证原密码是否正确
     * 2. 加密新密码并更新
     * 
     * @param id 用户ID
     * @param oldPassword 原密码
     * @param newPassword 新密码
     * @throws IllegalArgumentException 用户不存在或原密码错误时抛出异常
     */
    @Override
    public void updatePassword(Long id, String oldPassword, String newPassword) {
        // Step 1: 查询用户
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }

        // Step 2: 验证原密码
        if (!passwordEncoder.matches(oldPassword, user.getPassword())) {
            throw new IllegalArgumentException("原密码不正确");
        }

        // Step 3: 加密并更新新密码
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setNeedPwdChange(0);
        user.setPasswordSetAt(LocalDateTime.now());
        userMapper.updateById(user);
    }

    /**
     * 管理员重置用户密码
     * 无需验证原密码，重置后用户首次登录需强制改密
     *
     * @param id 用户ID
     * @param newPassword 新密码
     * @throws IllegalArgumentException 用户不存在时抛出异常
     */
    @Override
    public void adminResetPassword(Long id, String newPassword) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setNeedPwdChange(1);
        user.setPasswordSetAt(LocalDateTime.now());
        userMapper.updateById(user);
    }

    /**
     * 根据用户名查询用户
     * 用于登录验证
     * 
     * @param username 用户名
     * @return 用户实体（可能为null）
     */
    @Override
    public SysUser findByUsername(String username) {
        return userMapper.selectOne(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getUsername, username));
    }

    @Override
    public long count() {
        return userMapper.selectCount(null);
    }

    /**
     * 将SysUser实体转换为UserVO
     * 关联查询角色信息并填充到VO中
     * 
     * @param user 用户实体
     * @return 用户VO对象
     */
    private UserVO toUserVO(SysUser user) {
        UserVO vo = new UserVO();
        vo.setId(String.valueOf(user.getId()));
        vo.setUsername(user.getUsername());
        vo.setNickname(user.getNickname());
        vo.setEmail(user.getEmail());
        vo.setPhone(user.getPhone());
        vo.setAvatar(user.getAvatar());
        vo.setRoleId(user.getRoleId() != null ? String.valueOf(user.getRoleId()) : null);
        vo.setStatus(user.getStatus());
        vo.setNeedPwdChange(user.getNeedPwdChange());
        vo.setLastLoginTime(user.getLastLoginTime());
        vo.setCreateTime(user.getCreatedAt() != null ? user.getCreatedAt().toString() : null);
        vo.setUpdateTime(user.getUpdatedAt() != null ? user.getUpdatedAt().toString() : null);
        
        // 关联查询角色信息
        if (user.getRoleId() != null) {
            SysRole role = roleMapper.selectById(user.getRoleId());
            if (role != null) {
                vo.setRoleName(role.getRoleName());
                vo.setRoleCode(role.getRoleCode());
            }
        }
        return vo;
    }
}