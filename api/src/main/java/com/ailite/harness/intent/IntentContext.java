package com.ailite.harness.intent;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 会话级意图上下文（内存缓存，5 轮窗口）。
 */
@Slf4j
@Component
public class IntentContext {

    private static final int MAX_WINDOW = 5;
    private final Map<String, IntentResult[]> sessions = new ConcurrentHashMap<>();

    public void push(String sessionId, IntentResult result) {
        IntentResult[] window = sessions.computeIfAbsent(sessionId, k -> new IntentResult[MAX_WINDOW]);
        synchronized (window) {
            System.arraycopy(window, 0, window, 1, MAX_WINDOW - 1);
            window[0] = result;
        }
    }

    public IntentResult[] getWindow(String sessionId) {
        return sessions.getOrDefault(sessionId, new IntentResult[0]);
    }

    public void clear(String sessionId) {
        sessions.remove(sessionId);
    }
}
