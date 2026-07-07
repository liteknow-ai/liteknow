#!/usr/bin/env python
"""
构建时工具定义生成器（Python 插件）。

扫描 FastMCP 实例的 @mcp.tool 注解，自动生成 input_schema，写入 plugin.json。

用法（在插件项目根目录执行）:
    python scripts/generate_tool_defs.py my_plugin/tools.py plugin.json

打包流程:
    python scripts/generate_tool_defs.py my_plugin/tools.py plugin.json
    python -m build
    → 产出 .whl（含完整 plugin.json，toolDefinitions 已填充）
"""
import importlib.util
import json
import sys
from pathlib import Path


def generate(module_path: str, plugin_json_path: str) -> None:
    module_path = Path(module_path)
    plugin_json_path = Path(plugin_json_path)

    if not module_path.exists():
        print(f"Error: Module not found: {module_path}", file=sys.stderr)
        sys.exit(1)
    if not plugin_json_path.exists():
        print(f"Error: plugin.json not found: {plugin_json_path}", file=sys.stderr)
        sys.exit(1)

    # 1. 动态加载模块
    # 需要确保模块的依赖已安装（pip install -e .）
    module_name = module_path.stem
    spec = importlib.util.spec_from_file_location(module_name, module_path)
    if spec is None or spec.loader is None:
        print(f"Error: Could not load module: {module_path}", file=sys.stderr)
        sys.exit(1)

    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)

    # 2. 查找 FastMCP 实例
    tools = []
    for attr_name in dir(module):
        attr = getattr(module, attr_name, None)
        if attr is None:
            continue
        cls_name = attr.__class__.__name__

        # FastMCP from mcp.server.fastmcp
        if cls_name == "FastMCP":
            # FastMCP >= 1.0.0: 工具定义在 _tool_manager 中
            tool_manager = getattr(attr, "_tool_manager", None)
            if tool_manager is not None and hasattr(tool_manager, "list_tools"):
                for tool in tool_manager.list_tools():
                    tools.append({
                        "name": tool.name,
                        "description": tool.description,
                        "input_schema": tool.input_schema,
                    })
            else:
                # 备选：通过 _tools 属性（不同版本 FastMCP 内部结构可能不同）
                raw_tools = getattr(attr, "_tools", None)
                if raw_tools is not None:
                    for tool in raw_tools:
                        tools.append({
                            "name": getattr(tool, "name", ""),
                            "description": getattr(tool, "description", ""),
                            "input_schema": getattr(tool, "input_schema", {
                                "type": "object",
                                "properties": {}
                            }),
                        })

    # 3. 写入 plugin.json
    plugin = json.loads(plugin_json_path.read_text(encoding="utf-8"))
    plugin["toolDefinitions"] = tools
    plugin_json_path.write_text(
        json.dumps(plugin, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Generated {len(tools)} tool definitions → {plugin_json_path}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python generate_tool_defs.py <module_path> <plugin_json_path>", file=sys.stderr)
        print("Example: python scripts/generate_tool_defs.py my_plugin/tools.py plugin.json", file=sys.stderr)
        sys.exit(1)
    generate(sys.argv[1], sys.argv[2])
