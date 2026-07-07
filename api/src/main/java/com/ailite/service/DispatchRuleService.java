package com.ailite.service;

import com.ailite.harness.intent.IntentResult;
import com.ailite.model.entity.DispatchRule;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

/**
 * 路由规则服务。
 * <p>
 * 提供规则的增删改查（继承 IService）以及基于 IntentResult 的规则匹配。
 */
public interface DispatchRuleService extends IService<DispatchRule> {

    /**
     * 根据意图识别结果匹配路由规则。
     * <p>
     * 匹配逻辑：按 priority 降序遍历启用的规则，依次尝试：
     * 1. 精确匹配（domain+scenario）
     * 2. Domain 匹配（仅匹配 domain）
     * 3. Fallback 降级规则
     *
     * @param domain   意图 domain
     * @param scenario 意图 scenario
     * @return 匹配到的第一条规则，无匹配返回 null
     */
    DispatchRule match(String domain, String scenario);

    /**
     * 获取所有启用中的规则（按 priority 降序）。
     */
    List<DispatchRule> getActiveRules();
}
