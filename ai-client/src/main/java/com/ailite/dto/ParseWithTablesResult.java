package com.ailite.dto;

import java.util.List;
import java.util.Map;

/**
 * AI 文档解析结果 — 包含纯文本、表格块、分块列表及分块策略元数据。
 */
public class ParseWithTablesResult {
    private final String textContent;
    private final List<TableBlock> tableBlocks;
    private List<Map<String, Object>> chunks;
    private String chunkStrategyUsed;
    private Map<String, Integer> titleLevelDistribution;

    public ParseWithTablesResult(String textContent, List<TableBlock> tableBlocks) {
        this.textContent = textContent;
        this.tableBlocks = tableBlocks;
        this.chunks = null;
        this.chunkStrategyUsed = null;
        this.titleLevelDistribution = null;
    }

    public ParseWithTablesResult(String textContent, List<TableBlock> tableBlocks,
                                 List<Map<String, Object>> chunks,
                                 String chunkStrategyUsed,
                                 Map<String, Integer> titleLevelDistribution) {
        this.textContent = textContent;
        this.tableBlocks = tableBlocks;
        this.chunks = chunks;
        this.chunkStrategyUsed = chunkStrategyUsed;
        this.titleLevelDistribution = titleLevelDistribution;
    }

    public String getTextContent() { return textContent; }
    public List<TableBlock> getTableBlocks() { return tableBlocks; }
    public List<Map<String, Object>> getChunks() { return chunks; }
    public String getChunkStrategyUsed() { return chunkStrategyUsed; }
    public Map<String, Integer> getTitleLevelDistribution() { return titleLevelDistribution; }
}
