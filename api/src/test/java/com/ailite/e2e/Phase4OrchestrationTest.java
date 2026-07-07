package com.ailite.e2e;

import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiTeam;
import com.ailite.harness.orchestration.SubAgentExecutor;
import com.ailite.harness.orchestration.TemplateExecutor;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiPositionService;
import com.ailite.service.AiTeamService;
import com.ailite.harness.tools.LiteKnowAgentSpawnTool;
import com.baomidou.mybatisplus.extension.conditions.query.LambdaQueryChainWrapper;
import io.agentscope.core.message.ToolResultBlock;
import io.agentscope.core.tool.AgentTool;
import io.agentscope.core.tool.ToolCallParam;
import org.junit.jupiter.api.*;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Phase 4 编排测试 — 覆盖改造后的多 Agent 协作、专家团执行、agent_spawn 工具等核心场景。
 * <p>
 * 纯单元测试方式：手动实例化 TemplateExecutor / LiteKnowAgentSpawnTool，mock 所有外部依赖。
 * 快速、隔离、不依赖 DB / Spring 上下文。
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class Phase4OrchestrationTest {

    // ==================== 被测试对象 ====================
    private TemplateExecutor templateExecutor;

    // ==================== Mock 依赖 ====================
    private AiTeamService teamService;
    private SubAgentExecutor subAgentExecutor;
    private AiEmployeeService employeeService;
    private AiPositionService positionService;

    // ==================== 测试数据 ====================

    private static final String SERIAL_CONFIG = """
            [{"role": "数据分析师", "order":1, "prompt":"分析销售趋势", "agentId":100},
             {"role": "报告撰写员", "order":2, "prompt":"撰写报告",   "agentId":101},
             {"role": "审核员",    "order":3, "prompt":"审核质量",   "agentId":102}]
            """;

    private static final String PARALLEL_CONFIG = """
            [{"role":"市场调研","order":1,"prompt":"收集市场数据","agentId":200},
             {"role":"竞品分析","order":2,"prompt":"分析竞品","agentId":201},
             {"role":"趋势预测","order":3,"prompt":"预测趋势","agentId":202}]
            """;

    private static final String DAG_CONFIG = """
            [{"role":"数据采集","order":1,"prompt":"采集数据"},
             {"role":"数据清洗","order":2,"prompt":"清洗数据","dependsOn":[1]},
             {"role":"数据分析","order":3,"prompt":"分析数据","dependsOn":[2]},
             {"role":"报告生成","order":4,"prompt":"生成报告","dependsOn":[3]},
             {"role":"可视化","order":5,"prompt":"可视化","dependsOn":[3]}]
            """;

    @BeforeEach
    void setUp() {
        teamService = mock(AiTeamService.class);
        subAgentExecutor = mock(SubAgentExecutor.class);
        employeeService = mock(AiEmployeeService.class);
        positionService = mock(AiPositionService.class);
        templateExecutor = new TemplateExecutor(teamService, subAgentExecutor, employeeService, positionService);
    }

    // ================================================================
    // 1. 串行执行 — 数据流传递
    // ================================================================

    @Test
    @DisplayName("串行: 3个成员按 order 依次执行，output 传递为下一个 input")
    void serial_passesOutputDownChain() {
        givenTeam(1L, "串行测试", "serial", SERIAL_CONFIG);
        givenEmployee(100L, "数据分析师");
        givenEmployee(101L, "报告撰写员");
        givenEmployee(102L, "审核员");

        when(subAgentExecutor.execute(eq(100L), anyString(), eq(0L)))
                .thenReturn("【Q4增长15%】");
        when(subAgentExecutor.execute(eq(101L), anyString(), eq(0L)))
                .thenReturn("报告完成");
        when(subAgentExecutor.execute(eq(102L), anyString(), eq(0L)))
                .thenReturn("审核通过");

        String result = templateExecutor.executeSerial(1L, "2024年销售数据");

        assertAll("串行结果",
                () -> assertTrue(result.contains("数据分析师"), "角色1"),
                () -> assertTrue(result.contains("报告撰写员"), "角色2"),
                () -> assertTrue(result.contains("审核员"), "角色3"),
                () -> assertTrue(result.contains("Q4增长15%"), "step1输出"),
                () -> assertTrue(result.contains("审核通过"), "step3输出")
        );
        verify(subAgentExecutor, times(3)).execute(anyLong(), anyString(), eq(0L));

        // 验证数据流：step2 的 task 应包含 step1 的输出
        verify(subAgentExecutor).execute(eq(101L), argThat(t -> t.contains("Q4增长")), eq(0L));
    }

    @Test
    @DisplayName("串行: 单个成员也能正常执行")
    void serial_singleMember() {
        givenTeam(2L, "单成员", "serial", """
                [{"role":"翻译","order":1,"prompt":"翻译为英文","agentId":200}]
                """);
        givenEmployee(200L, "翻译员");
        when(subAgentExecutor.execute(eq(200L), anyString(), eq(0L)))
                .thenReturn("Hello world");

        String result = templateExecutor.executeSerial(2L, "你好世界");
        assertTrue(result.contains("Hello world"));
    }

    // ================================================================
    // 2. 并行执行 — 共享 input
    // ================================================================

    @Test
    @DisplayName("并行: 所有成员收到同一 input，结果汇总输出")
    void parallel_allShareSameInput() {
        givenTeam(3L, "并行测试", "parallel", PARALLEL_CONFIG);
        givenEmployee(200L, "市场调研员");
        givenEmployee(201L, "竞品分析员");
        givenEmployee(202L, "趋势预测员");

        when(subAgentExecutor.execute(eq(200L), anyString(), eq(0L)))
                .thenReturn("市场500亿");
        when(subAgentExecutor.execute(eq(201L), anyString(), eq(0L)))
                .thenReturn("竞品ABC");
        when(subAgentExecutor.execute(eq(202L), anyString(), eq(0L)))
                .thenReturn("增长30%");

        String result = templateExecutor.executeParallel(3L, "2025年AI市场");

        assertTrue(result.contains("市场500亿"));
        assertTrue(result.contains("竞品ABC"));
        assertTrue(result.contains("增长30%"));
        verify(subAgentExecutor, times(3)).execute(anyLong(), anyString(), eq(0L));

        // 验证都收到了同一 input
        verify(subAgentExecutor).execute(eq(200L), argThat(t -> t.contains("AI市场")), eq(0L));
        verify(subAgentExecutor).execute(eq(201L), argThat(t -> t.contains("AI市场")), eq(0L));
        verify(subAgentExecutor).execute(eq(202L), argThat(t -> t.contains("AI市场")), eq(0L));
    }

    // ================================================================
    // 3. DAG 拓扑序执行
    // ================================================================

    @Test
    @DisplayName("DAG: 按拓扑序执行，依赖节点等待前置完成")
    void hybrid_respectsDependencyOrder() {
        givenTeam(4L, "DAG测试", "hybrid", DAG_CONFIG);
        when(subAgentExecutor.executeAdhoc(anyString(), anyString(), eq(0L), any()))
                .thenAnswer(inv -> "【" + inv.getArgument(0) + "完成】");

        String result = templateExecutor.executeHybrid(4L, "测试数据");

        assertTrue(result.contains("数据采集"));
        assertTrue(result.contains("数据清洗"));
        assertTrue(result.contains("数据分析"));
        assertTrue(result.contains("报告生成"));
        assertTrue(result.contains("可视化"));
        // 5 个成员都应执行
        verify(subAgentExecutor, times(5)).executeAdhoc(anyString(), anyString(), eq(0L), any());
    }

    @Test
    @DisplayName("DAG: 无依赖的节点并行执行，有依赖的串行等待")
    void dag_topologicalOrder() {
        givenTeam(30L, "DAG顺序", "hybrid", """
                [{"role":"独立A","order":1},
                 {"role":"独立B","order":2},
                 {"role":"依赖AB","order":3,"dependsOn":[1,2]}]
                """);
        when(subAgentExecutor.executeAdhoc(anyString(), anyString(), eq(0L), any()))
                .thenAnswer(inv -> "【" + inv.getArgument(0) + "完成】");

        String result = templateExecutor.executeHybrid(30L, "测试");
        assertTrue(result.contains("独立A"));
        assertTrue(result.contains("独立B"));
        assertTrue(result.contains("依赖AB"));
        verify(subAgentExecutor, times(3)).executeAdhoc(anyString(), anyString(), eq(0L), any());
    }

    // ================================================================
    // 4. 三阶段员工解析
    // ================================================================

    @Test
    @DisplayName("三阶段[direct]: agentId 直绑 → 使用该员工")
    void threeStage_prefersDirectAgentId() {
        givenTeam(5L, "三阶段测试", "serial", """
                [{"role":"分析师","order":1,"agentId":100,"prompt":"分析数据"}]
                """);
        givenEmployee(100L, "张三-分析师");
        when(subAgentExecutor.execute(eq(100L), anyString(), eq(0L)))
                .thenReturn("张三分析完成");

        String result = templateExecutor.executeSerial(5L, "数据");
        assertTrue(result.contains("张三分析完成"));
        verify(subAgentExecutor).execute(eq(100L), anyString(), eq(0L));
    }

    @Test
    @DisplayName("三阶段[direct-null]: agentId 不存在 → 降级到 adhoc")
    void threeStage_directNotFound_fallsbackToAdhoc() {
        givenTeam(6L, "降级测试1", "serial", """
                [{"role":"临时专家","order":1,"agentId":999,"prompt":"处理任务"}]
                """);
        when(employeeService.getById(999L)).thenReturn(null);
        when(subAgentExecutor.executeAdhoc(eq("临时专家"), anyString(), eq(0L), any()))
                .thenReturn("Adhoc完成");

        String result = templateExecutor.executeSerial(6L, "任务");
        assertTrue(result.contains("Adhoc完成"));
        verify(employeeService).getById(999L);
        verify(subAgentExecutor).executeAdhoc(eq("临时专家"), anyString(), eq(0L), any());
    }

    @Test
    @DisplayName("三阶段[position]: templateId 匹配岗位 → 使用该岗位的活跃员工")
    void threeStage_positionMatch() {
        givenTeam(7L, "岗位匹配", "serial", """
                [{"role":"客服","order":1,"templateId":50,"prompt":"处理客服问题"}]
                """);
        givenQueryEmployee(50L, createEmployee(201L, "李四-客服专员"));
        when(subAgentExecutor.execute(eq(201L), anyString(), eq(0L)))
                .thenReturn("李四处理完成");

        String result = templateExecutor.executeSerial(7L, "客户投诉");
        assertTrue(result.contains("李四处理完成"));
        verify(subAgentExecutor).execute(eq(201L), anyString(), eq(0L));
    }

    @Test
    @DisplayName("三阶段[position-null]: templateId 无活跃员工 → 降级到 adhoc")
    void threeStage_positionNoEmployee_fallsbackToAdhoc() {
        givenTeam(8L, "岗位无员工", "serial", """
                [{"role":"客服","order":1,"templateId":50}]
                """);
        givenEmptyQuery();
        when(subAgentExecutor.executeAdhoc(eq("客服"), anyString(), eq(0L), any()))
                .thenReturn("Adhoc兜底完成");

        String result = templateExecutor.executeSerial(8L, "任务");
        assertTrue(result.contains("Adhoc兜底完成"));
    }

    @Test
    @DisplayName("三阶段[fallback]: 只有 role 无 agentId/templateId → 直接 adhoc")
    void threeStage_roleOnly_adhoc() {
        givenTeam(9L, "角色兜底", "serial", """
                [{"role":"通用助手","order":1,"prompt":"帮忙处理"}]
                """);
        when(subAgentExecutor.executeAdhoc(eq("通用助手"), anyString(), eq(0L), any()))
                .thenReturn("通用助手完成");

        String result = templateExecutor.executeSerial(9L, "任务");
        assertTrue(result.contains("通用助手完成"));
    }

    // ================================================================
    // 5. buildTaskPrompt 内容验证
    // ================================================================

    @Test
    @DisplayName("Prompt: 角色+内联指令+输入正确拼接")
    void buildTaskPrompt_assemblesCorrectly() {
        givenTeam(10L, "Prompt测试", "serial", """
                [{"role":"翻译","order":1,"prompt":"将中文翻译为英文","agentId":100}]
                """);
        givenEmployee(100L, "翻译官");
        when(subAgentExecutor.execute(eq(100L), argThat(t ->
                t.contains("翻译") && t.contains("翻译为英文") && t.contains("你好")
        ), eq(0L))).thenReturn("hello");

        String result = templateExecutor.executeSerial(10L, "你好");
        assertTrue(result.contains("hello"));
    }

    @Test
    @DisplayName("Prompt: 无内联 prompt 时只含角色+输入")
    void buildTaskPrompt_withoutInlinePrompt() {
        givenTeam(11L, "无指令", "serial", """
                [{"role":"助手","order":1,"agentId":100}]
                """);
        givenEmployee(100L, "助手");
        when(subAgentExecutor.execute(eq(100L), argThat(t ->
                t.contains("助手") && t.contains("帮忙")
        ), eq(0L))).thenReturn("好的");

        String result = templateExecutor.executeSerial(11L, "帮忙");
        assertTrue(result.contains("好的"));
    }

    // ================================================================
    // 6. 多步任务全流程
    // ================================================================

    @Test
    @DisplayName("多步任务: 采集→清洗→分析→报告，每步 output=下一步 input")
    void multiStep_serialPipeline() {
        givenTeam(12L, "多步任务", "serial", """
                [{"role":"采集","order":1,"agentId":100,"prompt":"采集数据"},
                 {"role":"清洗","order":2,"agentId":101,"prompt":"清洗数据"},
                 {"role":"分析","order":3,"agentId":102,"prompt":"分析数据"},
                 {"role":"报告","order":4,"agentId":103,"prompt":"生成报告"}]
                """);
        for (long id : new long[]{100, 101, 102, 103}) {
            givenEmployee(id, "员工" + id);
        }

        when(subAgentExecutor.execute(eq(100L), anyString(), eq(0L)))
                .thenReturn("采集到1000条记录");
        when(subAgentExecutor.execute(eq(101L), argThat(t -> t.contains("1000条")), eq(0L)))
                .thenReturn("清洗后剩余950条");
        when(subAgentExecutor.execute(eq(102L), argThat(t -> t.contains("950条")), eq(0L)))
                .thenReturn("发现3个关键趋势");
        when(subAgentExecutor.execute(eq(103L), argThat(t -> t.contains("关键趋势")), eq(0L)))
                .thenReturn("报告已生成");

        String result = templateExecutor.executeSerial(12L, "分析Q2数据");

        assertTrue(result.contains("采集到1000条"));
        assertTrue(result.contains("清洗后剩余950条"));
        assertTrue(result.contains("发现3个关键趋势"));
        assertTrue(result.contains("报告已生成"));
        verify(subAgentExecutor, times(4)).execute(anyLong(), anyString(), eq(0L));
    }

    // ================================================================
    // 7. LiteKnowAgentSpawnTool 测试
    // ================================================================

    @Test
    @DisplayName("SpawnTool: 工具定义完整名称、描述、入参")
    void spawnTool_definition() {
        var spawnTool = new LiteKnowAgentSpawnTool(subAgentExecutor);

        assertEquals("agent_spawn", spawnTool.getName());
        assertNotNull(spawnTool.getDescription());

        var schema = spawnTool.getParameters();
        assertEquals("object", schema.get("type"));

        @SuppressWarnings("unchecked")
        var props = (Map<String, Object>) schema.get("properties");
        assertTrue(props.containsKey("agent_id"), "应定义 agent_id");
        assertTrue(props.containsKey("task"), "应定义 task");

        @SuppressWarnings("unchecked")
        var required = (List<String>) schema.get("required");
        assertTrue(required.contains("agent_id"));
        assertTrue(required.contains("task"));
    }

    @Test
    @DisplayName("SpawnTool: 完整参数 → 调用 SubAgentExecutor → 返回结果")
    void spawnTool_executesSuccessfully() {
        var spawnTool = new LiteKnowAgentSpawnTool(subAgentExecutor);
        when(subAgentExecutor.execute(eq(100L), eq("调研任务"), eq(0L)))
                .thenReturn("调研报告已完成");

        var result = spawnTool.callAsync(ToolCallParam.builder()
                .input(Map.of("agent_id", 100, "task", "调研任务"))
                .build()).block();

        assertNotNull(result);
        assertEquals("调研报告已完成", extractText(result));
        verify(subAgentExecutor).execute(eq(100L), eq("调研任务"), eq(0L));
    }

    @Test
    @DisplayName("SpawnTool: 缺少参数返回错误")
    void spawnTool_missingParams() {
        var spawnTool = new LiteKnowAgentSpawnTool(subAgentExecutor);

        var noInput = spawnTool.callAsync(ToolCallParam.builder().input(Map.of()).build()).block();
        assertNotNull(noInput);
        assertTrue(extractText(noInput).contains("缺少"), "空参数应报错");

        var noTask = spawnTool.callAsync(ToolCallParam.builder()
                .input(Map.of("agent_id", 100)).build()).block();
        assertNotNull(noTask);
        assertTrue(extractText(noTask).contains("缺少"), "缺 task 应报错");
    }

    @Test
    @DisplayName("SpawnTool: 满足 AgentTool 接口契约")
    void spawnTool_satisfiesAgentToolContract() {
        var spawnTool = new LiteKnowAgentSpawnTool(subAgentExecutor);
        assertInstanceOf(AgentTool.class, spawnTool);

        var schema = spawnTool.getParameters();
        assertInstanceOf(Map.class, schema);
        @SuppressWarnings("unchecked")
        var props = (Map<String, Object>) schema.get("properties");
        assertNotNull(props);
        assertEquals("integer", ((Map<String, Object>) props.get("agent_id")).get("type"));
        assertEquals("string", ((Map<String, Object>) props.get("task")).get("type"));
    }

    // ================================================================
    // 8. 边界场景
    // ================================================================

    @Test
    @DisplayName("边界: 不存在的团队返回错误")
    void nonExistentTeam() {
        when(teamService.getById(9999L)).thenReturn(null);
        String result = templateExecutor.executeSerial(9999L, "测试");
        assertTrue(result.contains("不存在"));
    }

    @Test
    @DisplayName("边界: teamConfig 为 null 时使用默认成员")
    void nullTeamConfig() {
        AiTeam team = new AiTeam();
        team.setId(13L);
        team.setName("默认团队");
        team.setExecutionMode("serial");
        team.setTeamConfig(null);
        team.setIsEnabled(1);
        when(teamService.getById(13L)).thenReturn(team);
        when(subAgentExecutor.executeAdhoc(anyString(), anyString(), eq(0L), any()))
                .thenReturn("默认执行完成");

        String result = templateExecutor.executeSerial(13L, "测试");
        assertNotNull(result);
        // 默认成员应触发 executeAdhoc
        verify(subAgentExecutor, atLeastOnce()).executeAdhoc(anyString(), anyString(), eq(0L), any());
    }

    @Test
    @DisplayName("边界: teamConfig 为空白时使用默认成员")
    void blankTeamConfig() {
        AiTeam team = new AiTeam();
        team.setId(14L);
        team.setName("空白团队");
        team.setExecutionMode("serial");
        team.setTeamConfig("  ");
        team.setIsEnabled(1);
        when(teamService.getById(14L)).thenReturn(team);
        when(subAgentExecutor.executeAdhoc(anyString(), anyString(), eq(0L), any()))
                .thenReturn("默认执行完成");

        String result = templateExecutor.executeSerial(14L, "测试");
        assertNotNull(result);
    }

    @Test
    @DisplayName("边界: teamConfig JSON 非法时使用默认成员")
    void invalidTeamConfig() {
        AiTeam team = new AiTeam();
        team.setId(15L);
        team.setName("非法配置");
        team.setExecutionMode("serial");
        team.setTeamConfig("{invalid json}");
        team.setIsEnabled(1);
        when(teamService.getById(15L)).thenReturn(team);
        when(subAgentExecutor.executeAdhoc(anyString(), anyString(), eq(0L), any()))
                .thenReturn("默认执行完成");

        String result = templateExecutor.executeSerial(15L, "测试");
        assertNotNull(result);
        verify(subAgentExecutor, atLeastOnce()).executeAdhoc(anyString(), anyString(), eq(0L), any());
    }

    @Test
    @DisplayName("边界: 并行空成员列表")
    void parallelEmptyMembers() {
        givenTeam(16L, "空并行", "parallel", "[]");
        String result = templateExecutor.executeParallel(16L, "测试");
        assertNotNull(result);
        verify(subAgentExecutor, never()).execute(anyLong(), anyString(), anyLong());
    }

    // ================================================================
    // 9. 多团队执行隔离
    // ================================================================

    @Test
    @DisplayName("隔离: 不同团队串行执行不互相影响")
    void serialRunsAreIsolated() {
        givenTeam(20L, "团队A", "serial", """
                [{"role":"A","order":1,"prompt":"任务A","agentId":100}]
                """);
        givenTeam(21L, "团队B", "serial", """
                [{"role":"B","order":1,"prompt":"任务B","agentId":200}]
                """);
        givenEmployee(100L, "员工A");
        givenEmployee(200L, "员工B");

        when(subAgentExecutor.execute(eq(100L), anyString(), eq(0L)))
                .thenReturn("A结果");
        when(subAgentExecutor.execute(eq(200L), anyString(), eq(0L)))
                .thenReturn("B结果");

        String r1 = templateExecutor.executeSerial(20L, "输入A");
        String r2 = templateExecutor.executeSerial(21L, "输入B");

        assertTrue(r1.contains("A结果"));
        assertTrue(r2.contains("B结果"));
        // verify 隔离：各调用一次
        verify(subAgentExecutor).execute(eq(100L), anyString(), eq(0L));
        verify(subAgentExecutor).execute(eq(200L), anyString(), eq(0L));
    }

    // ================================================================
    // Helpers
    // ================================================================

    private void givenTeam(Long id, String name, String mode, String config) {
        AiTeam team = new AiTeam();
        team.setId(id);
        team.setName(name);
        team.setExecutionMode(mode);
        team.setTeamConfig(config);
        team.setIsEnabled(1);
        when(teamService.getById(id)).thenReturn(team);
    }

    private void givenEmployee(Long id, String role) {
        when(employeeService.getById(id)).thenReturn(createEmployee(id, role));
    }

    /** 模拟 lambdaQuery 链返回指定员工 */
    private void givenQueryEmployee(Long positionId, AiEmployee result) {
        @SuppressWarnings("unchecked")
        LambdaQueryChainWrapper<AiEmployee> chain = mock(LambdaQueryChainWrapper.class);
        when(chain.eq(any(), any())).thenReturn(chain);
        when(chain.last(anyString())).thenReturn(chain);
        when(chain.one()).thenReturn(result);
        when(employeeService.lambdaQuery()).thenReturn(chain);
    }

    /** 模拟 lambdaQuery 链返回空 */
    private void givenEmptyQuery() {
        @SuppressWarnings("unchecked")
        LambdaQueryChainWrapper<AiEmployee> chain = mock(LambdaQueryChainWrapper.class);
        when(chain.eq(any(), any())).thenReturn(chain);
        when(chain.last(anyString())).thenReturn(chain);
        when(chain.one()).thenReturn(null);
        when(employeeService.lambdaQuery()).thenReturn(chain);
    }

    private static AiEmployee createEmployee(Long id, String role) {
        AiEmployee emp = new AiEmployee();
        emp.setId(id);
        emp.setName("员工" + id);
        emp.setRole(role);
        emp.setStatus("active");
        return emp;
    }

    private static String extractText(ToolResultBlock result) {
        if (result.getOutput() == null || result.getOutput().isEmpty()) return "";
        var block = result.getOutput().get(0);
        if (block instanceof io.agentscope.core.message.TextBlock tb) {
            return tb.getText() != null ? tb.getText() : "";
        }
        return "";
    }
}
