package com.ailite.dto;

import java.util.Map;

/**
 * 用户的有效 Skill（enterprise + personal 合并后）。
 * <p>
 * sourceLabel: 展示用——"企业技能" / "个人技能"
 * removable: 该绑定是否可由当前用户卸载（enterprise 仅管理员，personal 用户本人）
 * canSubmitForReview: 是否可提交升级企业级审核（仅 personal）
 */
public record EffectiveSkill(
        Long skillId,
        String name,
        String displayName,
        String description,
        String category,
        String icon,
        String provenance,
        String sourceLabel,
        Map<String, Object> config,
        boolean removable,
        boolean canSubmitForReview
) {}
