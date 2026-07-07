package com.ailite.harness.intent.event;

/**
 * 场景变更事件 — 当通过管理界面修改场景定义时触发，通知各分类器刷新缓存。
 */
public class ScenarioChangeEvent {

    private final String action; // create / update / delete

    public ScenarioChangeEvent(String action) {
        this.action = action;
    }

    public String getAction() {
        return action;
    }
}
