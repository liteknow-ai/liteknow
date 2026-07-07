package com.ailite.service.impl;

import com.ailite.mapper.WfTemplateMapper;
import com.ailite.model.entity.WfTemplate;
import com.ailite.service.TemplateService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class TemplateServiceImpl extends ServiceImpl<WfTemplateMapper, WfTemplate> implements TemplateService {

    private final WfTemplateMapper templateMapper;

    @Override
    public List<WfTemplate> getTemplates(String category) {
        LambdaQueryWrapper<WfTemplate> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(WfTemplate::getStatus, "active");
        if (category != null && !category.isBlank()) {
            wrapper.eq(WfTemplate::getCategory, category);
        }
        wrapper.orderByDesc(WfTemplate::getUsageCount);
        return templateMapper.selectList(wrapper);
    }

    @Override
    public void recordUsage(Long id) {
        WfTemplate template = templateMapper.selectById(id);
        if (template != null) {
            int count = (template.getUsageCount() != null ? template.getUsageCount() : 0) + 1;
            template.setUsageCount(count);
            templateMapper.updateById(template);
        }
    }
}
