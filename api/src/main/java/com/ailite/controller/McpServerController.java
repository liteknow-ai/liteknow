package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.dto.TestConnectionResult;
import com.ailite.harness.mcp.McpToolEngine;
import com.ailite.model.entity.McpAgentBinding;
import com.ailite.model.entity.McpCallLog;
import com.ailite.model.entity.McpServer;
import com.ailite.model.entity.McpMyTool;
import com.ailite.service.McpAgentBindingService;
import com.ailite.service.McpCallLogService;
import com.ailite.service.McpServerService;
import com.ailite.service.McpMyToolService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * MCP工具模块控制器
 * <p>
 * 提供MCP Server管理、工具调用、日志查询、Agent绑定等REST API。
 * 路径前缀：/api/v1/mcp
 */
@Slf4j
@RestController
@RequestMapping("/v1/mcp")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class McpServerController {

    private final McpServerService mcpServerService;
    private final McpMyToolService mcpMyToolService;
    private final McpCallLogService mcpCallLogService;
    private final McpAgentBindingService mcpAgentBindingService;
    private final McpToolEngine mcpToolEngine;

    // ==================== MCP Server CRUD ====================

    @PostMapping("/server")
    @OperationLog("注册MCP服务")
    public Result<McpServer> createServer(@RequestBody McpServer server) {
        Long userId = getCurrentUserId();
        return Result.success(mcpServerService.create(server, userId));
    }

    @PutMapping("/server/{serverId}")
    @OperationLog("更新MCP服务")
    public Result<McpServer> updateServer(@PathVariable Long serverId, @RequestBody McpServer server) {
        return Result.success(mcpServerService.update(serverId, server));
    }

    @DeleteMapping("/server/{serverId}")
    @OperationLog("删除MCP服务")
    public Result<Void> deleteServer(@PathVariable Long serverId) {
        mcpServerService.delete(serverId);
        return Result.success();
    }

    @GetMapping("/server/{serverId}")
    public Result<McpServer> getServer(@PathVariable Long serverId) {
        return Result.success(mcpServerService.getDetail(serverId));
    }

    @GetMapping("/server")
    public Result<IPage<McpServer>> listServers(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<McpServer> pageParam = new Page<>(page, size);
        return Result.success(mcpServerService.getList(keyword, category, status, pageParam));
    }

    @PostMapping("/server/{serverId}/start")
    @OperationLog("启动MCP服务")
    public Result<McpServer> startServer(@PathVariable Long serverId) {
        return Result.success(mcpServerService.testConnection(serverId));
    }

    @PostMapping("/server/{serverId}/stop")
    @OperationLog("停止MCP服务")
    public Result<Void> stopServer(@PathVariable Long serverId) {
        // TODO: 实现停止逻辑
        return Result.success();
    }

    @PostMapping("/server/{serverId}/sync-tools")
    @OperationLog("同步工具定义")
    public Result<Integer> syncTools(@PathVariable Long serverId) {
        int count = mcpServerService.syncTools(serverId);
        return Result.success("同步成功，发现 " + count + " 个工具", count);
    }

    @PostMapping("/server/{serverId}/test-connection")
    @OperationLog("测试连接")
    public Result<McpServer> testConnection(@PathVariable Long serverId) {
        return Result.success(mcpServerService.testConnection(serverId));
    }

    /**
     * 按配置测试连接（无副作用）：不写库、不依赖已存在的 server id。
     * 用于"添加服务"流程中的"测试连接"按钮。
     */
    @PostMapping("/server/test-connection")
    public Result<TestConnectionResult> testConnectionByConfig(@RequestBody TestConnectionRequest request) {
        McpServer config = new McpServer();
        BeanUtils.copyProperties(request, config);
        return Result.success(mcpServerService.testConnectionByConfig(config));
    }

    // ==================== MCP 工具调用 ====================

    @PostMapping("/tool/call")
    @OperationLog("调用工具")
    public Result<McpToolEngine.McpCallResult> callTool(@RequestBody McpToolEngine.McpCallRequest request) {
        McpToolEngine.McpCallResult result = mcpToolEngine.callTool(request);
        if (result.success()) {
            return Result.success(result);
        } else {
            return Result.fail(result.errorMessage());
        }
    }

    @PostMapping("/tool/test-call")
    @OperationLog("测试调用工具")
    public Result<McpToolEngine.McpCallResult> testCallTool(@RequestBody McpToolEngine.McpCallRequest request) {
        McpToolEngine.McpCallResult result = mcpToolEngine.testCall(request);
        if (result.success()) {
            return Result.success(result);
        } else {
            return Result.fail(result.errorMessage());
        }
    }

    @GetMapping("/tool/available")
    public Result<List<McpToolEngine.McpToolVO>> listAvailableTools(@RequestParam Long agentId) {
        return Result.success(mcpToolEngine.listAvailableTools(agentId));
    }

    // ==================== 工具定义查询 ====================

    @GetMapping("/tool")
    public Result<IPage<McpMyTool>> listTools(
            @RequestParam(required = false) Long serverId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<McpMyTool> pageParam = new Page<>(page, size);
        return Result.success(mcpMyToolService.getList(serverId, keyword, pageParam));
    }

    @GetMapping("/tool/{toolId}")
    public Result<McpMyTool> getTool(@PathVariable Long toolId) {
        return Result.success(mcpMyToolService.getDetail(toolId));
    }

    // ==================== 调用日志 ====================

    @GetMapping("/log")
    public Result<IPage<McpCallLog>> listCallLogs(
            @RequestParam(required = false) Long serverId,
            @RequestParam(required = false) String callerType,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String startTime,
            @RequestParam(required = false) String endTime,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<McpCallLog> pageParam = new Page<>(page, size);
        LocalDateTime start = startTime != null ? LocalDateTime.parse(startTime) : null;
        LocalDateTime end = endTime != null ? LocalDateTime.parse(endTime) : null;
        return Result.success(mcpCallLogService.getList(serverId, callerType, status, start, end, pageParam));
    }

    @GetMapping("/log/{logId}")
    public Result<McpCallLog> getCallLog(@PathVariable Long logId) {
        return Result.success(mcpCallLogService.getDetail(logId));
    }

    @GetMapping("/statistic")
    public Result<Map<String, Object>> getStatistic(
            @RequestParam(defaultValue = "7d") String timeRange) {
        return Result.success(mcpCallLogService.getStatistic(timeRange));
    }

    // ==================== Agent绑定管理 ====================

    @PostMapping("/binding")
    @OperationLog("绑定Agent与MCP实例")
    public Result<Void> bindAgent(@RequestBody BindRequest request) {
        mcpAgentBindingService.bind(request.agentId(), request.instanceId(), request.toolIds());
        return Result.success();
    }

    @DeleteMapping("/binding/{bindingId}")
    @OperationLog("解绑Agent与MCP Server")
    public Result<Void> unbindAgent(@PathVariable Long bindingId) {
        mcpAgentBindingService.unbind(bindingId);
        return Result.success();
    }

    @PutMapping("/binding/{bindingId}")
    @OperationLog("更新绑定关系")
    public Result<Void> updateBinding(@PathVariable Long bindingId,
                                       @RequestParam(required = false) String toolIds,
                                       @RequestParam(required = false) Integer isEnabled) {
        mcpAgentBindingService.updateBinding(bindingId, toolIds, isEnabled);
        return Result.success();
    }

    @GetMapping("/binding")
    public Result<List<McpAgentBinding>> listBindings(
            @RequestParam(required = false) Long agentId,
            @RequestParam(required = false) Long instanceId) {
        if (agentId != null) {
            return Result.success(mcpAgentBindingService.getByAgentId(agentId));
        }
        if (instanceId != null) {
            return Result.success(mcpAgentBindingService.getByInstanceId(instanceId));
        }
        return Result.success(mcpAgentBindingService.list());
    }

    // ==================== 内部方法 ====================

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }

    public record BindRequest(Long agentId, Long instanceId, String toolIds) {}

    /**
     * 测试连接请求体（无副作用测试，不写库）
     */
    public record TestConnectionRequest(
            String name,
            String description,
            String transportType,
            String serverUrl,
            String healthCheckUrl,
            String authType,
            String authConfig,
            Integer timeoutMs
    ) {}
}
