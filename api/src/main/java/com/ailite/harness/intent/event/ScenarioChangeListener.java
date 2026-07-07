package com.ailite.harness.intent.event;

import com.ailite.harness.intent.EmbeddingClassifier;
import com.ailite.harness.intent.repository.RetrievalRoutingRepository;
import com.ailite.harness.intent.repository.ScenarioRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * 场景变更事件监听器 — 热刷新各分类器的缓存。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ScenarioChangeListener {

    private final ScenarioRepository scenarioRepository;
    private final EmbeddingClassifier embeddingClassifier;
    private final RetrievalRoutingRepository routingRepository;

    @EventListener
    public void onScenarioChange(ScenarioChangeEvent event) {
        log.info("场景变更事件触发: action={}", event.getAction());

        // 刷新场景定义缓存
        scenarioRepository.refresh();

        // 重建 Embedding 向量索引
        embeddingClassifier.rebuildIndex();

        // 刷新检索路由规则
        routingRepository.refresh();

        log.info("场景热刷新完成");
    }
}
