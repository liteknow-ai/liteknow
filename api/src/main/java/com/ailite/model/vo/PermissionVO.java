package com.ailite.model.vo;

import lombok.Data;

@Data
public class PermissionVO {

    private String id;
    private String permissionCode;
    private String permissionName;
    private String module;
    private String description;
    private String createTime;
}