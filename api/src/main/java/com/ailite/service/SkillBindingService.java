package com.ailite.service;

import com.ailite.dto.EffectiveSkill;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillBinding;
import com.ailite.model.entity.SkillInstallLog;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

/**
 * Skill 两级绑定服务（企业/个人）。
 * <p>
 * 替代旧 mcp_agent_skill 的"装给专家"模型，改为"装给用户"。
 * enterprise: 全企业可用，user_id 为 NULL；personal: 仅指定用户可用。
 */
public interface SkillBindingService extends IService<SkillBinding> {

    /**
     * 安装技能。
     *
     * @param skillId    目标 Skill
     * @param provenance enterprise / personal
     * @param userId     personal 时必填，enterprise 时为 NULL
     * @param configJson 配置 JSON（可局部覆盖）
     * @param operatedBy 操作人 ID
     */
    SkillBinding install(Long skillId, String provenance, Long userId, String configJson, Long operatedBy);

    /**
     * 卸载技能（按 bindingId）。
     */
    void uninstall(Long bindingId, Long operatedBy);

    /**
     * 更新绑定配置。
     */
    SkillBinding updateConfig(Long bindingId, String configJson, Long operatedBy);

    /**
     * 查询安装列表（按 provenance / userId 过滤，均可为空）。
     */
    List<SkillBinding> listInstalled(String provenance, Long userId);

    /**
     * 查询用户的有效技能（enterprise + personal 合并，personal 覆盖 enterprise）。
     */
    List<EffectiveSkill> listEffectiveByUser(Long userId);

    /**
     * 兼容入口：通过 agentId 查其 creator 的 effective skills。
     * 返回 Skill 列表（保留旧 /skill/by-agent/{agentId} 端点语义）。
     */
    List<Skill> listEffectiveByAgent(Long agentId);

    /**
     * 提交 personal→enterprise 升级审核。
     */
    SkillInstallLog submitReview(Long bindingId, String reason, Long operatedBy);

    /**
     * 审核通过：新建 enterprise binding，保留原 personal binding。
     */
    SkillInstallLog approveReview(Long logId, Long reviewerId, String comment);

    /**
     * 审核拒绝：保留原 personal binding，记录拒绝意见。
     */
    SkillInstallLog rejectReview(Long logId, Long reviewerId, String comment);

    /**
     * 查询审核请求列表（按 status 过滤：pending/approved/rejected）。
     */
    List<SkillInstallLog> listReviewRequests(String status);
}
