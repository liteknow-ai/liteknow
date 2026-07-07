package com.ailite.dto;

public record FinetuneConfig(String modelName, String datasetPath, String outputDir, Integer epochs, Double learningRate) {}
