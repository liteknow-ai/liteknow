"""BasePlugin abstract class — symmetrical to jplugin-common McpPlugin SPI."""

import json
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any

from fastapi import APIRouter

from .config import ConfigFieldDef


class BasePlugin(ABC):
    """所有 Python 插件必须实现的基类。

    对称于 Java 端 McpPlugin SPI 接口 (jplugin-common)。
    Both mcp-pyhost and plugin packages depend on this shared library.

    get_plugin_key() 和 get_config_schema() 默认从插件包根目录的 plugin.json
    读取。如果插件需要 plugin.json 以外的逻辑，可以覆写这些方法。
    """

    _cached_plugin_json: dict | None = None

    def _load_plugin_json(self) -> dict:
        """加载插件包根目录的 plugin.json。"""
        if self._cached_plugin_json is not None:
            return self._cached_plugin_json
        try:
            import inspect
            module_file = inspect.getfile(type(self))
            pkg_dir = Path(module_file).parent
            json_path = pkg_dir / "plugin.json"
            if json_path.exists():
                with open(json_path, encoding="utf-8") as f:
                    self._cached_plugin_json = json.load(f)
                    return self._cached_plugin_json
        except Exception:
            pass
        self._cached_plugin_json = {}
        return self._cached_plugin_json

    def get_plugin_key(self) -> str:
        """返回插件唯一标识，与 Java 端 plugin_key 一致。默认从 plugin.json 读取。"""
        return self._load_plugin_json().get("pluginId", "")

    def get_routes(self) -> APIRouter:
        """返回该插件提供的 FastAPI 路由（已废弃）。

        MCP 插件的工具通过 MCP 协议暴露，不再通过 FastAPI REST 路由。
        保留此方法仅为向后兼容，新插件无需覆写。
        """
        return APIRouter()

    def get_config_schema(self) -> list[ConfigFieldDef]:
        """返回插件所需的配置字段定义列表。

        默认从 plugin.json 的 configSchema 读取（camelCase → snake_case 映射）。
        无需 plugin.json 的插件可覆写此方法返回空列表。
        """
        schema = self._load_plugin_json().get("configSchema", [])
        if not schema:
            return []
        result = []
        for item in schema:
            result.append(ConfigFieldDef(
                key=item["key"],
                label=item["label"],
                type=item.get("type", "string"),
                required=item.get("required", False),
                default_value=item.get("defaultValue"),
                description=item.get("description"),
                options=item.get("options"),
            ))
        return result

    @abstractmethod
    async def on_activate(self, config: dict | None = None):
        """插件激活时的初始化逻辑（如加载模型）。"""
        pass

    @abstractmethod
    async def on_deactivate(self):
        """插件停用时的清理逻辑（如释放 GPU 显存）。"""
        pass
