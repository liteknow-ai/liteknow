package com.ailite.harness.intent;

import lombok.Getter;

import java.util.List;

/**
 * 意图场景定义（6 Domain × 20 Scenario）。
 */
@Getter
public enum IntentScenarioDef {

    // ===== 知识库 =====
    KNOWLEDGE_POLICY_QUERY("knowledge", "policy_query", "制度/政策查询", List.of("制度", "政策", "规定", "流程", "标准")),
    KNOWLEDGE_DOC_RETRIEVAL("knowledge", "document_retrieval", "文档检索", List.of("文档", "文件", "手册", "指南", "说明")),
    KNOWLEDGE_FAQ("knowledge", "faq", "常见问题", List.of("怎么办", "如何", "怎样", "?")),

    // ===== 对话 =====
    CHAT_GREETING("chat", "greeting", "问候", List.of("你好", "嗨", "早上好", "下午好")),
    CHAT_SMALL_TALK("chat", "small_talk", "闲聊", List.of("天气", "新闻", "今天")),

    // ===== Agent =====
    AGENT_CALL("agent", "agent_call", "调用智能体", List.of("帮我", "让智能体", "调用agent")),

    // ===== Skill =====
    SKILL_EXECUTE("skill", "skill_execute", "执行Skill", List.of("执行", "运行", "调用工具")),
    SKILL_MANAGE("skill", "skill_manage", "管理Skill", List.of("创建Skill", "删除Skill", "发布Skill")),

    // ===== 任务 =====
    TASK_CREATE("task", "task_create", "创建任务", List.of("创建任务", "安排", "定时")),
    TASK_QUERY("task", "task_query", "查询任务", List.of("任务进度", "任务列表", "我的任务")),

    // ===== 系统 =====
    SYSTEM_SETTINGS("system", "settings", "系统设置", List.of("设置", "配置", "修改密码")),
    SYSTEM_STATUS("system", "status", "系统状态", List.of("状态", "运行情况", "健康")),
    SYSTEM_HELP("system", "help", "帮助", List.of("帮助", "功能", "使用说明"));

    private final String domain;
    private final String scenario;
    private final String displayName;
    private final List<String> keywords;

    IntentScenarioDef(String domain, String scenario, String displayName, List<String> keywords) {
        this.domain = domain;
        this.scenario = scenario;
        this.displayName = displayName;
        this.keywords = keywords;
    }
}
