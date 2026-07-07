package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.util.JwtUtil;
import com.ailite.dto.LoginDTO;
import com.ailite.dto.UserDTO;
import com.ailite.mapper.SysRoleMapper;
import com.ailite.mapper.SysUserMapper;
import com.ailite.model.entity.SysRole;
import com.ailite.model.entity.SysUser;
import com.ailite.model.vo.LoginVO;
import com.ailite.service.AuthService;
import com.ailite.service.AuthTokenBlacklistService;
import com.ailite.service.PermissionService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private final SysUserMapper userMapper;
    private final SysRoleMapper roleMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AuthTokenBlacklistService tokenBlacklistService;
    private final PermissionService permissionService;

    @Override
    public LoginVO login(LoginDTO dto) {
        SysUser user = userMapper.selectOne(
                new LambdaQueryWrapper<SysUser>().eq(SysUser::getUsername, dto.getUsername())
        );
        if (user == null) {
            throw new BadCredentialsException(ResultCode.LOGIN_FAIL.getMessage());
        }
        if (!passwordEncoder.matches(dto.getPassword(), user.getPassword())) {
            throw new BadCredentialsException(ResultCode.LOGIN_FAIL.getMessage());
        }
        if (Integer.valueOf(0).equals(user.getStatus())) {
            throw new BadCredentialsException(ResultCode.USER_DISABLED.getMessage());
        }

        user.setLastLoginTime(LocalDateTime.now());
        userMapper.updateById(user);

        return buildLoginVO(user);
    }

    @Override
    public void register(UserDTO dto) {
        Long count = userMapper.selectCount(
                new LambdaQueryWrapper<SysUser>().eq(SysUser::getUsername, dto.getUsername())
        );
        if (count > 0) {
            throw new IllegalArgumentException(ResultCode.USER_EXISTS.getMessage());
        }

        SysUser user = new SysUser();
        BeanUtils.copyProperties(dto, user, "password", "roleId", "status");
        user.setPassword(passwordEncoder.encode(dto.getPassword()));
        user.setRoleId(dto.getRoleId() != null ? dto.getRoleId() : 3L);
        user.setStatus(1);

        userMapper.insert(user);
    }

    @Override
    public LoginVO.UserInfo getCurrentUser(Long userId) {
        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        return buildUserInfo(user, resolveRoleInfo(user));
    }

    @Override
    public void logout(String authorizationHeader) {
        String token = extractBearerToken(authorizationHeader);
        if (StringUtils.hasText(token) && !jwtUtil.isExpired(token)) {
            tokenBlacklistService.blacklist(token);
        }
    }

    @Override
    public LoginVO refresh(String refreshToken) {
        if (!StringUtils.hasText(refreshToken) || jwtUtil.isExpired(refreshToken)) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, "登录已过期，请重新登录");
        }
        if (tokenBlacklistService.isBlacklisted(refreshToken)) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, "登录已退出，请重新登录");
        }

        Long userId;
        try {
            userId = jwtUtil.getUserId(refreshToken);
        } catch (Exception e) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, "无效的刷新令牌");
        }

        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, ResultCode.USER_NOT_FOUND.getMessage());
        }
        if (Integer.valueOf(0).equals(user.getStatus())) {
            throw new BusinessException(ResultCode.UNAUTHORIZED, ResultCode.USER_DISABLED.getMessage());
        }

        return buildLoginVO(user);
    }

    @Override
    public void changePassword(Long userId, String currentPassword, String newPassword) {
        if (!StringUtils.hasText(currentPassword) || !StringUtils.hasText(newPassword)) {
            throw BusinessException.paramError("密码不能为空");
        }

        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            throw new IllegalArgumentException(ResultCode.USER_NOT_FOUND.getMessage());
        }
        if (!passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new IllegalArgumentException("当前密码不正确");
        }

        user.setPassword(passwordEncoder.encode(newPassword));
        userMapper.updateById(user);
    }

    private String extractBearerToken(String authorizationHeader) {
        if (StringUtils.hasText(authorizationHeader) && authorizationHeader.startsWith("Bearer ")) {
            return authorizationHeader.substring(7);
        }
        return null;
    }

    private LoginVO buildLoginVO(SysUser user) {
        RoleInfo roleInfo = resolveRoleInfo(user);
        Set<String> permissionCodes = permissionService.getPermissionCodesByUserId(user.getId());
        String token = jwtUtil.generateToken(user.getId(), user.getUsername(), roleInfo.roleCode(), permissionCodes);

        LoginVO vo = new LoginVO();
        vo.setToken(token);
        vo.setRefreshToken(token);
        LoginVO.UserInfo userInfo = buildUserInfo(user, roleInfo);
        vo.setUser(userInfo);
        vo.setUserInfo(userInfo);
        vo.setExpiresIn(jwtUtil.getExpirationSeconds());
        vo.setNeedPwdChange(user.getNeedPwdChange());
        return vo;
    }

    private LoginVO.UserInfo buildUserInfo(SysUser user, RoleInfo roleInfo) {
        LoginVO.UserInfo userInfo = new LoginVO.UserInfo();
        userInfo.setId(user.getId());
        userInfo.setUsername(user.getUsername());
        userInfo.setNickname(user.getNickname());
        userInfo.setAvatar(user.getAvatar());
        userInfo.setEmail(user.getEmail());
        userInfo.setPhone(user.getPhone());
        userInfo.setRoleId(user.getRoleId());
        userInfo.setRoleCode(roleInfo.roleCode());
        userInfo.setRoleName(roleInfo.roleName());
        userInfo.setNeedPwdChange(user.getNeedPwdChange());
        userInfo.setPermissionCodes(permissionService.getPermissionCodesByUserId(user.getId()));
        return userInfo;
    }

    private RoleInfo resolveRoleInfo(SysUser user) {
        String roleCode = "user";
        String roleName = "普通用户";
        if (user.getRoleId() != null) {
            SysRole role = roleMapper.selectById(user.getRoleId());
            if (role != null) {
                roleCode = role.getRoleCode();
                roleName = role.getRoleName();
            }
        }
        return new RoleInfo(roleCode, roleName);
    }

    private record RoleInfo(String roleCode, String roleName) {
    }
}
