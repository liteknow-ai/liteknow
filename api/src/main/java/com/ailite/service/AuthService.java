package com.ailite.service;

import com.ailite.dto.LoginDTO;
import com.ailite.dto.UserDTO;
import com.ailite.model.vo.LoginVO;

public interface AuthService {

    LoginVO login(LoginDTO dto);

    void register(UserDTO dto);

    LoginVO.UserInfo getCurrentUser(Long userId);

    void logout(String authorizationHeader);

    LoginVO refresh(String refreshToken);

    void changePassword(Long userId, String currentPassword, String newPassword);
}
