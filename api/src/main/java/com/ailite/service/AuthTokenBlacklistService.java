package com.ailite.service;

public interface AuthTokenBlacklistService {

    void blacklist(String token);

    boolean isBlacklisted(String token);
}
