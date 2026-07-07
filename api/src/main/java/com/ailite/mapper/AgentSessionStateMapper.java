package com.ailite.mapper;

import com.ailite.model.entity.AgentSessionState;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.Set;

/**
 * AgentScope 会话状态 Mapper。
 */
@Mapper
public interface AgentSessionStateMapper extends BaseMapper<AgentSessionState> {

    /**
     * 查询指定用户的所有活跃 sessionId。
     */
    @Select("SELECT DISTINCT session_id FROM agent_session_state WHERE user_id = #{userId}")
    Set<String> listSessionIdsByUserId(@Param("userId") String userId);

    /**
     * 检查指定 session 是否存在记录。
     */
    @Select("SELECT COUNT(1) FROM agent_session_state WHERE user_id = #{userId} AND session_id = #{sessionId}")
    int countByUserAndSession(@Param("userId") String userId, @Param("sessionId") String sessionId);
}
