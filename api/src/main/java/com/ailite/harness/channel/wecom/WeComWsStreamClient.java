package com.ailite.harness.channel.wecom;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/**
 * WeCom (企业微信) WebSocket stream client — opens a long-lived WebSocket to the WeCom bot gateway
 * ({@code wss://openws.work.weixin.qq.com}) and dispatches inbound messages to a consumer.
 * Reconnects with exponential backoff on failure.
 *
 * <h2>WeCom Bot WS Protocol</h2>
 *
 * <ol>
 *   <li>Connect WebSocket to {@code wss://openws.work.weixin.qq.com}.
 *   <li>Send subscribe frame: {@code {"type":"aibot_subscribe","bot_id":"xxx","secret":"xxx"}}.
 *   <li>Server responds with {@code {"type":"aibot_subscribe_resp","code":0}} on success.
 *   <li>Message callbacks arrive as {@code {"type":"aibot_msg_callback","msg":{...}}}.
 *   <li>Send {@code {"type":"ping"}} heartbeat every 30 seconds.
 * </ol>
 *
 * <p>WeCom has no official Java SDK — this client implements the WS protocol directly,
 * following the same pattern as {@code DingTalkStreamClient} from AgentScope.
 */
public final class WeComWsStreamClient {

    private static final Logger log = LoggerFactory.getLogger(WeComWsStreamClient.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String WSS_URL = "wss://openws.work.weixin.qq.com";

    private static final Duration HEARTBEAT_INTERVAL = Duration.ofSeconds(30);

    private final String botId;
    private final String secret;
    private final Consumer<JsonNode> messageConsumer;
    private final Consumer<JsonNode> eventConsumer; // for aibot_event_callback

    private final ScheduledExecutorService scheduler =
            Executors.newSingleThreadScheduledExecutor(
                    r -> {
                        Thread t = new Thread(r, "wecom-ws-stream");
                        t.setDaemon(true);
                        return t;
                    });
    private final HttpClient httpClient =
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();

    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicReference<WebSocket> currentSocket = new AtomicReference<>();
    private final AtomicReference<ScheduledFuture<?>> reconnectTask = new AtomicReference<>();
    private final AtomicReference<ScheduledFuture<?>> heartbeatTask = new AtomicReference<>();
    private final StringBuilder partialFrame = new StringBuilder();

    private long backoffMs = 1_000L;
    private boolean subscribed = false;

    public WeComWsStreamClient(
            String botId,
            String secret,
            Consumer<JsonNode> messageConsumer,
            Consumer<JsonNode> eventConsumer) {
        this.botId = botId;
        this.secret = secret;
        this.messageConsumer = messageConsumer;
        this.eventConsumer = eventConsumer;
    }

    /** Starts the stream connection. Safe to call once. */
    public void start() {
        if (!running.compareAndSet(false, true)) {
            return;
        }
        scheduler.submit(this::connect);
    }

    /** Stops the stream connection and releases resources. */
    public void stop() {
        if (!running.compareAndSet(true, false)) {
            return;
        }
        ScheduledFuture<?> rt = reconnectTask.getAndSet(null);
        if (rt != null) rt.cancel(false);
        ScheduledFuture<?> ht = heartbeatTask.getAndSet(null);
        if (ht != null) ht.cancel(false);
        WebSocket s = currentSocket.getAndSet(null);
        if (s != null) {
            try { s.sendClose(WebSocket.NORMAL_CLOSURE, "shutdown"); } catch (Exception ignored) {}
            s.abort();
        }
        scheduler.shutdownNow();
    }

    private void connect() {
        if (!running.get()) return;

        try {
            httpClient
                    .newWebSocketBuilder()
                    .connectTimeout(Duration.ofSeconds(15))
                    .buildAsync(URI.create(WSS_URL), new Listener())
                    .whenComplete((ws, err) -> {
                        if (err != null) {
                            log.warn("WeCom WS connect failed: {} (reconnect in {}ms)",
                                    err.getMessage(), backoffMs);
                            scheduleReconnect();
                            return;
                        }
                        currentSocket.set(ws);
                        subscribed = false;
                        backoffMs = 1_000L;
                        log.info("WeCom WS connected: {}", WSS_URL);
                        sendSubscribe(ws);
                    });
        } catch (Exception e) {
            log.warn("WeCom WS build failed: {} (reconnect in {}ms)", e.getMessage(), backoffMs);
            scheduleReconnect();
        }
    }

    private void sendSubscribe(WebSocket ws) {
        try {
            ObjectNode sub = MAPPER.createObjectNode();
            sub.put("type", "aibot_subscribe");
            sub.put("bot_id", botId);
            sub.put("secret", secret);
            ws.sendText(MAPPER.writeValueAsString(sub), true);
            log.info("WeCom WS subscribe sent: botId={}", botId);
        } catch (Exception e) {
            log.warn("WeCom WS subscribe send failed: {}", e.getMessage());
        }
    }

    private void sendHeartbeat() {
        WebSocket ws = currentSocket.get();
        if (ws == null) return;
        try {
            ObjectNode ping = MAPPER.createObjectNode();
            ping.put("type", "ping");
            ws.sendText(MAPPER.writeValueAsString(ping), true);
        } catch (Exception e) {
            log.warn("WeCom WS heartbeat failed: {}", e.getMessage());
        }
    }

    private void scheduleReconnect() {
        if (!running.get()) return;
        long delay = backoffMs;
        backoffMs = Math.min(backoffMs * 2L, 60_000L);
        reconnectTask.set(scheduler.schedule(this::connect, delay, TimeUnit.MILLISECONDS));
    }

    private void handleFrame(String frameText) {
        JsonNode envelope;
        try {
            envelope = MAPPER.readTree(frameText);
        } catch (Exception e) {
            log.warn("WeCom WS: malformed frame: {}", e.getMessage());
            return;
        }

        String type = envelope.path("type").asText(null);
        if (type == null) return;

        switch (type) {
            case "aibot_subscribe_resp" -> {
                int code = envelope.path("code").asInt(-1);
                if (code == 0) {
                    subscribed = true;
                    log.info("WeCom WS subscribe success");
                    // Start heartbeat after successful subscription
                    heartbeatTask.set(scheduler.scheduleAtFixedRate(
                            this::sendHeartbeat,
                            HEARTBEAT_INTERVAL.toSeconds(),
                            HEARTBEAT_INTERVAL.toSeconds(),
                            TimeUnit.SECONDS));
                } else {
                    log.warn("WeCom WS subscribe failed: code={}, msg={}",
                            code, envelope.path("msg").asText());
                }
            }
            case "aibot_msg_callback" -> {
                if (messageConsumer != null) {
                    try {
                        messageConsumer.accept(envelope);
                    } catch (Exception e) {
                        log.warn("WeCom WS message handler error: {}", e.getMessage());
                    }
                }
            }
            case "aibot_event_callback" -> {
                if (eventConsumer != null) {
                    try {
                        eventConsumer.accept(envelope);
                    } catch (Exception e) {
                        log.warn("WeCom WS event handler error: {}", e.getMessage());
                    }
                }
            }
            case "pong" -> {
                // heartbeat response, nothing to do
            }
            case "aibot_respond_resp" -> {
                log.debug("WeCom WS respond response: code={}", envelope.path("code").asInt());
            }
            default -> log.debug("WeCom WS unknown frame type: {}", type);
        }
    }

    /** Sends a reply message through the WebSocket. */
    public void sendReply(String msgId, String text) {
        WebSocket ws = currentSocket.get();
        if (ws == null) return;
        try {
            ObjectNode content = MAPPER.createObjectNode();
            content.putObject("text").put("msg", text);

            ObjectNode reply = MAPPER.createObjectNode();
            reply.put("type", "aibot_respond_msg");
            reply.put("msgid", msgId);
            reply.set("content", content);
            ws.sendText(MAPPER.writeValueAsString(reply), true);
        } catch (Exception e) {
            log.warn("WeCom WS send reply failed: {}", e.getMessage());
        }
    }

    private final class Listener implements WebSocket.Listener {

        @Override
        public void onOpen(WebSocket webSocket) {
            webSocket.request(1);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            partialFrame.append(data);
            if (last) {
                String text = partialFrame.toString();
                partialFrame.setLength(0);
                handleFrame(text);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            log.info("WeCom WS: closed code={}, reason={}", statusCode, reason);
            currentSocket.compareAndSet(webSocket, null);
            partialFrame.setLength(0);
            subscribed = false;
            ScheduledFuture<?> ht = heartbeatTask.getAndSet(null);
            if (ht != null) ht.cancel(false);
            scheduleReconnect();
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            log.warn("WeCom WS: error: {}", error.getMessage());
            currentSocket.compareAndSet(webSocket, null);
            partialFrame.setLength(0);
            subscribed = false;
            ScheduledFuture<?> ht = heartbeatTask.getAndSet(null);
            if (ht != null) ht.cancel(false);
            scheduleReconnect();
        }
    }
}
