"""PluginLifecycle — 插件的 pip 安装/卸载管理。"""

import importlib
import logging
import subprocess
import sys

logger = logging.getLogger(__name__)


class PluginLifecycle:
    """插件的 pip 安装/卸载管理。

    对称于 Java 端 JAR 下载 + URLClassLoader 加载。
    """

    @classmethod
    def get_package_name(cls, plugin_key: str) -> str:
        """根据 plugin_key 解析 pip 包名。"""
        return f"liteknow-plugin-{plugin_key}"

    @classmethod
    async def install_package(cls, plugin_key: str, package_name: str | None = None):
        """pip install 插件包。"""
        pkg = package_name or cls.get_package_name(plugin_key)
        logger.info("Installing package: %s", pkg)
        subprocess.check_call([sys.executable, "-m", "pip", "install", pkg])
        logger.info("Package installed: %s", pkg)

    @classmethod
    async def uninstall_package(cls, plugin_key: str):
        """pip uninstall 插件包。"""
        pkg = cls.get_package_name(plugin_key)
        logger.info("Uninstalling package: %s", pkg)
        subprocess.check_call([sys.executable, "-m", "pip", "uninstall", "-y", pkg])
        logger.info("Package uninstalled: %s", pkg)

    @classmethod
    def reload_module(cls, package_name: str):
        """重新加载模块（安装后使 entry_points 生效）。"""
        if package_name in sys.modules:
            importlib.reload(sys.modules[package_name])
