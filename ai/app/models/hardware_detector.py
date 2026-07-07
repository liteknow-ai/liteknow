"""
硬件检测模块 - 检测系统硬件信息，用于模型推荐

检测项:
  - OS/架构: platform 标准库
  - CPU: os.cpu_count + /proc/cpuinfo / wmic
  - 内存/磁盘: psutil (可选)
  - NVIDIA GPU: pynvml (可选) → torch.cuda (兜底)
  - Apple Silicon: platform.machine()
  - AMD GPU: /opt/rocm 检测

所有外部依赖均为可选，try/except 降级。
"""

import os
import platform
from dataclasses import dataclass, field, asdict
from typing import List, Optional


# ==================== 数据结构 ====================


@dataclass
class GPUInfo:
    index: int
    name: str
    vram_total_gb: float
    vram_free_gb: float
    compute_capability: str = ""


@dataclass
class HardwareInfo:
    # OS
    os_type: str = ""            # linux / windows / darwin
    os_version: str = ""
    # CPU
    arch: str = ""               # x86_64 / aarch64 / arm64
    cpu_cores: int = 0
    cpu_model: str = ""
    # RAM
    total_ram_gb: float = 0.0
    available_ram_gb: float = 0.0
    # Disk
    disk_free_gb: float = 0.0
    # NVIDIA GPU
    has_nvidia_gpu: bool = False
    nvidia_driver_version: str = ""
    gpu_count: int = 0
    gpus: List[GPUInfo] = field(default_factory=list)
    # Apple Silicon
    has_apple_silicon: bool = False
    # AMD GPU
    has_amd_gpu: bool = False
    rocm_available: bool = False

    def has_gpu(self) -> bool:
        return self.has_nvidia_gpu or self.has_apple_silicon or self.has_amd_gpu

    def total_vram_gb(self) -> float:
        return sum(g.vram_total_gb for g in self.gpus)

    def best_gpu_vram_gb(self) -> float:
        return max((g.vram_total_gb for g in self.gpus), default=0.0)

    def to_dict(self) -> dict:
        return asdict(self)


# ==================== 检测器 ====================


class HardwareDetector:

    @classmethod
    def detect(cls) -> HardwareInfo:
        info = HardwareInfo()
        cls._detect_os(info)
        cls._detect_cpu(info)
        cls._detect_ram(info)
        cls._detect_disk(info)
        cls._detect_nvidia_gpu(info)
        cls._detect_apple_silicon(info)
        cls._detect_amd_gpu(info)
        return info

    # ---- OS ----

    @staticmethod
    def _detect_os(info: HardwareInfo):
        info.os_type = platform.system().lower()
        try:
            info.os_version = platform.version()
        except Exception:
            pass

    # ---- CPU ----

    @staticmethod
    def _detect_cpu(info: HardwareInfo):
        info.arch = platform.machine().lower()
        info.cpu_cores = os.cpu_count() or 0

        try:
            if info.os_type == "linux":
                with open("/proc/cpuinfo") as f:
                    for line in f:
                        if line.startswith("model name"):
                            info.cpu_model = line.split(":")[1].strip()
                            break
            elif info.os_type == "windows":
                import subprocess
                result = subprocess.run(
                    ["wmic", "cpu", "get", "name"],
                    capture_output=True, text=True, timeout=5
                )
                lines = result.stdout.strip().split("\n")
                if len(lines) > 1:
                    info.cpu_model = lines[1].strip()
        except Exception:
            pass

    # ---- RAM ----

    @staticmethod
    def _detect_ram(info: HardwareInfo):
        try:
            import psutil
            mem = psutil.virtual_memory()
            info.total_ram_gb = round(mem.total / (1024 ** 3), 1)
            info.available_ram_gb = round(mem.available / (1024 ** 3), 1)
        except ImportError:
            # 兜底: 通过平台特定命令获取
            try:
                if info.os_type == "linux":
                    with open("/proc/meminfo") as f:
                        for line in f:
                            if line.startswith("MemTotal:"):
                                kb = int(line.split()[1])
                                info.total_ram_gb = round(kb / (1024 * 1024), 1)
                                break
                    info.available_ram_gb = info.total_ram_gb * 0.5
                elif info.os_type == "darwin":
                    import subprocess
                    result = subprocess.run(
                        ["sysctl", "-n", "hw.memsize"],
                        capture_output=True, text=True, timeout=5
                    )
                    total_bytes = int(result.stdout.strip())
                    info.total_ram_gb = round(total_bytes / (1024 ** 3), 1)
                    info.available_ram_gb = info.total_ram_gb * 0.5
            except Exception:
                info.total_ram_gb = 8.0
                info.available_ram_gb = 4.0

    # ---- Disk ----

    @staticmethod
    def _detect_disk(info: HardwareInfo):
        try:
            import psutil
            usage = psutil.disk_usage(os.path.expanduser("~"))
            info.disk_free_gb = round(usage.free / (1024 ** 3), 1)
        except ImportError:
            try:
                if info.os_type == "linux":
                    stat = os.statvfs(os.path.expanduser("~"))
                    free_bytes = stat.f_frsize * stat.f_bavail
                    info.disk_free_gb = round(free_bytes / (1024 ** 3), 1)
                else:
                    info.disk_free_gb = 50.0
            except Exception:
                info.disk_free_gb = 50.0

    # ---- NVIDIA GPU ----

    @staticmethod
    def _detect_nvidia_gpu(info: HardwareInfo):
        # 优先 pynvml
        try:
            import pynvml
            pynvml.nvmlInit()
            info.nvidia_driver_version = pynvml.nvmlSystemGetDriverVersion()
            info.gpu_count = pynvml.nvmlDeviceGetCount()
            info.has_nvidia_gpu = info.gpu_count > 0

            for i in range(info.gpu_count):
                handle = pynvml.nvmlDeviceGetHandleByIndex(i)
                name = pynvml.nvmlDeviceGetName(handle)
                mem_info = pynvml.nvmlDeviceGetMemoryInfo(handle)
                cuda_cc = pynvml.nvmlDeviceGetCudaComputeCapability(handle)
                info.gpus.append(GPUInfo(
                    index=i,
                    name=name,
                    vram_total_gb=round(mem_info.total / (1024 ** 3), 1),
                    vram_free_gb=round(mem_info.free / (1024 ** 3), 1),
                    compute_capability=f"{cuda_cc[0]}.{cuda_cc[1]}",
                ))
            return
        except (ImportError, Exception):
            pass

        # 兜底 torch.cuda
        try:
            import torch
            if torch.cuda.is_available():
                info.has_nvidia_gpu = True
                info.gpu_count = torch.cuda.device_count()
                for i in range(info.gpu_count):
                    name = torch.cuda.get_device_name(i)
                    try:
                        total_mem = torch.cuda.get_device_properties(i).total_memory
                        vram_gb = round(total_mem / (1024 ** 3), 1)

                        reserved = torch.cuda.memory_reserved(i)
                        free_vram = round((total_mem - reserved) / (1024 ** 3), 1)
                    except Exception:
                        vram_gb = 8.0  # fallback
                        free_vram = 4.0

                    info.gpus.append(GPUInfo(
                        index=i, name=name,
                        vram_total_gb=vram_gb,
                        vram_free_gb=free_vram,
                    ))
                return
        except ImportError:
            pass

        # 最后兜底: nvidia-smi 命令
        try:
            import subprocess
            result = subprocess.run(
                ["nvidia-smi", "--query-gpu=index,name,memory.total,memory.free",
                 "--format=csv,noheader,nounits"],
                capture_output=True, text=True, timeout=10
            )
            if result.returncode == 0:
                lines = result.stdout.strip().split("\n")
                for line in lines:
                    parts = [p.strip() for p in line.split(",")]
                    if len(parts) >= 4:
                        info.has_nvidia_gpu = True
                        info.gpu_count += 1
                        info.gpus.append(GPUInfo(
                            index=int(parts[0]),
                            name=parts[1],
                            vram_total_gb=float(parts[2]) / 1024,
                            vram_free_gb=float(parts[3]) / 1024,
                        ))
        except Exception:
            pass

    # ---- Apple Silicon ----

    @staticmethod
    def _detect_apple_silicon(info: HardwareInfo):
        if info.os_type == "darwin" and info.arch in ("arm64", "aarch64"):
            try:
                import subprocess
                result = subprocess.run(
                    ["sysctl", "-n", "machdep.cpu.brand_string"],
                    capture_output=True, text=True, timeout=5
                )
                if "Apple" in result.stdout:
                    info.has_apple_silicon = True
            except Exception:
                # 所有 M 系列 Mac 都是 arm64
                info.has_apple_silicon = True

    # ---- AMD GPU ----

    @staticmethod
    def _detect_amd_gpu(info: HardwareInfo):
        info.rocm_available = os.path.exists("/opt/rocm")
        if info.rocm_available:
            info.has_amd_gpu = True
            try:
                import subprocess
                result = subprocess.run(
                    ["rocm-smi", "--showmeminfo", "vram", "--csv"],
                    capture_output=True, text=True, timeout=10
                )
                if result.returncode == 0:
                    info.has_amd_gpu = True
            except Exception:
                pass


# ==================== 便捷函数 ====================

def detect_hardware() -> HardwareInfo:
    return HardwareDetector.detect()


def format_hardware_summary(info: HardwareInfo) -> str:
    """返回人类可读的硬件摘要"""
    lines = [f"OS: {info.os_type} ({info.arch})", f"CPU: {info.cpu_cores} cores"]
    if info.cpu_model:
        lines[-1] += f" - {info.cpu_model}"
    lines.append(f"RAM: {info.total_ram_gb:.1f} GB (可用 {info.available_ram_gb:.1f} GB)")

    if info.has_nvidia_gpu:
        for gpu in info.gpus:
            lines.append(f"GPU #{gpu.index}: {gpu.name} ({gpu.vram_total_gb:.1f} GB)")
        lines.append(f"Driver: {info.nvidia_driver_version}")
    elif info.has_apple_silicon:
        lines.append("Apple Silicon (统一内存)")
    elif info.rocm_available:
        lines.append(f"AMD GPU ({info.gpu_count} 个)")
    else:
        lines.append("GPU: 未检测到独立 GPU (CPU Only)")

    lines.append(f"磁盘剩余: {info.disk_free_gb:.1f} GB")
    return "\n".join(lines)
