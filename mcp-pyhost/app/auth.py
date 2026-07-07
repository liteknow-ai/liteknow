"""MCP 内部认证中间件 — Bearer Token 校验。

要求所有 /mcp/* 和 /api/plugins/* 请求携带 Authorization: Bearer <token>，
token 由 MCP_INTERNAL_TOKEN 环境变量配置（与后端 application.yml 的 ailite.mcp.internal-token 一致）。
"""

import logging
import os

from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

INTERNAL_TOKEN = os.environ.get("MCP_INTERNAL_TOKEN", "")

# 无需认证的路径前缀
SKIP_PATHS = ("/health", "/docs", "/openapi.json", "/redoc")


class McpAuthMiddleware(BaseHTTPMiddleware):
    """校验 Bearer Token 的中间件。"""

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # 跳过健康检查等公开端点
        if path.startswith(SKIP_PATHS):
            return await call_next(request)

        # 只保护 MCP 和插件管理 API
        if not (path.startswith("/mcp/") or path.startswith("/api/plugins/")):
            return await call_next(request)

        # 如果没有配置 token，跳过认证（开发/测试模式）
        if not INTERNAL_TOKEN:
            logger.warning("MCP_INTERNAL_TOKEN 未配置，跳过认证（仅适用于开发环境）")
            return await call_next(request)

        auth_header = request.headers.get("Authorization", "")
        expected = f"Bearer {INTERNAL_TOKEN}"

        if auth_header != expected:
            logger.warning("认证失败: path=%s", path)
            return Response(status_code=401, content="Unauthorized")

        return await call_next(request)


def setup_auth(app: FastAPI):
    """在 FastAPI 应用上注册认证中间件。"""
    app.add_middleware(McpAuthMiddleware)
    if INTERNAL_TOKEN:
        logger.info("MCP 内部认证已启用（token=%s…）", INTERNAL_TOKEN[:8])
    else:
        logger.warning("MCP 内部认证未配置（仅适用于开发环境）")
