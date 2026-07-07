package com.ailite.harness.skill.pkg;

import com.ailite.harness.skill.SkillMarkdownRenderer;
import com.ailite.model.entity.Skill;
import com.ailite.model.entity.SkillTool;
import com.ailite.service.SkillService;
import com.ailite.service.SkillStorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Skill 包打包器：将 DB 中的 Skill 导出为 .skill.zip 包。
 * <p>
 * SKILL.md 优先从工作区读取（保留原始内容），
 * 不存在时由 SkillMarkdownRenderer 从 DB 元数据生成。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillPackagePacker {

    private final SkillService skillService;
    private final SkillMarkdownRenderer markdownRenderer;
    private final SkillStorageService skillStorageService;

    /**
     * 将 Skill 打包为 ZIP 字节数组。
     */
    public byte[] pack(Long skillId) {
        Skill skill = skillService.getDetail(skillId);
        List<SkillTool> tools = skillService.getBoundTools(skillId);

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {

            // SKILL.md — 优先从工作区读，不存在则从 DB 渲染
            zos.putNextEntry(new ZipEntry("SKILL.md"));
            String md = skillStorageService.readSkillMarkdown(skillId)
                    .orElseGet(() -> markdownRenderer.render(skill, tools));
            zos.write(md.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            // scripts/ / assets/ / tools/ / tests/ / references/ — 从工作区收集
            for (var fileEntry : skillStorageService.collectAllFiles(skillId)) {
                // 跳过顶层 SKILL.md（已处理）
                String relPath = fileEntry.relativePath();
                if ("SKILL.md".equals(relPath)) continue;
                zos.putNextEntry(new ZipEntry(relPath));
                zos.write(fileEntry.content());
                zos.closeEntry();
            }

            log.info("Skill 打包完成: id={}, name={}, size={}B", skillId, skill.getName(), baos.size());
        } catch (Exception e) {
            throw new RuntimeException("导出 Skill 失败: " + skillId, e);
        }

        return baos.toByteArray();
    }

}
