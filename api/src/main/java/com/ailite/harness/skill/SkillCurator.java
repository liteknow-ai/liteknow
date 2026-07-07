package com.ailite.harness.skill;

import com.ailite.mapper.SkillMapper;
import com.ailite.mapper.SkillStatsMapper;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillStats;
import com.ailite.service.SkillService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Skill 后台守护（Curator）
 * <p>
 * 定期检查所有已发布的 Skill，执行生命周期管理：
 * - 闲置 30 天 → stale 标记
 * - 成功率 < 80% → 告警
 * - stale 90 天 → 归档
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillCurator {

    private final SkillMapper skillMapper;
    private final SkillStatsMapper skillStatsMapper;
    private final SkillService skillService;

    @Scheduled(cron = "0 0 3 * * ?")
    public void curatorRound() {
        log.info("SkillCurator 开始执行生命周期检查");

        // 自学习：自动提升表现优异的 draft Skill
        try {
            skillService.autoPromoteDraft();
        } catch (Exception e) {
            log.warn("autoPromoteDraft 执行失败（不影响后续检查）", e);
        }

        List<Skill> publishedSkills = skillMapper.selectList(
                new LambdaQueryWrapper<Skill>()
                        .eq(Skill::getState, "published"));

        for (Skill skill : publishedSkills) {
            if (Boolean.TRUE.equals(skill.getPinned()) || skill.getPinned() == 1) continue;

            SkillStats stats = skillStatsMapper.selectOne(
                    new LambdaQueryWrapper<SkillStats>()
                            .eq(SkillStats::getSkillId, skill.getId()));
            if (stats == null) continue;

            // 1. 闲置检测 → stale
            if (isIdle(stats)) {
                backupSnapshot(skill);

                skill.setState("stale");
                skill.setStaleAt(LocalDateTime.now());
                skill.setChangelog("系统自动标记为过时（" + calcIdleDays(stats) + "天未使用）");
                skillMapper.updateById(skill);

                log.warn("Skill 已标记为过时: id={}, name={}, idleDays={}",
                        skill.getId(), skill.getName(), calcIdleDays(stats));
                continue;
            }

            // 2. 成功率检测 → 告警日志
            if (isLowSuccessRate(stats)) {
                log.warn("Skill 成功率偏低: id={}, name={}, rate={}%",
                        skill.getId(), skill.getName(), stats.getSuccessRate());
            }
        }

        // 3. stale → archive
        List<Skill> staleSkills = skillMapper.selectList(
                new LambdaQueryWrapper<Skill>()
                        .eq(Skill::getState, "stale"));
        for (Skill skill : staleSkills) {
            if (Boolean.TRUE.equals(skill.getPinned()) || skill.getPinned() == 1) continue;
            if (isLongStale(skill)) {
                backupSnapshot(skill);
                skill.setState("archived");
                skill.setArchivedAt(LocalDateTime.now());
                skill.setArchiveReason("系统自动归档（stale超过90天）");
                skillMapper.updateById(skill);

                log.info("Skill 已自动归档: id={}, name={}", skill.getId(), skill.getName());
            }
        }
    }

    private boolean isIdle(SkillStats stats) {
        return stats.getLastUsedAt() != null && calcIdleDays(stats) > 30;
    }

    private long calcIdleDays(SkillStats stats) {
        return Duration.between(stats.getLastUsedAt(), LocalDateTime.now()).toDays();
    }

    private boolean isLowSuccessRate(SkillStats stats) {
        if (stats.getUseCount() == null || stats.getUseCount() <= 10) return false;
        BigDecimal rate = stats.getSuccessRate();
        return rate != null && rate.doubleValue() < 80.0;
    }

    private boolean isLongStale(Skill skill) {
        return skill.getStaleAt() != null
                && Duration.between(skill.getStaleAt(), LocalDateTime.now()).toDays() > 90;
    }

    private void backupSnapshot(Skill skill) {
        try {
            skill.setSnapshotBackup(com.alibaba.fastjson2.JSON.toJSONString(skill));
        } catch (Exception e) {
            log.error("备份 Skill 快照失败: id={}", skill.getId(), e);
        }
    }
}
