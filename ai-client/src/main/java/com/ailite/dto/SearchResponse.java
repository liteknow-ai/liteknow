package com.ailite.dto;

import java.util.List;

public record SearchResponse(List<SearchHit> results, String contexts) {}
