package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.common.exception.ExternalServiceException;
import com.ailite.common.ResultCode;
import com.ailite.model.entity.KbConfluenceConfig;
import com.ailite.model.entity.KbConfluenceSyncRecord;
import com.ailite.service.ConfluenceService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/knowledge/confluence")
@RequiredArgsConstructor
@RequirePermission("document")
public class ConfluenceController {

    private final ConfluenceService confluenceService;

    /**
     * 测试 Confluence 连接
     */
    @PostMapping("/test-connection")
    public Result<Boolean> testConnection(@RequestBody ConfluenceConnectionDTO dto) {
        try {
            boolean success = confluenceService.testConnection(dto.url(), dto.username(), dto.apiToken());
            return Result.success(success);
        } catch (Exception e) {
            log.error("Confluence连接测试失败: url={}", dto.url(), e);
            throw new ExternalServiceException(ResultCode.EXTERNAL_SERVICE_ERROR, "confluence.connectionFailed");
        }
    }

    /**
     * 获取 Confluence 空间列表
     */
    @PostMapping("/spaces")
    public Result<List<Map<String, Object>>> getSpaces(@RequestBody ConfluenceConnectionDTO dto) {
        List<Map<String, Object>> spaces = confluenceService.getSpaces(
                dto.url(), dto.username(), dto.apiToken());
        return Result.success(spaces);
    }

    /**
     * 保存 Confluence 配置
     */
    @PostMapping("/config/{kbId}")
    @OperationLog("保存Confluence配置")
    public Result<KbConfluenceConfig> saveConfig(
            @PathVariable Long kbId,
            @RequestBody ConfluenceConfigDTO dto) {
        KbConfluenceConfig config = confluenceService.saveConfig(
                kbId, dto.url(), dto.username(), dto.apiToken(),
                dto.spaceKey(), dto.syncType(), dto.autoSync(), dto.syncInterval());
        return Result.success(config);
    }

    /**
     * 获取 Confluence 配置
     */
    @GetMapping("/config/{kbId}")
    public Result<KbConfluenceConfig> getConfig(@PathVariable Long kbId) {
        KbConfluenceConfig config = confluenceService.getConfig(kbId);
        return Result.success(config);
    }

    /**
     * 开始同步
     */
    @PostMapping("/sync/{kbId}")
    @OperationLog("同步Confluence")
    public Result<KbConfluenceSyncRecord> startSync(
            @PathVariable Long kbId,
            @RequestBody SyncRequestDTO dto) {
        KbConfluenceConfig config = confluenceService.getConfig(kbId);
        if (config == null) {
            throw new BusinessException(ResultCode.NOT_FOUND, "confluence.configNotFound");
        }
        KbConfluenceSyncRecord record = confluenceService.syncPages(kbId, config.getId(), dto.syncType());
        return Result.success(record);
    }

    /**
     * 获取同步记录
     */
    @GetMapping("/sync-records/{kbId}")
    public Result<List<KbConfluenceSyncRecord>> getSyncRecords(@PathVariable Long kbId) {
        List<KbConfluenceSyncRecord> records = confluenceService.getSyncRecords(kbId);
        return Result.success(records);
    }

    // DTOs
    public record ConfluenceConnectionDTO(String url, String username, String apiToken) {}

    public record ConfluenceConfigDTO(String url, String username, String apiToken,
                                       String spaceKey, String syncType,
                                       boolean autoSync, int syncInterval) {}

    public record SyncRequestDTO(String syncType) {}
}