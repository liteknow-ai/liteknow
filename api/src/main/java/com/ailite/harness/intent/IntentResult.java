package com.ailite.harness.intent;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 意图分类结果 VO。
 * <p>
 * 包含领域、场景、置信度、建议动作、匹配来源等信息。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class IntentResult {
    /** 领域: knowledge/document/data_analysis/communication/system/general */
    private String domain;
    /** 场景: 如 policy_query/document_retrieval/greeting */
    private String scenario;
    /** 置信度 0-1 */
    private double confidence;
    /** 建议动作: direct_answer/retrieve/call_agent/analyze/send/configure */
    private String action;
    /** 匹配方式: keyword/embedding/llm */
    private String source;
    /** 原始输入 */
    private String rawInput;
    /** 消耗时间 ms */
    private long elapsedMs;

    public boolean isHighConfidence() { return confidence >= 0.8; }
    public boolean isLowConfidence() { return confidence < 0.5; }
}
