#!/bin/bash
# ============================================================
# AiLite 备份脚本 (Linux)
# 备份 MySQL 数据和上传文件到指定目录（带时间戳）
# ============================================================

set -e

# -------------------- 颜色定义 --------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

info()    { echo -e "${BLUE}[INFO]${NC} $1"; }
success() { echo -e "${GREEN}[OK]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
error()   { echo -e "${RED}[ERROR]${NC} $1"; }

# -------------------- 获取脚本目录 --------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(dirname "$SCRIPT_DIR")"

# -------------------- 配置 --------------------
BACKUP_ROOT="${1:-$DOCKER_DIR/backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="$BACKUP_ROOT/ailite_backup_$TIMESTAMP"

# MySQL 容器名
MYSQL_CONTAINER="ailite-mysql"
MYSQL_USER="root"
MYSQL_PASSWORD="${MYSQL_ROOT_PASSWORD:-ailite123456}"

# -------------------- 打印横幅 --------------------
echo -e "${BLUE}"
echo "  ╔══════════════════════════════════════╗"
echo "  ║          AiLite 备份脚本              ║"
echo "  ╚══════════════════════════════════════╝"
echo -e "${NC}"

# -------------------- 检查 MySQL 容器是否运行 --------------------
info "检查 MySQL 容器是否运行..."
if ! docker ps --format '{{.Names}}' | grep -q "^${MYSQL_CONTAINER}$"; then
    error "MySQL 容器未运行，请先启动服务"
    exit 1
fi
success "MySQL 容器正在运行"

# -------------------- 创建备份目录 --------------------
info "创建备份目录: $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
success "备份目录已创建"

# -------------------- 备份 MySQL 数据 --------------------
info "开始备份 MySQL 数据库..."
MYSQL_DUMP_FILE="$BACKUP_DIR/ailite_db.sql"

docker exec "$MYSQL_CONTAINER" \
    mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" \
    --single-transaction \
    --routines \
    --triggers \
    --events \
    --set-gtid-purged=OFF \
    ailite > "$MYSQL_DUMP_FILE" 2>/dev/null

if [ -f "$MYSQL_DUMP_FILE" ] && [ -s "$MYSQL_DUMP_FILE" ]; then
    success "MySQL 数据库备份完成: $(du -h "$MYSQL_DUMP_FILE" | cut -f1)"
else
    error "MySQL 数据库备份失败"
    exit 1
fi

# -------------------- 备份上传文件 --------------------
info "开始备份上传文件..."
UPLOAD_BACKUP_FILE="$BACKUP_DIR/uploads.tar.gz"

# 从 Docker 卷中复制上传文件
docker run --rm \
    -v ailite_upload_data:/source:ro \
    -v "$BACKUP_DIR":/backup \
    alpine tar czf /backup/uploads.tar.gz -C /source .

if [ -f "$UPLOAD_BACKUP_FILE" ]; then
    success "上传文件备份完成: $(du -h "$UPLOAD_BACKUP_FILE" | cut -f1)"
else
    warn "上传文件备份失败或无数据"
fi

# -------------------- 备份配置文件 --------------------
info "备份配置文件..."
cp "$DOCKER_DIR/.env" "$BACKUP_DIR/.env.backup" 2>/dev/null || true
cp "$DOCKER_DIR/docker-compose.yml" "$BACKUP_DIR/docker-compose.yml.backup" 2>/dev/null || true
success "配置文件备份完成"

# -------------------- 生成备份信息 --------------------
cat > "$BACKUP_DIR/backup_info.txt" << EOF
备份时间: $(date '+%Y-%m-%d %H:%M:%S')
备份目录: $BACKUP_DIR
备份内容:
  - MySQL 数据库: ailite_db.sql
  - 上传文件: uploads.tar.gz
  - 配置文件: .env.backup, docker-compose.yml.backup
Docker 版本: $(docker --version)
容器状态:
$(docker ps --format "  - {{.Names}}: {{.Status}}" 2>/dev/null || echo "  无法获取")
EOF

# -------------------- 计算总大小 --------------------
BACKUP_SIZE=$(du -sh "$BACKUP_DIR" | cut -f1)

# -------------------- 显示结果 --------------------
echo ""
echo -e "${GREEN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║          AiLite 备份完成！                   ║${NC}"
echo -e "${GREEN}╠══════════════════════════════════════════════╣${NC}"
echo -e "${GREEN}║${NC}  备份目录: $BACKUP_DIR"
echo -e "${GREEN}║${NC}  备份大小: $BACKUP_SIZE"
echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  备份文件:                                    ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    - ailite_db.sql     (MySQL 数据)          ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    - uploads.tar.gz    (上传文件)            ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    - .env.backup       (环境变量配置)        ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    - backup_info.txt   (备份信息)            ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}                                              ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}  恢复方式:                                    ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    MySQL: docker exec -i ailite-mysql \\     ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}           mysql -uroot -p ailite < db.sql  ${GREEN}║${NC}"
echo -e "${GREEN}║${NC}    文件:  解压 uploads.tar.gz 到上传目录    ${GREEN}║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════════════╝${NC}"

# -------------------- 清理旧备份（保留最近7次） --------------------
info "清理旧备份（保留最近 7 次）..."
cd "$BACKUP_ROOT"
ls -dt ailite_backup_* 2>/dev/null | tail -n +8 | xargs rm -rf 2>/dev/null || true
success "旧备份清理完成"
