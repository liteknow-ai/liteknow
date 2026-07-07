package com.ailite.dto;

import java.util.List;

public record EngineStatusResponse(boolean success, String defaultEngine, String currentEngine, List<EngineInfo> engines) {}
