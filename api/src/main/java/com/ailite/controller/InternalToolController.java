package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.SearchHit;
import com.ailite.dto.SearchResponse;
import com.ailite.harness.mcp.McpToolEngine;
import com.ailite.harness.mcp.McpToolEngine.McpCallRequest;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiTeam;
import com.ailite.harness.orchestration.SubAgentExecutor;
import com.ailite.harness.orchestration.TemplateExecutor;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiTeamService;
import com.ailite.service.client.AiService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/**
 * 内部工具回调控制器。
 * <p>
 * 为 jhost 插件提供 REST 回调端点，复用现有 Spring 服务 Bean。
 * 所有请求必须携带 X-Internal-Token header 进行认证。
 * 异常统一由 GlobalExceptionHandler 处理。
 */
@Slf4j
@RestController
@RequestMapping("/api/internal/tools")
@RequiredArgsConstructor
public class InternalToolController {

    @Value("${ailite.mcp.internal-token:}")
    private String internalToken;

    private final SubAgentExecutor subAgentExecutor;
    private final AiService aiServiceClient;
    private final TemplateExecutor templateExecutor;
    private final AiTeamService expertTeamService;
    private final AiEmployeeService aiEmployeeService;
    private final McpToolEngine mcpToolEngine;

    // ==================== Auth ====================

    private void checkToken(HttpServletRequest request) {
        if (internalToken == null || internalToken.isBlank()) return;
        String token = request.getHeader("X-Internal-Token");
        if (!internalToken.equals(token)) {
            throw new BusinessException(ResultCode.ACCESS_DENIED, "无效的内部认证 token");
        }
    }

    // ==================== Knowledge ====================

    @PostMapping("/knowledge/search")
    public Result<String> knowledgeSearch(
            @RequestBody KnowledgeSearchReq req,
            HttpServletRequest servletRequest) {
        checkToken(servletRequest);
        if (req.query() == null || req.query().isBlank()) {
            throw BusinessException.paramMissing("query");
        }

        int topK = req.topK() != null ? req.topK() : 5;
        List<String> spaceIds = req.spaceIds();

        if (spaceIds == null || spaceIds.isEmpty()) {
            Long agentId = req.agentId() != null ? req.agentId() : 0L;
            if (agentId > 0) {
                AiEmployee agent = aiEmployeeService.getById(agentId);
                if (agent != null && agent.getKnowledgeSpaceIds() != null
                        && !agent.getKnowledgeSpaceIds().isBlank()) {
                    spaceIds = Arrays.asList(agent.getKnowledgeSpaceIds().split(","));
                }
            }
        }

        StringBuilder combinedResults = new StringBuilder();
        if (spaceIds != null && !spaceIds.isEmpty()) {
            for (String spaceId : spaceIds) {
                try {
                    Long kbId = Long.parseLong(spaceId.trim());
                    SearchResponse result = aiServiceClient.searchKnowledge(req.query(), kbId, topK);
                    if (result != null && !result.results().isEmpty()) {
                        for (SearchHit hit : result.results()) {
                            String text = hit.content();
                            if (text != null) {
                                combinedResults.append("[·] ").append(text).append("\n");
                            }
                        }
                    }
                } catch (NumberFormatException e) {
                    log.debug("Invalid knowledge space ID: {}", spaceId);
                }
            }
        }

        if (combinedResults.length() == 0) {
            return Result.success("知识库检索无结果");
        }
        return Result.success(combinedResults.toString().trim());
    }

    // ==================== Agent Orchestration ====================

    @PostMapping("/agent/sub-agent")
    public Result<String> subAgent(
            @RequestBody SubAgentReq req,
            HttpServletRequest servletRequest) {
        checkToken(servletRequest);
        if (req.task() == null || req.task().isBlank()) {
            throw BusinessException.paramMissing("task");
        }
        if (req.agentProfile() == null || req.agentProfile().isBlank()) {
            throw BusinessException.paramMissing("agentProfile");
        }

        Long parentAgentId = req.agentId() != null ? req.agentId() : 0L;
        String result = subAgentExecutor.executeAdhoc(req.agentProfile(), req.task(), parentAgentId, req.tools());
        return Result.success(result);
    }

    @PostMapping("/mcp/call")
    public Result<String> callMcpTool(
            @RequestBody CallToolReq req,
            HttpServletRequest servletRequest) {
        checkToken(servletRequest);
        if (req.toolName() == null || req.toolName().isBlank()) {
            throw BusinessException.paramMissing("toolName");
        }

        Map<String, Object> arguments = req.arguments() != null ? req.arguments() : new HashMap<>();
        McpCallRequest innerRequest = new McpCallRequest(
                null, req.toolName(), arguments, "system",
                String.valueOf(req.agentId() != null ? req.agentId() : 0L), null);
        McpToolEngine.McpCallResult result = mcpToolEngine.callTool(innerRequest);

        if (result.success()) {
            return Result.success(result.data());
        }
        return Result.fail(result.errorMessage());
    }

    @PostMapping("/workflow/run")
    public Result<String> runWorkflow(
            @RequestBody WorkflowRunReq req,
            HttpServletRequest servletRequest) {
        checkToken(servletRequest);
        if (req.workflowName() == null || req.workflowName().isBlank()) {
            throw BusinessException.paramMissing("workflowName");
        }

        List<AiTeam> templates = expertTeamService.lambdaQuery()
                .eq(AiTeam::getName, req.workflowName())
                .eq(AiTeam::getIsEnabled, 1)
                .list();
        if (templates.isEmpty()) {
            throw BusinessException.notFound("工作流模板", req.workflowName());
        }

        AiTeam template = templates.get(0);
        Long agentId = req.agentId() != null ? req.agentId() : 0L;
        String sessionId = "wf-" + agentId + "-" + System.currentTimeMillis();
        String input = req.input() != null ? req.input() : "";
        String result = templateExecutor.execute(template.getId(), agentId, input, sessionId);
        return Result.success(result);
    }

    // ==================== Helpers ====================

    private Long resolveUserId() {
        try {
            var auth = org.springframework.security.core.context.SecurityContextHolder
                    .getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() != null) {
                Object principal = auth.getPrincipal();
                if (principal instanceof Long id) return id;
                if (principal instanceof com.ailite.model.entity.SysUser sysUser) return sysUser.getId();
            }
        } catch (Exception e) {
            log.debug("无法从安全上下文获取用户ID，使用默认值");
        }
        return 1L;
    }

    // ==================== Request DTOs ====================

    record KnowledgeSearchReq(String query, Integer topK, List<String> spaceIds, Long agentId) {}
    record SubAgentReq(String task, String agentProfile, List<String> tools, Long agentId) {}
    record CallToolReq(String toolName, Map<String, Object> arguments, Long agentId) {}
    record WorkflowRunReq(String workflowName, String input, Long agentId) {}
}
