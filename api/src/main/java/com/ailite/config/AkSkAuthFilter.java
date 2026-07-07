package com.ailite.config;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerExceptionResolver;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

/**
 * AK/SK 认证过滤器 — 验证服务间调用（Python AI 服务 → Java）的请求签名
 *
 * 签名范围：路径 + 时间戳 + 随机数（不对请求体签名）
 * 认证失败时抛出 BusinessException，由 GlobalExceptionHandler 统一处理。
 */
@Slf4j
@Component
@Order(1_000)
public class AkSkAuthFilter extends OncePerRequestFilter {

    private static final String HEADER_AK = "X-Ak";
    private static final String HEADER_TIMESTAMP = "X-Timestamp";
    private static final String HEADER_NONCE = "X-Nonce";
    private static final String HEADER_SIGN = "X-Sign";

    private static final long TIMESTAMP_WINDOW_MS = 300_000L;

    @Value("${ailite.auth.ak:liteknow-internal}")
    private String expectedAk;

    @Value("${ailite.auth.sk:dev-insecure-sk}")
    private String expectedSk;

    @Autowired
    @Qualifier("handlerExceptionResolver")
    private HandlerExceptionResolver exceptionResolver;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith("/api/callback/")
                && !path.startsWith("/api/storage/")
                && !path.startsWith("/api/model/active-configs");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String ak = request.getHeader(HEADER_AK);
        String timestamp = request.getHeader(HEADER_TIMESTAMP);
        String nonce = request.getHeader(HEADER_NONCE);
        String sign = request.getHeader(HEADER_SIGN);

        if (ak == null && timestamp == null && sign == null) {
            log.warn("[AkSk] 请求缺少AK/SK头，放行（兼容模式）: {} {}", request.getMethod(), request.getRequestURI());
            filterChain.doFilter(request, response);
            return;
        }

        try {
            if (ak == null || timestamp == null || nonce == null || sign == null) {
                throw new BusinessException(ResultCode.PARAM_MISSING, "AK/SK签名参数不完整");
            }
            if (!expectedAk.equals(ak)) {
                throw new BusinessException(ResultCode.UNAUTHORIZED, "AK无效");
            }

            long ts = Long.parseLong(timestamp);
            long now = System.currentTimeMillis();
            if (Math.abs(now - ts) > TIMESTAMP_WINDOW_MS) {
                log.warn("[AkSk] 时间戳超出窗口: ts={}, diff={}ms", ts, Math.abs(now - ts));
                throw new BusinessException(ResultCode.UNAUTHORIZED, "请求已过期");
            }

            String expectedSign = computeSignature(expectedSk, ak, timestamp, nonce,
                    request.getMethod(), request.getRequestURI());
            if (!expectedSign.equals(sign)) {
                log.warn("[AkSk] 签名不匹配: expected={}, actual={}", expectedSign, sign);
                throw new BusinessException(ResultCode.UNAUTHORIZED, "签名验证失败");
            }

            log.debug("[AkSk] 签名验证通过: {} {}", request.getMethod(), request.getRequestURI());
            filterChain.doFilter(request, response);

        } catch (BusinessException e) {
            response.setStatus(401);
            exceptionResolver.resolveException(request, response, null, e);
        }
    }

    /**
     * HMAC-SHA256 签名（路径+时间戳+随机数，不包含请求体）
     */
    public static String computeSignature(String sk, String ak, String timestamp,
                                          String nonce, String method, String path) {
        String signStr = ak + "\n" + timestamp + "\n" + nonce + "\n"
                + method.toUpperCase() + "\n" + path;
        return hmacSha256(sk, signStr);
    }

    public static String hmacSha256(String key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new RuntimeException("HMAC-SHA256 计算失败", e);
        }
    }
}
