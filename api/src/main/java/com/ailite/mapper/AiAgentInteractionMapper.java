package com.ailite.mapper;

import com.ailite.model.entity.AiAgentInteraction;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

/**
 * 智能体用户交互记录 Mapper
 */
public interface AiAgentInteractionMapper extends BaseMapper<AiAgentInteraction> {

    /**
     * 查询用户与指定智能体的交互记录
     */
    @Select("SELECT * FROM ai_agent_interaction WHERE agent_id = #{agentId} AND user_id = #{userId}")
    AiAgentInteraction selectByAgentIdAndUserId(@Param("agentId") Long agentId, @Param("userId") Long userId);
}
