package com.ailite.dto;

import java.util.List;

public record RecommendedModelsResponse(boolean success, List<ModelInfo> models, int total) {}
