package com.ailite.service.impl;

import com.ailite.mapper.DispatchRuleMapper;
import com.ailite.model.entity.DispatchRule;
import com.ailite.service.DispatchRuleService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class DispatchRuleServiceImpl extends ServiceImpl<DispatchRuleMapper, DispatchRule> implements DispatchRuleService {

    private final DispatchRuleMapper dispatchRuleMapper;

    @Override
    public DispatchRule match(String domain, String scenario) {
        List<DispatchRule> rules = getActiveRules();
        if (rules.isEmpty()) {
            log.debug("无启用的路由规则");
            return null;
        }

        DispatchRule matched = null;

        // 1. 精确匹配 domain + scenario
        if (domain != null && scenario != null) {
            matched = rules.stream()
                    .filter(r -> !r.getFallback())
                    .filter(r -> domain.equals(r.getDomain()) && scenario.equals(r.getScenario()))
                    .findFirst().orElse(null);
            if (matched != null) {
                log.debug("路由规则精确匹配: domain={}, scenario={} → targetType={}, targetId={}",
                        domain, scenario, matched.getTargetType(), matched.getTargetId());
                return matched;
            }
        }

        // 2. Domain 匹配（仅匹配 domain）
        if (domain != null) {
            matched = rules.stream()
                    .filter(r -> !r.getFallback())
                    .filter(r -> domain.equals(r.getDomain()) && r.getScenario() == null)
                    .findFirst().orElse(null);
            if (matched != null) {
                log.debug("路由规则 Domain 匹配: domain={} → targetType={}, targetId={}",
                        domain, matched.getTargetType(), matched.getTargetId());
                return matched;
            }
        }

        // 3. Fallback 降级匹配
        if (domain != null) {
            matched = rules.stream()
                    .filter(DispatchRule::getFallback)
                    .filter(r -> domain.equals(r.getDomain()))
                    .findFirst().orElse(null);
            if (matched != null) {
                log.debug("路由规则 Fallback 匹配: domain={} → targetType={}, targetId={}",
                        domain, matched.getTargetType(), matched.getTargetId());
                return matched;
            }
        }

        // 4. 无 domain 的 fallback
        matched = rules.stream()
                .filter(DispatchRule::getFallback)
                .filter(r -> r.getDomain() == null)
                .findFirst().orElse(null);
        if (matched != null) {
            log.debug("路由规则全局 Fallback 匹配 → targetType={}, targetId={}",
                    matched.getTargetType(), matched.getTargetId());
            return matched;
        }

        log.debug("路由规则未匹配: domain={}, scenario={}", domain, scenario);
        return null;
    }

    @Override
    public List<DispatchRule> getActiveRules() {
        return dispatchRuleMapper.selectList(
                new LambdaQueryWrapper<DispatchRule>()
                        .eq(DispatchRule::getStatus, "active")
                        .orderByDesc(DispatchRule::getPriority));
    }
}
