package com.ailite.model.vo;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Set;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class LoginVO {

    private String token;

    private String refreshToken;

    private UserInfo user;

    private UserInfo userInfo;

    private Long expiresIn;

    private Integer needPwdChange;

    @Data
    public static class UserInfo {
        private Long id;
        private String username;
        private String nickname;
        private String avatar;
        private String email;
        private String phone;
        private Long roleId;
        private String roleCode;
        private String roleName;
        private Integer needPwdChange;
        private Set<String> permissionCodes;
    }
}
