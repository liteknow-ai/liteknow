package com.ailite.harness.skill.pkg;

import com.ailite.mapper.SkillMapper;
import com.ailite.mapper.SkillToolMapper;
import com.ailite.model.entity.Skill;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Skill 包导入/导出编排服务。
 */
@Service
@RequiredArgsConstructor
public class SkillPackageService {

    private final SkillPackagePacker packer;
    private final SkillPackageUnpacker unpacker;
    private final SkillMapper skillMapper;
    private final SkillToolMapper skillToolMapper;

    /**
     * 导出 Skill 为 .skill.zip 字节数组。
     */
    public byte[] exportSkill(Long skillId) {
        return packer.pack(skillId);
    }

    /**
     * 导入 .skill.zip。
     */
    public SkillImportResult importSkill(byte[] data, String conflictStrategy) {
        return unpacker.unpack(data, conflictStrategy);
    }

    /**
     * 获取 Skill 名称（用于导出文件名）。
     */
    public String getSkillName(Long skillId) {
        Skill skill = skillMapper.selectById(skillId);
        return skill != null ? skill.getName() : "unknown";
    }
}
