package com.ailite.service.impl;

import com.ailite.mapper.KbDocumentVersionMapper;
import com.ailite.model.entity.KbDocumentVersion;
import com.ailite.service.KbDocumentVersionService;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import org.springframework.stereotype.Service;

@Service
public class KbDocumentVersionServiceImpl extends ServiceImpl<KbDocumentVersionMapper, KbDocumentVersion> implements KbDocumentVersionService {
}
