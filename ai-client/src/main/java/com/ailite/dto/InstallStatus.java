package com.ailite.dto;

public record InstallStatus(boolean success, int total, int completed, String status, int progress) {}
