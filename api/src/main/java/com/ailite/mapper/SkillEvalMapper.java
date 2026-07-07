package com.ailite.mapper;

import com.ailite.model.entity.SkillEval;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SkillEvalMapper extends BaseMapper<SkillEval> {

    @Select("SELECT * FROM skill_eval WHERE skill_id = #{skillId} ORDER BY created_at DESC LIMIT 10")
    List<SkillEval> selectRecentBySkill(@Param("skillId") Long skillId);

    @Select("SELECT * FROM skill_eval WHERE overall_score < #{threshold} AND created_at >= datetime('now', '-30 days') ORDER BY overall_score ASC")
    List<SkillEval> selectLowScoreEvals(@Param("threshold") double threshold);
}
