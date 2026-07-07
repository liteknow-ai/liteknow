package com.ailite.service.impl;

import com.ailite.mapper.McpApprovalMapper;
import com.ailite.model.entity.McpApproval;
import com.ailite.service.McpApprovalService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class McpApprovalServiceImpl extends ServiceImpl<McpApprovalMapper, McpApproval> implements McpApprovalService {

    @Override
    @Transactional
    public McpApproval createApproval(Long agentId, Long conversationId, String sessionId,
                                       Long toolInstanceId, String toolName, Long skillId,
                                       String inputJson, String reason, Long requestedBy,
                                       int timeoutSeconds) {
        McpApproval approval = new McpApproval();
        approval.setAgentId(agentId);
        approval.setConversationId(conversationId);
        approval.setSessionId(sessionId);
        approval.setToolInstanceId(toolInstanceId);
        approval.setToolName(toolName);
        approval.setSkillId(skillId);
        approval.setInputJson(inputJson);
        approval.setStatus("pending");
        approval.setReason(reason);
        approval.setRequestedBy(requestedBy);
        if (timeoutSeconds > 0) {
            approval.setExpiresAt(LocalDateTime.now().plusSeconds(timeoutSeconds));
        }
        save(approval);
        log.info("创建审批待办: id={}, tool={}, agentId={}, reason={}", approval.getId(), toolName, agentId, reason);
        return approval;
    }

    @Override
    @Transactional
    public void approve(Long id, Long approverId, String comment) {
        McpApproval approval = getById(id);
        if (approval == null) {
            throw new IllegalArgumentException("审批记录不存在: " + id);
        }
        if (!"pending".equals(approval.getStatus())) {
            throw new IllegalStateException("审批状态不是待审批: " + approval.getStatus());
        }
        approval.setStatus("approved");
        approval.setApproverId(approverId);
        approval.setComment(comment);
        approval.setApprovedAt(LocalDateTime.now());
        updateById(approval);
        log.info("审批通过: id={}, approverId={}", id, approverId);
    }

    @Override
    @Transactional
    public void reject(Long id, Long approverId, String comment) {
        McpApproval approval = getById(id);
        if (approval == null) {
            throw new IllegalArgumentException("审批记录不存在: " + id);
        }
        if (!"pending".equals(approval.getStatus())) {
            throw new IllegalStateException("审批状态不是待审批: " + approval.getStatus());
        }
        approval.setStatus("rejected");
        approval.setApproverId(approverId);
        approval.setComment(comment);
        approval.setRejectedAt(LocalDateTime.now());
        updateById(approval);
        log.info("审批拒绝: id={}, approverId={}", id, approverId);
    }

    @Override
    public IPage<McpApproval> getPendingApprovals(Long approverId, int page, int size) {
        LambdaQueryWrapper<McpApproval> wrapper = new LambdaQueryWrapper<McpApproval>()
                .eq(McpApproval::getStatus, "pending")
                .orderByDesc(McpApproval::getCreatedAt);
        // 如果指定了审批人，按 approverId 过滤（只有管理员可以看到所有待审批）
        if (approverId != null) {
            wrapper.eq(McpApproval::getApproverId, approverId);
        }
        return page(new Page<>(page, size), wrapper);
    }

    @Override
    public IPage<McpApproval> getHistory(Long userId, int page, int size) {
        LambdaQueryWrapper<McpApproval> wrapper = new LambdaQueryWrapper<McpApproval>()
                .and(w -> w.eq(McpApproval::getRequestedBy, userId)
                        .or().eq(McpApproval::getApproverId, userId))
                .orderByDesc(McpApproval::getCreatedAt);
        return page(new Page<>(page, size), wrapper);
    }

    @Override
    public List<McpApproval> getBySession(String sessionId) {
        return list(new LambdaQueryWrapper<McpApproval>()
                .eq(McpApproval::getSessionId, sessionId)
                .orderByDesc(McpApproval::getCreatedAt));
    }

    @Override
    @Transactional
    public int expireStale() {
        LambdaQueryWrapper<McpApproval> wrapper = new LambdaQueryWrapper<McpApproval>()
                .eq(McpApproval::getStatus, "pending")
                .isNotNull(McpApproval::getExpiresAt)
                .lt(McpApproval::getExpiresAt, LocalDateTime.now());
        List<McpApproval> stale = list(wrapper);
        for (McpApproval a : stale) {
            a.setStatus("expired");
        }
        updateBatchById(stale);
        if (!stale.isEmpty()) {
            log.info("过期审批自动标记: {} 条", stale.size());
        }
        return stale.size();
    }
}
