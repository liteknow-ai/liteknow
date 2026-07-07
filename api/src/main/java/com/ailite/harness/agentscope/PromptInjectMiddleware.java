package com.ailite.harness.agentscope;

import com.ailite.harness.prompt.PromptRenderService;
import io.agentscope.core.agent.Agent;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.event.AgentEvent;
import io.agentscope.core.middleware.MiddlewareBase;
import io.agentscope.core.middleware.ModelCallInput;
import io.agentscope.core.middleware.ReasoningInput;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.function.Function;

/**
 * AgentScope Middleware — 从 LiteKnow DB 注入 Prompt 模板。
 * <p>
 * onSystemPrompt 阶段拦截，注入语言检测指令。
 * 角色提示词由 HarnessAgent.Builder.sysPrompt() 注入，
 * 工作区上下文（MEMORY.md、AGENTS.md）由 WorkspaceContextMiddleware 注入，
 * 工具定义由框架自动通过 API tool definitions 传递。
 */
@Slf4j
@RequiredArgsConstructor
public class PromptInjectMiddleware implements MiddlewareBase {

    private final PromptRenderService promptRenderService;

    @Override
    public Mono<String> onSystemPrompt(Agent agent, RuntimeContext ctx, String currentPrompt) {
        String sessionId = ctx.getSessionId();
        Long agentId = resolveAgentId(ctx);
        String userInput = resolveUserInput(ctx);

        // ① currentPrompt = Agent 构建时注入的 .sysPrompt()（角色/岗位提示词，来自 DB 模板）
        //    RuntimeContext systemPrompt 作为兜底（Controller 透传，现基本不再使用）
        String contextSystemPrompt = resolveString(ctx, "systemPrompt");
        boolean hasCurrentPrompt = currentPrompt != null && !currentPrompt.isBlank();

        StringBuilder sb = new StringBuilder();
        if (hasCurrentPrompt) {
            // .sysPrompt() 设置的静态角色提示词
            sb.append(currentPrompt);
        } else if (contextSystemPrompt != null && !contextSystemPrompt.isBlank()) {
            // 兜底：RuntimeContext 透传的提示词
            sb.append(contextSystemPrompt);
        }

        // ② 语言跟随指令：检测用户输入语言，确保回复语种一致
        String langInstruction = detectLanguageInstruction(userInput);
        if (langInstruction != null) {
            sb.append("\n\n").append(langInstruction);
        }

        // ③ 记忆上下文由 AgentScope 原生 MemoryConfig + WorkspaceContextMiddleware 自动管理
        //    不再需要通过 PromptInjectMiddleware 手动注入

        // ④ 技能分组由 AgentScope HarnessSkillMiddleware 自动注入（通过 skillRepository() 注册），
        //    不再需要手动拼接

        String finalPrompt = sb.toString();
        log.info("AgentScope onSystemPrompt 完成: agentId={}, sessionId={}, promptLen={}, hasSysPrompt={}",
                agentId, sessionId, finalPrompt.length(),
                hasCurrentPrompt);
        log.debug("AgentScope 完整系统提示词: agentId={}\n{}", agentId, finalPrompt);
        return Mono.just(finalPrompt);
    }

    /** 从 RuntimeContext 中解析 systemPrompt / userInput */
    private String resolveString(RuntimeContext ctx, String key) {
        Object val = ctx.get(key);
        return val != null ? val.toString() : null;
    }

    /** 从 RuntimeContext 中解析 agentId */
    private Long resolveAgentId(RuntimeContext ctx) {
        Object id = ctx.get("agentId");
        if (id instanceof Number n) return n.longValue();
        if (id instanceof String s) try { return Long.parseLong(s); } catch (Exception ignored) {}
        return null;
    }

    /** 从 RuntimeContext 中解析 userInput */
    private String resolveUserInput(RuntimeContext ctx) {
        Object val = ctx.get("userInput");
        return val != null ? val.toString() : null;
    }

    /**
     * 检测用户输入语言，生成语种跟随指令。
     * 如果输入含中文字符 → 要求用中文回答；
     * 否则 → 要求跟随用户使用的语言。
     */
    private String detectLanguageInstruction(String userInput) {
        if (userInput == null || userInput.isBlank()) {
            return null;
        }
        boolean hasChinese = userInput.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN);
        if (hasChinese) {
            return "【语言要求】请始终使用中文回答用户的问题，除非用户要求使用其他语言。";
        }
        // 非中文输入：检测是否有日文、韩文等
        boolean hasJapanese = userInput.codePoints().anyMatch(cp ->
                Character.UnicodeScript.of(cp) == Character.UnicodeScript.HIRAGANA
                        || Character.UnicodeScript.of(cp) == Character.UnicodeScript.KATAKANA);
        if (hasJapanese) {
            return "【Language Requirement】Always respond in Japanese. Use the same language as the user's input.";
        }
        // 默认：跟随用户语言
        return "【Language Requirement】Always respond in the same language as the user's input. If the user writes in English, respond in English. If the user writes in Chinese, respond in Chinese. Match the user's language exactly.";
    }
}
