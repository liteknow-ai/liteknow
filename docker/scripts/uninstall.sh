#!/bin/bash
# ============================================================
# AiLite 卸载脚本 (Linux)
# 停止并删除容器、网络，可选删除数据卷
# ============================================================

set -e

# -------------------- 颜色定义 --------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

info()    { echo -e "${BLUE}[INFO]${NC} $1"; }
success() { echo -e "${GREEN}[OK]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
error()   { echo -e "${RED}[ERROR]${NC} $1"; }

# -------------------- 获取脚本目录 --------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(dirname "$SCRIPT_DIR")"

# -------------------- 检测 Docker Compose 命令 --------------------
detect_compose_cmd() {
    if docker compose version &> /dev/null; then
        echo "docker compose"
    elif command -v docker-compose &> /dev/null; then
        echo "docker-compose"
    else
        echo ""
    fi
}

COMPOSE_CMD=$(detect_compose_cmd)

if [ -z "$COMPOSE_CMD" ]; then
    error "未检测到 Docker Compose，无法继续卸载"
    exit 1
fi

# -------------------- 打印横幅 --------------------
echo -e "${RED}"
echo "  ╔══════════════════════════════════════╗"
echo "  ║          AiLite 卸载脚本              ║"
echo "  ╚══════════════════════════════════════╝"
echo -e "${NC}"

echo -e "${YELLOW}警告: 此操作将停止并删除 AiLite 所有容器和网络${NC}"
echo ""

# -------------------- 询问是否删除数据卷 --------------------
read -p "是否同时删除数据卷（MySQL数据、上传文件、模型文件等）? [y/N]: " remove_volumes
REMOVE_VOLUMES=false
if [[ "$remove_volumes" =~ ^[Yy]$ ]]; then
    REMOVE_VOLUMES=true
    echo -e "${RED}将删除所有数据卷，数据将无法恢复！${NC}"
    read -p "确认删除数据卷? 请输入 YES 确认: " confirm
    if [ "$confirm" != "YES" ]; then
        REMOVE_VOLUMES=false
        info "已取消删除数据卷"
    fi
fi

echo ""

# -------------------- 停止并删除容器 --------------------
info "停止并删除 AiLite 容器..."
cd "$DOCKER_DIR"

if [ "$REMOVE_VOLUMES" = true ]; then
    $COMPOSE_CMD down -v
    success "容器和数据卷已删除"
else
    $COMPOSE_CMD down
    success "容器已删除（数据卷保留）"
fi

# -------------------- 清理悬空镜像 --------------------
info "清理悬空 Docker 镜像..."
docker image prune -f 2>/dev/null || true
success "悬空镜像已清理"

# -------------------- 显示结果 --------------------
echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║          AiLite 卸载完成！                   ║${NC}"
echo -e "${GREEN}╠══════════════════════════════════════════════╣${NC}"
if [ "$REMOVE_VOLUMES" = true ]; then
    echo -e "${GREEN}║${NC}  所有容器、网络和数据卷已删除            ${GREEN}║${NC}"
else
    echo -e "${GREEN}║${NC}  容器和网络已删除，数据卷保留              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  如需彻底删除数据卷，请执行:              ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  docker volume rm ailite_mysql_data       ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  docker volume rm ailite_milvus_data      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  docker volume rm ailite_upload_data      ${GREEN}║${NC}"
    echo -e "${GREEN}║${NC}  docker volume rm ailite_model_data       ${GREEN}║${NC}"
fi
echo -e "${GREEN}╚══════════════════════════════════════════════╝${NC}"
