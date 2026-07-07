package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.model.entity.AiTeam;
import com.ailite.model.entity.ExpertTeamExecLog;
import com.ailite.harness.orchestration.TeamIntentMatcher;
import com.ailite.harness.orchestration.TemplateExecutor;
import com.ailite.service.AiTeamService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * AI 团队管理 API
 */
@RestController
@RequestMapping("/ai/teams")
@RequiredArgsConstructor
@RequiresRole({"admin", "operator"})
@RequirePermission("skill")
public class AiTeamController {

    private final AiTeamService aiTeamService;
    private final TemplateExecutor templateExecutor;
    private final TeamIntentMatcher intentMatcher;

    @GetMapping("/list")
    public Result<IPage<AiTeam>> list(
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return Result.success(aiTeamService.getList(type, category, page, size));
    }

    @GetMapping("/{id}")
    public Result<AiTeam> detail(@PathVariable Long id) {
        return Result.success(aiTeamService.getById(id));
    }

    @PostMapping
    public Result<AiTeam> create(@RequestBody AiTeam team) {
        if (team.getType() == null) {
            team.setType("template");
        }
        aiTeamService.save(team);
        return Result.success(team);
    }

    @PutMapping("/{id}")
    public Result<Void> update(@PathVariable Long id, @RequestBody AiTeam team) {
        team.setId(id);
        aiTeamService.updateById(team);
        return Result.success();
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable Long id) {
        aiTeamService.removeById(id);
        return Result.success();
    }

    /** 从模板创建团队 */
    @PostMapping("/from-template")
    public Result<AiTeam> createFromTemplate(@RequestBody Map<String, Object> body) {
        Long sourceTemplateId = Long.valueOf(body.get("sourceTemplateId").toString());
        String name = (String) body.get("name");
        String teamConfig = (String) body.get("teamConfig");
        AiTeam team = aiTeamService.createTeamFromTemplate(sourceTemplateId, name, teamConfig);
        return Result.success(team);
    }

    /** 更新团队的角色-员工绑定 */
    @PutMapping("/{id}/bindings")
    public Result<Void> updateBindings(@PathVariable Long id, @RequestBody Map<String, Long> roleEmployeeMap) {
        aiTeamService.updateBindings(id, roleEmployeeMap);
        return Result.success();
    }

    /** 获取团队执行解析状态 */
    @GetMapping("/{id}/resolution-status")
    public Result<List<Map<String, Object>>> resolutionStatus(@PathVariable Long id) {
        return Result.success(aiTeamService.getResolutionStatus(id));
    }

    @PostMapping("/{id}/execute")
    public Result<String> execute(@PathVariable Long id,
                                   @RequestParam Long agentId,
                                   @RequestParam String input,
                                   @RequestParam(required = false) String sessionId) {
        String result = templateExecutor.execute(id, agentId, input, sessionId);
        return Result.success(result);
    }

    @GetMapping("/match-intent")
    public Result<Map<String, String>> matchIntent(@RequestParam String input) {
        String category = intentMatcher.match(input);
        return Result.success(Map.of("category", category));
    }

    @GetMapping("/{id}/logs")
    public Result<List<ExpertTeamExecLog>> logs(@PathVariable Long id) {
        return Result.success(aiTeamService.getExecLogsBySession(String.valueOf(id)));
    }
}
