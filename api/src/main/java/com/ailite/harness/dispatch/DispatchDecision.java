package com.ailite.harness.dispatch;

/**
 * 路由决策结果。
 *
 * @param type        路由目标类型: agent / team / default
 * @param targetId    目标 ID（agent 或 team 的 ID，default 时为 null）
 * @param targetName  目标名称
 * @param targetDescription 目标描述
 * @param confidence  路由置信度
 * @param teamSize    团队模式时的角色数量
 * @param executionMode 团队模式时的执行模式: serial / parallel / hybrid
 * @param canSwitch   是否允许用户"换一个"
 */
public record DispatchDecision(
        String type,
        Long targetId,
        String targetName,
        String targetDescription,
        double confidence,
        Integer teamSize,
        String executionMode,
        boolean canSwitch
) {

    public static DispatchDecision defaultDecision() {
        return new DispatchDecision("default", null, null, null, 0, null, null, false);
    }

    public static DispatchDecision agentDecision(Long targetId, String targetName, String description, double confidence) {
        return new DispatchDecision("agent", targetId, targetName, description, confidence, null, null, true);
    }

    public static DispatchDecision teamDecision(Long targetId, String targetName, String description,
                                                 double confidence, Integer teamSize, String executionMode) {
        return new DispatchDecision("team", targetId, targetName, description, confidence, teamSize, executionMode, true);
    }

    public boolean isRouted() {
        return !"default".equals(type);
    }
}
