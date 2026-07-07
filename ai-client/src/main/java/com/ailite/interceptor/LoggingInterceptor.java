package com.ailite.interceptor;

import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRequest;
import org.springframework.http.client.ClientHttpRequestExecution;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.ClientHttpResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * 请求/响应调试日志拦截器，DEBUG 级别记录每次 RestTemplate 调用。
 * 敏感字段（apiKey）自动脱敏，响应体截断至 2000 字符避免日志泛滥。
 */
@Slf4j
public class LoggingInterceptor implements ClientHttpRequestInterceptor {

    private static final int BODY_LOG_LIMIT = 2000;
    private static final String SENSITIVE_FIELD = "apiKey";

    @Override
    public ClientHttpResponse intercept(HttpRequest request, byte[] body, ClientHttpRequestExecution execution) throws IOException{
        long start = System.currentTimeMillis();

        // 请求日志
        if (log.isDebugEnabled()) {
            String bodyStr = body.length > 0 ? maskSensitive(new String(body, java.nio.charset.StandardCharsets.UTF_8)) : "";
            if (bodyStr.length() > BODY_LOG_LIMIT) {
                bodyStr = bodyStr.substring(0, BODY_LOG_LIMIT) + "...(truncated " + body.length + " bytes)";
            }
            log.debug(">>>>> {} {}  headers={}  body={}",
                    request.getMethod(), request.getURI(), request.getHeaders(), bodyStr);
        }

        ClientHttpResponse response;
        try {
            response = execution.execute(request, body);
        } catch (IOException e) {
            long elapsed = System.currentTimeMillis() - start;
            log.debug("<<<<< {} {}  FAILED({}ms): {}",
                    request.getMethod(), request.getURI(), elapsed, e.getMessage());
            throw e;
        }

        long elapsed = System.currentTimeMillis() - start;

        if (log.isDebugEnabled()) {
            try {
                byte[] responseBytes = response.getBody().readAllBytes();
                String responseBody = new String(responseBytes, java.nio.charset.StandardCharsets.UTF_8);
                String maskedBody = maskSensitive(responseBody);
                if (maskedBody.length() > BODY_LOG_LIMIT) {
                    maskedBody = maskedBody.substring(0, BODY_LOG_LIMIT) + "...(truncated " + responseBody.length() + " bytes)";
                }
                log.debug("<<<<< {} {}  {} ({}ms)  body={}",
                        request.getMethod(), request.getURI(), response.getStatusCode(), elapsed, maskedBody);
                // 返回包装的 response，保留已读取的 body 供后续使用
                return new BufferedClientHttpResponse(response, responseBytes);
            } catch (Exception e) {
                String statusText;
                try {
                    statusText = response.getStatusCode().toString();
                } catch (Exception ex) {
                    statusText = "UNKNOWN";
                }
                log.debug("<<<<< {} {}  {} ({}ms)  (read body error: {})",
                        request.getMethod(), request.getURI(), statusText, elapsed, e.getMessage());
            }
        }

        return response;
    }

    private static String maskSensitive(String text) {
        if (text == null) return null;
        return text.replaceAll("\"" + SENSITIVE_FIELD + "\"\\s*:\\s*\"[^\"]+\"",
                "\"" + SENSITIVE_FIELD + "\":\"***\"");
    }

    /**
     * 包装 ClientHttpResponse，允许 body 被重复读取（日志消费后仍可被 RestTemplate 反序列化）
     */
    private static class BufferedClientHttpResponse implements ClientHttpResponse {

        private final ClientHttpResponse original;
        private final byte[] body;

        BufferedClientHttpResponse(ClientHttpResponse original, byte[] body) {
            this.original = original;
            this.body = body;
        }

        @Override
        public InputStream getBody() {
            return new ByteArrayInputStream(body);
        }

        @Override
        public HttpHeaders getHeaders() {
            return original.getHeaders();
        }

        @Override
        public org.springframework.http.HttpStatusCode getStatusCode() throws IOException {
            return original.getStatusCode();
        }

        /*@Override
        public int getRawStatusCode() throws IOException {
            return original.getRawStatusCode();
        }*/

        @Override
        public String getStatusText() throws IOException {
            return original.getStatusText();
        }

        @Override
        public void close() {
            original.close();
        }
    }
}