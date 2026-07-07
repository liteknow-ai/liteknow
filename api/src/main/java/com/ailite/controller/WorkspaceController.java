package com.ailite.controller;

import com.ailite.common.Result;
import com.ailite.common.annotation.OperationLog;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.exception.BusinessException;
import com.ailite.harness.agentscope.AgentFactory;
import com.ailite.service.WorkspaceFileService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

/**
 * 工作区文件管理 REST API。
 * <p>
 * 提供智能体工作区 Markdown 文件、Memory 文件的 CRUD、
 * 打包下载/上传合并、以及 system-prompt-files 元数据管理。
 * 所有端点按 (userId, agentId) 隔离，路径通过 AgentScopeConfig 解析。
 */
@Slf4j
@RestController
@RequestMapping("/workspace")
@RequiredArgsConstructor
@RequirePermission("qa")
public class WorkspaceController {

    private final WorkspaceFileService workspaceFileService;
    private final AgentFactory agentFactory;

    // ==================== 工作区文件 ====================

    /**
     * 列出工作区下的所有 .md 文件。
     * <p>
     * 先确保工作区文件已初始化（首次访问时补齐模板文件），再返回文件列表。
     */
    @GetMapping("/files")
    public Result<List<WorkspaceFileService.MdFileInfo>> listFiles(
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        agentFactory.ensureWorkspaceInitialized(userId, agentIdLong);
        return Result.success(workspaceFileService.listMdFiles(userId, agentIdLong));
    }

    /**
     * 读取工作区文件内容。
     */
    @GetMapping("/files/{name}")
    public Result<WorkspaceFileService.MdFileContent> loadFile(
            @PathVariable String name,
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        return Result.success(workspaceFileService.readMdFile(userId, agentIdLong, name));
    }

    /**
     * 写入/覆盖工作区文件。
     */
    @PutMapping("/files/{name}")
    @OperationLog("保存工作区文件")
    public Result<Void> saveFile(
            @PathVariable String name,
            @RequestBody WorkspaceFileService.MdFileContent body,
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        workspaceFileService.writeMdFile(userId, agentIdLong, name, body.content());
        return Result.success();
    }

    // ==================== Memory 文件 ====================

    /**
     * 列出 memory 子目录下的 .md 文件。
     */
    @GetMapping("/memory")
    public Result<List<WorkspaceFileService.MdFileInfo>> listMemoryFiles(
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        agentFactory.ensureWorkspaceInitialized(userId, agentIdLong);
        return Result.success(workspaceFileService.listMemoryFiles(userId, agentIdLong));
    }

    /**
     * 读取 memory 文件内容。
     */
    @GetMapping("/memory/{name}")
    public Result<WorkspaceFileService.MdFileContent> loadMemoryFile(
            @PathVariable String name,
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        return Result.success(workspaceFileService.readMemoryFile(userId, agentIdLong, name));
    }

    /**
     * 写入 memory 文件。
     */
    @PutMapping("/memory/{name}")
    @OperationLog("保存 memory 文件")
    public Result<Void> saveMemoryFile(
            @PathVariable String name,
            @RequestBody WorkspaceFileService.MdFileContent body,
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        workspaceFileService.writeMemoryFile(userId, agentIdLong, name, body.content());
        return Result.success();
    }

    // ==================== Zip 打包 / 上传 ====================

    /**
     * 下载整个工作区为 .zip 文件。
     */
    @GetMapping("/download")
    public ResponseEntity<byte[]> downloadWorkspace(
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        byte[] data = workspaceFileService.downloadWorkspace(userId, agentIdLong);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_OCTET_STREAM);
        headers.setContentLength(data.length);
        headers.set(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=\"workspace_" + agentIdLong + ".zip\"");
        return ResponseEntity.ok().headers(headers).body(data);
    }

    /**
     * 上传 .zip 文件并合并到工作区。
     */
    @PostMapping("/upload")
    @OperationLog("上传工作区 zip")
    public Result<Void> uploadWorkspace(
            @RequestParam("file") MultipartFile file,
            @RequestHeader("X-Agent-Id") String agentId) throws IOException {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        workspaceFileService.uploadWorkspace(userId, agentIdLong, file.getBytes());
        return Result.success();
    }

    // ==================== System Prompt Files ====================

    /**
     * 获取已启用的文件列表。
     */
    @GetMapping("/system-prompt-files")
    public Result<List<String>> getSystemPromptFiles(
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        return Result.success(workspaceFileService.getSystemPromptFiles(userId, agentIdLong));
    }

    /**
     * 更新已启用的文件列表（含顺序）。
     */
    @PutMapping("/system-prompt-files")
    @OperationLog("更新启用的工作区文件列表")
    public Result<List<String>> setSystemPromptFiles(
            @RequestBody List<String> files,
            @RequestHeader("X-Agent-Id") String agentId) {
        Long userId = getCurrentUserId();
        Long agentIdLong = parseAgentId(agentId);
        workspaceFileService.setSystemPromptFiles(userId, agentIdLong, files);
        return Result.success(files);
    }

    // ==================== 工具方法 ====================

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

    /**
     * 解析 X-Agent-Id header 为 Long。
     */
    private Long parseAgentId(String agentId) {
        if (agentId == null || agentId.isBlank() || "default".equals(agentId)) {
            throw BusinessException.paramMissing("X-Agent-Id");
        }
        try {
            return Long.parseLong(agentId);
        } catch (NumberFormatException e) {
            throw BusinessException.paramError("X-Agent-Id 格式错误: " + agentId);
        }
    }
}
