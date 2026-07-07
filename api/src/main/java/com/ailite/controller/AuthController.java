package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.LoginDTO;
import com.ailite.dto.UserDTO;
import com.ailite.model.vo.LoginVO;
import com.ailite.service.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @PostMapping("/login")
    @OperationLog("用户登录")
    public Result<LoginVO> login(@Valid @RequestBody LoginDTO dto) {
        return Result.success(authService.login(dto));
    }

    @PostMapping("/register")
    @OperationLog("用户注册")
    public Result<Void> register(@Valid @RequestBody UserDTO dto) {
        authService.register(dto);
        return Result.success();
    }

    @GetMapping("/info")
    public Result<LoginVO.UserInfo> info() {
        Long userId = getCurrentUserId();
        return Result.success(authService.getCurrentUser(userId));
    }

    @PostMapping("/logout")
    @OperationLog("用户登出")
    public Result<Void> logout(@RequestHeader(value = "Authorization", required = false) String authorizationHeader) {
        authService.logout(authorizationHeader);
        SecurityContextHolder.clearContext();
        return Result.success();
    }

    @PostMapping("/change-password")
    @OperationLog("修改密码")
    public Result<Void> changePassword(@Valid @RequestBody ChangePasswordDTO dto) {
        Long userId = getCurrentUserId();
        authService.changePassword(userId, dto.currentPassword(), dto.newPassword());
        return Result.success();
    }

    @PostMapping("/refresh")
    public Result<LoginVO> refresh(@RequestBody RefreshTokenDTO dto) {
        if (dto == null || dto.refreshToken() == null || dto.refreshToken().isBlank()) {
            throw BusinessException.paramMissing("refreshToken");
        }
        return Result.success(authService.refresh(dto.refreshToken()));
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return (Long) authentication.getPrincipal();
    }

    public record RefreshTokenDTO(String refreshToken) {
    }

    public record ChangePasswordDTO(
            @NotBlank(message = "当前密码不能为空") String currentPassword,
            @NotBlank(message = "新密码不能为空") String newPassword) {
    }
}
