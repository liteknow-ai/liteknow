package com.ailite.harness.skill.pkg;

import com.ailite.common.Result;
import com.ailite.common.annotation.RequirePermission;
import com.ailite.common.annotation.RequiresRole;
import com.ailite.harness.skill.hub.SkillHubImportService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

/**
 * Skill 包导入/导出 REST API。
 */
@RestController
@RequestMapping("/v1/skill")
@RequiredArgsConstructor
@RequiresRole({"admin", "operator"})
@RequirePermission("skill")
public class SkillPackageController {

    private final SkillPackageService skillPackageService;
    private final SkillHubImportService hubImportService;

    /**
     * 导出 Skill 为 .skill.zip。
     */
    @GetMapping("/{id}/export")
    public ResponseEntity<Resource> exportSkill(@PathVariable Long id) {
        byte[] data = skillPackageService.exportSkill(id);
        String name = skillPackageService.getSkillName(id);

        ByteArrayResource resource = new ByteArrayResource(data);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .contentLength(data.length)
                .header("Content-Disposition",
                        "attachment; filename=\"" + name + ".skill.zip\"")
                .body(resource);
    }

    /**
     * 导入 .skill.zip。
     */
    @PostMapping("/import")
    public Result<SkillImportResult> importSkill(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "skip") String conflictStrategy) throws IOException {
        SkillImportResult result = skillPackageService.importSkill(
                file.getBytes(), conflictStrategy);
        return Result.success(result);
    }

    // ========== Hub 导入（从外部 URL 获取 SKILL.md） ==========

    /**
     * 预检 Hub 技能（从 URL 获取 SKILL.md 并解析元数据，不写入）。
     */
    @GetMapping("/import/hub/preview")
    public Result<SkillHubImportService.HubImportPreview> previewHubImport(
            @RequestParam String url) {
        return Result.success(hubImportService.preview(url));
    }

    /**
     * 从 Hub 安装技能（从 URL 获取 SKILL.md 并导入）。
     */
    @PostMapping("/import/hub/install")
    public Result<SkillImportResult> installHubImport(
            @RequestParam String url,
            @RequestParam(defaultValue = "skip") String conflictStrategy) {
        SkillImportResult result = hubImportService.install(url, conflictStrategy);
        return Result.success(result);
    }
}
