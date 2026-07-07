package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.model.entity.AiModelConfig;
import com.ailite.service.ModelConfigService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 面向终端用户的模型查询 Controller（无需 sys:config 权限）。
 * <p>
 * 供 Claw 前端选择模型时使用，仅暴露启用的模型基本信息。
 */
@Slf4j
@RestController
@RequestMapping("/ai/models")
@RequiredArgsConstructor
public class AiModelController {

    private final ModelConfigService modelConfigService;

    /**
     * 获取所有已启用的模型列表（供终端用户选择）。
     */
    @GetMapping("/enabled")
    public Result<List<ModelSelectVO>> getEnabledModels() {
        List<AiModelConfig> enabledModels = modelConfigService.list(
                new LambdaQueryWrapper<AiModelConfig>()
                        .eq(AiModelConfig::getEnabled, true)
                        .orderByAsc(AiModelConfig::getSortOrder)
                        .orderByDesc(AiModelConfig::getCreatedAt)
        );

        List<ModelSelectVO> models = enabledModels.stream()
                .map(config -> new ModelSelectVO(
                        config.getId().toString(),
                        config.getName(),
                        config.getType(),
                        config.getProvider(),
                        config.getModelName(),
                        Boolean.TRUE.equals(config.getIsDefault())
                ))
                .toList();

        log.debug("查询已启用模型列表: count={}", models.size());
        return Result.success(models);
    }

    /**
     * 模型选择 VO — 仅暴露前端选择所需的最小字段。
     */
    public record ModelSelectVO(
            String id,
            String name,
            String type,
            String provider,
            String modelName,
            boolean isDefault
    ) {}
}
