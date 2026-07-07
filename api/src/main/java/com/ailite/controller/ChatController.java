package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.dispatch.DispatchContextCache;
import com.ailite.harness.dispatch.DispatchContextCache.DispatchContext;
import com.ailite.harness.dispatch.DispatchService;
import com.ailite.harness.dispatch.DispatchService.RoutableResult;
import com.ailite.harness.dispatch.DispatchRequest;
import com.ailite.model.entity.AgentSession;
import com.ailite.model.entity.AgentSessionMessage;
import com.ailite.service.AgentSessionMessageService;
import com.ailite.service.AgentSessionService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Flux;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 聊天控制器 — Claw 用户聊天入口。
 * <p>
 * 提供智能路由聊天、目标切换、会话状态查询等功能。
 * 路由调度对前端透明，前端无需感知 dispatch 概念。
 */
@Slf4j
@RestController
@RequestMapping("/chat")
@RequiredArgsConstructor
public class ChatController {

    private final DispatchService dispatchService;
    private final DispatchContextCache contextCache;
    private final AgentSessionService agentSessionService;
    private final AgentSessionMessageService agentSessionMessageService;

    /**
     * 发送消息并获取 SSE 流式回复。
     * 内部按 强制指定 → @提及 → 会话上下文 → 意图识别 顺序自动路由。
     */
    @PostMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<String>> stream(@RequestBody DispatchRequest request) {
        Long userId = getCurrentUserId();
        log.info("Chat stream: input={}, sessionId={}", request.input(), request.sessionId());
        return dispatchService.chat(request, userId);
    }

    /**
     * 获取可路由的专家和团队列表（用于 @提及搜索和切换面板）。
     */
    @GetMapping("/targets")
    public Result<Map<String, Object>> getTargets(@RequestParam(required = false) String q) {
        RoutableResult result = dispatchService.getRoutableResources(q);
        Map<String, Object> response = new HashMap<>();
        response.put("agents", result.agents());
        response.put("teams", result.teams());
        response.put("defaultAgentId", result.defaultAgentId());
        return Result.success(response);
    }

    /**
     * 切换当前会话的聊天目标（用户点击"换一个"或从 DispatchSelector 选择时调用）。
     */
    @PostMapping("/switch")
    @OperationLog("切换会话目标")
    public Result<Void> switchTarget(@RequestBody SwitchRequest request) {
        Long userId = getCurrentUserId();
        log.info("Chat switch: sessionId={}, targetType={}, targetId={}",
                request.sessionId(), request.targetType(), request.targetId());
        dispatchService.reroute(request.sessionId(), request.targetType(), request.targetId(), userId)
                .subscribe();
        return Result.success();
    }

    /**
     * 查询当前会话的路由状态。
     */
    @GetMapping("/status")
    public Result<Map<String, Object>> getStatus(@RequestParam String sessionId) {
        DispatchContext ctx = contextCache.get(sessionId);
        if (ctx == null) {
            return Result.success(Map.of("sessionId", sessionId, "currentRoute", null));
        }
        Map<String, Object> currentRoute = new HashMap<>();
        currentRoute.put("type", ctx.getTargetType());
        currentRoute.put("targetId", ctx.getTargetId());
        currentRoute.put("targetName", ctx.getTargetName());
        currentRoute.put("state", ctx.getState().name());
        currentRoute.put("pinned", ctx.isPinned());
        return Result.success(Map.of("sessionId", sessionId, "currentRoute", currentRoute));
    }

    /**
     * 获取当前用户的全部历史会话列表（不限 agent）。
     * 在 dispatch 模式下，用户的所有任务在此统一展示。
     */
    @GetMapping("/sessions")
    public Result<IPage<SessionItem>> listSessions(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size) {
        Long userId = getCurrentUserId();
        IPage<AgentSession> sessionPage = agentSessionService.listUserSessions(
                String.valueOf(userId), page, size);
        IPage<SessionItem> voPage = sessionPage.convert(s -> new SessionItem(
                s.getSessionId(), s.getTitle(), s.getMessageCount(),
                s.getCreatedAt(), s.getUpdatedAt()));
        return Result.success(voPage);
    }

    /**
     * 获取指定会话的消息列表（按 sequence_number 升序）。
     */
    @GetMapping("/sessions/{sessionId}/messages")
    @OperationLog("查询会话消息")
    public Result<Map<String, Object>> getSessionMessages(@PathVariable String sessionId) {
        List<AgentSessionMessage> messages = agentSessionMessageService.listMessages(sessionId);
        // 前端 ChatHistory 格式：{ messages: Message[], status: "idle"|"running" }
        Map<String, Object> result = new HashMap<>();
        result.put("messages", messages.stream().map(msg -> Map.of(
                "role", msg.getRole(),
                "content", msg.getContent() != null ? msg.getContent() : "",
                "sequence_number", msg.getSequenceNumber()
        )).toList());
        // 检查会话是否正在生成中
        DispatchContext ctx = contextCache.get(sessionId);
        result.put("status", ctx != null && ctx.getState() == DispatchContextCache.DispatchState.ACTIVE ? "running" : "idle");
        return Result.success(result);
    }

    /**
     * 更新会话信息（标题、置顶状态）。
     */
    @PatchMapping("/sessions/{sessionId}")
    @OperationLog("更新会话信息")
    public Result<Void> updateSession(@PathVariable String sessionId, @RequestBody SessionUpdateRequest request) {
        Long userId = getCurrentUserId();
        AgentSession existing = agentSessionService.lambdaQuery()
                .eq(AgentSession::getUserId, String.valueOf(userId))
                .eq(AgentSession::getSessionId, sessionId)
                .one();
        if (existing == null) {
            throw BusinessException.notFound("AgentSession", sessionId);
        }
        if (request.title() != null) {
            existing.setTitle(request.title());
        }
        agentSessionService.updateById(existing);
        return Result.success();
    }

    /**
     * 删除会话（同时删除消息）。
     */
    @DeleteMapping("/sessions/{sessionId}")
    @OperationLog("删除会话")
    public Result<Void> deleteSession(@PathVariable String sessionId) {
        Long userId = getCurrentUserId();
        agentSessionService.deleteSession(String.valueOf(userId), -1L, sessionId);
        agentSessionMessageService.deleteBySessionId(sessionId);
        return Result.success();
    }

    /**
     * 获取默认 Agent（小莱）的欢迎语。
     */
    @GetMapping("/welcome")
    public Result<Map<String, Object>> getWelcome() {
        String welcome = dispatchService.getDefaultAgentWelcome();
        if (welcome == null) {
            return Result.success(Map.of("welcome", "你好！我是小莱，你的智能工作伙伴。"));
        }
        return Result.success(Map.of("welcome", welcome));
    }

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

    public record SwitchRequest(String sessionId, String targetType, Long targetId) {}

    public record SessionItem(String sessionId, String title, Integer messageCount,
                              java.time.LocalDateTime createdAt, java.time.LocalDateTime updatedAt) {}

    public record SessionUpdateRequest(String title) {}
}
