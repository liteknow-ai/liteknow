package com.ailite.service.impl;

import com.ailite.mapper.*;
import com.ailite.model.entity.*;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class SkillServiceImpl extends ServiceImpl<SkillMapper, Skill> implements SkillService {

    private final SkillMapper skillMapper;
    private final SkillStatsMapper statsMapper;
    private final SkillToolMapper skillToolMapper;
    private final SkillVersionMapper versionMapper;
    private final McpMyToolMapper myToolMapper;
    private final ObjectMapper objectMapper;
    private final SkillStorageService skillStorageService;

    // ========== 基础 CRUD ==========

    @Override
    public IPage<Skill> getList(String keyword, String category, String state, Page<Skill> page) {
        LambdaQueryWrapper<Skill> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(Skill::getName, keyword)
                    .or().like(Skill::getDisplayName, keyword)
                    .or().like(Skill::getDescription, keyword));
        }
        if (category != null && !category.isBlank()) {
            wrapper.eq(Skill::getCategory, category);
        }
        if (state != null && !state.isBlank()) {
            wrapper.eq(Skill::getState, state);
        }
        wrapper.orderByDesc(Skill::getPinned).orderByDesc(Skill::getUpdatedAt);
        IPage<Skill> result = skillMapper.selectPage(page, wrapper);

        // 填充统计副表数据
        for (Skill skill : result.getRecords()) {
            SkillStats stats = statsMapper.selectOne(
                    new LambdaQueryWrapper<SkillStats>().eq(SkillStats::getSkillId, skill.getId()));
            skill.setStats(stats);
        }
        return result;
    }

    @Override
    public Skill getDetail(Long id) {
        Skill skill = skillMapper.selectById(id);
        if (skill == null) {
            throw new IllegalArgumentException("Skill不存在: " + id);
        }
        skill.setStats(statsMapper.selectOne(
                new LambdaQueryWrapper<SkillStats>().eq(SkillStats::getSkillId, id)));
        return skill;
    }

    @Override
    @Transactional
    public Skill createSkill(Skill skill) {
        // 检查 name 唯一性
        Long count = skillMapper.selectCount(
                new LambdaQueryWrapper<Skill>().eq(Skill::getName, skill.getName()));
        if (count > 0) {
            throw new IllegalArgumentException("Skill名称已存在: " + skill.getName());
        }

        skill.setId(null);
        skill.setState("draft");
        skill.setVersion(1);
        skillMapper.insert(skill);

        // 创建统计记录
        SkillStats stats = new SkillStats();
        stats.setSkillId(skill.getId());
        stats.setUseCount(0);
        stats.setSuccessCount(0);
        statsMapper.insert(stats);

        // 创建初始版本快照
        createSnapshot(skill, "初始创建");

        log.info("Skill created: id={}, name={}", skill.getId(), skill.getName());
        return skill;
    }

    @Override
    @Transactional
    public Skill updateSkill(Skill skill) {
        Skill existing = skillMapper.selectById(skill.getId());
        if (existing == null) {
            throw new IllegalArgumentException("Skill不存在: " + skill.getId());
        }

        // 检查 name 是否被占用
        if (skill.getName() != null && !skill.getName().equals(existing.getName())) {
            Long count = skillMapper.selectCount(
                    new LambdaQueryWrapper<Skill>()
                            .eq(Skill::getName, skill.getName())
                            .ne(Skill::getId, skill.getId()));
            if (count > 0) {
                throw new IllegalArgumentException("Skill名称已存在: " + skill.getName());
            }
        }

        skill.setVersion(existing.getVersion() + 1);
        skillMapper.updateById(skill);

        // 创建版本快照
        Skill updated = skillMapper.selectById(skill.getId());
        createSnapshot(updated, skill.getChangelog());

        return updated;
    }

    @Override
    @Transactional
    public void deleteSkill(Long id) {
        Skill skill = getExistingSkill(id);

        // 清理工作区文件
        skillStorageService.deleteSkillDir(id);
        // 清理对象存储中的原始包
        skillStorageService.deleteOriginalPackage(skill.getId());

        // 删除 DB 关联数据
        skillToolMapper.delete(new LambdaQueryWrapper<SkillTool>()
                .eq(SkillTool::getSkillId, id));
        versionMapper.delete(new LambdaQueryWrapper<SkillVersion>()
                .eq(SkillVersion::getSkillId, id));
        statsMapper.delete(new LambdaQueryWrapper<SkillStats>()
                .eq(SkillStats::getSkillId, id));
        skillMapper.deleteById(id);

        log.info("Skill 已删除: id={}, name={}", id, skill.getName());
    }

    // ========== 状态管理 ==========

    @Override
    @Transactional
    public void publish(Long id, String changelog) {
        Skill skill = getExistingSkill(id);
        skill.setState("published");
        skill.setChangelog(changelog);
        skillMapper.updateById(skill);
        createSnapshot(skill, changelog != null ? changelog : "发布");
        log.info("Skill published: id={}", id);
    }

    @Override
    @Transactional
    public void archive(Long id, String reason) {
        Skill skill = getExistingSkill(id);
        skill.setState("archived");
        skill.setArchivedAt(LocalDateTime.now());
        skill.setArchiveReason(reason);
        skillMapper.updateById(skill);
        log.info("Skill archived: id={}, reason={}", id, reason);
    }

    @Override
    @Transactional
    public void markStale(Long id) {
        Skill skill = getExistingSkill(id);
        skill.setState("stale");
        skill.setStaleAt(LocalDateTime.now());
        skillMapper.updateById(skill);
    }

    @Override
    @Transactional
    public void unpin(Long id) {
        Skill skill = getExistingSkill(id);
        skill.setPinned(0);
        skillMapper.updateById(skill);
    }

    // ========== 工具关联 ==========

    @Override
    @Transactional
    public void bindTools(Long skillId, List<Long> toolIds) {
        getExistingSkill(skillId);

        // 清除旧关联
        skillToolMapper.delete(new LambdaQueryWrapper<SkillTool>()
                .eq(SkillTool::getSkillId, skillId));

        // 建立新关联
        for (int i = 0; i < toolIds.size(); i++) {
            SkillTool st = new SkillTool();
            st.setSkillId(skillId);
            st.setToolId(toolIds.get(i));
            st.setSortOrder(i);
            st.setIsRequired(0);
            skillToolMapper.insert(st);
        }
        log.info("Tools bound to skill: skillId={}, toolCount={}", skillId, toolIds.size());
    }

    @Override
    @Transactional
    public void unbindTool(Long skillId, Long toolId) {
        skillToolMapper.delete(new LambdaQueryWrapper<SkillTool>()
                .eq(SkillTool::getSkillId, skillId)
                .eq(SkillTool::getToolId, toolId));
    }

    @Override
    public List<SkillTool> getBoundTools(Long skillId) {
        return skillToolMapper.selectList(new LambdaQueryWrapper<SkillTool>()
                .eq(SkillTool::getSkillId, skillId)
                .orderByAsc(SkillTool::getSortOrder));
    }

    // ========== Agent 绑定（已废弃，迁移到 SkillBindingService） ==========
    // 旧 mcp_agent_skill 表已在 V075 DROP，bindAgent/unbindAgent/getBoundAgents/getSkillsByAgent
    // 不再在 SkillService 提供。请改走 SkillBindingService 的 install/uninstall/listEffective。

    // ========== 版本管理 ==========

    @Override
    public List<SkillVersion> getVersions(Long skillId) {
        getExistingSkill(skillId);
        return versionMapper.selectList(new LambdaQueryWrapper<SkillVersion>()
                .eq(SkillVersion::getSkillId, skillId)
                .orderByDesc(SkillVersion::getVersion));
    }

    @Override
    @Transactional
    public void rollback(Long skillId, Integer version) {
        Skill current = getExistingSkill(skillId);
        SkillVersion snapshot = versionMapper.selectOne(
                new LambdaQueryWrapper<SkillVersion>()
                        .eq(SkillVersion::getSkillId, skillId)
                        .eq(SkillVersion::getVersion, version));
        if (snapshot == null) {
            throw new IllegalArgumentException("版本不存在: " + version);
        }

        try {
            Skill snapshotData = objectMapper.readValue(snapshot.getSnapshotJson(), Skill.class);
            snapshotData.setId(skillId);
            snapshotData.setVersion(current.getVersion() + 1);
            skillMapper.updateById(snapshotData);
            createSnapshot(snapshotData, "回滚到 v" + version);
            log.info("Skill rolled back: id={}, from_v={}, to_v={}", skillId, current.getVersion(), version);
        } catch (Exception e) {
            throw new RuntimeException("回滚失败: " + e.getMessage(), e);
        }
    }

    // ========== 自学习 ==========

    @Override
    @Transactional
    public void autoPromoteDraft() {
        List<Skill> drafts = skillMapper.selectList(
                new LambdaQueryWrapper<Skill>()
                        .eq(Skill::getState, "draft")
                        .eq(Skill::getProvenance, "agent"));
        int promoted = 0;
        for (Skill skill : drafts) {
            try {
                SkillStats stats = statsMapper.selectOne(
                        new LambdaQueryWrapper<SkillStats>()
                                .eq(SkillStats::getSkillId, skill.getId()));
                if (stats == null || stats.getUseCount() == null || stats.getUseCount() < 20) {
                    continue; // 数据不足
                }
                BigDecimal rate = stats.getSuccessRate();
                if (rate != null && rate.doubleValue() >= 85.0) {
                    skill.setState("published");
                    skill.setChangelog("系统自动发布（成功率 " + rate.doubleValue() + "%）");
                    skillMapper.updateById(skill);
                    createSnapshot(skill, skill.getChangelog());
                    promoted++;
                    log.info("Skill 自动发布: id={}, name={}, rate={}%", skill.getId(), skill.getName(), rate.doubleValue());
                }
            } catch (Exception e) {
                log.warn("Skill 自动发布失败: id={}", skill.getId(), e);
            }
        }
        log.info("autoPromoteDraft 完成: drafts={}, promoted={}", drafts.size(), promoted);
    }

    // ========== 统计 ==========

    @Override
    @Transactional
    public void recordCall(Long skillId, boolean success, long durationMs) {
        SkillStats stats = statsMapper.selectOne(
                new LambdaQueryWrapper<SkillStats>().eq(SkillStats::getSkillId, skillId));
        if (stats == null) return;

        stats.setUseCount(stats.getUseCount() != null ? stats.getUseCount() + 1 : 1);
        if (success) {
            stats.setSuccessCount(stats.getSuccessCount() != null ? stats.getSuccessCount() + 1 : 1);
        }
        stats.setLastUsedAt(LocalDateTime.now());
        statsMapper.updateById(stats);
    }

    // ========== 私有方法 ==========

    private Skill getExistingSkill(Long id) {
        Skill skill = skillMapper.selectById(id);
        if (skill == null) {
            throw new IllegalArgumentException("Skill不存在: " + id);
        }
        return skill;
    }

    private void createSnapshot(Skill skill, String changelog) {
        try {
            // 清除循环引用和非持久化字段
            skill.setStats(null);

            SkillVersion sv = new SkillVersion();
            sv.setSkillId(skill.getId());
            sv.setVersion(skill.getVersion() != null ? skill.getVersion() : 1);
            sv.setSnapshotJson(objectMapper.writeValueAsString(skill));
            sv.setChangelog(changelog);
            versionMapper.insert(sv);
        } catch (Exception e) {
            log.warn("创建 Skill 版本快照失败: {}", e.getMessage());
        }
    }
}
