package com.ailite.dto;

import lombok.Data;

@Data
public class PermissionDTO {

    private String permissionCode;

    private String permissionName;

    private String module;

    private String description;
}