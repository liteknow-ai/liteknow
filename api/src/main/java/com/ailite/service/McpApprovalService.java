package com.ailite.service;

import com.ailite.model.entity.McpApproval;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface McpApprovalService extends IService<McpApproval> {

    /** 创建审批待办 */
    McpApproval createApproval(Long agentId, Long conversationId, String sessionId,
                               Long toolInstanceId, String toolName, Long skillId,
                               String inputJson, String reason, Long requestedBy, int timeoutSeconds);

    /** 审批通过 */
    void approve(Long id, Long approverId, String comment);

    /** 拒绝 */
    void reject(Long id, Long approverId, String comment);

    /** 查询待审批列表 */
    IPage<McpApproval> getPendingApprovals(Long approverId, int page, int size);

    /** 查询某人的审批历史 */
    IPage<McpApproval> getHistory(Long userId, int page, int size);

    /** 查询某次会话的审批记录 */
    List<McpApproval> getBySession(String sessionId);

    /** 将超时的审批自动标记为 expired */
    int expireStale();
}
