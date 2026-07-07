package com.ailite.service.impl;

import com.ailite.mapper.*;
import com.ailite.model.entity.SysLog;
import com.ailite.model.vo.DashboardVO;
import com.ailite.model.vo.SystemInfoVO;
import com.ailite.service.SystemService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import oshi.SystemInfo;
import oshi.hardware.CentralProcessor;
import oshi.hardware.GlobalMemory;
import oshi.software.os.OperatingSystem;
import oshi.software.os.FileSystem;
import oshi.software.os.OSFileStore;

import java.lang.management.ManagementFactory;
import java.lang.management.RuntimeMXBean;
import java.time.Duration;
import java.time.LocalDateTime;

@Slf4j
@Service
@RequiredArgsConstructor
public class SystemServiceImpl implements SystemService {

    private final SysUserMapper userMapper;
    private final KbKnowledgeBaseMapper knowledgeBaseMapper;
    private final KbDocumentMapper documentMapper;
    private final QaConversationMapper conversationMapper;
    private final FtTaskMapper finetuneTaskMapper;
    private final SysLogMapper logMapper;
    private final AiEmployeeMapper agentMapper;

    @Value("${app.version:2.1.0}")
    private String appVersion;

    @Override
    public DashboardVO getSystemInfo() {
        DashboardVO vo = new DashboardVO();

        // 统计数量
        vo.setUserCount(userMapper.selectCount(null));
        vo.setKnowledgeBaseCount(knowledgeBaseMapper.selectCount(null));
        vo.setDocumentCount(documentMapper.selectCount(null));
        vo.setConversationCount(conversationMapper.selectCount(null));
        vo.setFinetuneTaskCount(finetuneTaskMapper.selectCount(null));

        // 获取系统资源使用率
        try {
            SystemInfo systemInfo = new SystemInfo();
            OperatingSystem os = systemInfo.getOperatingSystem();

            // CPU使用率
            CentralProcessor processor = systemInfo.getHardware().getProcessor();
            double cpuUsage = processor.getSystemLoadAverage(1)[0];
            if (cpuUsage < 0) {
                cpuUsage = 0;
            }
            int logicalProcessorCount = processor.getLogicalProcessorCount();
            vo.setCpuUsage(Math.min(100.0, (cpuUsage / logicalProcessorCount) * 100));

            // 内存使用率
            GlobalMemory memory = systemInfo.getHardware().getMemory();
            long totalMemory = memory.getTotal();
            long availableMemory = memory.getAvailable();
            vo.setMemoryUsage(((double) (totalMemory - availableMemory) / totalMemory) * 100);

            // 磁盘使用率
            FileSystem fileSystem = os.getFileSystem();
            long totalDiskSpace = 0;
            long usedDiskSpace = 0;
            for (OSFileStore fileStore : fileSystem.getFileStores()) {
                totalDiskSpace += fileStore.getTotalSpace();
                usedDiskSpace += fileStore.getTotalSpace() - fileStore.getFreeSpace();
            }
            if (totalDiskSpace > 0) {
                vo.setDiskUsage(((double) usedDiskSpace / totalDiskSpace) * 100);
            }
        } catch (Exception e) {
            log.warn("获取系统信息失败, 使用默认值", e);
            vo.setCpuUsage(0);
            vo.setMemoryUsage(0);
            vo.setDiskUsage(0);
        }

        return vo;
    }

    /**
     * 获取完整系统信息
     */
    public SystemInfoVO getFullSystemInfo() {
        SystemInfoVO vo = new SystemInfoVO();

        // 版本信息
        vo.setVersion(appVersion);
        vo.setBuildTime(getBuildTime());
        vo.setJavaVersion(System.getProperty("java.version"));
        vo.setSpringVersion(getSpringVersion());

        // 许可证信息（默认开源社区版）
        vo.setLicenseType("开源社区版");
        vo.setLicenseStatus("active");
        vo.setExpireDate("永久");

        // 运行环境
        try {
            SystemInfo systemInfo = new SystemInfo();
            OperatingSystem os = systemInfo.getOperatingSystem();

            vo.setOsName(os.toString());
            vo.setOsVersion(os.getVersionInfo().getVersion());
            vo.setOsArch(System.getProperty("os.arch"));
            vo.setHostname(os.getNetworkParams().getHostName());

            // 运行时长
            RuntimeMXBean runtimeMXBean = ManagementFactory.getRuntimeMXBean();
            long uptimeMillis = runtimeMXBean.getUptime();
            vo.setUptimeMillis(uptimeMillis);
            vo.setUptimeFormatted(formatUptime(uptimeMillis));

            // CPU 信息
            CentralProcessor processor = systemInfo.getHardware().getProcessor();
            vo.setCpuCores(processor.getLogicalProcessorCount());
            double cpuLoad = processor.getSystemLoadAverage(1)[0];
            if (cpuLoad < 0) cpuLoad = 0;
            vo.setCpuUsage(Math.min(100.0, (cpuLoad / processor.getLogicalProcessorCount()) * 100));

            // 内存信息
            GlobalMemory memory = systemInfo.getHardware().getMemory();
            long totalMemory = memory.getTotal();
            long availableMemory = memory.getAvailable();
            vo.setMemoryTotal(totalMemory);
            vo.setMemoryUsed(totalMemory - availableMemory);
            vo.setMemoryUsage(((double) (totalMemory - availableMemory) / totalMemory) * 100);

            // 磁盘信息
            FileSystem fileSystem = os.getFileSystem();
            long totalDiskSpace = 0;
            long usedDiskSpace = 0;
            for (OSFileStore fileStore : fileSystem.getFileStores()) {
                totalDiskSpace += fileStore.getTotalSpace();
                usedDiskSpace += fileStore.getTotalSpace() - fileStore.getFreeSpace();
            }
            vo.setDiskTotal(totalDiskSpace);
            vo.setDiskUsed(usedDiskSpace);
            if (totalDiskSpace > 0) {
                vo.setDiskUsage(((double) usedDiskSpace / totalDiskSpace) * 100);
            }

        } catch (Exception e) {
            log.warn("获取系统信息失败", e);
            vo.setOsName(System.getProperty("os.name"));
            vo.setOsArch(System.getProperty("os.arch"));
        }

        // 统计数据
        vo.setUserCount(userMapper.selectCount(null));
        vo.setKnowledgeBaseCount(knowledgeBaseMapper.selectCount(null));
        vo.setDocumentCount(documentMapper.selectCount(null));
        vo.setConversationCount(conversationMapper.selectCount(null));
        try {
            vo.setAgentCount(agentMapper.selectCount(null));
        } catch (Exception e) {
            vo.setAgentCount(0L);
        }

        // 数据库信息
        vo.setDatabaseType("SQLite/MySQL");
        vo.setDatabaseVersion("默认");
        vo.setDatabaseStatus("connected");

        // 存储信息
        vo.setStorageType("本地存储");
        vo.setStorageStatus("connected");

        return vo;
    }

    @Override
    public Page<SysLog> getLogs(int page, int size, Long userId, String operation,
                                LocalDateTime startDate, LocalDateTime endDate) {
        Page<SysLog> pageParam = new Page<>(page, size);
        LambdaQueryWrapper<SysLog> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(SysLog::getUserId, userId);
        }
        if (operation != null && !operation.isEmpty()) {
            wrapper.like(SysLog::getOperation, operation);
        }
        if (startDate != null) {
            wrapper.ge(SysLog::getCreatedAt, startDate);
        }
        if (endDate != null) {
            wrapper.le(SysLog::getCreatedAt, endDate);
        }
        wrapper.orderByDesc(SysLog::getCreatedAt);
        return logMapper.selectPage(pageParam, wrapper);
    }

    private String getBuildTime() {
        return "2024-03-15 14:30:00"; // 可从 MANIFEST.MF 或环境变量获取
    }

    private String getSpringVersion() {
        return org.springframework.core.SpringVersion.getVersion();
    }

    private String formatUptime(long uptimeMillis) {
        Duration duration = Duration.ofMillis(uptimeMillis);
        long days = duration.toDays();
        long hours = duration.toHours() % 24;
        long minutes = duration.toMinutes() % 60;

        if (days > 0) {
            return String.format("%d天 %d小时 %d分钟", days, hours, minutes);
        } else if (hours > 0) {
            return String.format("%d小时 %d分钟", hours, minutes);
        } else {
            return String.format("%d分钟", minutes);
        }
    }
}