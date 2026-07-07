package com.ailite.mcp.plugin.aggregator;

import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.util.*;

public class AggregatorPlugin implements McpPlugin {

    @Tool(description = "对一组数值数据进行统计分析，支持 sum/avg/min/max/count 等操作")
    public Result statistics_calc(
            @ToolParam(description = "数值数组") List<Double> values,
            @ToolParam(description = "统计操作列表：sum / avg / min / max / count") List<String> operations) {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Tool(description = "根据分组标签对数据进行分组统计分析")
    public Result data_group(
            @ToolParam(description = "数值数组") List<Double> values,
            @ToolParam(description = "分组标签数组，与 values 一一对应") List<String> labels) {
        // TODO: implement
        return Result.error("not implemented");
    }

    @Tool(description = "对数组进行排序，支持升序和降序")
    public Result data_sort(
            @ToolParam(description = "数值数组") List<Double> values,
            @ToolParam(description = "排序顺序：asc（升序）/ desc（降序），默认 asc") @Nullable String order) {
        // TODO: implement
        return Result.error("not implemented");
    }
}
