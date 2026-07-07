package com.ailite;

import com.ailite.harness.intent.IntentResult;
import com.ailite.harness.intent.KeywordClassifier;
import com.ailite.harness.intent.config.IntentProperties;
import com.ailite.harness.intent.repository.ScenarioRepository;
import com.ailite.model.entity.intent.IntentScenario;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

/**
 * KeywordClassifier 单元测试 — 验证 MUST/SHOULD/EXCLUDE 关键词匹配、否定词检测、得分排序。
 * <p>
 * 测试数据与 R__test_schema.sql 中的种子数据保持一致：
 * - kb_search:    MUST=["查一下","搜索","有没有","查查"], SHOULD=["搜索","查找","查","知识库","文档"], threshold=1
 * - policy_query: MUST=["制度","政策","流程","规范","规定"], SHOULD=["制度","政策","流程","规范","规定","标准"], threshold=1
 * - greeting:     MUST=["你好","嗨","早上好","下午好","晚上好","hello","hi"], threshold=1
 */
@ExtendWith(MockitoExtension.class)
class IntentKeywordClassifierTest {

    @Mock
    private ScenarioRepository scenarioRepository;

    private IntentProperties intentProperties;
    private KeywordClassifier classifier;

    private IntentScenario kbSearch;
    private IntentScenario policyQuery;
    private IntentScenario greeting;

    @BeforeEach
    void setUp() {
        intentProperties = new IntentProperties();
        intentProperties.getKeyword().setEnabled(true);

        kbSearch = new IntentScenario();
        kbSearch.setDomain("knowledge");
        kbSearch.setScenario("kb_search");
        kbSearch.setKeywordsMust("[\"查一下\",\"搜索\",\"有没有\",\"查查\"]");
        kbSearch.setKeywordsShould("[\"搜索\",\"查找\",\"查\",\"知识库\",\"文档\"]");
        kbSearch.setKeywordsExclude("[]");
        kbSearch.setKeywordThreshold(1);
        kbSearch.setMatchStrategy("keyword");

        policyQuery = new IntentScenario();
        policyQuery.setDomain("knowledge");
        policyQuery.setScenario("policy_query");
        policyQuery.setKeywordsMust("[\"制度\",\"政策\",\"流程\",\"规范\",\"规定\"]");
        policyQuery.setKeywordsShould("[\"制度\",\"政策\",\"流程\",\"规范\",\"规定\",\"标准\"]");
        policyQuery.setKeywordsExclude("[]");
        policyQuery.setKeywordThreshold(1);
        policyQuery.setMatchStrategy("keyword");

        greeting = new IntentScenario();
        greeting.setDomain("general");
        greeting.setScenario("greeting");
        greeting.setKeywordsMust("[\"你好\",\"嗨\",\"早上好\",\"下午好\",\"晚上好\",\"hello\",\"hi\"]");
        greeting.setKeywordsShould("[]");
        greeting.setKeywordsExclude("[]");
        greeting.setKeywordThreshold(1);
        greeting.setMatchStrategy("keyword");
    }

    @Test
    void testMustKeyword_match() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "查一下" 是 kb_search 的 MUST 关键词 → 命中 kb_search
        IntentResult result = classifier.classify("查一下考勤制度");
        assertNotNull(result);
        assertEquals("knowledge", result.getDomain());
        assertEquals("kb_search", result.getScenario());
        assertEquals("keyword", result.getSource());
        assertTrue(result.getConfidence() >= 0.7);
    }

    @Test
    void testShouldKeyword_accumulateScore() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "查找"+"知识库"+"文档" = 3 个 SHOULD 命中 → 得分 3 >= threshold 1
        IntentResult result = classifier.classify("查找知识库文档");
        assertNotNull(result);
        assertEquals("knowledge", result.getDomain());
        assertEquals("kb_search", result.getScenario());
    }

    @Test
    void testNegation_shouldPreventMatch() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "不要搜索" → "搜索" 前有否定词 "不要" → kb_search 的 MUST 被否决
        // 且 "不" 也是否定词，"不要" 包含 "不"，但 hasNegation 检查前缀 10 字符，
        // 关键词 "搜索" 在索引 2，前缀 "不要" 包含否定词 "不要"/"不" → 跳过
        IntentResult result = classifier.classify("不要搜索");
        assertNotNull(result);
        // 无其他场景匹配 → 默认兜底 knowledge/faq/0.4
        assertEquals("knowledge", result.getDomain());
        assertEquals("faq", result.getScenario());
        assertEquals(0.4, result.getConfidence(), 0.001);
    }

    @Test
    void testExcludeKeyword_shouldVeto() {
        // 为 policy_query 配置 EXCLUDE 关键词 "搜索"
        policyQuery.setKeywordsExclude("[\"搜索\"]");
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "搜索制度" → 包含 "搜索"（policy_query 的 EXCLUDE）→ policy_query 被否决
        // "制度" 是 policy_query 的 MUST，但 policy_query 已被排除
        // "搜索" 是 kb_search 的 MUST → kb_search 匹配
        IntentResult result = classifier.classify("搜索制度");
        assertNotNull(result);
        assertEquals("kb_search", result.getScenario());
    }

    @Test
    void testNoMatch_shouldReturnDefault() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "今天天气怎么样" 不匹配任何测试场景的关键词 → 默认兜底
        IntentResult result = classifier.classify("今天天气怎么样");
        assertNotNull(result);
        assertEquals("knowledge", result.getDomain());
        assertEquals("faq", result.getScenario());
        assertEquals(0.4, result.getConfidence(), 0.001);
    }

    @Test
    void testBestScenario_wins() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "搜索知识库流程":
        //   kb_search: MUST "搜索"=3, SHOULD "搜索"(也在SHOULD)"=1, SHOULD "知识库"=1 → 总分 5
        //   policy_query: MUST "流程"=3 → 总分 3
        // kb_search 得分更高 → 胜出
        // confidence = min(0.7 + 5*0.05, 0.95) = min(0.95, 0.95) = 0.95
        IntentResult result = classifier.classify("搜索知识库流程");
        assertNotNull(result);
        assertEquals("kb_search", result.getScenario());
        assertEquals(0.95, result.getConfidence(), 0.001);
    }

    @Test
    void testEmptyInput() {
        // 空输入时 classify 提前返回，不会调用 scenarioRepository
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        IntentResult result = classifier.classify("");
        assertNotNull(result);
        assertEquals("general", result.getDomain());
        assertEquals("greeting", result.getScenario());
        assertEquals(0.5, result.getConfidence(), 0.001);
    }

    @Test
    void testNullInput() {
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        IntentResult result = classifier.classify(null);
        assertNotNull(result);
        assertEquals("general", result.getDomain());
        assertEquals("greeting", result.getScenario());
    }

    @Test
    void testCaseInsensitive() {
        when(scenarioRepository.getAll()).thenReturn(List.of(kbSearch, policyQuery, greeting));
        classifier = new KeywordClassifier(scenarioRepository, intentProperties);

        // "HELLO" 应匹配 greeting 的 MUST "hello"（不区分大小写）
        IntentResult result = classifier.classify("HELLO");
        assertNotNull(result);
        assertEquals("general", result.getDomain());
        assertEquals("greeting", result.getScenario());
    }
}
