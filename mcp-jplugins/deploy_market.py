#!/usr/bin/env python3
"""Build all 10 plugin JARs and upload them to the marketplace."""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
import uuid

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = SCRIPT_DIR  # mcp-jplugins/ 父模块目录（含 jplugin-common + jplugins）
JPLUGINS_DIR = os.path.join(SCRIPT_DIR, "jplugins")
API_BASE = "http://localhost:8080"

PLUGIN_KEYS = [
    "datetime", "knowledge", "dbquery", "dbwrite", "file",
    "httpclient", "notification", "contact", "docgen", "aggregator","lark-doc"
]

BOUNDARY = uuid.uuid4().hex


def build_plugins():
    print("=" * 60)
    print("1. 构建所有插件 JAR...")
    print("=" * 60)
    mvn_cmd = "mvn.cmd" if os.name == "nt" else "mvn"
    # 从父目录构建（包含 jplugin-common + jplugins），确保 ToolDefinitionGenerator 等公共类先编译
    result = subprocess.run(
        [mvn_cmd,"clean", "package", "-DskipTests", "-q"],
        cwd=ROOT,
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print("构建失败 (stdout):")
        print(result.stdout[-2000:] if result.stdout else "(空)")
        print("构建失败 (stderr):")
        print(result.stderr[-2000:] if result.stderr else "(空)")
        sys.exit(1)
    print("构建成功\n")


def multipart_formdata(fields: dict, files: dict) -> bytes:
    """Build multipart/form-data body (stdlib only, no requests needed)."""
    lines = []
    for name, value in fields.items():
        lines.append(f'--{BOUNDARY}'.encode())
        lines.append(f'Content-Disposition: form-data; name="{name}"'.encode())
        lines.append(b'')
        lines.append(str(value).encode())
    for name, (filename, data, content_type) in files.items():
        lines.append(f'--{BOUNDARY}'.encode())
        lines.append(
            f'Content-Disposition: form-data; name="{name}"; filename="{filename}"'.encode()
        )
        lines.append(f'Content-Type: {content_type}'.encode())
        lines.append(b'')
        lines.append(data)
    lines.append(f'--{BOUNDARY}--'.encode())
    return b'\r\n'.join(lines)


def upload_plugins():
    print("=" * 60)
    print("2. 上传插件 JAR 到插件市场...")
    print("=" * 60)

    for plugin_key in PLUGIN_KEYS:
        plugin_dir = os.path.join(JPLUGINS_DIR, f"plugin-{plugin_key}", "target")
        if not os.path.isdir(plugin_dir):
            print(f"  [跳过] {plugin_key} — target 目录不存在: {plugin_dir}")
            continue

        # 动态查找 JAR（不依赖硬编码的版本号）
        jar_files = [f for f in os.listdir(plugin_dir) if f.endswith(".jar") and not f.endswith("-sources.jar")]
        if not jar_files:
            print(f"  [跳过] {plugin_key} — target 目录中未找到 JAR 文件")
            continue

        # 取最新的 JAR（按文件名排序取最后一个）
        jar_files.sort()
        jar_name = jar_files[-1]
        jar_path = os.path.join(plugin_dir, jar_name)

        with open(jar_path, "rb") as f:
            jar_data = f.read()

        body = multipart_formdata(
            fields={"pluginId": plugin_key},
            files={"file": (f"{plugin_key}.jar", jar_data, "application/java-archive")},
        )
        req = urllib.request.Request(
            f"{API_BASE}/api/mcp/market/upload",
            data=body,
            headers={"Content-Type": f"multipart/form-data; boundary={BOUNDARY}"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                result = json.loads(resp.read().decode())
                if result.get("code") == 200:
                    print(f"  [成功] {plugin_key}")
                else:
                    print(f"  [失败] {plugin_key}: {result.get('msg', '未知错误')}")
        except urllib.error.HTTPError as e:
            print(f"  [失败] {plugin_key}: {e.code} {e.read().decode()}")
        except urllib.error.URLError as e:
            print(f"  [失败] {plugin_key}: 连接失败 — {e.reason}")
        except json.JSONDecodeError:
            print(f"  [失败] {plugin_key}: 响应格式异常")

    print("上传完成\n")


if __name__ == "__main__":
    build_plugins()
    upload_plugins()
    print("全部完成！")
