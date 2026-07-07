package com.ailite.service.impl;

import com.ailite.common.ResultCode;
import com.ailite.common.exception.BusinessException;
import com.ailite.dto.EffectiveSkill;
import com.ailite.mapper.AiEmployeeMapper;
import com.ailite.mapper.SkillBindingMapper;
import com.ailite.mapper.SkillInstallLogMapper;
import com.ailite.mapper.SkillMapper;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillBinding;
import com.ailite.model.entity.SkillInstallLog;
import com.ailite.service.SkillBindingService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class SkillBindingServiceImpl extends ServiceImpl<SkillBindingMapper, SkillBinding>
        implements SkillBindingService {

    private final SkillBindingMapper bindingMapper;
    private final SkillInstallLogMapper logMapper;
    private final SkillMapper skillMapper;
    private final AiEmployeeMapper aiEmployeeMapper;
    private final ObjectMapper objectMapper;

    private static final int PERSONAL_MAX_PER_USER = 10;

    // ==================== install / uninstall / config ====================

    @Override
    @Transactional
    public SkillBinding install(Long skillId, String provenance, Long userId, String configJson, Long operatedBy) {
        if (skillId == null) throw BusinessException.paramMissing("skillId");
        if (provenance == null || (!provenance.equals("enterprise") && !provenance.equals("personal"))) {
            throw BusinessException.paramError("provenance 必须为 enterprise / personal");
        }
        if ("personal".equals(provenance) && userId == null) {
            throw BusinessException.paramMissing("userId");
        }

        // Skill 必须存在且已发布
        Skill skill = skillMapper.selectById(skillId);
        if (skill == null) throw BusinessException.notFound("skill", skillId);
        if (!"published".equals(skill.getState())) {
            throw new BusinessException(ResultCode.STATUS_INVALID, "技能未发布，无法安装");
        }

        // 唯一性校验（DB UNIQUE 已兜底，但仍提前检查给出友好错误）
        LambdaQueryWrapper<SkillBinding> dupCheck = new LambdaQueryWrapper<SkillBinding>()
                .eq(SkillBinding::getSkillId, skillId)
                .eq(SkillBinding::getProvenance, provenance);
        if ("personal".equals(provenance)) {
            dupCheck.eq(SkillBinding::getUserId, userId);
        } else {
            dupCheck.isNull(SkillBinding::getUserId);
        }
        if (bindingMapper.selectCount(dupCheck) > 0) {
            throw new BusinessException(ResultCode.DUPLICATE_NAME, "该 Skill 已绑定到此目标");
        }

        // personal 配额
        if ("personal".equals(provenance)) {
            Long count = bindingMapper.selectCount(new LambdaQueryWrapper<SkillBinding>()
                    .eq(SkillBinding::getProvenance, "personal")
                    .eq(SkillBinding::getUserId, userId));
            if (count >= PERSONAL_MAX_PER_USER) {
                throw new BusinessException(ResultCode.RESOURCE_IN_USE,
                        "个人技能安装上限已达 " + PERSONAL_MAX_PER_USER + " 个");
            }
        }

        SkillBinding binding = new SkillBinding();
        binding.setSkillId(skillId);
        binding.setProvenance(provenance);
        binding.setUserId("personal".equals(provenance) ? userId : null);
        binding.setConfigJson(configJson);
        binding.setIsEnabled(1);
        binding.setCreatedBy(operatedBy);
        bindingMapper.insert(binding);

        // 更新 skill 安装次数
        skill.setInstallCount((skill.getInstallCount() != null ? skill.getInstallCount() : 0) + 1);
        skillMapper.updateById(skill);

        writeLog(skillId, provenance, userId, "install", "pending", null, operatedBy);
        log.info("Skill installed: skillId={}, provenance={}, userId={}, by={}", skillId, provenance, userId, operatedBy);
        return binding;
    }

    @Override
    @Transactional
    public void uninstall(Long bindingId, Long operatedBy) {
        SkillBinding binding = bindingMapper.selectById(bindingId);
        if (binding == null) throw BusinessException.notFound("binding", bindingId);

        bindingMapper.deleteById(bindingId);

        // 安装次数 -1
        Skill skill = skillMapper.selectById(binding.getSkillId());
        if (skill != null && skill.getInstallCount() != null && skill.getInstallCount() > 0) {
            skill.setInstallCount(skill.getInstallCount() - 1);
            skillMapper.updateById(skill);
        }

        writeLog(binding.getSkillId(), binding.getProvenance(), binding.getUserId(),
                "uninstall", "pending", null, operatedBy);
        log.info("Skill uninstalled: bindingId={}, by={}", bindingId, operatedBy);
    }

    @Override
    @Transactional
    public SkillBinding updateConfig(Long bindingId, String configJson, Long operatedBy) {
        SkillBinding binding = bindingMapper.selectById(bindingId);
        if (binding == null) throw BusinessException.notFound("binding", bindingId);

        binding.setConfigJson(configJson);
        bindingMapper.updateById(binding);

        writeLog(binding.getSkillId(), binding.getProvenance(), binding.getUserId(),
                "config_change", "pending", configJson, operatedBy);
        return binding;
    }

    // ==================== list ====================

    @Override
    public List<SkillBinding> listInstalled(String provenance, Long userId) {
        LambdaQueryWrapper<SkillBinding> w = new LambdaQueryWrapper<>();
        if (provenance != null && !provenance.isBlank()) {
            w.eq(SkillBinding::getProvenance, provenance);
        }
        if (userId != null) {
            w.eq(SkillBinding::getUserId, userId);
        }
        w.orderByDesc(SkillBinding::getCreatedAt);
        return bindingMapper.selectList(w);
    }

    @Override
    public List<EffectiveSkill> listEffectiveByUser(Long userId) {
        if (userId == null) return List.of();

        List<SkillBinding> enterprise = bindingMapper.selectEnterprise();
        List<SkillBinding> personal = bindingMapper.selectPersonalByUserId(userId);

        // 按 skillId 合并（personal 覆盖 enterprise）
        Map<Long, SkillBinding> merged = new LinkedHashMap<>();
        for (SkillBinding b : enterprise) merged.put(b.getSkillId(), b);
        for (SkillBinding b : personal) {
            SkillBinding ent = merged.get(b.getSkillId());
            if (ent == null) {
                merged.put(b.getSkillId(), b);
            } else {
                ent.setConfigJson(mergeConfig(ent.getConfigJson(), b.getConfigJson()));
                // personal 覆盖标记
                merged.put(b.getSkillId(), ent);  // 实际生效的 config 已合并到 ent
            }
        }

        if (merged.isEmpty()) return List.of();

        List<Long> skillIds = new ArrayList<>(merged.keySet());
        Map<Long, Skill> skillMap = skillMapper.selectBatchIds(skillIds).stream()
                .filter(s -> "published".equals(s.getState()))
                .collect(Collectors.toMap(Skill::getId, s -> s));

        List<EffectiveSkill> result = new ArrayList<>();
        for (SkillBinding b : merged.values()) {
            Skill s = skillMap.get(b.getSkillId());
            if (s == null) continue;
            boolean isPersonal = "personal".equals(b.getProvenance())
                    || personal.stream().anyMatch(p -> p.getSkillId().equals(b.getSkillId()));
            String sourceLabel = isPersonal ? "个人技能" : "企业技能";
            Map<String, Object> configMap = parseConfig(b.getConfigJson());
            result.add(new EffectiveSkill(
                    s.getId(),
                    s.getName(),
                    s.getDisplayName(),
                    s.getDescription(),
                    s.getCategory(),
                    s.getIcon(),
                    isPersonal ? "personal" : "enterprise",
                    sourceLabel,
                    configMap,
                    isPersonal,
                    isPersonal
            ));
        }
        return result;
    }

    @Override
    public List<Skill> listEffectiveByAgent(Long agentId) {
        if (agentId == null) return List.of();
        AiEmployee emp = aiEmployeeMapper.selectById(agentId);
        if (emp == null) return List.of();
        Long userId = emp.getCreatorId();
        if (userId == null) return List.of();

        List<EffectiveSkill> effective = listEffectiveByUser(userId);
        if (effective.isEmpty()) return List.of();

        List<Long> skillIds = effective.stream().map(EffectiveSkill::skillId).toList();
        return skillMapper.selectBatchIds(skillIds);
    }

    // ==================== 审核 ====================

    @Override
    @Transactional
    public SkillInstallLog submitReview(Long bindingId, String reason, Long operatedBy) {
        SkillBinding binding = bindingMapper.selectById(bindingId);
        if (binding == null) throw BusinessException.notFound("binding", bindingId);
        if (!"personal".equals(binding.getProvenance())) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "仅 personal 绑定可提交升级审核");
        }

        SkillInstallLog logEntry = new SkillInstallLog();
        logEntry.setSkillId(binding.getSkillId());
        logEntry.setProvenance("personal");
        logEntry.setUserId(binding.getUserId());
        logEntry.setAction("submit_review");
        logEntry.setStatus("pending");
        logEntry.setDetail(reason);
        logEntry.setOperatedBy(operatedBy);
        logMapper.insert(logEntry);

        log.info("Skill submit-review: bindingId={}, logId={}, by={}", bindingId, logEntry.getId(), operatedBy);
        return logEntry;
    }

    @Override
    @Transactional
    public SkillInstallLog approveReview(Long logId, Long reviewerId, String comment) {
        SkillInstallLog logEntry = loadPendingReview(logId);

        // 新建 enterprise binding（保留原 personal binding）
        SkillBinding enterpriseBinding = new SkillBinding();
        enterpriseBinding.setSkillId(logEntry.getSkillId());
        enterpriseBinding.setProvenance("enterprise");
        enterpriseBinding.setUserId(null);
        enterpriseBinding.setIsEnabled(1);
        enterpriseBinding.setCreatedBy(reviewerId);
        bindingMapper.insert(enterpriseBinding);

        logEntry.setStatus("approved");
        logEntry.setReviewComment(comment);
        logEntry.setReviewerId(reviewerId);
        logEntry.setReviewedAt(LocalDateTime.now());
        logMapper.updateById(logEntry);

        // 更新 skill install_count
        Skill skill = skillMapper.selectById(logEntry.getSkillId());
        if (skill != null) {
            skill.setInstallCount((skill.getInstallCount() != null ? skill.getInstallCount() : 0) + 1);
            skillMapper.updateById(skill);
        }

        log.info("Skill review approved: logId={}, reviewer={}", logId, reviewerId);
        return logEntry;
    }

    @Override
    @Transactional
    public SkillInstallLog rejectReview(Long logId, Long reviewerId, String comment) {
        SkillInstallLog logEntry = loadPendingReview(logId);

        logEntry.setStatus("rejected");
        logEntry.setReviewComment(comment);
        logEntry.setReviewerId(reviewerId);
        logEntry.setReviewedAt(LocalDateTime.now());
        logMapper.updateById(logEntry);

        log.info("Skill review rejected: logId={}, reviewer={}", logId, reviewerId);
        return logEntry;
    }

    @Override
    public List<SkillInstallLog> listReviewRequests(String status) {
        LambdaQueryWrapper<SkillInstallLog> w = new LambdaQueryWrapper<SkillInstallLog>()
                .eq(SkillInstallLog::getAction, "submit_review");
        if (status != null && !status.isBlank()) {
            w.eq(SkillInstallLog::getStatus, status);
        }
        w.orderByDesc(SkillInstallLog::getCreatedAt);
        return logMapper.selectList(w);
    }

    // ==================== 私有 ====================

    private SkillInstallLog loadPendingReview(Long logId) {
        SkillInstallLog logEntry = logMapper.selectById(logId);
        if (logEntry == null) throw BusinessException.notFound("review_log", logId);
        if (!"submit_review".equals(logEntry.getAction())) {
            throw new BusinessException(ResultCode.PARAM_ERROR, "日志不是审核请求");
        }
        if (!"pending".equals(logEntry.getStatus())) {
            throw new BusinessException(ResultCode.STATUS_INVALID, "审核已处理，不可重复");
        }
        return logEntry;
    }

    private void writeLog(Long skillId, String provenance, Long userId, String action,
                          String status, String detail, Long operatedBy) {
        SkillInstallLog entry = new SkillInstallLog();
        entry.setSkillId(skillId);
        entry.setProvenance(provenance);
        entry.setUserId(userId);
        entry.setAction(action);
        entry.setStatus(status);
        entry.setDetail(detail);
        entry.setOperatedBy(operatedBy);
        logMapper.insert(entry);
    }

    @SuppressWarnings("unchecked")
    private String mergeConfig(String enterpriseConfig, String personalConfig) {
        if (personalConfig == null || personalConfig.isBlank()) return enterpriseConfig;
        if (enterpriseConfig == null || enterpriseConfig.isBlank()) return personalConfig;
        try {
            Map<String, Object> base = objectMapper.readValue(enterpriseConfig, Map.class);
            Map<String, Object> patch = objectMapper.readValue(personalConfig, Map.class);
            base.putAll(patch);
            return objectMapper.writeValueAsString(base);
        } catch (Exception e) {
            log.warn("合并 config_json 失败，回退用 personal: {}", e.getMessage());
            return personalConfig;
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseConfig(String configJson) {
        if (configJson == null || configJson.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(configJson, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            log.warn("解析 config_json 失败: {}", e.getMessage());
            return Map.of();
        }
    }
}
