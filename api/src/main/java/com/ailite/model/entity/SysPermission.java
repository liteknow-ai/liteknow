package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 系统权限实体
 *
 * 存储系统权限信息，支持菜单权限和操作权限。
 * 权限采用树形结构，通过parentId关联父权限。
 */
@Data
@TableName("sys_permission")
public class SysPermission {

    /**
     * 权限ID，主键
     */
    @TableId(type = IdType.AUTO)
    private Long id;

    /**
     * 权限名称
     */
    @TableField("permission_name")
    private String name;

    /**
     * 权限编码，如：user:list、user:create
     */
    @TableField("permission_code")
    private String code;

    /**
     * 父权限ID，0表示根节点
     */
    private Long parentId;

    /**
     * 权限类型：1-菜单，2-按钮/操作
     */
    private Integer type;

    /**
     * 菜单路径/路由地址
     */
    private String path;

    /**
     * 菜单图标
     */
    private String icon;

    /**
     * 排序顺序
     */
    private Integer sortOrder;

    /**
     * 创建时间
     */
    private LocalDateTime createdAt;
}