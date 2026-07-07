package com.ailite.harness.mcp;

import com.ailite.mapper.McpAgentBindingMapper;
import com.ailite.mapper.McpCallLogMapper;
import com.ailite.mapper.McpMyToolMapper;
import com.ailite.mapper.McpToolStatsMapper;
import com.ailite.mapper.McpPluginInstanceMapper;
import com.ailite.mapper.McpServerMapper;
import com.ailite.model.entity.McpAgentBinding;
import com.ailite.model.entity.McpCallLog;
import com.ailite.model.entity.McpMyTool;
import com.ailite.model.entity.McpPluginInstance;
import com.ailite.model.entity.McpToolStats;
import com.ailite.model.entity.McpServer;
import com.ailite.harness.skill.McpApprovalEngine;
import com.ailite.harness.skill.SkillManager;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import io.agentscope.core.tool.mcp.McpClientWrapper;
import io.modelcontextprotocol.spec.McpSchema;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * MCP工具引擎服务
 * <p>
 * 核心调用引擎，实现完整调用流程：
 * 接收请求 → 权限校验 → 参数校验 → 限流检查 → 查找Server
 * → Transport发送 → 超时控制 → 重试 → 结果解析 → 记录日志
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class McpToolEngine {

    private final McpClientManager clientManager;
    private final McpServerMapper serverMapper;
    private final McpMyToolMapper myToolMapper;
    private final McpCallLogMapper callLogMapper;
    private final McpAgentBindingMapper bindingMapper;
    private final McpPluginInstanceMapper instanceMapper;
    private final McpDataFilter dataFilter;
    private final SkillManager skillManager;
    private final McpToolStatsMapper toolStatsMapper;
    private final McpApprovalEngine approvalEngine;

    /** 限流：每个 Server 的请求时间戳队列 */
    private final Map<Long, Deque<Long>> rateLimitBuckets = new HashMap<>();

    // ==================== 核心调用方法 ====================

    /**
     * 调用MCP工具（完整流程）
     */
    public McpCallResult callTool(McpCallRequest request) {
        long startTime = System.currentTimeMillis();
        McpCallLog logRecord = new McpCallLog();
        logRecord.setToolName(request.toolName());
        logRecord.setCallerType(request.callerType());
        logRecord.setCallerId(request.callerId());
        logRecord.setCallerName(request.callerName());
        logRecord.setRequestTime(LocalDateTime.now());

        // 预设置 serverId（如果 request 中有），确保异常时日志也能写入
        if (request.serverId() != null) {
            logRecord.setServerId(request.serverId());
        }

        // 保存 toolDef 用于 stats 记录（try 和 catch 都需要访问）
        final McpMyTool[] capturedToolDef = {null};

        try {
            // ① 记录请求参数
            String paramsJson = request.arguments() != null ?
                    JSON.toJSONString(request.arguments()) : "{}";
            logRecord.setRequestParams(paramsJson);

            // ② 查找工具定义（按工具名全局匹配，支持带/不带前缀的名称）
            McpMyTool toolDef = resolveToolDef(request.toolName());
            capturedToolDef[0] = toolDef;

            if (toolDef != null && toolDef.getIsEnabled() != 1) {
                throw new IllegalArgumentException("工具已禁用: " + request.toolName());
            }

            // ③ 参数校验
            if (toolDef != null) {
                validateParams(toolDef.getInputSchema(), request.arguments());
            }

            // ④ 查找目标MCP Server（serverId 为空时通过 toolName + caller 路由）
            Long serverId = request.serverId();
            if (serverId == null) {
                serverId = resolveServerIdByToolName(request.toolName(), request);
            }
            McpServer server = serverMapper.selectById(serverId);
            if (server == null) {
                throw new IllegalArgumentException("无法路由到MCP Server: " + request.toolName());
            }
            logRecord.setServerId(server.getId());

            // ⑥ 权限校验
            checkPermission(request, server, capturedToolDef[0]);

            // ⑦ 限流检查
            checkRateLimit(server);

            // ⑧ 审批检查
            if (capturedToolDef[0] != null && approvalEngine.needsApproval(
                    null, capturedToolDef[0].getName(), null)) {
                Long callerAgentId = null;
                if ("agent".equals(request.callerType()) && request.callerId() != null) {
                    try { callerAgentId = Long.parseLong(request.callerId()); } catch (NumberFormatException ignored) {}
                }
                var approval = approvalEngine.requestApproval(
                        callerAgentId, null, null,
                        capturedToolDef[0].getId(), capturedToolDef[0].getName(), null,
                        JSON.toJSONString(request.arguments()), "高风险工具调用需审批", callerAgentId);
                String approvalResult = approvalEngine.waitForApproval(approval.getId(), 2000, 300_000);
                if (!"approved".equals(approvalResult)) {
                    log.warn("工具调用被拒绝: tool={}, status={}", request.toolName(), approvalResult);
                    throw new SecurityException("工具调用未获审批: " + approvalResult);
                }
                log.info("工具调用已获审批: tool={}, approvalId={}", request.toolName(), approval.getId());
            }

            // ⑨ 获取Client连接 + 调用工具（含重试）
            String actualToolName = (toolDef != null) ? toolDef.getName() : request.toolName();
            McpClientWrapper client = clientManager.getOrCreateClient(server);
            String rawData = executeWithRetry(client, request, server, actualToolName);

            // ⑩ 数据过滤（根据敏感级别）
            McpDataFilter.DataLevel dataLevel = parseDataLevel(server.getDataLevel());
            String resultData = dataFilter.filterResult(rawData, dataLevel);

            // ⑪ 记录日志
            logRecord.setResponseData(resultData);
            logRecord.setResponseStatus("success");
            logRecord.setDurationMs((int) (System.currentTimeMillis() - startTime));
            callLogMapper.insert(logRecord);

            // 记录工具调用统计
            if (capturedToolDef[0] != null && capturedToolDef[0].getId() != null) {
                recordToolStats(capturedToolDef[0].getId(), request.callerId(), true, (int) (System.currentTimeMillis() - startTime));
            }

            return new McpCallResult(true, null, resultData, logRecord.getDurationMs());

        } catch (Exception e) {
            log.error("MCP工具调用失败: server={}, tool={}", request.serverId(), request.toolName(), e);
            logRecord.setResponseStatus("error");
            logRecord.setErrorMessage(e.getMessage());
            logRecord.setDurationMs((int) (System.currentTimeMillis() - startTime));
            // 确保必要字段不为 null（可能因早期步骤失败而未设置）
            if (logRecord.getServerId() == null) {
                logRecord.setServerId(0L);
            }
            if (logRecord.getRequestParams() == null) {
                logRecord.setRequestParams("{}");
            }
            callLogMapper.insert(logRecord);

            // 记录工具调用统计（失败）
            if (capturedToolDef[0] != null && capturedToolDef[0].getId() != null) {
                recordToolStats(capturedToolDef[0].getId(), request.callerId(), false, (int) (System.currentTimeMillis() - startTime));
            }

            return new McpCallResult(false, e.getMessage(), null, logRecord.getDurationMs());
        }
    }

    /**
     * 批量调用MCP工具
     */
    public List<McpCallResult> batchCallTools(List<McpCallRequest> requests) {
        return requests.stream()
                .map(this::callTool)
                .collect(Collectors.toList());
    }

    /**
     * 获取Agent可用的工具列表（通过 instanceId 查找工具，再反查 serverId 做路由）
     */
    public List<McpToolVO> listAvailableTools(Long agentId) {
        List<McpToolVO> result = new ArrayList<>();

        // ① 加载 Agent 绑定的实例工具
        List<McpAgentBinding> bindings = bindingMapper.selectList(
                new LambdaQueryWrapper<McpAgentBinding>()
                        .eq(McpAgentBinding::getAgentId, agentId)
                        .eq(McpAgentBinding::getIsEnabled, 1));

        if (!bindings.isEmpty()) {
            // 收集所有被绑定的 instanceId
            Set<Long> instanceIds = bindings.stream()
                    .map(McpAgentBinding::getInstanceId)
                    .collect(Collectors.toSet());

            // 按 instanceId 查工具
            List<McpMyTool> allTools = myToolMapper.selectList(
                    new LambdaQueryWrapper<McpMyTool>()
                            .in(McpMyTool::getInstanceId, instanceIds)
                            .eq(McpMyTool::getIsEnabled, 1));

            // 构建 instanceId → 工具列表 映射
            Map<Long, List<McpMyTool>> toolsByInstance = allTools.stream()
                    .collect(Collectors.groupingBy(McpMyTool::getInstanceId));

            for (McpAgentBinding binding : bindings) {
                List<McpMyTool> tools = toolsByInstance.get(binding.getInstanceId());
                if (tools == null || tools.isEmpty()) continue;

                // 如果 binding 限制了 tool_ids，过滤
                Set<String> allowedToolIds = parseToolIdSet(binding.getToolIds());
                Stream<McpMyTool> toolStream = tools.stream();
                if (!allowedToolIds.isEmpty()) {
                    toolStream = toolStream.filter(t -> allowedToolIds.contains(String.valueOf(t.getId())));
                }

                // 通过 instance → serverId 拿到路由信息
                McpPluginInstance inst = instanceMapper.selectById(binding.getInstanceId());
                Long serverId = inst != null ? inst.getServerId() : null;
                if (serverId == null) continue;

                toolStream.forEach(tool -> result.add(new McpToolVO(
                        tool.getId(),
                        serverId,
                        tool.getName(),
                        tool.getDescription(),
                        tool.getInputSchema())));
            }
        }

        // ② 追加 system.core skill 的工具（所有 Agent 默认可用，无需绑定）
        List<Long> systemToolIds = skillManager.getSystemCoreToolIds();
        if (!systemToolIds.isEmpty()) {
            List<McpMyTool> systemTools = myToolMapper.selectList(
                    new LambdaQueryWrapper<McpMyTool>()
                            .in(McpMyTool::getId, systemToolIds)
                            .eq(McpMyTool::getIsEnabled, 1));

            for (McpMyTool tool : systemTools) {
                // 去重：跳过已在绑定列表中的工具
                boolean alreadyAdded = result.stream().anyMatch(r -> r.id().equals(tool.getId()));
                if (alreadyAdded) continue;

                Long serverId = tool.getServerId();
                if (serverId == null) continue;

                result.add(new McpToolVO(
                        tool.getId(),
                        serverId,
                        tool.getName(),
                        tool.getDescription(),
                        tool.getInputSchema()));
            }
        }

        return result;
    }

    /**
     * 获取 Agent 可用工具列表，转换为 OpenAI Function Calling 格式
     * <p>
     * 用于传递给 LLM 的原生 tools 参数，替代旧的文本注入方式。
     * 工具名中的 "{instanceId}." 前缀会被去除，以便 LLM 正确理解工具名称。
     */
    public List<Map<String, Object>> listAvailableToolsAsOpenAiFormat(Long agentId) {
        List<McpToolVO> dbTools = listAvailableTools(agentId);

        // 获取 Agent 的 Skill 分组信息，用于丰富工具描述
        Map<Long, String> skillByToolId = new HashMap<>();
        try {
            skillManager.getAgentToolIds(agentId).forEach(toolId -> {
                skillManager.findSkillByToolId(toolId).ifPresent(skill ->
                    skillByToolId.put(toolId, skill.getDisplayName() != null ? skill.getDisplayName() : skill.getName())
                );
            });
        } catch (Exception e) {
            log.debug("获取 Skill 信息失败（不影响工具列表）: {}", e.getMessage());
        }

        List<Map<String, Object>> result = dbTools.stream().map(tool -> {
            Map<String, Object> function = new LinkedHashMap<>();
            // 去除 {instanceId}. 前缀，让 LLM 看到简洁的工具名
            function.put("name", stripInstancePrefix(tool.name()));
            function.put("description", tool.description() != null ? tool.description() : "");

            // 注入 Skill 分组信息到描述中
            String skillName = skillByToolId.get(tool.id());
            if (skillName != null) {
                String desc = tool.description() != null ? tool.description() : "";
                function.put("description", "【" + skillName + "】" + desc);
            }

            Map<String, Object> parameters = parseSchemaToMap(tool.inputSchema());
            if (parameters == null) {
                parameters = new LinkedHashMap<>();
                parameters.put("type", "object");
                parameters.put("properties", new LinkedHashMap<>());
            }
            function.put("parameters", parameters);

            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("type", "function");
            entry.put("function", function);
            return entry;
        }).collect(Collectors.toCollection(ArrayList::new));

        return result;
    }

    // ==================== 参数校验 ====================

    /**
     * 根据 input_schema 校验参数
     */
    private void validateParams(String inputSchema, Map<String, Object> arguments) {
        if (inputSchema == null || inputSchema.isBlank()) return;

        JSONObject schema;
        try {
            schema = JSON.parseObject(inputSchema);
        } catch (Exception e) {
            log.warn("解析input_schema失败，跳过校验: {}", e.getMessage());
            return;
        }
        if (schema == null) return;

        JSONObject properties = schema.getJSONObject("properties");
        JSONArray required = schema.getJSONArray("required");

        // 校验必填字段
        if (required != null && !required.isEmpty()) {
            for (int i = 0; i < required.size(); i++) {
                String fieldName = required.getString(i);
                if (arguments == null || !arguments.containsKey(fieldName) || arguments.get(fieldName) == null) {
                    // boolean 类型必填字段默认 false（LLM 常省略）
                    JSONObject propSchema = properties != null ? properties.getJSONObject(fieldName) : null;
                    if (propSchema != null && "boolean".equals(propSchema.getString("type"))) {
                        if (arguments != null) {
                            arguments.put(fieldName, false);
                        }
                        continue;
                    }
                    throw new IllegalArgumentException("缺少必填参数: " + fieldName);
                }
            }
        }

        // 校验参数类型
        if (properties != null && arguments != null) {
            for (Map.Entry<String, Object> entry : arguments.entrySet()) {
                JSONObject propSchema = properties.getJSONObject(entry.getKey());
                if (propSchema == null) continue; // 未在schema中定义的字段，跳过

                String expectedType = propSchema.getString("type");
                if (expectedType == null) continue;

                Object value = entry.getValue();
                if (value == null) continue;

                validateFieldType(entry.getKey(), expectedType, value, propSchema);
            }
        }
    }

    private void validateFieldType(String fieldName, String expectedType, Object value, JSONObject propSchema) {
        switch (expectedType) {
            case "string":
                if (!(value instanceof String)) {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为字符串");
                }
                // 校验枚举值
                JSONArray enumValues = propSchema.getJSONArray("enum");
                if (enumValues != null && !enumValues.isEmpty()) {
                    if (!enumValues.contains(value)) {
                        throw new IllegalArgumentException("参数 " + fieldName + " 的值不在允许范围内: " + enumValues);
                    }
                }
                break;
            case "integer":
                if (value instanceof Number) {
                    Number num = (Number) value;
                    if (num.doubleValue() != num.longValue()) {
                        throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为整数");
                    }
                } else {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为整数");
                }
                break;
            case "number":
                if (!(value instanceof Number)) {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为数字");
                }
                break;
            case "boolean":
                if (!(value instanceof Boolean)) {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为布尔值");
                }
                break;
            case "array":
                if (!(value instanceof List) && !(value instanceof JSONArray)) {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为数组");
                }
                break;
            case "object":
                if (!(value instanceof Map) && !(value instanceof JSONObject)) {
                    throw new IllegalArgumentException("参数类型错误: " + fieldName + " 应为对象");
                }
                break;
        }
    }

    // ==================== 权限校验 ====================

    /**
     * 校验调用方是否有权限调用此Server的工具
     * 通过 instance → server 链路验证：查 agent 是否绑定了该 server 上的任意 instance
     * system.core 工具对所有 Agent 默认授权，无需绑定。
     */
    private void checkPermission(McpCallRequest request, McpServer server, McpMyTool toolDef) {
        // 仅对 agent 类型的调用方做权限校验
        if (!"agent".equals(request.callerType()) || request.callerId() == null) {
            return;
        }

        Long agentId;
        try {
            agentId = Long.parseLong(request.callerId());
        } catch (NumberFormatException e) {
            log.warn("权限校验: 无效的callerId: {}", request.callerId());
            return;
        }

        // 如果是 system.core 工具，所有 Agent 默认有权限，跳过绑定校验
        if (toolDef != null && skillManager.isSystemCoreTool(toolDef.getId())) {
            return;
        }

        // 查这个 server 上所有 instance
        List<McpPluginInstance> serverInstances = instanceMapper.selectList(
                new LambdaQueryWrapper<McpPluginInstance>()
                        .eq(McpPluginInstance::getServerId, server.getId()));
        if (serverInstances.isEmpty()) {
            throw new SecurityException("Agent " + agentId + " 无权限调用 Server " + server.getName());
        }
        Set<Long> serverInstanceIds = serverInstances.stream()
                .map(McpPluginInstance::getId).collect(Collectors.toSet());

        // 查 agent 是否绑定了这个 server 上的任意 instance
        List<McpAgentBinding> bindings = bindingMapper.selectList(
                new LambdaQueryWrapper<McpAgentBinding>()
                        .eq(McpAgentBinding::getAgentId, agentId)
                        .in(McpAgentBinding::getInstanceId, serverInstanceIds)
                        .eq(McpAgentBinding::getIsEnabled, 1));

        if (bindings.isEmpty()) {
            throw new SecurityException("Agent " + agentId + " 无权限调用 Server " + server.getName());
        }

        // 如果 binding 限制了 tool_ids，校验当前工具是否在允许列表中
        for (McpAgentBinding binding : bindings) {
            Set<String> allowedToolIds = parseToolIdSet(binding.getToolIds());
            if (!allowedToolIds.isEmpty()) {
                McpMyTool boundTool = findToolByInstanceAndName(binding.getInstanceId(), request.toolName());
                if (boundTool != null && !allowedToolIds.contains(String.valueOf(boundTool.getId()))) {
                    throw new SecurityException("Agent " + agentId + " 无权限调用工具 " + request.toolName());
                }
            }
        }
    }

    // ==================== 限流控制 ====================

    /**
     * 限流检查（滑动窗口，每秒）
     */
    private synchronized void checkRateLimit(McpServer server) {
        Integer rateLimit = server.getRateLimit();
        if (rateLimit == null || rateLimit <= 0) return;

        long now = System.currentTimeMillis();
        Deque<Long> timestamps = rateLimitBuckets.computeIfAbsent(server.getId(), k -> new ArrayDeque<>());

        // 清理1秒前的记录
        long windowStart = now - 1000;
        while (!timestamps.isEmpty() && timestamps.peekFirst() < windowStart) {
            timestamps.pollFirst();
        }

        // 检查是否超限
        if (timestamps.size() >= rateLimit) {
            throw new RuntimeException("请求过于频繁，Server " + server.getName()
                    + " 限流 " + rateLimit + " 次/秒，请稍后重试");
        }

        timestamps.addLast(now);
    }

    // ==================== 重试逻辑 ====================

    /**
     * 执行工具调用（含重试）
     */
    private String executeWithRetry(McpClientWrapper client, McpCallRequest request, McpServer server, String actualToolName) {
        int retryCount = server.getRetryCount() != null ? server.getRetryCount() : 0;
        int retryInterval = server.getRetryInterval() != null ? server.getRetryInterval() : 1000;

        Exception lastException = null;

        for (int attempt = 0; attempt <= retryCount; attempt++) {
            try {
                McpSchema.CallToolResult result = client.callTool(
                        actualToolName != null ? actualToolName : request.toolName(),
                        request.arguments() != null ? request.arguments() : Collections.emptyMap()).block();
                return extractResultText(result);
            } catch (Exception e) {
                lastException = e;
                if (attempt < retryCount) {
                    log.warn("MCP工具调用失败，第{}次重试: server={}, tool={}, 间隔={}ms",
                            attempt + 1, request.serverId(), request.toolName(), retryInterval);
                    try {
                        Thread.sleep(retryInterval);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException("重试被中断", ie);
                    }
                }
            }
        }

        throw new RuntimeException("MCP工具调用失败（已重试" + retryCount + "次）: "
                + lastException.getMessage(), lastException);
    }

    // ==================== 测试调用 ====================

    /**
     * 测试调用（不记录日志、不校验权限、不限流）
     */
    public McpCallResult testCall(McpCallRequest request) {
        try {
            McpServer server = serverMapper.selectById(request.serverId());
            if (server == null) {
                return new McpCallResult(false, "MCP Server不存在", null, 0);
            }
            McpClientWrapper client = clientManager.getOrCreateClient(server);
            McpSchema.CallToolResult result = client.callTool(
                    request.toolName(),
                    request.arguments() != null ? request.arguments() : Collections.emptyMap()).block();
            String rawData = extractResultText(result);
            McpDataFilter.DataLevel dataLevel = parseDataLevel(server.getDataLevel());
            String filteredData = dataFilter.filterResult(rawData, dataLevel);
            return new McpCallResult(true, null, filteredData, 0);
        } catch (Exception e) {
            return new McpCallResult(false, e.getMessage(), null, 0);
        }
    }

    // ==================== 工具方法 ====================

    /**
     * 解析 tool_ids 逗号分隔字符串为 Set
     */
    private Set<String> parseToolIdSet(String toolIds) {
        if (toolIds == null || toolIds.isBlank()) return Collections.emptySet();
        return Arrays.stream(toolIds.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toSet());
    }

    /**
     * 解析 input_schema JSON 字符串为 Map
     */
    private Map<String, Object> parseSchemaToMap(String inputSchema) {
        if (inputSchema == null || inputSchema.isBlank()) return null;
        try {
            return JSON.parseObject(inputSchema, LinkedHashMap.class);
        } catch (Exception e) {
            log.warn("解析 input_schema 失败: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 根据工具名称路由到对应的 MCP Server（优先根据 caller 的绑定实例查找，再全局匹配）
     */
    private Long resolveServerIdByToolName(String toolName, McpCallRequest request) {
        // 如果调用方是 agent，优先在 agent 绑定的实例范围内查找工具
        if ("agent".equals(request.callerType()) && request.callerId() != null) {
            try {
                Long agentId = Long.parseLong(request.callerId());
                List<McpAgentBinding> bindings = bindingMapper.selectList(
                        new LambdaQueryWrapper<McpAgentBinding>()
                                .eq(McpAgentBinding::getAgentId, agentId)
                                .eq(McpAgentBinding::getIsEnabled, 1));
                if (!bindings.isEmpty()) {
                    Set<Long> instanceIds = bindings.stream()
                            .map(McpAgentBinding::getInstanceId)
                            .collect(Collectors.toSet());
                    // 在绑定的实例中查找该工具（支持带/不带前缀的名称）
                    List<McpMyTool> tools = myToolMapper.selectList(
                            new LambdaQueryWrapper<McpMyTool>()
                                    .in(McpMyTool::getInstanceId, instanceIds)
                                    .eq(McpMyTool::getName, toolName)
                                    .last("LIMIT 1"));
                    if (tools.isEmpty()) {
                        // LLM 返回的名称可能不带 {instanceId}. 前缀
                        String prefixedName = findPrefixedNameInSet(toolName, instanceIds);
                        if (prefixedName != null) {
                            tools = myToolMapper.selectList(
                                    new LambdaQueryWrapper<McpMyTool>()
                                            .in(McpMyTool::getInstanceId, instanceIds)
                                            .eq(McpMyTool::getName, prefixedName)
                                            .last("LIMIT 1"));
                        }
                    }
                    if (!tools.isEmpty()) {
                        McpMyTool tool = tools.get(0);
                        if (tool.getInstanceId() != null) {
                            McpPluginInstance instance = instanceMapper.selectById(tool.getInstanceId());
                            if (instance != null && instance.getServerId() != null) {
                                return instance.getServerId();
                            }
                        }
                    }
                }
            } catch (NumberFormatException e) {
                log.warn("resolveServerIdByToolName: 无效的callerId: {}", request.callerId());
            }
        }

        // 未命中 agent 绑定范围，全局查找（同名工具取第一个，支持带/不带前缀）
        List<McpMyTool> tools = myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getName, toolName)
                        .last("LIMIT 1"));
        if (tools.isEmpty()) {
            String prefixedName = findPrefixedName(toolName);
            if (prefixedName != null) {
                tools = myToolMapper.selectList(
                        new LambdaQueryWrapper<McpMyTool>()
                                .eq(McpMyTool::getName, prefixedName)
                                .last("LIMIT 1"));
            }
        }
        if (tools.isEmpty()) return null;
        McpMyTool tool = tools.get(0);
        if (tool.getInstanceId() == null) return null;
        McpPluginInstance instance = instanceMapper.selectById(tool.getInstanceId());
        return instance != null ? instance.getServerId() : null;
    }

    /**
     * 提取调用结果中的文本内容
     */
    private String extractResultText(McpSchema.CallToolResult result) {
        if (result == null || result.content() == null) {
            return "{}";
        }
        if (result.isError() != null && result.isError()) {
            log.warn("MCP工具返回错误状态");
        }
        return result.content().stream()
                .filter(c -> c instanceof McpSchema.TextContent)
                .map(c -> ((McpSchema.TextContent) c).text())
                .collect(Collectors.joining("\n"));
    }

    /**
     * 解析数据敏感级别字符串为枚举
     */
    private McpDataFilter.DataLevel parseDataLevel(String dataLevel) {
        if (dataLevel == null) return McpDataFilter.DataLevel.PUBLIC;
        try {
            return McpDataFilter.DataLevel.valueOf(dataLevel.toUpperCase());
        } catch (IllegalArgumentException e) {
            return McpDataFilter.DataLevel.PUBLIC;
        }
    }

    /**
     * 通过不带前缀的工具名查找数据库中的完整名称（所有实例范围）
     */
    private String findPrefixedName(String simpleName) {
        // 用 LIKE '%.{simpleName}' 匹配（因 MyBatis Plus like 在两端加 %，所以先用两端通配）
        List<McpMyTool> allTools = myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .like(McpMyTool::getName, "." + simpleName)
                        .last("LIMIT 5"));
        // 精确匹配结尾（like 可能多匹配，再过滤）
        for (McpMyTool t : allTools) {
            if (t.getName() != null && t.getName().endsWith("." + simpleName)) {
                return t.getName();
            }
        }
        return null;
    }

    /**
     * 在指定的一组 instanceId 中查找不带前缀的工具名对应的完整名称
     */
    private String findPrefixedNameInSet(String simpleName, Set<Long> instanceIds) {
        for (Long instanceId : instanceIds) {
            String prefixed = instanceId + "." + simpleName;
            Long count = myToolMapper.selectCount(
                    new LambdaQueryWrapper<McpMyTool>()
                            .eq(McpMyTool::getName, prefixed));
            if (count != null && count > 0) {
                return prefixed;
            }
        }
        return null;
    }

    /**
     * 按 instanceId 和名称查找工具（支持带/不带前缀的名称）
     */
    private McpMyTool findToolByInstanceAndName(Long instanceId, String name) {
        McpMyTool tool = myToolMapper.selectOne(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getInstanceId, instanceId)
                        .eq(McpMyTool::getName, name));
        if (tool != null) return tool;
        // 尝试补上 instanceId 前缀
        return myToolMapper.selectOne(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getInstanceId, instanceId)
                        .eq(McpMyTool::getName, instanceId + "." + name));
    }

    // ==================== 工具调用统计 ====================

    /**
     * 记录工具调用统计（存在则更新，不存在则创建）。
     */
    private void recordToolStats(Long toolInstanceId, String callerId, boolean success, int durationMs) {
        try {
            McpToolStats stats = toolStatsMapper.selectOne(
                    new LambdaQueryWrapper<McpToolStats>()
                            .eq(McpToolStats::getToolInstanceId, toolInstanceId));
            if (stats == null) {
                stats = new McpToolStats();
                stats.setToolInstanceId(toolInstanceId);
                stats.setUseCount(1);
                stats.setSuccessCount(success ? 1 : 0);
                stats.setFailCount(success ? 0 : 1);
                stats.setAvgDurationMs(durationMs);
                stats.setLastUsedAt(LocalDateTime.now());
                if (callerId != null) {
                    try { stats.setLastAgentId(Long.parseLong(callerId)); } catch (NumberFormatException ignored) {}
                }
                toolStatsMapper.insert(stats);
            } else {
                stats.setUseCount(stats.getUseCount() + 1);
                if (success) stats.setSuccessCount(stats.getSuccessCount() + 1);
                else stats.setFailCount(stats.getFailCount() + 1);
                int oldTotal = stats.getSuccessCount() + stats.getFailCount() - 1;
                stats.setAvgDurationMs(oldTotal > 0
                        ? (stats.getAvgDurationMs() * oldTotal + durationMs) / (oldTotal + 1)
                        : durationMs);
                stats.setLastUsedAt(LocalDateTime.now());
                if (callerId != null) {
                    try { stats.setLastAgentId(Long.parseLong(callerId)); } catch (NumberFormatException ignored) {}
                }
                toolStatsMapper.updateById(stats);
            }
        } catch (Exception e) {
            log.warn("记录工具调用统计失败: toolInstanceId={}", toolInstanceId, e);
        }
    }

    // ==================== 内部类型 ====================

    public record McpCallRequest(
            Long serverId,
            String toolName,
            Map<String, Object> arguments,
            String callerType,
            String callerId,
            String callerName) {}

    public record McpCallResult(
            boolean success,
            String errorMessage,
            String data,
            int durationMs) {}

    public record McpToolVO(
            Long id,
            Long serverId,
            String name,
            String description,
            String inputSchema) {}

    /**
     * 按工具名从 DB 查找工具定义（支持带/不带 instanceId 前缀的名称）。
     */
    private McpMyTool resolveToolDef(String toolName) {
        List<McpMyTool> toolDefs = myToolMapper.selectList(
                new LambdaQueryWrapper<McpMyTool>()
                        .eq(McpMyTool::getName, toolName)
                        .last("LIMIT 1"));
        if (toolDefs.isEmpty()) {
            String prefixedName = findPrefixedName(toolName);
            if (prefixedName != null) {
                toolDefs = myToolMapper.selectList(
                        new LambdaQueryWrapper<McpMyTool>()
                                .eq(McpMyTool::getName, prefixedName)
                                .last("LIMIT 1"));
            }
        }
        return toolDefs.isEmpty() ? null : toolDefs.get(0);
    }

    /**
     * 去除工具名中的 "{prefix}." 前缀，让 LLM 看到简洁的工具名。
     * 例如 "memory.memory_read" → "memory_read"
     */
    private static String stripInstancePrefix(String name) {
        if (name == null) return null;
        int dot = name.indexOf('.');
        if (dot > 0 && dot < name.length() - 1) {
            return name.substring(dot + 1);
        }
        return name;
    }
}