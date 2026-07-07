package com.ailite.service;

import com.ailite.model.entity.AiTeam;
import com.ailite.model.entity.ExpertTeamExecLog;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;
import java.util.Map;

public interface AiTeamService extends IService<AiTeam> {

    IPage<AiTeam> getList(String category, int page, int size);

    IPage<AiTeam> getList(String type, String category, int page, int size);

    /** 创建一个执行日志 */
    ExpertTeamExecLog createExecLog(Long teamId, Long agentId, String sessionId, String inputText);

    /** 更新执行日志为成功 */
    void completeExecLog(Long logId, String outputText, int durationMs);

    /** 更新执行日志为成功（含员工绑定快照） */
    void completeExecLog(Long logId, String outputText, int durationMs, String expertBindings);

    /** 更新执行日志为失败 */
    void failExecLog(Long logId, String errorMessage, int durationMs);

    /** 获取某次会话的执行日志 */
    List<ExpertTeamExecLog> getExecLogsBySession(String sessionId);

    /** 从模板创建团队 */
    AiTeam createTeamFromTemplate(Long sourceTemplateId, String name, String teamConfig);

    /** 更新团队的角色-员工绑定 */
    void updateBindings(Long teamId, Map<String, Long> roleEmployeeMap);

    /** 获取团队执行解析状态（每个角色会落到哪个员工） */
    List<Map<String, Object>> getResolutionStatus(Long teamId);
}
