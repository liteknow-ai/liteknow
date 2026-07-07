package com.ailite.dto;

import java.util.List;

/**
 * Claw 技能上传结果。
 */
public record ClawUploadResult(
        List<String> imported,
        int count,
        boolean enabled,
        List<ConflictInfo> conflicts
) {
    public record ConflictInfo(String reason, String skillName, String suggestedName) {}
}
