package com.ailite.service;

import com.ailite.model.entity.WfTemplate;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

/**
 * 工作流模板服务接口
 *
 * 提供工作流模板的查询、使用计数等功能。
 */
public interface TemplateService extends IService<WfTemplate> {

    /**
     * 按分类查询模板列表
     *
     * @param category 分类（可选，为 null 时返回全部）
     * @return 模板列表
     */
    List<WfTemplate> getTemplates(String category);

    /**
     * 记录模板使用次数
     *
     * @param id 模板 ID
     */
    void recordUsage(Long id);
}
