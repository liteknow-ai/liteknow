package com.ailite.mapper;

import com.ailite.model.entity.AiEmployee;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AiEmployeeMapper extends BaseMapper<AiEmployee> {

    @Select("SELECT MAX(employee_no) FROM ai_employee")
    Integer selectMaxEmployeeNo();
}
