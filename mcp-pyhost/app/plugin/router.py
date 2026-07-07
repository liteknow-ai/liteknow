"""Plugin management API — 由 api 端调用。"""

import logging

from fastapi import APIRouter, Request

from app.plugin.lifecycle import PluginLifecycle
from app.plugin.registry import PluginRegistry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/plugins", tags=["plugin-management"])

# registry is injected by main.py at startup
_registry: PluginRegistry | None = None


def init_registry(registry: PluginRegistry):
    global _registry
    _registry = registry


@router.post("/install")
async def install_plugin(body: dict, request: Request):
    """安装 Python 包。

    可由首次安装流程调用（plugin_key 不含 config）。
    向后兼容：如果包含 config，视为旧版单实例安装。
    """
    plugin_key = body["plugin_key"]
    config = body.get("config")
    md5 = body.get("md5")

    registry = _get_registry()

    # 如果插件尚未注册（未本地安装），尝试 pip install
    if plugin_key not in registry._plugin_classes:
        await PluginLifecycle.install_package(plugin_key)
        registry.discover_from_entry_points()

    if config is not None:
        # 旧版兼容：带 config 的 install 直接创建实例
        from app.mcp_server import create_instance_mcp_router
        instance_id = body.get("instance_id", f"legacy-{plugin_key}")
        registry.register_instance(instance_id, plugin_key, config)
        mcp_router = create_instance_mcp_router(instance_id, plugin_key)
        request.app.include_router(mcp_router, prefix=f"/mcp/{instance_id}")
        await registry.activate_instance(instance_id)
        return {"status": "active", "plugin_key": plugin_key, "instance_id": instance_id}
    else:
        # 新版：仅安装代码
        return {"status": "installed", "plugin_key": plugin_key}


@router.post("/uninstall")
async def uninstall_plugin(body: dict, request: Request):
    """停用所有实例 → pip uninstall。"""
    plugin_key = body["plugin_key"]

    registry = _get_registry()

    # 停用该 plugin_key 的所有实例
    instance_ids_to_remove = [
        iid for iid, holder in list(registry._instances.items())
        if holder.plugin_key == plugin_key
    ]
    for iid in instance_ids_to_remove:
        await registry.remove_instance(iid, request.app)

    await PluginLifecycle.uninstall_package(plugin_key)

    return {"status": "deactivated", "plugin_key": plugin_key}


@router.post("/instances")
async def register_instance(body: dict, request: Request):
    """注册并激活一个插件实例。"""
    instance_id = body["instance_id"]
    plugin_key = body["plugin_key"]
    config = body.get("config", {})

    registry = _get_registry()

    registry.register_instance(instance_id, plugin_key, config)

    # 注册 MCP 路由
    from app.mcp_server import create_instance_mcp_router
    mcp_router = create_instance_mcp_router(instance_id, plugin_key)
    request.app.include_router(mcp_router, prefix=f"/mcp/{instance_id}")

    await registry.activate_instance(instance_id)

    logger.info("Instance registered and activated: id=%s plugin=%s", instance_id, plugin_key)
    return {"status": "active", "instance_id": instance_id, "plugin_key": plugin_key}


@router.delete("/instances/{instance_id}")
async def remove_instance(instance_id: str, request: Request):
    """停用并移除一个插件实例。"""
    registry = _get_registry()
    await registry.remove_instance(instance_id, request.app)
    return {"status": "removed", "instance_id": instance_id}


@router.get("/instances")
async def list_instances(plugin_key: str | None = None):
    """列出实例（可按 plugin_key 过滤）。"""
    registry = _get_registry()
    return {"instances": registry.list_instances(plugin_key)}


@router.get("/")
async def list_plugins():
    """列出所有插件状态。"""
    registry = _get_registry()
    return {
        "available": registry.list_available(),
        "active": registry.list_active(),
    }


@router.get("/{plugin_key}/status")
async def plugin_status(plugin_key: str):
    """查询单个插件状态。"""
    registry = _get_registry()
    instances = registry.list_instances(plugin_key)
    return {
        "plugin_key": plugin_key,
        "active": registry.is_active(plugin_key),
        "instances": instances,
    }


def _get_registry() -> PluginRegistry:
    if _registry is None:
        from app.main import registry

        return registry
    return _registry
