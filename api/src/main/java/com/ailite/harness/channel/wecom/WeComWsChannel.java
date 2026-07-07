package com.ailite.harness.channel.wecom;

import com.fasterxml.jackson.databind.JsonNode;
import io.agentscope.core.message.Msg;
import io.agentscope.core.message.MsgRole;
import io.agentscope.extensions.channel.common.BotLoopGuard;
import io.agentscope.extensions.channel.common.IdempotencyStore;
import io.agentscope.extensions.channel.wecom.WeComAccessTokenProvider;
import io.agentscope.extensions.channel.wecom.WeComOutboundClient;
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
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/**
 * WeCom (企业微信) WebSocket stream channel — uses WeCom's official WebSocket bot protocol
 * ({@code wss://openws.work.weixin.qq.com}) instead of HTTP callbacks.
 * <p>
 * WeCom provides a WebSocket API for bot messages but no official Java SDK, so this channel
 * uses {@link WeComWsStreamClient} (custom WS implementation following the DingTalk pattern)
 * for inbound events and replies, and {@link WeComOutboundClient} from AgentScope for
 * proactive outbound pushes.
 * <p>
 * Inbound: {@link WeComWsStreamClient} dispatches {@code aibot_msg_callback} frames to
 * {@link #onInboundPayload}, which deduplicates by {@code msgid}, extracts text content,
 * runs the bot-loop guard, and dispatches through the gateway. Replies are sent back through
 * the same WS connection via {@link WeComWsStreamClient#sendReply}.
 * <p>
 * Outbound (proactive): uses {@link WeComOutboundClient} (HTTP-based) from AgentScope.
 */
public final class WeComWsChannel implements Channel {

    private static final Logger log = LoggerFactory.getLogger(WeComWsChannel.class);

    public static final String TYPE = "wecom-ws";

    private final String channelId;
    private final ChannelConfig config;
    private final ChannelRouter router;
    private final IdempotencyStore idempotency;
    private final BotLoopGuard botLoopGuard;
    private WeComWsStreamClient wsClient;
    private final WeComOutboundClient outboundClient;

    private volatile Gateway gateway;

    /** Maps peerKey → latest msgId for reply routing via the WS connection. */
    private final ConcurrentHashMap<String, String> latestMsgIds = new ConcurrentHashMap<>();

    private WeComWsChannel(
            String channelId,
            ChannelConfig config,
            ChannelRouter router,
            IdempotencyStore idempotency,
            BotLoopGuard botLoopGuard,
            WeComWsStreamClient wsClient,
            WeComOutboundClient outboundClient) {
        this.channelId = Objects.requireNonNull(channelId, "channelId");
        this.config = Objects.requireNonNull(config, "config");
        this.router = Objects.requireNonNull(router, "router");
        this.idempotency = Objects.requireNonNull(idempotency, "idempotency");
        this.botLoopGuard = Objects.requireNonNull(botLoopGuard, "botLoopGuard");
        this.wsClient = Objects.requireNonNull(wsClient, "wsClient");
        this.outboundClient = Objects.requireNonNull(outboundClient, "outboundClient");
    }

    /**
     * Factory method — creates a WeCom WS channel from a properties map.
     *
     * @param channelId    channel ID (agent_{agentId}_wecom)
     * @param routing      routing configuration
     * @param rawProperties provider-specific properties (botId/bot_id, secret, corpId, etc.)
     * @return a new WeComWsChannel instance
     */
    public static WeComWsChannel fromProperties(
            String channelId, ChannelConfig routing, Map<String, Object> rawProperties) {
        Map<String, Object> p = rawProperties != null ? rawProperties : Map.of();
        String botId = str(p, "botId", str(p, "bot_id", ""));
        String secret = str(p, "secret", "");
        if (botId.isBlank() || secret.isBlank()) {
            throw new IllegalArgumentException(
                    "WeCom WS channel requires botId (bot_id) and secret");
        }

        // Outbound uses AgentScope's HTTP-based WeComOutboundClient
        String apiBase = str(p, "apiBase", "https://qyapi.weixin.qq.com");
        String corpId = str(p, "corpId", "");
        String agentId = str(p, "agentId", "0");
        var tokenProvider = corpId.isBlank()
                ? null
                : new WeComAccessTokenProvider(apiBase, corpId, secret);
        WeComOutboundClient outbound = tokenProvider != null
                ? new WeComOutboundClient(apiBase, tokenProvider, Integer.parseInt(agentId))
                : null; // outbound via WS reply only

        // Build WS stream client with inbound + event callbacks
        WeComWsChannel channel = new WeComWsChannel(
                channelId, routing,
                new ChannelRouter(routing.defaultAgentId()),
                new IdempotencyStore(),
                new BotLoopGuard(),
                null, // wsClient — set below after channel is constructed
                outbound);
        channel.wsClient = new WeComWsStreamClient(
                botId, secret, channel::onInboundPayload, channel::onEventPayload);
        return channel;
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
        wsClient.start();
        log.info("WeCom WS channel '{}' started", channelId);
    }

    @Override
    public void stop() {
        wsClient.stop();
        log.info("WeCom WS channel '{}' stopped", channelId);
    }

    @Override
    public Mono<Msg> dispatch(InboundMessage message) {
        Objects.requireNonNull(message, "message");
        Gateway g = gateway;
        if (g == null) {
            return Mono.error(new IllegalStateException(
                    "WeComWsChannel '" + channelId + "' has no gateway"));
        }
        RouteResult route = router.resolveRoute(config, message);
        return g.run(route.context(), message.messages(), route.outboundAddress())
                .flatMap(reply -> sendReply(message, route.outboundAddress(), reply)
                        .thenReturn(reply));
    }

    @Override
    public void deliver(OutboundAddress address, List<Msg> messages) {
        if (messages == null || messages.isEmpty()) return;
        if (outboundClient != null) {
            outboundClient.send(address, messages)
                    .doOnError(err ->
                            log.warn("WeCom WS channel '{}' deliver failed: {}",
                                    channelId, err.getMessage()))
                    .subscribe();
        } else {
            log.warn("WeCom WS channel '{}' cannot deliver (no HTTP outbound configured)",
                    channelId);
        }
    }

    // -----------------------------------------------------------------
    //  WS callbacks
    // -----------------------------------------------------------------

    /**
     * Called by {@link WeComWsStreamClient} when a {@code aibot_msg_callback} arrives.
     */
    private void onInboundPayload(JsonNode envelope) {
        JsonNode msg = envelope.path("msg");
        if (msg.isMissingNode()) return;

        // 1. Idempotency by msgid
        String msgId = msg.path("msgid").asText(null);
        if (msgId != null && !idempotency.firstSeen(channelId + "|" + msgId)) {
            log.debug("WeCom WS: duplicate msgId={} (channelId='{}')", msgId, channelId);
            return;
        }

        // 2. Only handle text messages
        String msgType = msg.path("msgtype").asText(null);
        if (!"text".equalsIgnoreCase(msgType)) return;

        // 3. Extract text content
        String text = msg.path("content").path("text").path("msg").asText(null);
        if (text == null || text.isBlank()) return;

        // 4. Determine peer
        String userId = msg.path("from").path("user_id").asText(null);
        String chatId = msg.path("room").path("chat_id").asText(null);

        Peer peer;
        String senderId;
        if (chatId != null && !chatId.isBlank()) {
            peer = new Peer(PeerKind.GROUP, chatId);
            senderId = userId != null ? userId : chatId;
        } else {
            String peerId = userId != null ? userId : "unknown";
            peer = new Peer(PeerKind.DIRECT, peerId);
            senderId = peerId;
        }

        // 5. Store msgId for reply routing
        if (msgId != null) {
            latestMsgIds.put(peer.key(), msgId);
        }

        // 6. Build InboundMessage
        Msg msgObj = Msg.builder().role(MsgRole.USER).name(senderId).textContent(text).build();
        InboundMessage inbound = InboundMessage.builder(channelId, peer, List.of(msgObj))
                .senderId(senderId)
                .build();

        // 7. Bot-loop guard
        if (!botLoopGuard.allow(inbound.peer().key())) {
            log.warn("WeCom WS: bot-loop guard tripped for peer='{}' (channelId='{}')",
                    inbound.peer().key(), channelId);
            return;
        }

        // 8. Dispatch
        dispatch(inbound)
                .doOnError(err ->
                        log.warn("WeCom WS channel '{}' dispatch failed: {}",
                                channelId, err.getMessage()))
                .subscribe();
    }

    /**
     * Called by {@link WeComWsStreamClient} when a {@code aibot_event_callback} arrives.
     * Currently only logged; can be extended for custom workflows.
     */
    private void onEventPayload(JsonNode envelope) {
        String event = envelope.path("event").asText(null);
        log.debug("WeCom WS channel '{}' event: {} data={}",
                channelId, event, envelope.path("data"));
    }

    // -----------------------------------------------------------------
    //  Reply helpers
    // -----------------------------------------------------------------

    private Mono<Void> sendReply(InboundMessage inbound, OutboundAddress address, Msg reply) {
        if (reply == null) return Mono.empty();

        // Prefer WS reply (sendReply over the same WS connection)
        String peerKey = inbound.peer().key();
        String msgId = latestMsgIds.get(peerKey);
        if (msgId != null) {
            String text = reply.getTextContent();
            if (text != null && !text.isBlank()) {
                wsClient.sendReply(msgId, text);
                return Mono.empty();
            }
        }

        // Fallback to HTTP outbound
        if (outboundClient != null) {
            return outboundClient.send(address, List.of(reply))
                    .doOnError(err ->
                            log.warn("WeCom WS channel '{}' reply send failed: {}",
                                    channelId, err.getMessage()));
        }
        return Mono.empty();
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
