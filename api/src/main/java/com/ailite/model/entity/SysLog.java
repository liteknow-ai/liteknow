package com.ailite.model.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 系统操作日志实体
 *
 * 存储用户操作记录，用于审计和安全监控。
 * 记录操作类型、参数、执行状态、耗时等信息。
 */
@Data
@TableName("sys_log")
public class SysLog {

    /**
     * 日志ID，主键，自动生成
     */
    @TableId(type = IdType.ASSIGN_ID)
    private Long id;

    /**
     * 操作用户ID
     */
    private Long userId;

    /**
     * 操作用户名
     */
    private String username;

    /**
     * 操作类型/描述
     */
    private String operation;

    /**
     * 调用方法名
     */
    private String method;

    /**
     * 请求参数JSON
     */
    private String params;

    /**
     * 操作IP地址
     */
    private String ip;

    /**
     * 执行状态：0-失败，1-成功
     */
    private Integer status;

    /**
     * 错误信息
     */
    private String errorMsg;

    /**
     * 执行耗时（毫秒）
     */
    private Long duration;

    /**
     * 创建时间，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    /**
     * 创建者用户ID，自动填充
     */
    @TableField(fill = FieldFill.INSERT)
    private Long createdBy;
}