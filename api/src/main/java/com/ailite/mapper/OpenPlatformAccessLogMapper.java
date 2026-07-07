package com.ailite.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.ailite.model.entity.OpenPlatformAccessLog;
import org.apache.ibatis.annotations.Mapper;

/**
 * 开放平台访问日志Mapper
 */
@Mapper
public interface OpenPlatformAccessLogMapper extends BaseMapper<OpenPlatformAccessLog> {
}