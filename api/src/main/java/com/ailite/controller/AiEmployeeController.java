package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiTeam;
import com.ailite.service.AiEmployeeService;
import com.ailite.service.AiTeamService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 数字员工岗位与团队绑定管理 API。
 * 员工 CRUD 见 AgentController，本控制器仅处理岗位分配和团队关联。
 */
@RestController
@RequestMapping("/ai/employees")
@RequiredArgsConstructor
@RequiresRole({"admin", "operator"})
@RequirePermission("skill")
public class AiEmployeeController {

    private final AiEmployeeService aiEmployeeService;
    private final AiTeamService aiTeamService;

    /**
     * 更新员工岗位绑定（null = 清除岗位）。
     */
    @PutMapping("/{id}/position")
    public Result<Void> updatePosition(@PathVariable Long id, @RequestBody PositionDTO body) {
        Long positionId = body.aiPositionId();
        if (positionId != null) {
            AiEmployee employee = aiEmployeeService.getDetail(id);
            employee.setAiPositionId(positionId);
            aiEmployeeService.update(id, employee);
        } else {
            aiEmployeeService.lambdaUpdate()
                    .eq(AiEmployee::getId, id)
                    .set(AiEmployee::getAiPositionId, null)
                    .update();
        }
        return Result.success();
    }

    /**
     * 获取员工关联的团队列表。
     * 搜索逻辑：解析所有 type=team 的团队的 teamConfig，查找包含此员工或其岗位引用的团队。
     */
    @GetMapping("/{id}/team-bindings")
    public Result<List<AiTeam>> getTeamBindings(@PathVariable Long id) {
        AiEmployee employee = aiEmployeeService.getDetail(id);
        List<AiTeam> allTeams = aiTeamService.lambdaQuery()
                .eq(AiTeam::getType, "team")
                .eq(AiTeam::getIsEnabled, 1)
                .orderByDesc(AiTeam::getCreatedAt)
                .list();

        List<AiTeam> boundTeams = allTeams.stream()
                .filter(team -> containsEmployee(team.getTeamConfig(), id, employee.getAiPositionId()))
                .collect(Collectors.toList());
        return Result.success(boundTeams);
    }

    /**
     * 判断 teamConfig JSON 中是否引用了指定员工或岗位。
     */
    public record PositionDTO(Long aiPositionId) {}

    private boolean containsEmployee(String teamConfig, Long employeeId, Long positionId) {
        if (teamConfig == null || teamConfig.isBlank()) return false;
        try {
            var config = com.alibaba.fastjson2.JSON.parseArray(teamConfig);
            for (int i = 0; i < config.size(); i++) {
                var member = config.getJSONObject(i);
                Long cfgAgentId = member.getLong("agentId");
                if (cfgAgentId != null && cfgAgentId.longValue() == employeeId) {
                    return true;
                }
                if (positionId != null) {
                    Long cfgTemplateId = member.getLong("templateId");
                    if (cfgTemplateId != null && cfgTemplateId.longValue() == positionId) {
                        return true;
                    }
                }
            }
        } catch (Exception e) {
            return false;
        }
        return false;
    }
}
