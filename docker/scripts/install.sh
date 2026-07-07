#!/bin/bash
# ============================================================
# AiLite 一键安装脚本 (Linux)
# 适用于 Ubuntu 20.04+ / CentOS 7+ / Debian 11+
# ============================================================

set -e

# -------------------- 颜色定义 --------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# -------------------- 辅助函数 --------------------
info()    { echo -e "${BLUE}[INFO]${NC} $1"; }
success() { echo -e "${GREEN}[OK]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
error()   { echo -e "${RED}[ERROR]${NC} $1"; }

# -------------------- 打印横幅 --------------------
print_banner() {
    echo -e "${CYAN}"
    echo "  ╔══════════════════════════════════════╗"
    echo "  ║          AiLite 一键安装脚本          ║"
    echo "  ║   中小企业轻量化私有化 AI 中台        ║"
    echo "  ╚══════════════════════════════════════╝"
    echo -e "${NC}"
}

# -------------------- 获取脚本所在目录 --------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(dirname "$SCRIPT_DIR")"

# -------------------- 检查 Docker --------------------
check_docker() {
    info "检查 Docker 是否已安装..."
    if ! command -v docker &> /dev/null; then
        error "Docker 未安装！"
        echo ""
        echo "请先安装 Docker："
        echo "  Ubuntu/Debian:  curl -fsSL https://get.docker.com | sh"
        echo "  CentOS:         yum install -y docker-ce docker-ce-cli containerd.io"
        echo "  官方文档:        https://docs.docker.com/engine/install/"
        exit 1
    fi
    success "Docker 已安装: $(docker --version)"
}

# -------------------- 检查 Docker Compose --------------------
check_docker_compose() {
    info "检查 Docker Compose 是否可用..."
    # 优先检测 docker compose (V2 插件)
    if docker compose version &> /dev/null; then
        COMPOSE_CMD="docker compose"
        success "Docker Compose V2 已安装: $(docker compose version)"
    elif command -v docker-compose &> /dev/null; then
        COMPOSE_CMD="docker-compose"
        success "Docker Compose V1 已安装: $(docker-compose --version)"
    else
        error "Docker Compose 未安装！"
        echo ""
        echo "请安装 Docker Compose："
        echo "  V2 插件 (推荐):  apt install docker-compose-plugin"
        echo "  V1 独立版:       sudo curl -L \"https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)\" -o /usr/local/bin/docker-compose && sudo chmod +x /usr/local/bin/docker-compose"
        exit 1
    fi
}

# -------------------- 检查 Docker 服务是否运行 --------------------
check_docker_running() {
    info "检查 Docker 服务是否运行..."
    if ! docker info &> /dev/null; then
        error "Docker 服务未运行！"
        echo "请启动 Docker 服务："
        echo "  sudo systemctl start docker"
        exit 1
    fi
    success "Docker 服务正在运行"
}

# -------------------- 检查端口占用 --------------------
check_ports() {
    info "检查端口占用情况..."
    local ports=(80 3306 8000 8080 9000 9001 19530 9091)
    local occupied=()

    for port in "${ports[@]}"; do
        if ss -tlnp 2>/dev/null | grep -q ":${port} " || \
           netstat -tlnp 2>/dev/null | grep -q ":${port} "; then
            occupied+=("$port")
        fi
    done

    if [ ${#occupied[@]} -gt 0 ]; then
        warn "以下端口已被占用: ${occupied[*]}"
        warn "可能会导致服务启动失败，请确保这些端口可用"
        read -p "是否继续安装? [y/N]: " confirm
        if [[ ! "$confirm" =~ ^[Yy]$ ]]; then
            info "安装已取消"
            exit 0
        fi
    else
        success "所需端口均可用"
    fi
}

# -------------------- 创建数据目录 --------------------
create_data_dirs() {
    info "创建数据目录..."
    mkdir -p "$DOCKER_DIR/data/mysql"
    mkdir -p "$DOCKER_DIR/data/minio"
    mkdir -p "$DOCKER_DIR/data/milvus"
    mkdir -p "$DOCKER_DIR/data/uploads"
    mkdir -p "$DOCKER_DIR/data/models"
    mkdir -p "$DOCKER_DIR/data/logs"
    success "数据目录创建完成"
}

# -------------------- 构建并启动服务 --------------------
build_and_start() {
    info "构建 Docker 镜像并启动服务..."
    echo ""
    echo -e "${YELLOW}提示: 首次构建可能需要较长时间，请耐心等待...${NC}"
    echo ""

    cd "$DOCKER_DIR"

    # 1. 启动中间件 (MySQL, MinIO, Milvus)
    info "启动中间件服务 (MySQL, MinIO, Milvus)..."
    $COMPOSE_CMD -f docker-compose.middleware.yml up -d
    if [ $? -ne 0 ]; then
        error "中间件服务启动失败"
        exit 1
    fi
    success "中间件服务已启动"

    # 2. 构建并启动业务服务 (Backend, AI, Frontend)
    info "构建并启动业务服务..."
    $COMPOSE_CMD up -d --build
    if [ $? -eq 0 ]; then
        success "业务服务已启动"
    else
        error "业务服务构建或启动失败，请检查日志"
        exit 1
    fi
}

# -------------------- 等待服务就绪 --------------------
wait_for_services() {
    info "等待服务就绪..."

    # 等待 MySQL
    info "等待 MySQL 启动..."
    local max_wait=120
    local waited=0
    while [ $waited -lt $max_wait ]; do
        if docker exec ailite-mysql mysqladmin ping -h localhost -u root -pailite123456 &> /dev/null; then
            success "MySQL 已就绪"
            break
        fi
        sleep 5
        waited=$((waited + 5))
        echo -ne "  等待中... ${waited}s/${max_wait}s\r"
    done
    if [ $waited -ge $max_wait ]; then
        warn "MySQL 启动超时，请手动检查"
    fi

    # 等待 MinIO
    info "等待 MinIO 启动..."
    waited=0
    while [ $waited -lt $max_wait ]; do
        if docker exec ailite-minio mc ready local &> /dev/null 2>&1 || \
           curl -sf http://localhost:9000/minio/health/live &> /dev/null; then
            success "MinIO 已就绪"
            break
        fi
        sleep 5
        waited=$((waited + 5))
        echo -ne "  等待中... ${waited}s/${max_wait}s\r"
    done
    if [ $waited -ge $max_wait ]; then
        warn "MinIO 启动超时，请手动检查"
    fi

    # 等待 Milvus
    info "等待 Milvus 启动..."
    waited=0
    while [ $waited -lt $max_wait ]; do
        if docker exec ailite-milvus curl -sf http://localhost:9091/healthz &> /dev/null; then
            success "Milvus 已就绪"
            break
        fi
        sleep 5
        waited=$((waited + 5))
        echo -ne "  等待中... ${waited}s/${max_wait}s\r"
    done
    if [ $waited -ge $max_wait ]; then
        warn "Milvus 启动超时，请手动检查"
    fi

    # 等待后端服务
    info "等待后端服务启动..."
    waited=0
    max_wait=180
    while [ $waited -lt $max_wait ]; do
        if curl -sf http://localhost:8080/api/system/health &> /dev/null; then
            success "后端服务已就绪"
            break
        fi
        sleep 5
        waited=$((waited + 5))
        echo -ne "  等待中... ${waited}s/${max_wait}s\r"
    done
    if [ $waited -ge $max_wait ]; then
        warn "后端服务启动超时，请手动检查"
    fi

    # 等待 AI 服务
    info "等待 AI 服务启动..."
    waited=0
    max_wait=120
    while [ $waited -lt $max_wait ]; do
        if curl -sf http://localhost:8000/health &> /dev/null; then
            success "AI 服务已就绪"
            break
        fi
        sleep 5
        waited=$((waited + 5))
        echo -ne "  等待中... ${waited}s/${max_wait}s\r"
    done
    if [ $waited -ge $max_wait ]; then
        warn "AI 服务启动超时，请手动检查"
    fi

    # 等待前端
    info "等待前端服务启动..."
    waited=0
    while [ $waited -lt 60 ]; do
        if curl -sf http://localhost:80 &> /dev/null; then
            success "前端服务已就绪"
            break
        fi
        sleep 3
        waited=$((waited + 3))
        echo -ne "  等待中... ${waited}s/60s\r"
    done
    if [ $waited -ge 60 ]; then
        warn "前端服务启动超时，请手动检查"
    fi
}

# -------------------- 打印安装结果 --------------------
print_result() {
    echo ""
    echo -e "${GREEN}╔══════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║          AiLite 安装完成！                   ║${NC}"
    echo -e "${GREEN}╠══════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}前端地址:${NC}  http://localhost              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}后端地址:${NC}  http://localhost:8080          ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}AI服务:${NC}    http://localhost:8000          ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}MinIO控制台:${NC} http://localhost:9001       ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}默认账号:${NC}  admin                       ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${CYAN}默认密码:${NC}  admin123                    ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  ${YELLOW}请及时修改默认密码！${NC}                     ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
    echo -e "${GREEN}╠══════════════════════════════════════════════╣${NC}"
    echo -e "${GREEN}║${NC}  常用命令:                                    ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    查看日志: docker compose logs -f           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    停止服务: docker compose down              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    重启服务: docker compose restart           ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}    查看状态: docker compose ps                ${GREEN}║${NC}"
    echo -e "${GREEN}╚══════════════════════════════════════════════╝${NC}"
}

# -------------------- 主流程 --------------------
main() {
    print_banner

    # 1. 环境检查
    check_docker
    check_docker_compose
    check_docker_running
    check_ports

    echo ""

    # 2. 准备工作
    create_data_dirs

    echo ""

    # 3. 构建并启动
    build_and_start

    echo ""

    # 4. 等待就绪
    wait_for_services

    # 5. 输出结果
    print_result
}

main "$@"
