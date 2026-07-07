package com.ailite.service;

import com.ailite.dto.UserDTO;
import com.ailite.model.entity.SysUser;
import com.ailite.model.vo.UserVO;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;

public interface UserService {

    long count();

    UserVO getUserById(Long id);

    Page<UserVO> getUserList(int page, int size, String keyword);

    void createUser(UserDTO dto);

    void updateUser(Long id, UserDTO dto);

    void deleteUser(Long id);

    void updateStatus(Long id, Integer status);

    void updatePassword(Long id, String oldPassword, String newPassword);

    void adminResetPassword(Long id, String newPassword);

    SysUser findByUsername(String username);
}