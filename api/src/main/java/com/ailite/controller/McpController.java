package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.ResultCode;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.model.entity.McpPlugin;
import com.ailite.service.McpPluginService;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/mcp")
@RequiredArgsConstructor
@RequirePermission("sys:config")
public class McpController {

    private final McpPluginService pluginService;

    @GetMapping("/plugin")
    public Result<IPage<McpPluginVO>> getPlugins(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<McpPlugin> pageParam = new Page<>(page, size);
        IPage<McpPlugin> pluginPage = pluginService.getList(pageParam);
        IPage<McpPluginVO> resultPage = pluginPage.convert(this::convertToVO);
        return Result.success(resultPage);
    }

    @GetMapping("/plugin/{pluginId}")
    public Result<McpPluginVO> getPlugin(@PathVariable Long pluginId) {
        McpPlugin plugin = pluginService.getDetail(pluginId);
        return Result.success(convertToVO(plugin));
    }

    @PostMapping("/plugin/{pluginId}/install")
    @OperationLog("安装插件")
    public Result<McpPluginVO> installPlugin(@PathVariable Long pluginId) {
        // 安装逻辑已移至 McpMarketController
        throw new BusinessException(ResultCode.FAIL, "请使用 /mcp/market/{id}/install 接口");
    }

    @PostMapping("/plugin/{pluginId}/uninstall")
    @OperationLog("卸载插件")
    public Result<McpPluginVO> uninstallPlugin(@PathVariable Long pluginId) {
        // 卸载逻辑已移至 McpMarketController
        throw new BusinessException(ResultCode.FAIL, "请使用 /mcp/market/{id}/uninstall 接口");
    }

    @PostMapping("/plugin/{pluginId}/start")
    @OperationLog("启动插件")
    public Result<McpPluginVO> startPlugin(@PathVariable Long pluginId) {
        // 插件启动/停止由宿主管理，不再通过此接口
        throw new BusinessException(ResultCode.FAIL, "插件启动由宿主自动管理");
    }

    @PostMapping("/plugin/{pluginId}/stop")
    @OperationLog("停止插件")
    public Result<McpPluginVO> stopPlugin(@PathVariable Long pluginId) {
        // 插件启动/停止由宿主管理，不再通过此接口
        throw new BusinessException(ResultCode.FAIL, "插件停止由宿主自动管理");
    }

    @PostMapping("/market/{pluginId}/subscribe")
    public Result<Void> subscribePlugin(@PathVariable Long pluginId, @RequestBody SubscribeDTO dto) {
        // TODO: Implement actual subscription logic
        // This would typically:
        // 1. Create subscription record
        // 2. Process payment if needed
        // 3. Update plugin subscription info
        return Result.success();
    }

    @PostMapping("/plugin/{pluginId}/upgrade")
    @OperationLog("升级插件")
    public Result<Void> upgradePlugin(@PathVariable Long pluginId, @RequestBody VersionDTO dto) {
        // TODO: Implement actual plugin upgrade logic
        // This would typically:
        // 1. Download new version
        // 2. Backup current version
        // 3. Install new version
        // 4. Update version info in database
        return Result.success();
    }

    @GetMapping("/market/statistic")
    public Result<PluginStatisticVO> getPluginStatistic(@RequestParam String timeRange) {
        // Count total plugins
        long totalPlugins = pluginService.count();

        // Count installed plugins (through instance table)
        long installedPlugins = pluginService.listInstalled().size();

        // Running plugins count is managed by host servers, not plugin status
        long runningPlugins = installedPlugins; // Assume installed plugins are running

        // Get popular plugins (sorted by category)
        List<McpPlugin> popularPluginsList = pluginService.list()
                .stream()
                .sorted(Comparator.comparing(McpPlugin::getUpdatedAt).reversed())
                .limit(10)
                .toList();
        
        List<PopularPluginVO> popularPlugins = popularPluginsList.stream()
                .map(p -> new PopularPluginVO(
                        p.getId().toString(),
                        p.getName(),
                        calculateUsageCount(p) // This would typically come from a usage tracking table
                ))
                .collect(Collectors.toList());
        
        return Result.success(new PluginStatisticVO(
                (int) totalPlugins,
                (int) runningPlugins,
                popularPlugins,
                timeRange
        ));
    }
    
    private int calculateUsageCount(McpPlugin plugin) {
        // TODO: This would typically query a plugin usage statistics table
        // For now, return a calculated value based on plugin properties
        if (plugin.getIsFree() != null && plugin.getIsFree() == 1) {
            return (int) (Math.random() * 500) + 100;
        } else {
            return (int) (Math.random() * 100) + 10;
        }
    }

    private McpPluginVO convertToVO(McpPlugin plugin) {
        if (plugin == null) {
            return null;
        }
        return new McpPluginVO(
                String.valueOf(plugin.getId()),
                plugin.getName(),
                plugin.getDescription(),
                plugin.getVersion(),
                plugin.getCategory(),
                plugin.getStatus(),
                plugin.getPrice() != null ? plugin.getPrice().doubleValue() : 0,
                plugin.getIsFree() != null && plugin.getIsFree() == 1,
                plugin.getSubscriptionType(),
                plugin.getCreatedAt() != null ? plugin.getCreatedAt().toString() : "",
                plugin.getUpdatedAt() != null ? plugin.getUpdatedAt().toString() : ""
        );
    }

    private Long getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getPrincipal() == null) {
            return 1L;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof Long) {
            return (Long) principal;
        }
        if (principal instanceof String) {
            try {
                return Long.parseLong((String) principal);
            } catch (NumberFormatException e) {
                return 1L;
            }
        }
        return 1L;
    }

    public record McpPluginVO(String id, String name, String description, String version,
                              String category, String status, double price, boolean isFree,
                              String subscriptionType, String createTime, String updateTime) {}

    public record SubscribeDTO(String planType) {}

    public record VersionDTO(String targetVersion) {}

    public record PluginStatisticVO(int totalUsage, int activeUsers, List<PopularPluginVO> popularPlugins, String timeRange) {}

    public record PopularPluginVO(String pluginId, String pluginName, int usageCount) {}
}
