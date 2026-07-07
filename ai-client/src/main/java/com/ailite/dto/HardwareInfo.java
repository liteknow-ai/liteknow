package com.ailite.dto;

import java.util.List;

public record HardwareInfo(boolean success, String os, String cpu, String memory, String gpu, String pythonVersion) {}
