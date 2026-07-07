package com.ailite.harness.agentscope;

import com.ailite.model.entity.AiModelConfig;
import com.ailite.service.ModelConfigService;
import io.agentscope.core.model.GenerateOptions;
import io.agentscope.core.model.Model;
import io.agentscope.core.model.ModelRegistry;
import io.agentscope.core.model.OllamaChatModel;
import io.agentscope.core.model.OpenAIChatModel;
import io.agentscope.core.model.ollama.OllamaOptions;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class ModelFactory {

    private final ModelConfigService modelConfigService;
    private final AgentScopeConfig agentScopeConfig;

    @PostConstruct
    void initModelRegistry() {
        ModelRegistry.registerFactory("liteknow:(\\d+)", config -> {
            Long id = Long.parseLong(config.substring("liteknow:".length()));
            AiModelConfig cfg = modelConfigService.getById(id);
            if (cfg == null || !Boolean.TRUE.equals(cfg.getEnabled())) {
                throw new IllegalArgumentException("Model config not found or disabled, id=" + id);
            }
            return buildModelFromConfig(cfg);
        });
        ModelRegistry.register("default", createFallbackModel());
        log.info("LiteKnow ModelRegistry initialized: registered liteknow factory and default model");
    }

    public Model resolveModel(String modelConfigId) {
        if (modelConfigId == null || modelConfigId.isBlank()) {
            // 优先使用管理员在 DB 中配置的默认模型（ai_model_config.isDefault = true）
            AiModelConfig defaultConfig = modelConfigService.lambdaQuery()
                    .eq(AiModelConfig::getIsDefault, true)
                    .eq(AiModelConfig::getEnabled, true)
                    .one();
            if (defaultConfig != null) {
                log.debug("Using admin-configured default model: id={}, name={}", defaultConfig.getId(), defaultConfig.getName());
                return buildModelFromConfig(defaultConfig);
            }
            // 无 DB 默认配置时使用 application.yml 兜底
            log.debug("modelConfigId is blank, no DB default found, using YAML fallback model");
            return ModelRegistry.resolve("default");
        }
        try {
            return ModelRegistry.resolve("liteknow:" + modelConfigId);
        } catch (IllegalArgumentException e) {
            log.warn("Model resolve failed: configId={}, using fallback model", modelConfigId, e);
            return createFallbackModel();
        }
    }

    public Model createFallbackModel() {
        return OpenAIChatModel.builder()
                .modelName(agentScopeConfig.getDefaultModel())
                .apiKey(agentScopeConfig.getApiKey())
                .baseUrl(agentScopeConfig.getOpenaiBaseUrl())
                .build();
    }

    public Model buildModelFromConfig(AiModelConfig config) {
        String provider = config.getProvider() != null ? config.getProvider().toLowerCase() : "";
        String baseUrl = config.getApiEndpoint() != null ? config.getApiEndpoint() : "";
        String modelName = config.getModelName() != null ? config.getModelName() : "";
        String apiKey = config.getApiKey() != null ? config.getApiKey() : "EMPTY";
        Double temperature = config.getTemperature();

        return switch (provider) {
            case "ollama" -> {
                String url = baseUrl.isBlank() ? agentScopeConfig.getOllamaBaseUrl() : baseUrl;
                var ollamaOptsBuilder = OllamaOptions.builder()
                        .numCtx(agentScopeConfig.getNumCtx());
                if (temperature != null) {
                    ollamaOptsBuilder.temperature(temperature);
                }
                yield OllamaChatModel.builder()
                        .baseUrl(url)
                        .modelName(modelName.isBlank() ? agentScopeConfig.getDefaultModel() : modelName)
                        .defaultOptions(ollamaOptsBuilder.build())
                        .build();
            }
            case "openai", "vllm", "deepseek", "qwen", "api" -> {
                String url = baseUrl.isBlank() ? agentScopeConfig.getOpenaiBaseUrl() : baseUrl;
                String mn = modelName.isBlank() ? agentScopeConfig.getDefaultModel() : modelName;
                var builder = OpenAIChatModel.builder()
                        .baseUrl(url)
                        .modelName(mn)
                        .apiKey(apiKey.isBlank() ? agentScopeConfig.getApiKey() : apiKey);
                if (temperature != null) {
                    builder.generateOptions(GenerateOptions.builder().temperature(temperature).build());
                }
                yield builder.build();
            }
            default -> {
                // 未知 provider 时按 type 字段兜底，确保自定义 API 提供商也能正常工作
                String type = config.getType() != null ? config.getType().toLowerCase() : "";
                if ("api".equals(type)) {
                    String url = baseUrl.isBlank() ? agentScopeConfig.getOpenaiBaseUrl() : baseUrl;
                    String mn = modelName.isBlank() ? agentScopeConfig.getDefaultModel() : modelName;
                    var builder = OpenAIChatModel.builder()
                            .baseUrl(url)
                            .modelName(mn)
                            .apiKey(apiKey.isBlank() ? agentScopeConfig.getApiKey() : apiKey);
                    if (temperature != null) {
                        builder.generateOptions(GenerateOptions.builder().temperature(temperature).build());
                    }
                    yield builder.build();
                }
                // "local" 类型的兜底，或完全无法识别时走默认 fallback
                log.warn("Unsupported provider={}, type={}, using fallback model", provider, type);
                yield createFallbackModel();
            }
        };
    }
}
