"""mcp-pyhost: Python MCP plugin host entry point."""

import uvicorn
from fastapi import FastAPI

from app.auth import setup_auth
from app.plugin.registry import PluginRegistry
from app.plugin.router import router as plugin_router

app = FastAPI(title="LiteKnow MCP Python Plugin Host", version="1.0.0")

# 注册 MCP 内部认证中间件（Bearer Token）
setup_auth(app)

registry = PluginRegistry()

app.include_router(plugin_router)


@app.on_event("startup")
async def startup():
    registry.discover_from_entry_points()


@app.on_event("shutdown")
async def shutdown():
    for key in list(registry.list_active()):
        await registry.uninstall(key, app)


@app.get("/health")
async def health():
    return {"status": "ok", "active_plugins": registry.list_active()}


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8002, reload=True)
