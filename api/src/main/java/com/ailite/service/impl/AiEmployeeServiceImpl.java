package com.ailite.service.impl;

import com.ailite.common.BeanUtil;
import com.ailite.mapper.AiEmployeeMapper;
import com.ailite.mapper.AiPositionMapper;
import com.ailite.model.entity.AiEmployee;
import com.ailite.model.entity.AiPosition;
import com.ailite.service.AiEmployeeService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AiEmployeeServiceImpl extends ServiceImpl<AiEmployeeMapper, AiEmployee> implements AiEmployeeService {

    private final AiEmployeeMapper employeeMapper;

    private final AiPositionMapper positionMapper;

    @Override
    public IPage<AiEmployee> getList(Long userId, Page<AiEmployee> page) {
        LambdaQueryWrapper<AiEmployee> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.and(w -> w.eq(AiEmployee::getCreatorId, userId)
                              .or()
                              .eq(AiEmployee::getCreatorId, 0));
        }
        wrapper.orderByDesc(AiEmployee::getCreatedAt);
        return employeeMapper.selectPage(page, wrapper);
    }

    @Override
    public AiEmployee create(AiEmployee employee, Long userId) {
        employee.setCreatorId(userId);
        employee.setStatus("active");
        Integer maxNo = employeeMapper.selectMaxEmployeeNo();
        employee.setEmployeeNo(maxNo != null ? maxNo + 1 : 1001);
        employeeMapper.insert(employee);
        return employee;
    }

    @Override
    public AiEmployee update(Long id, AiEmployee employee) {
        if(employee == null){
            throw new IllegalArgumentException("参数异常");
        }
        if(employee.getPromptTemplateCode() == null && employee.getAiPositionId() != null){
            AiPosition position = positionMapper.selectById(employee.getAiPositionId());
            if(position == null){
                throw new IllegalArgumentException("AIPosition不存在,id={" + employee.getAiPositionId()  + "}");
            }
            employee.setPromptTemplateCode(position.getPromptTemplateCode());
        }
        AiEmployee existing = employeeMapper.selectById(id);
        if (existing == null) {
            throw new IllegalArgumentException("数字员工不存在");
        }
        BeanUtil.copyNonNullProperties(employee, existing);
        employeeMapper.updateById(existing);
        return existing;
    }

    @Override
    public void delete(Long id) {
        AiEmployee employee = employeeMapper.selectById(id);
        if (employee == null) {
            throw new IllegalArgumentException("数字员工不存在");
        }
        employeeMapper.deleteById(id);
    }

    @Override
    public AiEmployee getDetail(Long id) {
        return employeeMapper.selectById(id);
    }

    @Override
    public AiEmployee findByCode(String code) {
        return employeeMapper.selectOne(
                new LambdaQueryWrapper<AiEmployee>()
                        .eq(AiEmployee::getCode, code));
    }
}
