package com.ailite.service;

import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillTool;
import com.ailite.model.entity.SkillVersion;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface SkillService extends IService<Skill> {

    // ========== 基础 CRUD ==========

    IPage<Skill> getList(String keyword, String category, String state, Page<Skill> page);

    Skill getDetail(Long id);

    Skill createSkill(Skill skill);

    Skill updateSkill(Skill skill);

    /** 删除技能：清理工作区文件 + 对象存储 + DB */
    void deleteSkill(Long id);

    // ========== 状态管理 ==========

    void publish(Long id, String changelog);

    void archive(Long id, String reason);

    void markStale(Long id);

    void unpin(Long id);

    // ========== 工具关联 ==========

    void bindTools(Long skillId, List<Long> toolIds);

    void unbindTool(Long skillId, Long toolId);

    List<SkillTool> getBoundTools(Long skillId);

    // ========== Agent 绑定（已废弃，迁移到 SkillBindingService） ==========
    // 旧 mcp_agent_skill 表已在 V075 DROP，bindAgent/unbindAgent/getBoundAgents/getSkillsByAgent
    // 不再在 SkillService 提供。请改走 SkillBindingService 的 install/uninstall/listEffective。

    // ========== 版本管理 ==========

    List<SkillVersion> getVersions(Long skillId);

    void rollback(Long skillId, Integer version);

    // ========== 统计 ==========

    void recordCall(Long skillId, boolean success, long durationMs);

    // ========== 自学习 ==========

    /** 自动提升表现优异的 draft 状态 Skill 为 published */
    void autoPromoteDraft();
}
