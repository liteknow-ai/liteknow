package com.ailite.tool;

import com.ailite.config.MyMetaObjectHandler;
import com.ailite.dto.SearchHit;
import com.ailite.dto.SearchResponse;
import com.ailite.harness.tools.*;
import com.ailite.mapper.AgentPlanMapper;
import com.ailite.mapper.AgentScheduleMapper;
import com.ailite.service.AgentPlanService;
import com.ailite.service.AgentScheduleService;
import com.ailite.service.XxlJobAdminClient;
import com.ailite.service.client.AiRagService;
import com.ailite.service.impl.AgentPlanServiceImpl;
import com.ailite.service.impl.AgentScheduleServiceImpl;
import io.agentscope.core.agent.RuntimeContext;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Core Tool 集成测试 — 覆盖 6 个 LiteKnow 内置工具（@Tool 注解方式）的功能。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, classes = CoreToolIntegrationTest.MinimalApp.class)
@ActiveProfiles("test")
class CoreToolIntegrationTest {

    @SpringBootApplication(scanBasePackages = "com.ailite.tool.core")
    @MapperScan("com.ailite.mapper")
    static class MinimalApp {

        @Bean
        public AgentPlanService agentPlanService(AgentPlanMapper mapper) {
            return new AgentPlanServiceImpl(mapper);
        }

        @Bean
        public AgentScheduleService agentScheduleService(AgentScheduleMapper mapper, XxlJobAdminClient client) {
            return new AgentScheduleServiceImpl(mapper, client);
        }

        @Bean
        public MyMetaObjectHandler myMetaObjectHandler() {
            return new MyMetaObjectHandler();
        }
    }

    @Autowired
    private KnowledgeRetrieveTool knowledgeRetrieveTool;

    @Autowired
    private ContextGetTool contextGetTool;

    @Autowired
    private PlanCreateTool planCreateTool;

    @Autowired
    private PlanUpdateTool planUpdateTool;

    @Autowired
    private ScheduleListTool scheduleListTool;

    @Autowired
    private ScheduleStopTool scheduleStopTool;

    @Autowired
    private AgentPlanService agentPlanService;

    @MockBean
    private AiRagService aiRagService;

    @MockBean
    private XxlJobAdminClient xxlJobAdminClient;

    private final RuntimeContext defaultCtx = RuntimeContext.builder()
            .sessionId("sess-test")
            .userId("1")
            .put("agentId", 1L)
            .build();

    // ========================================================
    // 1. KnowledgeRetrieveTool 功能测试
    // ========================================================

    @Test
    @DisplayName("KnowledgeRetrieveTool 调用 AiRagService 返回检索结果")
    void knowledgeRetrieveSearches() {
        when(aiRagService.searchKnowledge(anyString(), anyLong(), anyInt()))
                .thenReturn(new SearchResponse(List.of(
                        new SearchHit("测试命中内容", 0.95, "doc-1", 1L)
                ), ""));

        String result = knowledgeRetrieveTool.knowledgeRetrieve(defaultCtx, "测试", List.of(1L), 3);
        assertTrue(result.contains("测试命中内容"), "应包含检索结果");
    }

    @Test
    @DisplayName("KnowledgeRetrieveTool 空 query 返回错误")
    void knowledgeRetrieveMissingQuery() {
        String result = knowledgeRetrieveTool.knowledgeRetrieve(defaultCtx, null, List.of(1L), 3);
        assertTrue(result.contains("错误") || result.contains("缺少"), "空 query 应返回错误");
    }

    @Test
    @DisplayName("KnowledgeRetrieveTool 无 kbIds 返回友好提示")
    void knowledgeRetrieveWithoutKbIds() {
        String result = knowledgeRetrieveTool.knowledgeRetrieve(defaultCtx, "测试", null, 3);
        assertNotNull(result);
    }

    // ========================================================
    // 2. ContextGetTool 功能测试
    // ========================================================

    @Test
    @DisplayName("ContextGetTool 返回上下文信息")
    void contextGetReturnsInfo() {
        var ctx = RuntimeContext.builder()
                .sessionId("sess-test")
                .userId("1")
                .put("agentId", 1L)
                .build();
        String text = contextGetTool.contextGet(ctx, null);
        assertTrue(text.contains("Agent ID"), "应包含 Agent ID: " + text);
    }

    // ========================================================
    // 3. Plan 工具 — 多步状态变更 + DB 验证
    // ========================================================

    @Test
    @DisplayName("PlanCreate + PlanUpdate 多步状态变更")
    void planCreateAndUpdateMultiStep() {
        var ctx = RuntimeContext.builder()
                .sessionId("sess-plan")
                .userId("1")
                .put("agentId", 1L)
                .build();

        // 创建计划
        String createText = planCreateTool.planCreate(ctx, "分析销售数据", List.of("获取数据", "分析趋势", "生成报告"));
        assertTrue(createText.contains("计划 ID"), "创建计划应成功: " + createText);

        // 提取计划 ID
        String planIdStr = createText.replaceAll("(?s).*计划 ID: (\\d+).*", "$1").trim();
        assertFalse(planIdStr.isBlank());
        assertTrue(planIdStr.matches("\\d+"));

        // 更新为进行中
        String update1 = planUpdateTool.planUpdate(planIdStr, "in_progress", 1);
        assertTrue(update1.contains("in_progress"));

        // 标记完成
        String update2 = planUpdateTool.planUpdate(planIdStr, "completed", 3);
        assertTrue(update2.contains("completed"));

        // DB 验证
        Long planId = Long.parseLong(planIdStr);
        var plan = agentPlanService.getById(planId);
        assertNotNull(plan);
        assertEquals("completed", plan.getStatus());
        assertEquals(3, plan.getCompletedStep());
        assertEquals("分析销售数据", plan.getGoal());
    }

    @Test
    @DisplayName("PlanCreate 空 goal 返回错误")
    void planCreateMissingGoal() {
        var ctx = RuntimeContext.builder().sessionId("sess-plan").userId("1").put("agentId", 1L).build();
        String result = planCreateTool.planCreate(ctx, null, List.of("测试步骤"));
        assertTrue(result.contains("错误"), "空 goal 应返回错误");
    }

    @Test
    @DisplayName("PlanUpdate 不存在的 planId 返回错误")
    void planUpdateNonExistentPlan() {
        String result = planUpdateTool.planUpdate("999999", "completed", null);
        assertTrue(result.contains("错误"), "不存在的 planId 应返回错误");
    }

    @Test
    @DisplayName("PlanUpdate 非法的 status 返回错误")
    void planUpdateInvalidStatus() {
        String result = planUpdateTool.planUpdate("1", "invalid_status", null);
        assertTrue(result.contains("错误"), "非法 status 应返回错误");
    }

    // ========================================================
    // 4. Schedule 工具
    // ========================================================

    @Test
    @DisplayName("ScheduleListTool 返回定时任务列表")
    void scheduleListReturnsResults() {
        var ctx = RuntimeContext.builder()
                .sessionId("sess-sched")
                .userId("1")
                .put("agentId", 1L)
                .build();
        String result = scheduleListTool.scheduleList(ctx, null, null, null);
        assertNotNull(result);
    }

    @Test
    @DisplayName("ScheduleStopTool 空 scheduleId 返回错误")
    void scheduleStopMissingId() {
        String result = scheduleStopTool.scheduleStop(defaultCtx, null, null);
        assertTrue(result.contains("错误"), "空 scheduleId 应返回错误");
    }
}
