package com.ailite.harness.orchestration;

import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiTeam;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiPositionService;
import com.ailite.service.AiTeamService;
import com.alibaba.fastjson2.JSON;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

/**
 * 专家团队执行器。
 * 支持三阶段员工解析：agentId（直绑）→ templateId（岗位匹配）→ fallback（角色描述）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TemplateExecutor {

    private final AiTeamService expertTeamService;
    private final SubAgentExecutor subAgentExecutor;
    private final AiEmployeeService aiEmployeeService;
    private final AiPositionService aiPositionService;

    /**
     * 执行专家团队。
     *
     * @param teamId    团队 ID
     * @param agentId   发起 Agent ID
     * @param input     用户输入
     * @param sessionId 会话 ID
     * @return 执行结果
     */
    public String execute(Long teamId, Long agentId, String input, String sessionId) {
        AiTeam template = expertTeamService.getById(teamId);
        if (template == null) {
            return "模板不存在: " + teamId;
        }

        var execLog = expertTeamService.createExecLog(teamId, agentId, sessionId, input);
        long startTime = System.currentTimeMillis();

        try {
            List<TeamMember> members = parseTeamConfig(template.getTeamConfig());
            Map<String, Long> expertBindings = new LinkedHashMap<>();
            String result;

            switch (template.getExecutionMode()) {
                case "parallel":
                    result = executeParallel(members, input, expertBindings);
                    break;
                case "hybrid":
                    result = executeHybrid(members, input, expertBindings);
                    break;
                default:
                    result = executeSerial(members, input, expertBindings);
            }

            int durationMs = (int) (System.currentTimeMillis() - startTime);
            String bindingsJson = expertBindings.isEmpty() ? null : JSON.toJSONString(expertBindings);
            expertTeamService.completeExecLog(execLog.getId(), result, durationMs, bindingsJson);
            return result;
        } catch (Exception e) {
            log.error("专家团队执行失败: teamId={}", teamId, e);
            expertTeamService.failExecLog(execLog.getId(), e.getMessage(), (int) (System.currentTimeMillis() - startTime));
            return "执行失败: " + e.getMessage();
        }
    }

    /** 串行执行（外部快捷入口，不记录绑定） */
    public String executeSerial(Long teamId, String input) {
        AiTeam template = expertTeamService.getById(teamId);
        if (template == null) return "模板不存在: " + teamId;
        try {
            return executeSerial(parseTeamConfig(template.getTeamConfig()), input, new LinkedHashMap<>());
        } catch (Exception e) {
            return "串行执行失败: " + e.getMessage();
        }
    }

    /** 并行执行（外部快捷入口，不记录绑定） */
    public String executeParallel(Long teamId, String input) {
        AiTeam template = expertTeamService.getById(teamId);
        if (template == null) return "模板不存在: " + teamId;
        try {
            return executeParallel(parseTeamConfig(template.getTeamConfig()), input, new LinkedHashMap<>());
        } catch (Exception e) {
            return "并行执行失败: " + e.getMessage();
        }
    }

    /** 混合执行（外部快捷入口，不记录绑定） */
    public String executeHybrid(Long teamId, String input) {
        AiTeam template = expertTeamService.getById(teamId);
        if (template == null) return "模板不存在: " + teamId;
        try {
            return executeHybrid(parseTeamConfig(template.getTeamConfig()), input, new LinkedHashMap<>());
        } catch (Exception e) {
            return "混合执行失败: " + e.getMessage();
        }
    }

    // ========== 串行执行 ==========

    private String executeSerial(List<TeamMember> members, String input, Map<String, Long> bindings) {
        members.sort(Comparator.comparingInt(TeamMember::order));
        StringBuilder fullLog = new StringBuilder();
        String currentInput = input;

        for (int i = 0; i < members.size(); i++) {
            TeamMember member = members.get(i);
            log.info("串行执行 step {}/{}: role={}", i + 1, members.size(), member.role());

            MemberExecutionResult execResult = callMember(member, currentInput);
            if (execResult.resolvedEmployeeId() != null) {
                bindings.put(member.role(), execResult.resolvedEmployeeId());
            }

            fullLog.append("【").append(member.role()).append("】\n");
            fullLog.append(execResult.result()).append("\n\n");
            currentInput = execResult.result();
        }

        return fullLog.toString().trim();
    }

    // ========== 并行执行 ==========

    private String executeParallel(List<TeamMember> members, String input, Map<String, Long> bindings) {
        ExecutorService executor = Executors.newFixedThreadPool(
                Math.min(members.size(), 10));
        try {
            List<CompletableFuture<MemberExecutionResult>> futures = members.stream()
                    .map(member -> CompletableFuture.supplyAsync(() -> {
                        log.info("并行执行: role={}", member.role());
                        return callMember(member, input);
                    }, executor))
                    .collect(Collectors.toList());

            List<MemberExecutionResult> results = futures.stream()
                    .map(CompletableFuture::join)
                    .collect(Collectors.toList());

            StringBuilder sb = new StringBuilder();
            for (MemberExecutionResult r : results) {
                if (r.resolvedEmployeeId() != null) {
                    bindings.put(r.role(), r.resolvedEmployeeId());
                }
                sb.append("【").append(r.role()).append("】\n");
                sb.append(r.result()).append("\n\n");
            }
            return sb.toString().trim();
        } finally {
            executor.shutdown();
        }
    }

    // ========== 混合执行（DAG 拓扑序） ==========

    private String executeHybrid(List<TeamMember> members, String input, Map<String, Long> bindings) {
        Map<Integer, TeamMember> memberMap = new HashMap<>();
        Map<Integer, List<Integer>> adjacency = new HashMap<>();
        Map<Integer, Integer> inDegree = new HashMap<>();

        for (TeamMember m : members) {
            memberMap.put(m.order(), m);
            adjacency.putIfAbsent(m.order(), new ArrayList<>());
            inDegree.putIfAbsent(m.order(), 0);
        }

        for (TeamMember m : members) {
            if (m.dependsOn() != null) {
                for (int dep : m.dependsOn()) {
                    adjacency.computeIfAbsent(dep, k -> new ArrayList<>()).add(m.order());
                    inDegree.merge(m.order(), 1, Integer::sum);
                }
            }
        }

        Map<Integer, String> outputs = new HashMap<>();
        Map<Integer, Long> orderBindings = new HashMap<>();
        Queue<Integer> queue = new LinkedList<>();
        for (Map.Entry<Integer, Integer> entry : inDegree.entrySet()) {
            if (entry.getValue() == 0) {
                queue.add(entry.getKey());
            }
        }

        ExecutorService executor = Executors.newFixedThreadPool(
                Math.min(members.size(), 10));
        try {
            while (!queue.isEmpty()) {
                int batchSize = queue.size();
                List<CompletableFuture<Void>> batch = new ArrayList<>();

                for (int i = 0; i < batchSize; i++) {
                    int order = queue.poll();
                    TeamMember member = memberMap.get(order);

                    CompletableFuture<Void> future = CompletableFuture.runAsync(() -> {
                        String memberInput = buildDependencyContext(member, outputs, input);
                        log.info("混合执行: role={}, order={}, deps={}",
                                member.role(), member.order(), member.dependsOn());

                        MemberExecutionResult execResult = callMember(member, memberInput);
                        synchronized (outputs) {
                            outputs.put(order, execResult.result());
                            if (execResult.resolvedEmployeeId() != null) {
                                orderBindings.put(order, execResult.resolvedEmployeeId());
                            }
                        }
                    }, executor);

                    batch.add(future);
                }

                batch.forEach(CompletableFuture::join);

                // 检查下一批就绪节点
                for (Map.Entry<Integer, List<Integer>> entry : adjacency.entrySet()) {
                    int from = entry.getKey();
                    if (outputs.containsKey(from)) {
                        for (int to : entry.getValue()) {
                            int newDegree = inDegree.merge(to, -1, Integer::sum);
                            if (newDegree == 0 && !outputs.containsKey(to)) {
                                queue.add(to);
                            }
                        }
                    }
                }
            }

            // 收集绑定
            for (TeamMember m : members) {
                Long empId = orderBindings.get(m.order());
                if (empId != null) {
                    bindings.put(m.role(), empId);
                }
            }

            StringBuilder sb = new StringBuilder();
            for (TeamMember m : members) {
                String result = outputs.get(m.order());
                if (result != null) {
                    sb.append("【").append(m.role()).append("】\n");
                    sb.append(result).append("\n\n");
                }
            }
            return sb.toString().trim();
        } finally {
            executor.shutdown();
        }
    }

    // ========== 三阶段员工解析执行 ==========

    /**
     * 三阶段解析：agentId（直绑）→ templateId（岗位匹配）→ fallback（角色描述）。
     */
    private MemberExecutionResult callMember(TeamMember member, String input) {
        Long resolvedEmployeeId = null;
        String result;

        try {
            // Stage 1: agentId — 直接绑定具体员工
            if (member.agentId() != null) {
                resolvedEmployeeId = member.agentId();
                AiEmployee employee = aiEmployeeService.getById(member.agentId());
                if (employee != null) {
                    String task = buildTaskPrompt(member, input);
                    result = subAgentExecutor.execute(employee.getId(), task, 0L);
                    log.info("三阶段执行[direct]: role={}, employee={}", member.role(), employee.getName());
                } else {
                    log.warn("三阶段执行[direct]: 员工 {} 不存在，降级", member.agentId());
                    String task = buildTaskPrompt(member, input);
                    result = subAgentExecutor.executeAdhoc(member.role(), task, 0L, null);
                }
            }
            // Stage 2: templateId — 按岗位匹配活跃员工
            else if (member.templateId() != null) {
                AiEmployee employee = aiEmployeeService.lambdaQuery()
                        .eq(AiEmployee::getAiPositionId, member.templateId())
                        .eq(AiEmployee::getStatus, "active")
                        .last("LIMIT 1")
                        .one();
                if (employee != null) {
                    resolvedEmployeeId = employee.getId();
                    String task = buildTaskPrompt(member, input);
                    result = subAgentExecutor.execute(employee.getId(), task, 0L);
                    log.info("三阶段执行[position]: role={}, employee={}, positionId={}",
                            member.role(), employee.getName(), member.templateId());
                } else {
                    log.warn("三阶段执行[position]: 岗位 {} 无活跃员工，降级", member.templateId());
                    String task = buildTaskPrompt(member, input);
                    result = subAgentExecutor.executeAdhoc(member.role(), task, 0L, null);
                }
            }
            // Stage 3: fallback — 按角色描述直接执行
            else {
                log.info("三阶段执行[fallback]: role={}", member.role());
                String task = buildTaskPrompt(member, input);
                result = subAgentExecutor.executeAdhoc(member.role(), task, 0L, null);
            }

            return new MemberExecutionResult(member.role(), result, resolvedEmployeeId);
        } catch (Exception e) {
            log.error("团队成员执行失败: role={}", member.role(), e);
            return new MemberExecutionResult(member.role(), member.role() + " 执行出错: " + e.getMessage(), null);
        }
    }

    private String buildTaskPrompt(TeamMember member, String input) {
        // sysPrompt 由 HarnessAgent 的 Middleware 基于员工 DB 配置渲染，
        // buildTaskPrompt 仅传递 task 上下文（角色 + 内联指令 + 输入）。
        StringBuilder sb = new StringBuilder();
        sb.append("角色: ").append(member.role()).append("\n");

        if (member.prompt() != null && !member.prompt().isBlank()) {
            sb.append("指令: ").append(member.prompt()).append("\n");
        }
        sb.append("输入:\n").append(input);
        return sb.toString();
    }

    private String buildDependencyContext(TeamMember member, Map<Integer, String> outputs, String originalInput) {
        if (member.dependsOn() == null || member.dependsOn().isEmpty()) {
            return originalInput;
        }

        StringBuilder context = new StringBuilder();
        context.append("原始输入:\n").append(originalInput).append("\n\n");
        context.append("前置依赖输出:\n");

        for (int dep : member.dependsOn()) {
            String depOutput = outputs.get(dep);
            if (depOutput != null) {
                context.append("--- 依赖 ").append(dep).append(" ---\n");
                context.append(depOutput).append("\n");
            }
        }

        return context.toString();
    }

    private List<TeamMember> parseTeamConfig(String teamConfig) {
        if (teamConfig == null || teamConfig.isBlank()) {
            return new ArrayList<>(List.of(new TeamMember("默认成员", 1, null, null, null, null, null)));
        }
        try {
            return new ArrayList<>(JSON.parseArray(teamConfig, TeamMember.class));
        } catch (Exception e) {
            log.warn("解析 teamConfig 失败，使用默认配置: {}", e.getMessage());
            return new ArrayList<>(List.of(new TeamMember("默认成员", 1, null, null, null, null, null)));
        }
    }

    // ========== 数据模型 ==========

    /** 团队成员配置（含三阶段执行字段） */
    public record TeamMember(
            String role,
            int order,
            String prompt,
            Long subAgentId,
            List<Integer> dependsOn,
            Long templateId,
            Long agentId
    ) {
        public TeamMember {
            dependsOn = dependsOn != null ? dependsOn : List.of();
        }
    }

    /** 成员执行结果（含解析到的员工 ID） */
    private record MemberExecutionResult(
            String role,
            String result,
            Long resolvedEmployeeId
    ) {}
}
