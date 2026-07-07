package com.ailite.model.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class UserVO {

    private String id;
    private String username;
    private String nickname;
    private String email;
    private String phone;
    private String avatar;
    private String roleId;
    private String roleName;
    private String roleCode;
    private Integer status;
    private Integer needPwdChange;
    private LocalDateTime lastLoginTime;
    private String createTime;
    private String updateTime;
}