package com.ailite.service.impl;

import com.ailite.mapper.SkillGitRepoMapper;
import com.ailite.model.entity.SkillGitRepo;
import com.ailite.service.SkillGitRepoService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class SkillGitRepoServiceImpl extends ServiceImpl<SkillGitRepoMapper, SkillGitRepo>
        implements SkillGitRepoService {

    @Override
    public List<SkillGitRepo> getEnabledRepos() {
        return lambdaQuery().eq(SkillGitRepo::getEnabled, 1).list();
    }
}
