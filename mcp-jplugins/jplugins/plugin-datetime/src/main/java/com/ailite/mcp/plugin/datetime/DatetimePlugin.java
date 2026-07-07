package com.ailite.mcp.plugin.datetime;

import com.ailite.mcp.plugin.api.McpPlugin;
import com.ailite.mcp.plugin.api.Result;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.lang.Nullable;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * 日期时间插件。
 * <p>
 * 提供当前日期时间查询、日期加减计算、日期差值计算等功能。
 * 工具通过 {@code @Tool} 注解声明，由 jhost 的 PluginManager 通过
 * {@code MethodToolCallbackProvider} 自动发现和注册。
 */
public class DatetimePlugin implements McpPlugin {

    @Tool(description = "获取当前日期时间，包括年月日时分秒、星期几、时区信息")
    public Result datetime_now(
            @ToolParam(description = "时区，如 Asia/Shanghai") @Nullable String timezone) {

        String tz = timezone != null && !timezone.isBlank() ? timezone : "Asia/Shanghai";
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of(tz));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("datetime", now.format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
        result.put("date", now.format(DateTimeFormatter.ISO_LOCAL_DATE));
        result.put("time", now.format(DateTimeFormatter.ofPattern("HH:mm:ss")));
        result.put("timezone", tz);
        result.put("year", now.getYear());
        result.put("month", now.getMonthValue());
        result.put("day", now.getDayOfMonth());
        result.put("hour", now.getHour());
        result.put("minute", now.getMinute());
        result.put("second", now.getSecond());
        result.put("weekday", now.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.CHINESE));
        return Result.ok(result);
    }

    @Tool(description = "日期加减计算，在当前日期基础上增加或减少指定天数/月数")
    public Result datetime_calc(
            @ToolParam(description = "天数，正数表示未来，负数表示过去") @Nullable Integer days,
            @ToolParam(description = "月数，正数表示未来，负数表示过去") @Nullable Integer months,
            @ToolParam(description = "输出格式，默认 yyyy-MM-dd") @Nullable String format) {

        LocalDate date = LocalDate.now();
        if (days != null) date = date.plusDays(days);
        if (months != null) date = date.plusMonths(months);
        String fmt = format != null && !format.isBlank() ? format : "yyyy-MM-dd";
        return Result.ok(Map.of("result", date.format(DateTimeFormatter.ofPattern(fmt))));
    }

    @Tool(description = "计算两个日期之间的差值（天数/小时数/分钟数）")
    public Result datetime_diff(
            @ToolParam(description = "开始日期，格式 yyyy-MM-dd") String startDate,
            @ToolParam(description = "结束日期，格式 yyyy-MM-dd") String endDate,
            @ToolParam(description = "单位：days（天）/ hours（小时）/ minutes（分钟），默认 days") @Nullable String unit) {

        LocalDate start = LocalDate.parse(startDate);
        LocalDate end = LocalDate.parse(endDate);
        String u = unit != null ? unit : "days";
        long diff = switch (u) {
            case "hours" -> ChronoUnit.HOURS.between(start.atStartOfDay(), end.atStartOfDay());
            case "minutes" -> ChronoUnit.MINUTES.between(start.atStartOfDay(), end.atStartOfDay());
            default -> ChronoUnit.DAYS.between(start, end);
        };
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("diff", diff);
        result.put("unit", u);
        result.put("startDate", startDate);
        result.put("endDate", endDate);
        return Result.ok(result);
    }
}
