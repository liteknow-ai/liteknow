# ============================================================
# AiLite 一键安装脚本 (Windows PowerShell)
# 适用于 Windows 10/11 + Docker Desktop
# ============================================================

$ErrorActionPreference = "Stop"

# -------------------- 辅助函数 --------------------
function Write-Info($msg)    { Write-Host "[INFO] $msg" -ForegroundColor Blue }
function Write-Ok($msg)      { Write-Host "[OK] $msg" -ForegroundColor Green }
function Write-Warn($msg)    { Write-Host "[WARN] $msg" -ForegroundColor Yellow }
function Write-Err($msg)     { Write-Host "[ERROR] $msg" -ForegroundColor Red }

function Print-Banner {
    Write-Host ""
    Write-Host "  ==================================================" -ForegroundColor Cyan
    Write-Host "          AiLite 一键安装脚本 (Windows)             " -ForegroundColor Cyan
    Write-Host "     中小企业轻量化私有化 AI 中台                   " -ForegroundColor Cyan
    Write-Host "  ==================================================" -ForegroundColor Cyan
    Write-Host ""
}

# -------------------- 获取脚本目录 --------------------
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DockerDir = Split-Path -Parent $ScriptDir

# -------------------- 检查 Docker Desktop --------------------
function Check-Docker {
    Write-Info "检查 Docker 是否已安装..."
    try {
        $version = docker --version 2>&1
        Write-Ok "Docker 已安装: $version"
    } catch {
        Write-Err "Docker 未安装！"
        Write-Host ""
        Write-Host "请先安装 Docker Desktop: https://www.docker.com/products/docker-desktop"
        exit 1
    }
}

function Check-DockerRunning {
    Write-Info "检查 Docker Desktop 是否运行..."
    try {
        $null = docker info 2>&1
        Write-Ok "Docker Desktop 正在运行"
    } catch {
        Write-Err "Docker Desktop 未运行！"
        Write-Host "请启动 Docker Desktop 后重试"
        exit 1
    }
}

# -------------------- 检查 Docker Compose --------------------
function Check-DockerCompose {
    Write-Info "检查 Docker Compose 是否可用..."
    try {
        $null = docker compose version 2>&1
        $script:ComposeCmd = "docker compose"
        Write-Ok "Docker Compose V2 已安装"
    } catch {
        try {
            $null = docker-compose --version 2>&1
            $script:ComposeCmd = "docker-compose"
            Write-Ok "Docker Compose V1 已安装"
        } catch {
            Write-Err "Docker Compose 未安装！"
            Write-Host "请在 Docker Desktop 中启用 Compose 功能，或安装 docker-compose"
            exit 1
        }
    }
}

# -------------------- 检查端口占用 --------------------
function Check-Ports {
    Write-Info "检查端口占用情况..."
    $ports = @(80, 3306, 8000, 8080, 9000, 9001, 19530, 9091)
    $occupied = @()

    foreach ($port in $ports) {
        $conn = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
        if ($conn) {
            $occupied += $port
        }
    }

    if ($occupied.Count -gt 0) {
        Write-Warn "以下端口已被占用: $($occupied -join ', ')"
        Write-Warn "可能会导致服务启动失败，请确保这些端口可用"
        $confirm = Read-Host "是否继续安装? [y/N]"
        if ($confirm -notmatch '^[Yy]$') {
            Write-Info "安装已取消"
            exit 0
        }
    } else {
        Write-Ok "所需端口均可用"
    }
}

# -------------------- 创建数据目录 --------------------
function Create-DataDirs {
    Write-Info "创建数据目录..."
    $dirs = @(
        "$DockerDir\data\mysql",
        "$DockerDir\data\minio",
        "$DockerDir\data\milvus",
        "$DockerDir\data\uploads",
        "$DockerDir\data\models",
        "$DockerDir\data\logs"
    )
    foreach ($dir in $dirs) {
        if (-not (Test-Path $dir)) {
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
        }
    }
    Write-Ok "数据目录创建完成"
}

# -------------------- 构建并启动 --------------------
function Build-AndStart {
    Write-Info "构建 Docker 镜像并启动服务..."
    Write-Host ""
    Write-Host "提示: 首次构建可能需要较长时间，请耐心等待..." -ForegroundColor Yellow
    Write-Host ""

    Push-Location $DockerDir
    try {
        # 1. 启动中间件 (MySQL, MinIO, Milvus)
        Write-Info "启动中间件服务 (MySQL, MinIO, Milvus)..."
        if ($script:ComposeCmd -eq "docker compose") {
            docker compose -f docker-compose.middleware.yml up -d
        } else {
            docker-compose -f docker-compose.middleware.yml up -d
        }
        if ($LASTEXITCODE -ne 0) {
            Write-Err "中间件服务启动失败"
            exit 1
        }
        Write-Ok "中间件服务已启动"

        # 2. 构建并启动业务服务 (Backend, AI, Frontend)
        Write-Info "构建并启动业务服务..."
        if ($script:ComposeCmd -eq "docker compose") {
            docker compose up -d --build
        } else {
            docker-compose up -d --build
        }

        if ($LASTEXITCODE -eq 0) {
            Write-Ok "业务服务已启动"
        } else {
            Write-Err "业务服务构建或启动失败，请检查日志"
            exit 1
        }
    } finally {
        Pop-Location
    }
}

# -------------------- 等待服务就绪 --------------------
function Wait-ForServices {
    Write-Info "等待服务就绪..."

    # 等待 MySQL
    Write-Info "等待 MySQL 启动..."
    $maxWait = 120
    $waited = 0
    while ($waited -lt $maxWait) {
        try {
            $result = docker exec ailite-mysql mysqladmin ping -h localhost -u root -pailite123456 2>&1
            if ($result -match "alive") {
                Write-Ok "MySQL 已就绪"
                break
            }
        } catch {}
        Start-Sleep -Seconds 5
        $waited += 5
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "MySQL 启动超时，请手动检查"
    }

    # 等待 MinIO
    Write-Info "等待 MinIO 启动..."
    $waited = 0
    $maxWait = 120
    while ($waited -lt $maxWait) {
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:9000/minio/health/live" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
            Write-Ok "MinIO 已就绪"
            break
        } catch {}
        Start-Sleep -Seconds 5
        $waited += 5
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "MinIO 启动超时，请手动检查"
    }

    # 等待 Milvus
    Write-Info "等待 Milvus 启动..."
    $waited = 0
    $maxWait = 120
    while ($waited -lt $maxWait) {
        try {
            $result = docker exec ailite-milvus curl -sf http://localhost:9091/healthz 2>&1
            if ($LASTEXITCODE -eq 0) {
                Write-Ok "Milvus 已就绪"
                break
            }
        } catch {}
        Start-Sleep -Seconds 5
        $waited += 5
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "Milvus 启动超时，请手动检查"
    }

    # 等待后端
    Write-Info "等待后端服务启动..."
    $waited = 0
    $maxWait = 180
    while ($waited -lt $maxWait) {
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:8080/api/system/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
            Write-Ok "后端服务已就绪"
            break
        } catch {}
        Start-Sleep -Seconds 5
        $waited += 5
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "后端服务启动超时，请手动检查"
    }

    # 等待 AI 服务
    Write-Info "等待 AI 服务启动..."
    $waited = 0
    $maxWait = 120
    while ($waited -lt $maxWait) {
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:8000/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
            Write-Ok "AI 服务已就绪"
            break
        } catch {}
        Start-Sleep -Seconds 5
        $waited += 5
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "AI 服务启动超时，请手动检查"
    }

    # 等待前端
    Write-Info "等待前端服务启动..."
    $waited = 0
    $maxWait = 60
    while ($waited -lt $maxWait) {
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:80" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
            Write-Ok "前端服务已就绪"
            break
        } catch {}
        Start-Sleep -Seconds 3
        $waited += 3
        Write-Host -NoNewline "  等待中... ${waited}s/${maxWait}s`r"
    }
    if ($waited -ge $maxWait) {
        Write-Warn "前端服务启动超时，请手动检查"
    }
}

# -------------------- 打印安装结果 --------------------
function Print-Result {
    Write-Host ""
    Write-Host "  ==================================================" -ForegroundColor Green
    Write-Host "          AiLite 安装完成！                        " -ForegroundColor Green
    Write-Host "  ==================================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "  前端地址:  http://localhost              " -ForegroundColor Cyan
    Write-Host "  后端地址:  http://localhost:8080          " -ForegroundColor Cyan
    Write-Host "  AI服务:    http://localhost:8000          " -ForegroundColor Cyan
    Write-Host "  MinIO控制台: http://localhost:9001        " -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  默认账号:  admin                          " -ForegroundColor Cyan
    Write-Host "  默认密码:  admin123                       " -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  请及时修改默认密码！                       " -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  ==================================================" -ForegroundColor Green
    Write-Host "  常用命令:                                       " -ForegroundColor Green
    Write-Host "    查看日志: docker compose logs -f              " -ForegroundColor Green
    Write-Host "    停止服务: docker compose down                 " -ForegroundColor Green
    Write-Host "    重启服务: docker compose restart              " -ForegroundColor Green
    Write-Host "    查看状态: docker compose ps                   " -ForegroundColor Green
    Write-Host "  ==================================================" -ForegroundColor Green
    Write-Host ""
}

# -------------------- 主流程 --------------------
Print-Banner

Check-Docker
Check-DockerRunning
Check-DockerCompose
Check-Ports

Write-Host ""

Create-DataDirs

Write-Host ""

Build-AndStart

Write-Host ""

Wait-ForServices

Print-Result
