package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 系统用户实体
 *
 * 存储系统用户的基本信息，包括登录凭证、个人资料、角色关联等。
 * 支持用户状态管理、登录记录、软删除等功能。
 */
@Data
@TableName("sys_user")
public class SysUser {

    /**
     * 用户ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 用户名，唯一，用于登录
     */
    private String username;

    /**
     * 密码，加密存储
     */
    private String password;

    /**
     * 昵称，用户显示名称
     */
    private String nickname;

    /**
     * 电子邮箱
     */
    private String email;

    /**
     * 手机号码
     */
    private String phone;

    /**
     * 头像URL
     */
    private String avatar;

    /**
     * 角色ID，关联sys_role表
     */
    private Long roleId;

    /**
     * 用户状态：0-禁用，1-正常
     */
    private Integer status;

    /**
     * 最后登录时间
     */
    private LocalDateTime lastLoginTime;

    /**
     * 是否需要修改密码：0-正常，1-需要改密（首次登录或管理员重置）
     */
    private Integer needPwdChange;

    /**
     * 上次密码设置时间，首次创建为 null
     */
    private LocalDateTime passwordSetAt;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 更新时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    /**
     * 软删除标记：0-正常，1-已删除
     */
    @TableLogic
    private Integer deleted;

    /**
     * 创建者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;

    /**
     * 最后修改者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private Long updatedBy;
}