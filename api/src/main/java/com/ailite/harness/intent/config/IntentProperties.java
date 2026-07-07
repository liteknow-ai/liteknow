package com.ailite.harness.intent.config;

import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 意图识别配置映射 — 对应 application.yml 中 liteknow.intent.* 所有配置项。
 */
@Setter
@Component
@ConfigurationProperties(prefix = "liteknow.intent")
public class IntentProperties {

    /** 总开关，false 时跳过所有意图识别，直接使用 LLM 兜底分类 */
    private boolean enabled = true;

    /** 阶段1：关键词匹配（本地内存，无需外部依赖） */
    private Keyword keyword = new Keyword();
    /** 阶段2：语义嵌入向量匹配（需 embedding 模型服务） */
    private Embedding embedding = new Embedding();
    /** 阶段3：LLM 兜底分类 */
    private Llm llm = new Llm();
    /** 对话上下文管理 */
    private Context context = new Context();
    /** 自愈：低置信度时自动重试或重新分类 */
    private SelfHealing selfHealing = new SelfHealing();
    /** 工具搜索（启用后按函数名/描述匹配意图） */
    private ToolSearch toolSearch = new ToolSearch();
    /** 监控与日志 */
    private Monitoring monitoring = new Monitoring();

    public boolean isEnabled() { return enabled; }
    public Keyword getKeyword() { return keyword; }
    public Embedding getEmbedding() { return embedding; }
    public Llm getLlm() { return llm; }
    public Context getContext() { return context; }
    public SelfHealing getSelfHealing() { return selfHealing; }
    public ToolSearch getToolSearch() { return toolSearch; }
    public Monitoring getMonitoring() { return monitoring; }

    // ========== Phase 1: Keyword ==========

    @Setter
    public static class Keyword {
        /** 是否启用关键词匹配阶段 */
        private boolean enabled = true;
        /** 关键词字典热加载间隔，支持单位后缀（300s/5m） */
        private String refreshInterval = "300s";
        /** 每个场景最大关键词数 */
        private int maxKeywordsPerScenario = 50;

        public boolean isEnabled() { return enabled; }
        public String getRefreshInterval() { return refreshInterval; }
        public int getMaxKeywordsPerScenario() { return maxKeywordsPerScenario; }
    }

    // ========== Phase 2: Embedding ==========

    @Setter
    public static class Embedding {
        /** 是否启用 embedding 向量匹配阶段 */
        private boolean enabled = false;
        /** embedding 模型名称（需与 ai-service 配置一致） */
        private String model = "text-embedding-v3";
        /** 向量维度 */
        private int dimension = 384;
        /** 余弦相似度阈值，低于此值视为不匹配 */
        private double threshold = 0.7;
        /** 向量索引热加载间隔 */
        private String indexRefreshInterval = "600s";
        /** 本地 embedding 缓存容量 */
        private int cacheSize = 10000;

        public boolean isEnabled() { return enabled; }
        public String getModel() { return model; }
        public int getDimension() { return dimension; }
        public double getThreshold() { return threshold; }
        public String getIndexRefreshInterval() { return indexRefreshInterval; }
        public int getCacheSize() { return cacheSize; }
    }

    // ========== Phase 3: LLM ==========

    @Setter
    public static class Llm {
        /** 是否启用 LLM 兜底分类阶段 */
        private boolean enabled = true;
        /** LLM 模型标识，对应 model_config 的 code */
        private String model = "default";
        /** 单次 LLM 调用超时 */
        private long timeoutMs = 5000;
        /** 失败重试次数 */
        private int maxRetries = 1;
        /** 分类时带入的历史轮次数 */
        private int historyWindows = 3;

        public boolean isEnabled() { return enabled; }
        public String getModel() { return model; }
        public long getTimeoutMs() { return timeoutMs; }
        public int getMaxRetries() { return maxRetries; }
        public int getHistoryWindows() { return historyWindows; }
    }

    // ========== Context ==========

    @Setter
    public static class Context {
        /** 是否启用对话上下文继承（低置信度时继承上轮意图） */
        private boolean enabled = true;
        /** 缓存的最大历史轮数 */
        private int maxHistory = 5;
        /** 意图上下文会话 TTL，超时后重置 */
        private String sessionTtl = "30m";
        /** 低置信度时是否继承上轮意图 */
        private boolean inheritOnLowConfidence = true;

        public boolean isEnabled() { return enabled; }
        public int getMaxHistory() { return maxHistory; }
        public String getSessionTtl() { return sessionTtl; }
        public boolean isInheritOnLowConfidence() { return inheritOnLowConfidence; }
    }

    // ========== Self-Healing ==========

    @Setter
    public static class SelfHealing {
        /** 是否启用自愈机制 */
        private boolean enabled = true;
        /** 连续低置信度触发重试的阈值次数 */
        private int retryThreshold = 3;
        /** 重新分类时附加的提示语 */
        private String reclassifyPrompt = "之前的意图分类可能不准，请重新分析用户的实际需求";
        /** 最大重新分类次数 */
        private int maxReclassifyTimes = 2;

        public boolean isEnabled() { return enabled; }
        public int getRetryThreshold() { return retryThreshold; }
        public String getReclassifyPrompt() { return reclassifyPrompt; }
        public int getMaxReclassifyTimes() { return maxReclassifyTimes; }
    }

    // ========== ToolSearch ==========

    @Setter
    public static class ToolSearch {
        /** 是否启用工具搜索辅助匹配 */
        private boolean enabled = false;
        /** 工具搜索结果数上限 */
        private int maxResults = 5;
        /** 匹配时检索的工具字段 */
        private List<String> searchFields = List.of("name", "description", "param_names");

        public boolean isEnabled() { return enabled; }
        public int getMaxResults() { return maxResults; }
        public List<String> getSearchFields() { return searchFields; }
    }

    // ========== Monitoring ==========

    @Setter
    public static class Monitoring {
        /** 是否记录意图与分类不匹配的日志 */
        private boolean logMismatches = true;
        /** 各阶段慢调用阈值（ms），超过则告警 */
        private long slowThresholdMs = 500;
        /** 是否输出各阶段耗时占比 */
        private boolean reportPhaseRatio = true;

        public boolean isLogMismatches() { return logMismatches; }
        public long getSlowThresholdMs() { return slowThresholdMs; }
        public boolean isReportPhaseRatio() { return reportPhaseRatio; }
    }
}
