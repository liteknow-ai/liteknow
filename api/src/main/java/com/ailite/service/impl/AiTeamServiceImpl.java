package com.ailite.service.impl;

import com.ailite.mapper.AiEmployeeMapper;
import com.ailite.mapper.ExpertTeamExecLogMapper;
import com.ailite.mapper.AiTeamMapper;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.ExpertTeamExecLog;
import com.ailite.model.entity.AiTeam;
import com.ailite.service.AiTeamService;
import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class AiTeamServiceImpl extends ServiceImpl<AiTeamMapper, AiTeam> implements AiTeamService {

    private final ExpertTeamExecLogMapper execLogMapper;
    private final AiEmployeeMapper employeeMapper;

    @Override
    public IPage<AiTeam> getList(String category, int page, int size) {
        return getList(null, category, page, size);
    }

    @Override
    public IPage<AiTeam> getList(String type, String category, int page, int size) {
        LambdaQueryWrapper<AiTeam> wrapper = new LambdaQueryWrapper<AiTeam>()
                .eq(AiTeam::getIsEnabled, 1);
        if (type != null && !type.isBlank()) {
            wrapper.eq(AiTeam::getType, type);
        }
        if (category != null && !category.isBlank()) {
            wrapper.eq(AiTeam::getCategory, category);
        }
        wrapper.orderByDesc(AiTeam::getUseCount);
        return page(new Page<>(page, size), wrapper);
    }

    @Override
    @Transactional
    public ExpertTeamExecLog createExecLog(Long teamId, Long agentId, String sessionId, String inputText) {
        ExpertTeamExecLog log = new ExpertTeamExecLog();
        log.setTeamId(teamId);
        log.setAgentId(agentId);
        log.setSessionId(sessionId);
        log.setInputText(inputText);
        log.setStatus("running");
        log.setStartedAt(LocalDateTime.now());
        execLogMapper.insert(log);
        return log;
    }

    @Override
    @Transactional
    public void completeExecLog(Long logId, String outputText, int durationMs) {
        completeExecLog(logId, outputText, durationMs, null);
    }

    @Override
    @Transactional
    public void completeExecLog(Long logId, String outputText, int durationMs, String expertBindings) {
        ExpertTeamExecLog log = execLogMapper.selectById(logId);
        if (log == null) return;
        log.setStatus("success");
        log.setOutputText(outputText);
        log.setDurationMs(durationMs);
        log.setExpertBindings(expertBindings);
        log.setCompletedAt(LocalDateTime.now());
        execLogMapper.updateById(log);
    }

    @Override
    @Transactional
    public void failExecLog(Long logId, String errorMessage, int durationMs) {
        ExpertTeamExecLog log = execLogMapper.selectById(logId);
        if (log == null) return;
        log.setStatus("failed");
        log.setErrorMessage(errorMessage);
        log.setDurationMs(durationMs);
        log.setCompletedAt(LocalDateTime.now());
        execLogMapper.updateById(log);
    }

    @Override
    public List<ExpertTeamExecLog> getExecLogsBySession(String sessionId) {
        return execLogMapper.selectList(
                new LambdaQueryWrapper<ExpertTeamExecLog>()
                        .eq(ExpertTeamExecLog::getSessionId, sessionId)
                        .orderByAsc(ExpertTeamExecLog::getCreatedAt));
    }

    @Override
    @Transactional
    public AiTeam createTeamFromTemplate(Long sourceTemplateId, String name, String teamConfig) {
        AiTeam template = getById(sourceTemplateId);
        if (template == null) {
            throw new IllegalArgumentException("模板不存在: " + sourceTemplateId);
        }

        AiTeam team = new AiTeam();
        team.setName(name != null ? name : template.getName() + "（副本）");
        team.setDescription(template.getDescription());
        team.setType("team");
        team.setSourceTemplateId(sourceTemplateId);
        team.setCategory(template.getCategory());
        team.setIcon(template.getIcon());
        team.setExecutionMode(template.getExecutionMode());
        team.setTeamConfig(stripPrompt(teamConfig != null ? teamConfig : template.getTeamConfig()));
        team.setIsEnabled(1);
        save(team);
        return team;
    }

    /** 从 teamConfig JSON 中移除 prompt 字段 */
    private String stripPrompt(String configStr) {
        if (configStr == null || configStr.isBlank()) return configStr;
        try {
            JSONArray arr = JSON.parseArray(configStr);
            for (int i = 0; i < arr.size(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                obj.remove("prompt");
            }
            return arr.toJSONString();
        } catch (Exception e) {
            log.warn("stripPrompt 解析失败: {}", e.getMessage());
            return configStr;
        }
    }

    @Override
    @Transactional
    public void updateBindings(Long teamId, Map<String, Long> roleEmployeeMap) {
        AiTeam team = getById(teamId);
        if (team == null) {
            throw new IllegalArgumentException("团队不存在: " + teamId);
        }

        String configStr = team.getTeamConfig();
        if (configStr == null || configStr.isBlank()) {
            throw new IllegalArgumentException("团队配置为空，无法更新绑定");
        }

        JSONArray config;
        try {
            config = JSON.parseArray(configStr);
        } catch (Exception e) {
            log.warn("解析 teamConfig 失败: {}", e.getMessage());
            throw new IllegalArgumentException("团队配置解析失败");
        }

        for (int i = 0; i < config.size(); i++) {
            JSONObject member = config.getJSONObject(i);
            String role = member.getString("role");
            if (role != null && roleEmployeeMap.containsKey(role)) {
                Long agentId = roleEmployeeMap.get(role);
                member.put("agentId", agentId);
            }
        }

        team.setTeamConfig(JSON.toJSONString(config));
        updateById(team);
    }

    @Override
    public List<Map<String, Object>> getResolutionStatus(Long teamId) {
        AiTeam team = getById(teamId);
        if (team == null) return List.of();

        String configStr = team.getTeamConfig();
        if (configStr == null || configStr.isBlank()) {
            return List.of();
        }

        JSONArray config;
        try {
            config = JSON.parseArray(configStr);
        } catch (Exception e) {
            log.warn("解析 teamConfig 失败: {}", e.getMessage());
            return List.of();
        }

        List<Map<String, Object>> result = new ArrayList<>();

        for (int i = 0; i < config.size(); i++) {
            JSONObject member = config.getJSONObject(i);
            Map<String, Object> status = new LinkedHashMap<>();
            String role = member.getString("role");
            status.put("role", role);
            status.put("order", member.getIntValue("order"));

            Long agentId = member.getLong("agentId");
            Long templateId = member.getLong("templateId");
            Long resolvedEmployeeId = null;
            String resolvedEmployeeName = null;
            String resolutionMethod = "fallback";

            if (agentId != null) {
                AiEmployee emp = employeeMapper.selectById(agentId);
                if (emp != null) {
                    resolvedEmployeeId = emp.getId();
                    resolvedEmployeeName = emp.getName();
                    resolutionMethod = "direct";
                }
            } else if (templateId != null) {
                AiEmployee emp = employeeMapper.selectOne(
                        new LambdaQueryWrapper<AiEmployee>()
                                .eq(AiEmployee::getAiPositionId, templateId)
                                .eq(AiEmployee::getStatus, "active")
                                .last("LIMIT 1")
                );
                if (emp != null) {
                    resolvedEmployeeId = emp.getId();
                    resolvedEmployeeName = emp.getName();
                    resolutionMethod = "position";
                }
            }

            status.put("resolvedEmployeeId", resolvedEmployeeId);
            status.put("resolvedEmployeeName", resolvedEmployeeName);
            status.put("resolutionMethod", resolutionMethod);
            result.add(status);
        }

        return result;
    }
}
