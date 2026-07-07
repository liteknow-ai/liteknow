package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.SystemException;
import com.ailite.model.entity.EcConnector;
import com.ailite.service.ConnectorService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/connector")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class ConnectorController {

    private final ConnectorService connectorService;
    private final ObjectMapper objectMapper;

    @GetMapping
    public Result<IPage<ConnectorVO>> listConnectors(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Long userId = getCurrentUserId();
        Page<EcConnector> pageParam = new Page<>(page, size);
        IPage<EcConnector> connectorPage = connectorService.getList(userId, pageParam);
        IPage<ConnectorVO> resultPage = connectorPage.convert(this::convertToVO);
        return Result.success(resultPage);
    }

    @GetMapping("/{connectorId}")
    public Result<ConnectorVO> getConnector(@PathVariable Long connectorId) {
        EcConnector connector = connectorService.getDetail(connectorId);
        return Result.success(convertToVO(connector));
    }

    @PostMapping
    @OperationLog("创建连接器")
    public Result<ConnectorVO> createConnector(@RequestBody ConnectorCreateDTO dto) {
        Long userId = getCurrentUserId();
        EcConnector connector = new EcConnector();
        BeanUtils.copyProperties(dto, connector, "config");
        try {
            connector.setConfig(objectMapper.writeValueAsString(dto.config()));
        } catch (JsonProcessingException e) {
            log.error("序列化连接器配置失败", e);
            throw new SystemException(com.ailite.common.ResultCode.CONFIG_ERROR, "connector.configSerializeFailed");
        }
        EcConnector saved = connectorService.create(connector, userId);
        return Result.success(convertToVO(saved));
    }

    @PutMapping("/{connectorId}")
    @OperationLog("更新连接器")
    public Result<ConnectorVO> updateConnector(@PathVariable Long connectorId, @RequestBody ConnectorUpdateDTO dto) {
        EcConnector connector = new EcConnector();
        BeanUtils.copyProperties(dto, connector, "config");
        try {
            if (dto.config() != null) {
                connector.setConfig(objectMapper.writeValueAsString(dto.config()));
            }
        } catch (JsonProcessingException e) {
            log.error("序列化连接器配置失败", e);
            throw new SystemException(com.ailite.common.ResultCode.CONFIG_ERROR, "connector.configSerializeFailed");
        }
        EcConnector updated = connectorService.update(connectorId, connector);
        return Result.success(convertToVO(updated));
    }

    @DeleteMapping("/{connectorId}")
    @OperationLog("删除连接器")
    public Result<Void> deleteConnector(@PathVariable Long connectorId) {
        connectorService.delete(connectorId);
        return Result.success();
    }

    @PostMapping("/{connectorId}/test")
    public Result<ConnectionTestResultVO> testConnection(@PathVariable Long connectorId) {
        EcConnector connector = connectorService.testConnection(connectorId);
        boolean success = "connected".equals(connector.getStatus());
        String message = success ? "connector.testSuccess" : "connector.testFailed";
        return Result.success(new ConnectionTestResultVO(success, message));
    }

    @PostMapping("/{connectorId}/sync")
    @OperationLog("同步数据")
    public Result<Void> syncData(@PathVariable Long connectorId) {
        try {
            connectorService.syncData(connectorId);
            return Result.success();
        } catch (IllegalStateException e) {
            log.warn("同步数据失败: {}", e.getMessage());
            throw new BusinessException(com.ailite.common.ResultCode.SYSTEM_ERROR, "connector.notConnected");
        }
    }

    private ConnectorVO convertToVO(EcConnector connector) {
        Map<String, Object> config = null;
        try {
            if (connector.getConfig() != null) {
                config = objectMapper.readValue(connector.getConfig(), new TypeReference<Map<String, Object>>() {});
            }
        } catch (JsonProcessingException e) {
            log.warn("解析连接器配置JSON失败: connectorId={}", connector.getId(), e);
            // 解析失败时返回空配置，不影响基本信息显示
            config = Map.of();
        }
        return new ConnectorVO(
                String.valueOf(connector.getId()),
                connector.getName(),
                connector.getType(),
                connector.getDescription(),
                connector.getStatus(),
                config,
                connector.getSyncStatus(),
                connector.getLastSyncTime() != null ? connector.getLastSyncTime().toString() : "",
                String.valueOf(connector.getCreatorId()),
                connector.getCreatedAt() != null ? connector.getCreatedAt().toString() : "",
                connector.getUpdatedAt() != null ? connector.getUpdatedAt().toString() : ""
        );
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        return (Long) authentication.getPrincipal();
    }

    public record ConnectorVO(String id, String name, String type, String description, String status,
                              Map<String, Object> config, String syncStatus, String lastSyncTime,
                              String creatorId, String createTime, String updateTime) {}

    public record ConnectorCreateDTO(String name, String type, String description, Map<String, Object> config) {}

    public record ConnectorUpdateDTO(String name, String description, Map<String, Object> config) {}

    public record ConnectionTestResultVO(boolean success, String message) {}
}