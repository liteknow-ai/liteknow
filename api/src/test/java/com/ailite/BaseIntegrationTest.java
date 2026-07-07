package com.ailite;

import com.ailite.common.util.JwtUtil;
import com.ailite.harness.mcp.McpToolEngine;
import com.ailite.service.client.AiService;
import com.ailite.service.client.AiServiceClient;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Collections;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestMockMvcConfig.class)
@Sql(scripts = "classpath:db/testdata/sqlite/test-data.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
public abstract class BaseIntegrationTest {

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected JwtUtil jwtUtil;

    @MockBean
    protected AiService aiService;

    @MockBean
    protected AiServiceClient aiServiceClient;

    @MockBean
    protected McpToolEngine mcpToolEngine;

    protected String adminToken;

    @BeforeEach
    void setUpBase() {
        adminToken = jwtUtil.generateToken(1L, "admin", "admin");
        when(mcpToolEngine.listAvailableToolsAsOpenAiFormat(anyLong()))
                .thenReturn(Collections.emptyList());
    }
}
