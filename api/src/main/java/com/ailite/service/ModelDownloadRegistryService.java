package com.ailite.service;

import com.ailite.model.entity.ModelDownloadRegistry;

import java.util.List;

/**
 * 可下载模型注册表服务
 *
 * 提供模型注册表的查询和管理能力，
 * 供模型推荐和下载功能使用。
 */
public interface ModelDownloadRegistryService {

    /**
     * 获取所有启用的模型注册条目
     */
    List<ModelDownloadRegistry> getEnabledModels();

    /**
     * 获取单个注册模型
     */
    ModelDownloadRegistry getByModelId(String modelId);
}
