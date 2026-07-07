package com.ailite.dto;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * AI 文档解析表格块 — 保留文档中的表格结构（表头 + 行数据）。
 */
public class TableBlock {
    private String header;
    private List<String> rows;
    private String sheetName;
    private int tableIndex;

    public String getHeader() { return header; }
    public void setHeader(String header) { this.header = header; }
    public List<String> getRows() { return rows; }
    public void setRows(List<String> rows) { this.rows = rows; }
    public String getSheetName() { return sheetName; }
    public void setSheetName(String sheetName) { this.sheetName = sheetName; }
    public int getTableIndex() { return tableIndex; }
    public void setTableIndex(int tableIndex) { this.tableIndex = tableIndex; }

    public Map<String, Object> toMap() {
        Map<String, Object> map = new HashMap<>();
        map.put("header", header);
        map.put("rows", rows);
        map.put("sheet_name", sheetName);
        map.put("table_index", tableIndex);
        return map;
    }
}
