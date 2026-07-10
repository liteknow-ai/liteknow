package com.ailite.service;

import com.ailite.model.entity.SkillGitRepo;
import com.baomidou.mybatisplus.extension.service.IService;

import java.util.List;

public interface SkillGitRepoService extends IService<SkillGitRepo> {

    /** 获取所有已启用的仓库 */
    List<SkillGitRepo> getEnabledRepos();
}
