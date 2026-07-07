package com.ailite.mapper;

import com.ailite.model.entity.SkillAutoDiscovery;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SkillAutoDiscoveryMapper extends BaseMapper<SkillAutoDiscovery> {

    @Select("SELECT * FROM skill_auto_discovery WHERE agent_id = #{agentId} AND approved = 0 ORDER BY created_at DESC")
    List<SkillAutoDiscovery> selectPendingByAgent(@Param("agentId") Long agentId);

    @Select("SELECT * FROM skill_auto_discovery WHERE draft_generated = 0 AND created_at >= datetime('now', '-7 days') ORDER BY created_at ASC")
    List<SkillAutoDiscovery> selectUngeneratedDrafts();
}
