package com.ailite.service;

import com.ailite.model.entity.EcConnector;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.IService;

public interface ConnectorService extends IService<EcConnector> {

    IPage<EcConnector> getList(Long userId, Page<EcConnector> page);

    EcConnector create(EcConnector connector, Long userId);

    EcConnector update(Long id, EcConnector connector);

    void delete(Long id);

    EcConnector getDetail(Long id);

    EcConnector testConnection(Long id);

    EcConnector syncData(Long id);
}