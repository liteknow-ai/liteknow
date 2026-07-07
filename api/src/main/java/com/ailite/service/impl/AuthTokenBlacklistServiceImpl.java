package com.ailite.service.impl;

import com.ailite.common.util.JwtUtil;
import com.ailite.service.AuthTokenBlacklistService;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;

@Service
@RequiredArgsConstructor
public class AuthTokenBlacklistServiceImpl implements AuthTokenBlacklistService {

    private final JwtUtil jwtUtil;
    private Cache<String, Boolean> blacklist;

    @PostConstruct
    public void init() {
        blacklist = Caffeine.newBuilder()
                .expireAfterWrite(Duration.ofMillis(jwtUtil.getExpirationMillis()))
                .maximumSize(100_000)
                .build();
    }

    @Override
    public void blacklist(String token) {
        if (!StringUtils.hasText(token)) {
            return;
        }
        blacklist.put(hash(token), true);
    }

    @Override
    public boolean isBlacklisted(String token) {
        return StringUtils.hasText(token) && Boolean.TRUE.equals(blacklist.getIfPresent(hash(token)));
    }

    private String hash(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 digest is unavailable", e);
        }
    }
}
