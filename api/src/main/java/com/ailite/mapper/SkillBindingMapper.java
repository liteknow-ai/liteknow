package com.ailite.mapper;

import com.ailite.model.entity.SkillBinding;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SkillBindingMapper extends BaseMapper<SkillBinding> {

    /** 查询企业级绑定（所有用户共用） */
    @Select("SELECT * FROM skill_binding WHERE provenance = 'enterprise' AND is_enabled = 1")
    List<SkillBinding> selectEnterprise();

    /** 查询用户的个人绑定 */
    @Select("SELECT * FROM skill_binding WHERE provenance = 'personal' AND user_id = #{userId} AND is_enabled = 1")
    List<SkillBinding> selectPersonalByUserId(@Param("userId") Long userId);

    /** 查询用户的所有有效绑定（企业 + 个人，未合并 config） */
    @Select("SELECT * FROM skill_binding " +
            "WHERE (provenance = 'enterprise' AND is_enabled = 1) " +
            "   OR (provenance = 'personal' AND user_id = #{userId} AND is_enabled = 1)")
    List<SkillBinding> selectEffectiveByUserId(@Param("userId") Long userId);
}
