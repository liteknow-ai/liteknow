package com.ailite.eval;

import com.ailite.mapper.SkillEvalMapper;
import com.ailite.mapper.SkillMapper;
import com.ailite.mapper.SkillStatsMapper;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillEval;
import com.ailite.model.entity.SkillStats;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;

/**
 * 三合一体质检验收闭环
 * <p>
 * 召回测试发现问题 → Agent 自动调优 → 复测验证 → 效果评测 → 沉淀 Skill。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class QualityInspectionOrchestrator {

    private final SkillEvalMapper evalMapper;
    private final SkillMapper skillMapper;
    private final SkillStatsMapper skillStatsMapper;

    /**
     * 定期质检：每周日凌晨 2 点对所有已发布 Skill 进行自动评分。
     * 低分 Skill 会触发评测记录以便后续追踪。
     */
    @Scheduled(cron = "0 0 2 * * SUN")
    public void scheduledInspection() {
        log.info("QualityInspection 定期质检开始");
        List<Skill> published = skillMapper.selectList(
                new LambdaQueryWrapper<Skill>().eq(Skill::getState, "published"));
        int evaluated = 0;
        for (Skill skill : published) {
            try {
                SkillStats stats = skillStatsMapper.selectOne(
                        new LambdaQueryWrapper<SkillStats>()
                                .eq(SkillStats::getSkillId, skill.getId()));
                if (stats == null || stats.getUseCount() == null || stats.getUseCount() < 5) {
                    continue; // 数据不足，跳过
                }
                BigDecimal successRate = stats.getSuccessRate();
                if (successRate != null && successRate.doubleValue() < 70.0) {
                    SkillEval eval = new SkillEval();
                    eval.setSkillId(skill.getId());
                    eval.setEvalType("periodic");
                    eval.setAccuracyScore(successRate);
                    eval.setOverallScore(successRate);
                    eval.setIssues("{\"type\":\"low_success_rate\",\"rate\":" + successRate.doubleValue() + "}");
                    evalMapper.insert(eval);

                    stats.setLastEvalScore(successRate);
                    stats.setLastEvalId(eval.getId());
                    stats.setLastEvalAt(java.time.LocalDateTime.now());
                    skillStatsMapper.updateById(stats);
                    evaluated++;
                }
            } catch (Exception e) {
                log.warn("Skill 质检失败: id={}", skill.getId(), e);
            }
        }
        log.info("QualityInspection 定期质检完成: total={}, evaluated={}", published.size(), evaluated);
    }

    @Async
    public void onRecallTestCompleted(Long testId, RecallTestResult result) {
        if (result.overallAccuracy() != null && result.overallAccuracy().doubleValue() >= 90.0) {
            log.debug("质检达标，跳过调优: skillId={}, score={}", result.skillId(), result.overallAccuracy());
            return;
        }

        // 1. 创建评测记录
        SkillEval eval = new SkillEval();
        eval.setSkillId(result.skillId());
        eval.setEvalType("periodic");
        eval.setAccuracyScore(result.overallAccuracy());
        eval.setIssues(com.alibaba.fastjson2.JSON.toJSONString(result.issues()));
        eval.setOverallScore(result.overallAccuracy());
        evalMapper.insert(eval);

        // 2. 更新副表的最新评测得分
        try {
            SkillStats stats = skillStatsMapper.selectOne(
                    new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<SkillStats>()
                            .eq(SkillStats::getSkillId, result.skillId()));
            if (stats == null) {
                stats = new SkillStats();
                stats.setSkillId(result.skillId());
                stats.setUseCount(0);
                stats.setSuccessCount(0);
                skillStatsMapper.insert(stats);
            } else {
                stats.setLastEvalScore(result.overallAccuracy());
                stats.setLastEvalId(eval.getId());
                stats.setLastEvalAt(java.time.LocalDateTime.now());
                skillStatsMapper.updateById(stats);
            }
        } catch (Exception e) {
            log.warn("更新评测得分失败: skillId={}", result.skillId(), e);
        }

        // 3. 如果效果显著提升，触发 Skill 自迭代
        if (result.improvement() != null && result.improvement().doubleValue() > 15.0) {
            log.info("Skill 评测提升显著(improvement={}%)，建议触发自迭代: skillId={}",
                    result.improvement(), result.skillId());
        }
    }

    /**
     * 基于关键词的简单评分。
     */
    public BigDecimal keywordScore(String input, String expected) {
        if (input == null || expected == null) return BigDecimal.ZERO;
        String[] expectedKeywords = expected.toLowerCase().split("[\\s,，、]+");
        int matchCount = 0;
        for (String kw : expectedKeywords) {
            if (kw.length() < 2) continue;
            if (input.toLowerCase().contains(kw)) matchCount++;
        }
        return BigDecimal.valueOf(matchCount * 100.0 / Math.max(expectedKeywords.length, 1));
    }

    public record RecallTestResult(
            Long skillId,
            BigDecimal overallAccuracy,
            BigDecimal improvement,
            List<RecallIssue> issues) {}

    public record RecallIssue(
            String type,
            String description,
            String severity) {}
}
