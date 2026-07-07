package com.ailite.service.client;

/**
 * AI 服务客户端复合接口 — 继承所有领域接口，便于全局注入。
 *
 * <p>按领域拆分为 {@link AiRagService}、{@link AiDocumentService}、{@link AiModelService}，
 * 各调用方可按需注入特定接口。此复合接口仅用于向后兼容，新代码建议使用具体领域接口。
 *
 * <p>共享 DTO 类型定义见 {@code com.ailite.dto} 包。
 */
public interface AiService extends AiRagService, AiDocumentService, AiModelService {
}
