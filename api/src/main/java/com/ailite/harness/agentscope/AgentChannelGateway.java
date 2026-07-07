package com.ailite.harness.agentscope;

import com.ailite.harness.channel.feishu.FeishuWsChannel;
import com.ailite.harness.channel.wecom.WeComWsChannel;
import com.ailite.model.entity.AgentImBinding;
import com.ailite.model.entity.OpenImChannelConfig;
import com.ailite.service.AgentImBindingService;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.agentscope.extensions.channel.dingtalk.DingTalkAccessTokenProvider;
import io.agentscope.extensions.channel.dingtalk.DingTalkChannel;
import io.agentscope.extensions.channel.feishu.FeishuAccessTokenProvider;
import io.agentscope.extensions.channel.feishu.FeishuChannel;
import io.agentscope.extensions.channel.wecom.WeComAccessTokenProvider;
import io.agentscope.extensions.channel.wecom.WeComChannel;
import io.agentscope.harness.agent.HarnessAgent;
import io.agentscope.harness.agent.gateway.ChannelManager;
import io.agentscope.harness.agent.gateway.HarnessGateway;
import io.agentscope.harness.agent.gateway.channel.Channel;
import io.agentscope.harness.agent.gateway.channel.ChannelConfig;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * LiteKnow Agent Channel Gateway — 管理 IM 通道（飞书/钉钉/企微）的注册 + 生命周期。
 * <p>
 * 从 DB 表 agent_im_binding 读取启用的 Agent-IM 渠道绑定配置，
 * 每条 binding（一个 Agent + 一个平台）注册为一个 Channel，
 * Channel ID = agent_{agentId}_{platformType}，
 * defaultAgentId = binding.getAgentId()，直接路由到对应 Agent。
 */
@Slf4j
@Component
public class AgentChannelGateway {

    static {
        System.setProperty("io.netty.resolver.dns.native", "false");
    }

    private final AgentImBindingService bindingService;
    private final ObjectMapper objectMapper;
    private final AgentFactory agentFactory;

    public AgentChannelGateway(
            AgentImBindingService bindingService,
            ObjectMapper objectMapper,
            @Lazy AgentFactory agentFactory) {
        this.bindingService = bindingService;
        this.objectMapper = objectMapper;
        this.agentFactory = agentFactory;
    }

    private HarnessGateway gateway;
    private ChannelManager channelManager;

    @PostConstruct
    public void init() {
        channelManager = new ChannelManager();
        gateway = HarnessGateway.create(channelManager);
        registerChannelsFromDb();
        registerAgentsWithGateway();
        channelManager.initAll(gateway);
        channelManager.startAll();

        log.info("Agent Channel Gateway 初始化完成: 已注册 {} 个 IM 通道",
                channelManager.channelIds().size());
    }

    /**
     * 从 DB agent_im_binding 读取已启用绑定，为每条 binding 创建 HarnessAgent
     * 并注册到 Gateway，确保 IM 通道消息能路由到正确的 Agent。
     */
    private void registerAgentsWithGateway() {
        List<AgentImBinding> bindings = bindingService.getAllEnabledBindings();
        var registeredIds = new java.util.HashSet<Long>();
        int count = 0;
        for (var binding : bindings) {
            Long agentId = binding.getAgentId();
            if (agentId != null && registeredIds.add(agentId)) {
                try {
                    HarnessAgent agent = agentFactory.getOrCreateAgent(agentId, 0L, null);
                    gateway.registerAgent(String.valueOf(agentId), agent);
                    count++;
                    log.info("Agent 已注册到 Gateway: agentId={}", agentId);
                } catch (Exception e) {
                    log.warn("Agent 注册到 Gateway 失败: agentId={}", agentId, e.getMessage());
                }
            }
        }
        if (count > 0) {
            log.info("Gateway Agent 注册完成: 成功 {} 个", count);
        } else {
            log.warn("未注册任何 Agent 到 Gateway — 所有 IM 通道将无法路由消息");
        }
    }

    /**
     * 从 DB agent_im_binding 表读取已启用绑定，为每条绑定注册 Channel。
     * Channel ID = agent_{agentId}_{platformType}，直接路由到对应 Agent。
     */
    private void registerChannelsFromDb() {
        List<AgentImBinding> bindings = bindingService.getAllEnabledBindings();
        for (var binding : bindings) {
            if (binding.getAppId() == null || binding.getAppSecret() == null) {
                log.warn("IM 绑定凭据不完整: agentId={}, platformType={}",
                        binding.getAgentId(), binding.getPlatformType());
                continue;
            }

            try {
                Channel channel = createChannel(binding);
                if (channel != null) {
                    channelManager.register(channel);
                    log.info("IM 通道已注册: channelId={}, agentId={}, platformType={}",
                            channel.channelId(), binding.getAgentId(), binding.getPlatformType());
                }
            } catch (Exception e) {
                log.warn("IM 通道注册失败: agentId={}, platformType={}, error={}",
                        binding.getAgentId(), binding.getPlatformType(), e.getMessage());
            }
        }
    }

    /**
     * 根据 Agent-IM 绑定创建 Channel 实例。
     * Channel ID = agent_{agentId}_{platformType}，defaultAgentId = binding.getAgentId()。
     */
    @SuppressWarnings("unchecked")
    private Channel createChannel(AgentImBinding binding) {
        String channelId = "agent_" + binding.getAgentId() + "_" + binding.getPlatformType();
        Map<String, String> extra = parseExtraConfig(binding.getExtraConfig());

        var routing = ChannelConfig.builder(channelId)
                .defaultAgentId(String.valueOf(binding.getAgentId()))
                .build();

        // 默认使用 WebSocket 长连接；仅当显式设置 connectionMode=webhook 时使用 HTTP 回调
        boolean useWebSocket = !"webhook".equalsIgnoreCase(extra.get("connectionMode"));

        return switch (binding.getPlatformType()) {
            case "feishu" -> {
                Map<String, Object> feishuProps = Map.of(
                        "appId", binding.getAppId(),
                        "appSecret", binding.getAppSecret(),
                        "apiBase", extra.getOrDefault("apiBase", "https://open.feishu.cn")
                );
                if (useWebSocket) {
                    yield FeishuWsChannel.fromProperties(channelId, routing, feishuProps);
                }
                yield FeishuChannel.fromProperties(channelId, routing, Map.of(
                        "appId", binding.getAppId(),
                        "appSecret", binding.getAppSecret(),
                        "encryptKey", extra.getOrDefault("encryptKey", ""),
                        "verificationToken", binding.getToken() != null ? binding.getToken() : "",
                        "apiBase", extra.getOrDefault("apiBase", "https://open.feishu.cn"),
                        "callbackPath", extra.getOrDefault("callbackPath",
                                "/api/channels/feishu/" + channelId + "/callback")
                ));
            }
            case "dingtalk" -> DingTalkChannel.fromProperties(channelId, routing, Map.of(
                    "appKey", binding.getAppId(),
                    "appSecret", binding.getAppSecret(),
                    "robotCode", extra.getOrDefault("robotCode", ""),
                    "apiBase", extra.getOrDefault("apiBase", "https://api.dingtalk.com")
            ));
            case "wecom" -> {
                if (useWebSocket) {
                    yield WeComWsChannel.fromProperties(channelId, routing, Map.of(
                            "botId", binding.getPlatformAgentId() != null ? binding.getPlatformAgentId() : "",
                            "secret", binding.getAppSecret() != null ? binding.getAppSecret() : "",
                            "corpId", binding.getCorpId() != null ? binding.getCorpId() : "",
                            "agentId", binding.getPlatformAgentId() != null ? binding.getPlatformAgentId() : "0",
                            "apiBase", extra.getOrDefault("apiBase", "https://qyapi.weixin.qq.com")
                    ));
                }
                yield WeComChannel.fromProperties(channelId, routing, Map.of(
                        "corpId", binding.getCorpId() != null ? binding.getCorpId() : "",
                        "agentId", binding.getPlatformAgentId() != null ? binding.getPlatformAgentId() : "0",
                        "secret", binding.getAppSecret(),
                        "token", binding.getToken() != null ? binding.getToken() : "",
                        "encodingAesKey", binding.getEncodingAESKey() != null ? binding.getEncodingAESKey() : "",
                        "apiBase", extra.getOrDefault("apiBase", "https://qyapi.weixin.qq.com"),
                        "callbackPath", extra.getOrDefault("callbackPath",
                                "/api/channels/wecom/" + channelId + "/callback")
                ));
            }
            default -> {
                log.warn("不支持的平台类型: {}", binding.getPlatformType());
                yield null;
            }
        };
    }

    @SuppressWarnings("unchecked")
    private Map<String, String> parseExtraConfig(String extraConfig) {
        if (extraConfig == null || extraConfig.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(extraConfig, Map.class);
        } catch (Exception e) {
            return Map.of();
        }
    }

    public HarnessGateway getGateway() {
        return gateway;
    }

    public ChannelManager getChannelManager() {
        return channelManager;
    }

    public List<String> getRegisteredChannelIds() {
        return channelManager.channelIds();
    }

    /**
     * 热刷新通道配置 — 重新读取 DB 并注册所有绑定通道和 Agent。
     */
    public void refreshChannels() {
        log.info("热刷新 IM 通道配置...");
        channelManager.stopAll();
        channelManager = new ChannelManager();
        gateway = HarnessGateway.create(channelManager);
        registerChannelsFromDb();
        registerAgentsWithGateway();
        channelManager.initAll(gateway);
        channelManager.startAll();
        log.info("IM 通道配置刷新完成: 已注册 {} 个通道", channelManager.channelIds().size());
    }

    /**
     * 测试平台级 IM 配置的连通性（兼容 OpenImChannelConfig）。
     */
    public Map<String, Object> testConnection(OpenImChannelConfig config) {
        Map<String, Object> result = new java.util.HashMap<>();
        String platformType = config.getPlatformType();
        Map<String, String> extra = parseExtraConfig(config.getExtraConfig());
        String apiBase = extra.getOrDefault("apiBase", switch (platformType) {
            case "feishu" -> "https://open.feishu.cn";
            case "dingtalk" -> "https://api.dingtalk.com";
            case "wecom" -> "https://qyapi.weixin.qq.com";
            default -> "";
        });

        try {
            switch (platformType) {
                case "feishu" -> {
                    if (config.getAppId() == null || config.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "openPlatform.config.notConfigured");
                        return result;
                    }
                    var provider = new FeishuAccessTokenProvider(apiBase, config.getAppId(), config.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "openPlatform.config.feishuConnected");
                }
                case "dingtalk" -> {
                    if (config.getAppId() == null || config.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "openPlatform.config.notConfigured");
                        return result;
                    }
                    var provider = new DingTalkAccessTokenProvider(apiBase, config.getAppId(), config.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "openPlatform.config.dingtalkConnected");
                }
                case "wecom" -> {
                    if (config.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "openPlatform.config.notConfigured");
                        return result;
                    }
                    String corpId = config.getCorpId() != null ? config.getCorpId() : "";
                    var provider = new WeComAccessTokenProvider(apiBase, corpId, config.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "openPlatform.config.wecomConnected");
                }
                default -> {
                    result.put("success", false);
                    result.put("message", "openPlatform.config.unknownPlatform");
                }
            }
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg != null && msg.contains("timeout")) {
                result.put("success", false);
                result.put("message", "连接超时");
                return result;
            }
            result.put("success", false);
            result.put("message", e.getMessage() != null ? e.getMessage() : "连接失败");
        }
        return result;
    }

    public Map<String, Object> testConnection(AgentImBinding binding) {
        Map<String, Object> result = new java.util.HashMap<>();
        String platformType = binding.getPlatformType();
        Map<String, String> extra = parseExtraConfig(binding.getExtraConfig());
        String apiBase = extra.getOrDefault("apiBase", switch (platformType) {
            case "feishu" -> "https://open.feishu.cn";
            case "dingtalk" -> "https://api.dingtalk.com";
            case "wecom" -> "https://qyapi.weixin.qq.com";
            default -> "";
        });

        try {
            switch (platformType) {
                case "feishu" -> {
                    if (binding.getAppId() == null || binding.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "agentImBinding.notConfigured");
                        return result;
                    }
                    var provider = new FeishuAccessTokenProvider(apiBase, binding.getAppId(), binding.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "agentImBinding.feishuConnected");
                }
                case "dingtalk" -> {
                    if (binding.getAppId() == null || binding.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "agentImBinding.notConfigured");
                        return result;
                    }
                    var provider = new DingTalkAccessTokenProvider(apiBase, binding.getAppId(), binding.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "agentImBinding.dingtalkConnected");
                }
                case "wecom" -> {
                    if (binding.getCorpId() == null || binding.getAppSecret() == null) {
                        result.put("success", false);
                        result.put("message", "agentImBinding.notConfigured");
                        return result;
                    }
                    var provider = new WeComAccessTokenProvider(apiBase, binding.getCorpId(), binding.getAppSecret());
                    provider.token().block(Duration.ofSeconds(10));
                    result.put("success", true);
                    result.put("message", "agentImBinding.wecomConnected");
                }
                default -> {
                    result.put("success", false);
                    result.put("message", "agentImBinding.unknownPlatform");
                }
            }
        } catch (Exception e) {
            String msg = e.getMessage();
            if (msg != null && msg.contains("timeout")) {
                result.put("success", false);
                result.put("message", "连接超时");
                return result;
            }
            result.put("success", false);
            result.put("message", e.getMessage() != null ? e.getMessage() : "连接失败");
        }
        return result;
    }

    @PreDestroy
    public void shutdown() {
        if (channelManager != null) {
            channelManager.stopAll();
            log.info("Agent Channel Gateway 已关闭");
        }
    }
}
