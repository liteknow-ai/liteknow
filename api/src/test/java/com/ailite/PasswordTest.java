package com.ailite;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

public class PasswordTest {
    public static void main(String[] args) {
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        String rawPassword = "CHANGE_ME_ADMIN_PASSWORD";
        String storedHash = "$2a$10$GB770r5sPAiDbB5ovzTaSe9H8XRSwpNHxv3d9AIYHvVQnVxHU91We";
        
        System.out.println("Raw password: " + rawPassword);
        System.out.println("Stored hash: " + storedHash);
        System.out.println("Matches: " + encoder.matches(rawPassword, storedHash));
        
        // 生成新的哈希值用于测试
        String newHash = encoder.encode(rawPassword);
        System.out.println("New hash for admin123: " + newHash);
        System.out.println("New hash matches: " + encoder.matches(rawPassword, newHash));
    }
}
