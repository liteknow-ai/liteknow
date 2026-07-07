package com.ailite.dto;

import java.util.List;

public record EvaluateResult(boolean success, double score, List<String> suggestions) {}
