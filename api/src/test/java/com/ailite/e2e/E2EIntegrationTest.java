package com.ailite.e2e;

import com.ailite.AiLiteApplication;
import com.ailite.common.util.JwtUtil;
import com.ailite.service.StorageService;
import com.ailite.service.client.AiServiceClient;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.*;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 端到端集成测试 — 启动真实 HTTP 服务器,连接 SQLite 数据库,调用 REST 接口。
 * <p>
 * Mock 的外部服务:
 * - AiServiceClient (Python AI 服务) — ReAct 循环中用到
 * - StorageService (文件存储) — 文件上传用
 * <p>
 * 认证方式: 通过 JwtUtil 生成真实 JWT token,走完整安全过滤链。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = AiLiteApplication.class)
@ActiveProfiles("test")
class E2EIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JwtUtil jwtUtil;

    @MockBean
    private AiServiceClient aiServiceClient;

    @MockBean
    private StorageService storageService;

    private String baseUrl;
    private String jwtToken;

    @BeforeEach
    void setUp() {
        baseUrl = "http://localhost:" + port + "/api";
        jwtToken = jwtUtil.generateToken(1L, "testuser", "admin");
    }

    /** 带 JSON body + JWT 的请求 */
    private HttpEntity<?> jsonRequest(Object body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(jwtToken);
        return new HttpEntity<>(body, headers);
    }

    /** 仅带 JWT 的请求(GET/DELETE) */
    private HttpEntity<?> authRequest() {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(jwtToken);
        return new HttpEntity<>(headers);
    }

    // ============================================================
    // 智能体 CRUD 全流程
    // ============================================================

    @Test
    @DisplayName("E2E: 智能体 CRUD 全流程 — 创建/查询/列表/更新/开场白/交互/删除/验证")
    void agentCrudE2E() {
        // ====== 1. 创建智能体 ======
        JSONObject createBody = new JSONObject();
        createBody.put("name", "E2E测试智能体");
        createBody.put("role", "客服助手");
        createBody.put("description", "端到端测试创建的智能体");
        createBody.put("openingGreetingEnabled", true);
        createBody.put("openingWelcome", "您好！我是E2E测试智能体");

        ResponseEntity<String> createResp = restTemplate.exchange(
                baseUrl + "/ai/agent",
                HttpMethod.POST,
                jsonRequest(createBody),
                String.class);

        assertEquals(HttpStatus.OK, createResp.getStatusCode(),
                "创建智能体应返回 200");
        JSONObject createResult = JSON.parseObject(createResp.getBody());
        assertEquals(200, createResult.getIntValue("code"),
                "创建智能体 code 应为 200");
        assertNotNull(createResult.getJSONObject("data"), "创建应返回 data");
        assertNotNull(createResult.getJSONObject("data").getString("id"), "data 应包含 id");

        String agentId = createResult.getJSONObject("data").getString("id");
        System.out.println("[E2E] 创建智能体成功: id=" + agentId);

        // ====== 2. 查询单个智能体 ======
        ResponseEntity<String> getResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId,
                HttpMethod.GET,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, getResp.getStatusCode(),
                "查询智能体应返回 200");
        JSONObject getResult = JSON.parseObject(getResp.getBody());
        assertEquals(200, getResult.getIntValue("code"));
        assertEquals("E2E测试智能体",
                getResult.getJSONObject("data").getString("name"));
        System.out.println("[E2E] 查询智能体成功: name="
                + getResult.getJSONObject("data").getString("name"));

        // ====== 3. 列表智能体 ======
        ResponseEntity<String> listResp = restTemplate.exchange(
                baseUrl + "/ai/agent?page=1&size=10",
                HttpMethod.GET,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, listResp.getStatusCode(),
                "列表智能体应返回 200");
        JSONObject listResult = JSON.parseObject(listResp.getBody());
        assertEquals(200, listResult.getIntValue("code"));
        assertNotNull(listResult.getJSONObject("data"), "列表应返回 data");
        System.out.println("[E2E] 列表智能体成功");

        // ====== 4. 更新智能体 ======
        JSONObject updateBody = new JSONObject();
        updateBody.put("name", "E2E更新后的智能体");
        ResponseEntity<String> updateResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId,
                HttpMethod.PUT,
                jsonRequest(updateBody),
                String.class);

        assertEquals(HttpStatus.OK, updateResp.getStatusCode(),
                "更新智能体应返回 200");
        JSONObject updateResult = JSON.parseObject(updateResp.getBody());
        assertEquals(200, updateResult.getIntValue("code"));
        assertEquals("E2E更新后的智能体",
                updateResult.getJSONObject("data").getString("name"));
        System.out.println("[E2E] 更新智能体成功: name="
                + updateResult.getJSONObject("data").getString("name"));

        // ====== 5. 查询开场白 ======
        ResponseEntity<String> openingResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/opening",
                HttpMethod.GET,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, openingResp.getStatusCode(),
                "查询开场白应返回 200");
        JSONObject openingResult = JSON.parseObject(openingResp.getBody());
        assertEquals(200, openingResult.getIntValue("code"));
        assertTrue(openingResult.getJSONObject("data").getBoolean("shouldShow"),
                "首次访问应显示开场白");
        assertEquals("您好！我是E2E测试智能体",
                openingResult.getJSONObject("data").getString("welcome"));
        System.out.println("[E2E] 开场白查询成功");

        // ====== 6. 记录交互 ======
        ResponseEntity<String> interactionResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/interaction",
                HttpMethod.POST,
                jsonRequest(null),
                String.class);

        assertEquals(HttpStatus.OK, interactionResp.getStatusCode(),
                "记录交互应返回 200");
        JSONObject interactionResult = JSON.parseObject(interactionResp.getBody());
        assertEquals(200, interactionResult.getIntValue("code"));
        System.out.println("[E2E] 记录交互成功");

        // 再次查询开场白 — 交互后不应再显示
        ResponseEntity<String> openingAgainResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/opening",
                HttpMethod.GET,
                authRequest(),
                String.class);
        JSONObject openingAgain = JSON.parseObject(openingAgainResp.getBody());
        assertFalse(openingAgain.getJSONObject("data").getBoolean("shouldShow"),
                "交互后不应重复显示开场白");
        System.out.println("[E2E] 交互后开场白验证成功");

        // ====== 7. 删除智能体 ======
        ResponseEntity<String> deleteResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId,
                HttpMethod.DELETE,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, deleteResp.getStatusCode(),
                "删除智能体应返回 200");
        JSONObject deleteResult = JSON.parseObject(deleteResp.getBody());
        assertEquals(200, deleteResult.getIntValue("code"));
        System.out.println("[E2E] 删除智能体成功");

        // ====== 8. 验证已删除(查询应返回错误) ======
        ResponseEntity<String> getDeletedResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId,
                HttpMethod.GET,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, getDeletedResp.getStatusCode());
        JSONObject deletedResult = JSON.parseObject(getDeletedResp.getBody());
        assertFalse(deletedResult.getIntValue("code") == 200,
                "已删除的智能体查询 code 不应为 200");
        System.out.println("[E2E] 验证已删除成功: code=" + deletedResult.getIntValue("code"));
    }

    // ============================================================
    // 边界场景
    // ============================================================

    @Test
    @DisplayName("E2E: 不存在的智能体返回 404 错误")
    void agentNotFound() {
        ResponseEntity<String> resp = restTemplate.exchange(
                baseUrl + "/ai/agent/99999999",
                HttpMethod.GET,
                authRequest(),
                String.class);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        JSONObject result = JSON.parseObject(resp.getBody());
        assertFalse(result.getIntValue("code") == 200, "不存在的智能体应返回非 200");
        System.out.println("[E2E] 不存在的智能体: code=" + result.getIntValue("code")
                + ", msg=" + result.getString("msg"));
    }

    @Test
    @DisplayName("E2E: 未认证请求被拒绝（HTTP 200，业务码非 200）")
    void unauthorizedRequest() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<String> request = new HttpEntity<>("{}", headers);

        ResponseEntity<String> resp = restTemplate.exchange(
                baseUrl + "/ai/agent",
                HttpMethod.POST,
                request,
                String.class);

        // CustomAuthenticationEntryPoint 始终返回 HTTP 200，通过业务码区分
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        JSONObject result = JSON.parseObject(resp.getBody());
        assertNotNull(result);
        assertFalse(result.getIntValue("code") == 200,
                "未认证请求业务 code 不应为 200");
        System.out.println("[E2E] 未认证请求正确拒绝: code=" + result.getIntValue("code")
                + ", msg=" + result.getString("msg"));
    }

    @Test
    @DisplayName("E2E: 健康检查端点可公开访问")
    void healthEndpointPublic() {
        // context-path=/api, 所以 /health → /api/health
        ResponseEntity<String> resp = restTemplate.getForEntity(
                baseUrl + "/health",
                String.class);

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "健康检查端点应可公开访问");
        System.out.println("[E2E] 健康检查端点可访问: " + resp.getBody());
    }

    /**
     * 智能体调用 — 测试完整的 ReAct 执行链路。
     * AiServiceClient 被 mock,因此不会实际调用 Python AI 服务;
     * 但 Controller 路由、参数校验、DTO 序列化、ReActLoopExecutor 编排链路是真实的。
     */
    @Test
    @Disabled("需要真实 LLM 环境")
    @DisplayName("E2E: 智能体调用(ReAct编排)—Controller→Service→Executor 全链路")
    void agentCallE2E() {
        // 先创建一个智能体
        JSONObject createBody = new JSONObject();
        createBody.put("name", "Call测试智能体");
        createBody.put("role", "数据分析师");

        ResponseEntity<String> createResp = restTemplate.exchange(
                baseUrl + "/ai/agent",
                HttpMethod.POST,
                jsonRequest(createBody),
                String.class);
        JSONObject createResult = JSON.parseObject(createResp.getBody());
        String agentId = createResult.getJSONObject("data").getString("id");

        // 调用智能体
        JSONObject callBody = new JSONObject();
        callBody.put("input", "分析2024年销售数据");
        callBody.put("sessionId", "e2e-session-" + System.currentTimeMillis());

        ResponseEntity<String> callResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/call",
                HttpMethod.POST,
                jsonRequest(callBody),
                String.class);

        // 即使 AiServiceClient 被 mock,Controller 路由和参数校验应正常
        assertEquals(HttpStatus.OK, callResp.getStatusCode(),
                "智能体调用应返回 200(即使 AI 服务被 mock)");
        JSONObject callResult = JSON.parseObject(callResp.getBody());
        System.out.println("[E2E] 智能体调用结果: code=" + callResult.getIntValue("code")
                + ", msg=" + callResult.getString("msg"));
    }

    // ============================================================
    // 多轮对话
    // ============================================================

    @Test
    @Disabled("需要真实 LLM 环境")
    @DisplayName("E2E: 多轮对话 — 同一 sessionId 两次调用，验证会话连续性")
    void multiTurnConversation() {
        // 创建智能体
        JSONObject createBody = new JSONObject();
        createBody.put("name", "多轮对话测试");
        createBody.put("role", "客服助手");

        ResponseEntity<String> createResp = restTemplate.exchange(
                baseUrl + "/ai/agent",
                HttpMethod.POST,
                jsonRequest(createBody),
                String.class);
        JSONObject createResult = JSON.parseObject(createResp.getBody());
        String agentId = createResult.getJSONObject("data").getString("id");

        // 使用固定 sessionId，模拟两次对话
        String sessionId = "e2e-multi-turn-" + System.currentTimeMillis();

        // 第一轮
        JSONObject round1 = new JSONObject();
        round1.put("input", "帮我查一下昨天的销售数据");
        round1.put("sessionId", sessionId);

        ResponseEntity<String> resp1 = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/call",
                HttpMethod.POST,
                jsonRequest(round1),
                String.class);

        assertEquals(HttpStatus.OK, resp1.getStatusCode(), "第一轮应返回 200");
        JSONObject result1 = JSON.parseObject(resp1.getBody());
        assertEquals(200, result1.getIntValue("code"), "第一轮业务码应为 200");
        assertNotNull(result1.getJSONObject("data"), "第一轮应返回 data");
        System.out.println("[E2E] 多轮对话第一轮成功");

        // 第二轮（同一 session）
        JSONObject round2 = new JSONObject();
        round2.put("input", "把昨天的销售数据和上周做对比");
        round2.put("sessionId", sessionId);

        ResponseEntity<String> resp2 = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/call",
                HttpMethod.POST,
                jsonRequest(round2),
                String.class);

        assertEquals(HttpStatus.OK, resp2.getStatusCode(), "第二轮应返回 200");
        JSONObject result2 = JSON.parseObject(resp2.getBody());
        assertEquals(200, result2.getIntValue("code"), "第二轮业务码应为 200");
        assertNotNull(result2.getJSONObject("data"), "第二轮应返回 data");
        System.out.println("[E2E] 多轮对话第二轮成功");
    }

    // ============================================================
    // Tool calling 场景
    // ============================================================

    @Test
    @Disabled("需要真实 LLM 环境")
    @DisplayName("E2E: Agent 调用 — Controller→Service 链路")
    void agentCallWithMockDeps() {
        // 创建智能体
        JSONObject createBody = new JSONObject();
        createBody.put("name", "调用测试");
        createBody.put("role", "数据分析师");

        ResponseEntity<String> createResp = restTemplate.exchange(
                baseUrl + "/ai/agent",
                HttpMethod.POST,
                jsonRequest(createBody),
                String.class);
        JSONObject createResult = JSON.parseObject(createResp.getBody());
        String agentId = createResult.getJSONObject("data").getString("id");

        // 调用智能体（model 不可用时会返回错误，但 Controller 路由正常）
        JSONObject callBody = new JSONObject();
        callBody.put("input", "分析数据");
        callBody.put("sessionId", "e2e-call-" + System.currentTimeMillis());

        ResponseEntity<String> callResp = restTemplate.exchange(
                baseUrl + "/ai/agent/" + agentId + "/call",
                HttpMethod.POST,
                jsonRequest(callBody),
                String.class);

        // Controller 路由正常（真实模型可能不可用，只验证 HTTP 通路）
        assertEquals(HttpStatus.OK, callResp.getStatusCode());
        System.out.println("[E2E] Agent 调用链路测试完成: " + callResp.getBody());
    }
}
