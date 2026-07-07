package com.ailite.harness.skill.script;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * 脚本标准输入数据模型。
 * <p>
 * 当 SkillScriptRunner 执行外部脚本时，以此格式将参数序列化为 JSON
 * 写入脚本的 stdin。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ScriptInput {

    /** 脚本任务标识 */
    private String taskId;

    /** 输入参数 */
    private Map<String, Object> params;

    /** 环境变量（Skill 级别的上下文，如租户 ID、用户 ID） */
    private Map<String, String> env;

    /** 超时时间（秒） */
    private Integer timeoutSeconds;
}
