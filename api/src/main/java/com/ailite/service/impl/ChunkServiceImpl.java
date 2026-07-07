package com.ailite.service.impl;

import com.ailite.service.ChunkService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Token 估算服务实现
 *
 * 注意：文本分块已完全由 ai-service 处理。
 * 此实现仅提供 Token 估算功能，用于数据库统计。
 */
@Slf4j
@Service
public class ChunkServiceImpl implements ChunkService {

    @Override
    public int estimateTokens(String text) {
        if (text == null || text.isEmpty()) return 0;

        int chineseChars = 0;
        for (char c : text.toCharArray()) {
            // 中文 Unicode 范围
            if (c >= 0x4E00 && c <= 0x9FFF) {
                chineseChars++;
            }
        }

        int nonChineseChars = text.length() - chineseChars;
        // 中文约 1.5 字符/token，英文约 4 字符/token
        return (int) Math.ceil(chineseChars / 1.5 + nonChineseChars / 4.0);
    }
}