package com.ailite.harness.channel.feishu;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lark.oapi.event.EventDispatcher;
import com.lark.oapi.service.im.ImService;
import com.lark.oapi.service.im.v1.model.P2MessageReceiveV1;
import com.lark.oapi.ws.Client;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.MsgRole;
import io.agentscope.extensions.channel.common.BotLoopGuard;
import io.agentscope.extensions.channel.common.IdempotencyStore;
import io.agentscope.extensions.channel.feishu.FeishuOutboundClient;
import io.agentscope.harness.agent.gateway.Gateway;
import io.agentscope.harness.agent.gateway.channel.Channel;
import io.agentscope.harness.agent.gateway.channel.ChannelConfig;
import io.agentscope.harness.agent.gateway.channel.ChannelRouter;
import io.agentscope.harness.agent.gateway.channel.InboundMessage;
import io.agentscope.harness.agent.gateway.channel.OutboundAddress;
import io.agentscope.harness.agent.gateway.channel.Peer;
import io.agentscope.harness.agent.gateway.channel.PeerKind;
import io.agentscope.harness.agent.gateway.channel.RouteResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Executors;

/**
 * Feishu (飞书) WebSocket stream channel — uses the official larksuite oapi-sdk's
 * {@link Client} + {@link EventDispatcher} for WebSocket long-connection event subscription.
 * <p>
 * Unlike {@code FeishuChannel} which relies on HTTP callback (needs public URL / ngrok),
 * this channel uses the Feishu SDK's built-in WS client to receive events via
 * {@code POST /open-apis/ws/v1/event} automatically — no public URL required.
 * <p>
 * Inbound: {@link EventDispatcher} routes {@code im.message.receive_v1} events to
 * {@link #onMessageReceived}, which deduplicates by {@code event_id}, extracts text content,
 * runs the bot-loop guard, and dispatches through the gateway.
 * <p>
 * Outbound: reuses {@link FeishuOutboundClient} from AgentScope (HTTP-based).
 */
public final class FeishuWsChannel implements Channel {

    private static final Logger log = LoggerFactory.getLogger(FeishuWsChannel.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    public static final String TYPE = "feishu-ws";

    private final String channelId;
    private final ChannelConfig config;
    private final ChannelRouter router;
    private final FeishuOutboundClient outboundClient;
    private final IdempotencyStore idempotency;
    private final BotLoopGuard botLoopGuard;
    private final String appId;
    private final String appSecret;

    private volatile Gateway gateway;
    private Client wsClient;

    private FeishuWsChannel(
            String channelId,
            ChannelConfig config,
            String appId,
            String appSecret,
            FeishuOutboundClient outboundClient,
            IdempotencyStore idempotency,
            BotLoopGuard botLoopGuard,
            ChannelRouter router) {
        this.channelId = Objects.requireNonNull(channelId, "channelId");
        this.config = Objects.requireNonNull(config, "config");
        this.appId = Objects.requireNonNull(appId, "appId");
        this.appSecret = Objects.requireNonNull(appSecret, "appSecret");
        this.outboundClient = Objects.requireNonNull(outboundClient, "outboundClient");
        this.idempotency = Objects.requireNonNull(idempotency, "idempotency");
        this.botLoopGuard = Objects.requireNonNull(botLoopGuard, "botLoopGuard");
        this.router = Objects.requireNonNull(router, "router");
    }

    /**
     * Factory method — creates a Feishu WS channel from a properties map.
     *
     * @param channelId    channel ID (agent_{agentId}_feishu)
     * @param routing      routing configuration
     * @param rawProperties provider-specific properties (appId, appSecret)
     * @return a new FeishuWsChannel instance
     */
    public static FeishuWsChannel fromProperties(
            String channelId, ChannelConfig routing, Map<String, Object> rawProperties) {
        Map<String, Object> p = rawProperties != null ? rawProperties : Map.of();
        String appId = str(p, "appId");
        String appSecret = str(p, "appSecret");
        if (appId == null || appSecret == null) {
            throw new IllegalArgumentException("Feishu WS channel requires appId and appSecret");
        }
        String apiBase = str(p, "apiBase", "https://open.feishu.cn");

        // Outbound uses the same HTTP-based FeishuOutboundClient from AgentScope
        var tokenProvider = new io.agentscope.extensions.channel.feishu.FeishuAccessTokenProvider(
                apiBase, appId, appSecret);
        FeishuOutboundClient outbound = new FeishuOutboundClient(apiBase, tokenProvider);

        return new FeishuWsChannel(
                channelId, routing, appId, appSecret, outbound,
                new IdempotencyStore(), new BotLoopGuard(),
                new ChannelRouter(routing.defaultAgentId()));
    }

    // -----------------------------------------------------------------
    //  Channel lifecycle
    // -----------------------------------------------------------------

    @Override
    public String channelId() { return channelId; }

    @Override
    public ChannelConfig config() { return config; }

    @Override
    public void init(Gateway gateway) {
        if (this.gateway == null) {
            this.gateway = Objects.requireNonNull(gateway, "gateway");
        }
    }

    @Override
    public void start() {
        // Build EventDispatcher — register the im.message.receive_v1 handler
        EventDispatcher eventHandler = EventDispatcher.newBuilder("", "")
                .onP2MessageReceiveV1(new ImService.P2MessageReceiveV1Handler() {
                    @Override
                    public void handle(P2MessageReceiveV1 event) {
                        onMessageReceived(event);
                    }
                })
                .build();

        wsClient = new Client.Builder(appId, appSecret)
                .eventHandler(eventHandler)
                .build();

        // The SDK's Client.start() blocks (it uses a CountDownLatch internally).
        // Run it on a daemon thread so it doesn't block Spring startup.
        Thread wsThread = new Thread(() -> {
            log.info("Feishu WS channel '{}' starting (SDK ws.Client)...", channelId);
            try {
                wsClient.start();
            } catch (Exception e) {
                log.error("Feishu WS channel '{}' SDK client exited with error: {}",
                        channelId, e.getMessage());
            }
        }, "feishu-ws-" + channelId);
        wsThread.setDaemon(true);
        wsThread.start();

        log.info("Feishu WS channel '{}' started: appId={}", channelId, appId);
    }

    @Override
    public void stop() {
        if (wsClient != null) {
            try {
                wsClient.close();
            } catch (Exception e) {
                log.warn("Feishu WS channel '{}' close error: {}", channelId, e.getMessage());
            }
        }
        log.info("Feishu WS channel '{}' stopped", channelId);
    }

    @Override
    public Mono<Msg> dispatch(InboundMessage message) {
        Objects.requireNonNull(message, "message");
        Gateway g = gateway;
        if (g == null) {
            return Mono.error(
                    new IllegalStateException("FeishuWsChannel '" + channelId + "' has no gateway"));
        }
        RouteResult route = router.resolveRoute(config, message);
        return g.run(route.context(), message.messages(), route.outboundAddress())
                .flatMap(reply -> sendReply(route.outboundAddress(), reply).thenReturn(reply));
    }

    @Override
    public void deliver(OutboundAddress address, List<Msg> messages) {
        if (messages == null || messages.isEmpty()) return;
        outboundClient.send(address, messages)
                .doOnError(err ->
                        log.warn("Feishu WS channel '{}' deliver failed: {}",
                                channelId, err.getMessage()))
                .subscribe();
    }

    // -----------------------------------------------------------------
    //  SDK event handler
    // -----------------------------------------------------------------

    private void onMessageReceived(P2MessageReceiveV1 event) {
        var eventBody = event.getEvent();
        if (eventBody == null) return;

        // 1. Extract event_id for idempotency
        String eventId = event.getHeader() != null ? event.getHeader().getEventId() : null;
        if (eventId != null && !idempotency.firstSeen(channelId + "|" + eventId)) {
            log.debug("Feishu WS: duplicate event_id={} (channelId='{}')", eventId, channelId);
            return;
        }

        // 2. Only handle text messages
        var message = eventBody.getMessage();
        if (message == null) return;
        String msgType = message.getMessageType();
        if (!"text".equalsIgnoreCase(msgType)) return;

        String chatType = message.getChatType();
        String chatId = message.getChatId();
        if (chatId == null || chatId.isBlank()) return;

        // 3. Parse text content from the JSON content field
        String contentJson = message.getContent();
        if (contentJson == null || contentJson.isBlank()) return;
        String text = parseTextContent(contentJson);
        if (text == null) return;

        // 4. Determine sender & peer
        var sender = eventBody.getSender();
        String senderId = sender != null && sender.getSenderId() != null
                ? sender.getSenderId().getOpenId() : chatId;

        PeerKind kind = "group".equalsIgnoreCase(chatType)
                ? PeerKind.GROUP : PeerKind.DIRECT;
        Peer peer = new Peer(kind, chatId);

        // 5. Build InboundMessage
        Msg msg = Msg.builder().role(MsgRole.USER).name(senderId).textContent(text).build();
        InboundMessage inbound = InboundMessage.builder(channelId, peer, List.of(msg))
                .senderId(senderId)
                .build();

        // 6. Bot-loop guard
        if (!botLoopGuard.allow(inbound.peer().key())) {
            log.warn("Feishu WS: bot-loop guard tripped for peer='{}' (channelId='{}')",
                    inbound.peer().key(), channelId);
            return;
        }

        // 7. Dispatch
        dispatch(inbound)
                .doOnError(err ->
                        log.warn("Feishu WS channel '{}' dispatch failed: {}",
                                channelId, err.getMessage()))
                .subscribe();
    }

    /**
     * Parses the Feishu message content JSON. Text message content format:
     * {@code {"text":"hello"}}.
     */
    private static String parseTextContent(String contentJson) {
        try {
            JsonNode node = MAPPER.readTree(contentJson);
            String text = node.path("text").asText(null);
            return text != null ? text.strip() : null;
        } catch (Exception e) {
            return null;
        }
    }

    // -----------------------------------------------------------------
    //  Helpers
    // -----------------------------------------------------------------

    private Mono<Void> sendReply(OutboundAddress address, Msg reply) {
        if (reply == null) return Mono.empty();
        return outboundClient.send(address, List.of(reply))
                .doOnError(err ->
                        log.warn("Feishu WS channel '{}' reply send failed: {}",
                                channelId, err.getMessage()));
    }

    private static String str(Map<String, Object> m, String key) {
        Object v = m.get(key);
        return v == null ? null : v.toString();
    }

    private static String str(Map<String, Object> m, String key, String fallback) {
        Object v = m.get(key);
        return v == null ? fallback : v.toString();
    }
}
