"""PluginRegistry — 插件注册中心，管理插件的生命周期和多实例。"""

import logging
from dataclasses import dataclass, field
from typing import Dict, Optional

from fastapi import FastAPI

from app.plugin.base import BasePlugin

logger = logging.getLogger(__name__)


@dataclass
class InstanceHolder:
    """持有单个插件实例的信息"""
    plugin_key: str
    instance: BasePlugin
    config: dict = field(default_factory=dict)
    active: bool = False


class PluginRegistry:
    """插件注册中心，管理插件的发现、实例化、激活。

    多实例支持：
    - _plugins: plugin_key → plugin_class（用于创建新实例）
    - _instances: instance_id → InstanceHolder（运行中的实例）
    """

    def __init__(self):
        # plugin_key → 插件类（从 entry_points 发现后存储，用于创建实例）
        self._plugin_classes: Dict[str, type] = {}
        # instance_id → InstanceHolder
        self._instances: Dict[str, InstanceHolder] = {}
        # 记录每个实例注册的 MCP router，用于卸载时清理
        self._instance_mcp_routers: Dict[str, object] = {}
        # 旧版单实例模式的兼容
        self._legacy_active: Dict[str, bool] = {}
        self._legacy_mcp_routers: Dict[str, object] = {}

    # ── 从 entry_points 发现 ────────────────────────────────────

    def discover_from_entry_points(self):
        """扫描 entry_points['liteknow.plugins']，注册所有插件类（不实例化）。"""
        try:
            from importlib.metadata import entry_points

            eps = entry_points(group="liteknow.plugins")
        except ImportError:
            import pkg_resources

            eps = pkg_resources.iter_entry_points("liteknow.plugins")

        for ep in eps:
            key = ep.name
            if key in self._plugin_classes:
                continue
            try:
                plugin_class = ep.load()
                # 实例化一次以获取 plugin_key
                temp_instance: BasePlugin = plugin_class()
                plugin_key = temp_instance.get_plugin_key()
                del temp_instance
                self._plugin_classes[plugin_key] = plugin_class
                logger.info("Discovered plugin: %s (from %s)", plugin_key, ep.value)
            except Exception as e:
                logger.warning("Failed to load plugin %s: %s", ep.name, e)

    # ── 旧版单实例安装/卸载（向后兼容） ──────────────────────────

    async def install(self, plugin_key: str, app: FastAPI, config: dict | None = None):
        """旧版安装：安装并激活插件（单实例模式）。如果提供了 config，创建实例。"""
        if config:
            # 新流程：通过 config 创建实例
            instance_id = f"legacy-{plugin_key}"
            self.register_instance(instance_id, plugin_key, config)
            mcp_router = self._create_instance_router(instance_id, plugin_key)
            app.include_router(mcp_router, prefix=f"/mcp/{instance_id}")
            self._instance_mcp_routers[instance_id] = mcp_router
            await self.activate_instance(instance_id)
            logger.info("Legacy install with config: plugin=%s instance=%s", plugin_key, instance_id)
        else:
            # 仅安装代码，不激活
            logger.info("Plugin code installed (not activated): %s", plugin_key)

    async def uninstall(self, plugin_key: str, app: FastAPI):
        """停用并卸载插件（旧版，清理所有关联实例）。"""
        # 清理该 plugin_key 的所有实例
        instance_ids = [
            iid for iid, holder in self._instances.items()
            if holder.plugin_key == plugin_key
        ]
        for iid in instance_ids:
            await self.remove_instance(iid)

        # 清理旧版兼容路由
        self._remove_routes(app, plugin_key)
        self._legacy_mcp_routers.pop(plugin_key, None)
        self._legacy_active.pop(plugin_key, None)

        logger.info("Plugin completely deactivated: %s", plugin_key)

    # ── 新多实例管理 ───────────────────────────────────────────

    def register_instance(self, instance_id: str, plugin_key: str, config: dict | None = None):
        """注册一个新的插件实例（不激活）。"""
        plugin_cls = self._plugin_classes.get(plugin_key)
        if not plugin_cls:
            raise ValueError(f"插件未发现: {plugin_key}，请先安装")
        instance: BasePlugin = plugin_cls()
        self._instances[instance_id] = InstanceHolder(
            plugin_key=plugin_key,
            instance=instance,
            config=config or {},
            active=False,
        )
        logger.info("Instance registered: id=%s plugin=%s", instance_id, plugin_key)

    async def remove_instance(self, instance_id: str, app: FastAPI | None = None):
        """移除并停用实例。"""
        holder = self._instances.pop(instance_id, None)
        if not holder:
            logger.warning("Instance not found: %s", instance_id)
            return
        if holder.active:
            await holder.instance.on_deactivate()
            logger.info("Instance deactivated: %s", instance_id)
        # 清理 MCP 工具注册
        from app.mcp_server import unregister_instance_tools
        unregister_instance_tools(instance_id)
        # 清理路由
        if app:
            self._remove_routes_by_prefix(app, f"/mcp/{instance_id}")
        self._instance_mcp_routers.pop(instance_id, None)
        logger.info("Instance removed: id=%s plugin=%s", instance_id, holder.plugin_key)

    async def activate_instance(self, instance_id: str):
        """激活实例（调用 on_activate 加载模型等）。"""
        holder = self._instances.get(instance_id)
        if not holder:
            raise ValueError(f"实例未注册: {instance_id}")
        if holder.active:
            logger.info("Instance already active: %s", instance_id)
            return
        await holder.instance.on_activate(holder.config)
        holder.active = True
        logger.info("Instance activated: %s (plugin=%s)", instance_id, holder.plugin_key)

    async def deactivate_instance(self, instance_id: str):
        """停用实例（不删除）。"""
        holder = self._instances.get(instance_id)
        if not holder or not holder.active:
            return
        await holder.instance.on_deactivate()
        holder.active = False
        logger.info("Instance deactivated: %s", instance_id)

    def _create_instance_router(self, instance_id: str, plugin_key: str):
        """为实例创建 MCP 路由。"""
        from app.mcp_server import create_instance_mcp_router
        return create_instance_mcp_router(instance_id, plugin_key)

    # ── 查询 ────────────────────────────────────────────────────

    def get_plugin_class(self, plugin_key: str) -> type | None:
        return self._plugin_classes.get(plugin_key)

    def get_instance(self, instance_id: str) -> InstanceHolder | None:
        return self._instances.get(instance_id)

    def list_instances(self, plugin_key: str | None = None) -> list[dict]:
        result = []
        for iid, holder in self._instances.items():
            if plugin_key and holder.plugin_key != plugin_key:
                continue
            result.append({
                "instance_id": iid,
                "plugin_key": holder.plugin_key,
                "active": holder.active,
            })
        return result

    def list_available(self) -> list:
        return [pk for pk in self._plugin_classes.keys()]

    def list_active(self) -> list:
        return [iid for iid, holder in self._instances.items() if holder.active]

    def is_active(self, plugin_key: str) -> bool:
        # 旧版兼容：检查是否有该 plugin_key 的任何实例处于激活状态
        return any(
            holder.plugin_key == plugin_key and holder.active
            for holder in self._instances.values()
        )

    # ── 内部 ────────────────────────────────────────────────────

    @staticmethod
    def _remove_routes_by_prefix(app: FastAPI, prefix: str):
        app.router.routes = [
            r for r in app.router.routes
            if not (hasattr(r, "path") and r.path.startswith(prefix))
        ]

    @staticmethod
    def _remove_routes(app: FastAPI, plugin_key: str):
        prefixes = [f"/api/plugin/{plugin_key}", f"/mcp/{plugin_key}"]
        app.router.routes = [
            r
            for r in app.router.routes
            if not (hasattr(r, "path") and any(r.path.startswith(p) for p in prefixes))
        ]
