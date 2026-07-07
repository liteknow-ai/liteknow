package com.ailite.mcp.plugin.api;

import java.util.List;

/**
 * 配置字段定义 — 插件通过 getConfigSchema() 返回 List&lt;ConfigFieldDef&gt;
 * 声明所需配置项，前端据此动态渲染表单。
 */
public class ConfigFieldDef {

    private final String key;
    private final String label;
    private final String type;       // string | password | number | select
    private final boolean required;
    private final String defaultValue;
    private final String description;
    private final List<Option> options;

    private final VisibleWhen visibleWhen;

    public ConfigFieldDef(String key, String label, String type,
                          boolean required, String defaultValue,
                          String description, List<Option> options) {
        this(key, label, type, required, defaultValue, description, options, null);
    }

    public ConfigFieldDef(String key, String label, String type,
                          boolean required, String defaultValue,
                          String description, List<Option> options,
                          VisibleWhen visibleWhen) {
        this.key = key;
        this.label = label;
        this.type = type;
        this.required = required;
        this.defaultValue = defaultValue;
        this.description = description;
        this.options = options;
        this.visibleWhen = visibleWhen;
    }

    public String key() { return key; }
    public String label() { return label; }
    public String type() { return type; }
    public boolean required() { return required; }
    public String defaultValue() { return defaultValue; }
    public String description() { return description; }
    public List<Option> options() { return options; }
    public VisibleWhen visibleWhen() { return visibleWhen; }

    /**
     * 条件显示定义 — 当 field 的值等于 equals 时，当前字段可见。
     */
    public static class VisibleWhen {
        private final String field;
        private final String equals;

        public VisibleWhen(String field, String equals) {
            this.field = field;
            this.equals = equals;
        }

        public String field() { return field; }
        public String equals() { return equals; }
    }

    public static class Option {
        private final String label;
        private final String value;

        public Option(String label, String value) {
            this.label = label;
            this.value = value;
        }

        public String label() { return label; }
        public String value() { return value; }
    }
}
