package com.ailite.mapper;

import com.ailite.model.entity.AgentSessionMessage;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

/**
 * Agent 会话消息 Mapper。
 */
@Mapper
public interface AgentSessionMessageMapper extends BaseMapper<AgentSessionMessage> {

    /**
     * 查询指定会话的最大 sequence_number，无记录时返回 -1。
     */
    @Select("SELECT COALESCE(MAX(sequence_number), -1) FROM agent_session_message WHERE session_id = #{sessionId}")
    int getMaxSequenceNumber(String sessionId);
}
