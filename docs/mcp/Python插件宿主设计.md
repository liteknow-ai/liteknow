# Python 插件宿主设计

## 背景

Java URLClassLoader 只能加载 JAR，而需要 ML 模型推理的插件（如录音转写）必须在 Python 侧安装 Python 包（如 whisperx、pyannote.audio）及模型文件。因此需要一个**独立的 Python 插件宿主服务**，与 Java bootstrap 对等，共同构成 MCP 插件系统的运行时。

## 插件即 Python 包

Python 插件宿主的核心设计原则：**每个插件就是一个标准的 Python 包**，通过 `pip install` 安装，通过 entry_points 发现，与 Java 端 JAR 包对称。

```
Java 端:  下载 JAR → URLClassLoader 加载 → SPI 发现 McpPlugin 实现
Python 端: pip install → import 加载 → entry_points 发现 BasePlugin 实现
```

### 插件包规范

每个 Python 插件是一个发布到 PyPI 或私有源的 Python 包，通过 `entry_points` 声明插件入口：

```toml
# pyproject.toml (插件项目)
[build-system]
requires = ["setuptools>=64"]
build-backend = "setuptools.build_meta"

[project]
name = "liteknow-plugin-audio-transcription"
version = "1.0.0"
description = "LiteKnow 录音转写插件 - 基于 WhisperX"
requires-python = ">=3.10"
dependencies = [
    "whisperx>=3.2.0",
    "torch>=2.0.0",
    "fastapi>=0.100.0",
]

[project.entry-points.'liteknow.plugins']
audio-transcription = "liteknow_plugin_audio_transcription:AudioTranscriptionPlugin"
```

插件包目录结构（独立仓库，与 mcp-pyhost 无关）：

```
liteknow-plugin-audio-transcription/
├── pyproject.toml
├── liteknow_plugin_audio_transcription/
│   ├── __init__.py
│   ├── plugin.py        # AudioTranscriptionPlugin(BasePlugin)
│   ├── routes.py        # FastAPI 路由
│   ├── service.py       # WhisperX 调用逻辑
│   ├── diarize.py       # 说话人分离
│   └── models.py        # Pydantic 模型
```

## 模块定位

宿主项目本身只包含核心框架，不包含任何插件代码：

```
project-root/
├── api/                         # Spring Boot，插件市场管理 (:8080)
├── ai/                          # AI 推理服务 (:8001)，LLM/RAG
├── web/                         # Vue3 前端
├── mcp-jhost/                   # ★ Java MCP 插件宿主 (:8089)，JAR 插件管理
│   ├── src/
│   └── pom.xml
├── mcp-pyhost/                  # ★ Python 插件宿主 (:8002)，Python 插件管理
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI 入口
│   │   └── plugin/
│   │       ├── __init__.py
│   │       ├── base.py          # BasePlugin 抽象基类
│   │       ├── registry.py      # PluginRegistry 注册中心
│   │       ├── lifecycle.py     # 生命周期管理（pip install / pip uninstall）
│   │       └── router.py        # 插件管理 API
│   ├── requirements.txt         # 宿主基础依赖（仅 FastAPI + uvicorn）
│   └── application.yml          # 配置
├── mcp-jplugins/                # MCP 插件实现（Java）
│   ├── pom.xml                  # 父 POM
│   ├── jplugin-common/          # SPI 接口定义（McpPlugin/PluginToolDef）
│   └── jplugins/                # 插件具体实现（datetime/file 等）
├── data/
├── docker/
├── docs/
└── uploads/
```

## 端口分配

| 服务 | 端口 | 职责 |
|------|------|------|
| api (Spring Boot) | :8080 | 插件市场管理、REST API |
| ai (FastAPI) | :8001 | LLM 调用、RAG、Agent（与插件无关） |
| **mcp-pyhost** (FastAPI) | **:8002** | **Python 插件生命周期管理、插件路由** |
| mcp-jhost (Spring) | :8089 | Java MCP 插件宿主 |

## 整体架构

```
┌───────────────────────────────────────────────────────────────┐
│                      插件市场 (api :8080)                       │
│  管理插件元数据、上架/下架、触发安装/卸载                         │
└──────┬──────────────────────────┬──────────────────────────────┘
       │  install/uninstall       │  install/uninstall
       ▼                          ▼
┌──────────────────┐    ┌─────────────────────────┐
│  mcp-jhost (:8089)│    │  mcp-pyhost (:8002)      │
│  ┌─ jplugin-common│    │                          │
│  │  SPI 接口定义    │    │  pip install/uninstall   │
│  │  McpPlugin     │    │  import + entry_points   │
│  │  PluginToolDef  │    │  路由 → FastAPI          │
│  └─────────────── │    │                          │
│  下载 JAR          │    │                          │
│  URLClassLoader   │    │                          │
│  工具 → MCP Server │    │                          │
└──────────────────┘    └─────────────────────────┘
```

## 与 Java bootstrap 的对比

| 维度 | mcp-jhost (Java 插件宿主) | mcp-pyhost (Python 插件宿主) |
|------|--------------------------|----------------|
| **技术栈** | Spring Boot + URLClassLoader | FastAPI + importlib |
| **插件形态** | JAR 包（依赖 jplugin-common SPI） | Python 包（通过 entry_points 发现） |
| **SPI/接口定义** | jplugin-common（McpPlugin / PluginToolDef） | BasePlugin（抽象基类） |
| **安装方式** | 下载 JAR → URLClassLoader | `pip install liteknow-plugin-xxx` |
| **发现机制** | `ServiceLoader.load(McpPlugin.class)` | `entry_points['liteknow.plugins']` |
| **依赖管理** | JAR 自带依赖（shade 合并） | pip 自动解析依赖树 |
| **工具/路由注册** | 注册到 MCP Server (Spring AI) | 注册到 FastAPI 路由 |
| **模型管理** | 不涉及（Java 不做 ML） | 模型下载/加载/释放（GPU 显存） |
| **管理 API** | `/api/plugins/*` | `/api/plugins/*` |

## 核心组件

### 1. `BasePlugin` 抽象基类

```python
# mcp-pyhost/app/plugin/base.py

from abc import ABC, abstractmethod
from fastapi import APIRouter

class BasePlugin(ABC):
    """所有 Python 插件必须实现的基类"""

    @abstractmethod
    def get_plugin_key(self) -> str:
        """返回插件唯一标识，与 Java 端 plugin_key 一致"""
        pass

    @abstractmethod
    def get_routes(self) -> APIRouter:
        """返回该插件提供的 FastAPI 路由，激活时注册到主应用"""
        pass

    @abstractmethod
    async def on_activate(self, config: dict = None):
        """插件激活时的初始化逻辑（如加载模型）"""
        pass

    @abstractmethod
    async def on_deactivate(self):
        """插件停用时的清理逻辑（如释放 GPU 显存）"""
        pass
```

### 2. `PluginRegistry` 注册中心

```python
# mcp-pyhost/app/plugin/registry.py

import importlib
from typing import Dict
from fastapi import FastAPI
from app.plugin.base import BasePlugin

class PluginRegistry:
    """插件注册中心，管理插件的生命周期"""

    def __init__(self):
        self._plugins: Dict[str, BasePlugin] = {}  # key → plugin instance
        self._active: Dict[str, bool] = {}         # key → is_active

    # ── 从 entry_points 发现 ─────────────────────

    def discover_from_entry_points(self):
        """扫描 entry_points['liteknow.plugins']，注册所有插件（不激活）"""
        try:
            from importlib.metadata import entry_points
            eps = entry_points(group='liteknow.plugins')
        except ImportError:
            # Python <3.10 fallback
            import pkg_resources
            eps = pkg_resources.iter_entry_points('liteknow.plugins')

        for ep in eps:
            try:
                plugin_class = ep.load()
                instance = plugin_class()
                key = instance.get_plugin_key()
                self._plugins[key] = instance
                self._active[key] = False
            except Exception as e:
                pass  # 单个插件加载失败不影响其他

    # ── 安装（激活） ────────────────────────────

    async def install(self, plugin_key: str, app: FastAPI,
                      config: dict = None):
        """安装并激活插件"""
        if plugin_key not in self._plugins:
            raise ValueError(f"插件未注册: {plugin_key}")
        if self._active.get(plugin_key):
            return  # 已激活，幂等

        plugin = self._plugins[plugin_key]

        # 1. 插件初始化（模型下载、显存加载）
        await plugin.on_activate(config)

        # 2. 注册路由到 FastAPI
        router = plugin.get_routes()
        app.include_router(router, prefix=f"/api/plugin/{plugin_key}")

        self._active[plugin_key] = True

    # ── 卸载（停用） ────────────────────────────

    async def uninstall(self, plugin_key: str, app: FastAPI):
        """停用并卸载插件"""
        if not self._active.get(plugin_key):
            return  # 未激活，幂等

        plugin = self._plugins[plugin_key]

        # 1. 清理（释放显存等）
        await plugin.on_deactivate()

        # 2. 移除路由
        self._remove_routes(app, plugin_key)

        self._active[plugin_key] = False

    # ── 查询 ───────────────────────────────────

    def list_available(self) -> list:
        return [k for k, v in self._active.items() if not v]

    def list_active(self) -> list:
        return [k for k, v in self._active.items() if v]

    def is_active(self, plugin_key: str) -> bool:
        return self._active.get(plugin_key, False)

    # ── 内部 ──────────────────────────────────

    def _remove_routes(self, app: FastAPI, plugin_key: str):
        prefix = f"/api/plugin/{plugin_key}"
        app.router.routes = [
            r for r in app.router.routes
            if not hasattr(r, "path") or not r.path.startswith(prefix)
        ]
```

### 3. 生命周期管理（pip 操作）

```python
# mcp-pyhost/app/plugin/lifecycle.py

import subprocess
import sys
import importlib

class PluginLifecycle:
    """插件的 pip 安装/卸载管理"""

    @classmethod
    def get_package_name(cls, plugin_key: str) -> str:
        """根据 plugin_key 解析 pip 包名。
           支持从 registry 配置或统一规则映射。
        """
        # 规则: liteknow-plugin-{plugin_key}
        return f"liteknow-plugin-{plugin_key}"

    @classmethod
    async def install_package(cls, plugin_key: str, package_name: str = None):
        """pip install 插件包"""
        pkg = package_name or cls.get_package_name(plugin_key)
        subprocess.check_call(
            [sys.executable, "-m", "pip", "install", pkg]
        )

    @classmethod
    async def uninstall_package(cls, plugin_key: str):
        """pip uninstall 插件包"""
        pkg = cls.get_package_name(plugin_key)
        subprocess.check_call(
            [sys.executable, "-m", "pip", "uninstall", "-y", pkg]
        )

    @classmethod
    def reload_module(cls, package_name: str):
        """重新加载模块（安装后使 entry_points 生效）"""
        # pip install 后，importlib.metadata.entry_points 会自动更新，
        # 不需要显式 reload。但如果模块已被 import，需要 reload。
        if package_name in sys.modules:
            importlib.reload(sys.modules[package_name])
```

### 4. 插件管理 API

```python
# mcp-pyhost/app/plugin/router.py

from fastapi import APIRouter, Request
from app.plugin.registry import registry
from app.plugin.lifecycle import PluginLifecycle

router = APIRouter(prefix="/api/plugins", tags=["plugin-management"])

@router.post("/install")
async def install_plugin(body: dict, request: Request):
    """安装 Python 包 → 激活插件"""
    plugin_key = body["plugin_key"]
    config = body.get("config", {})

    # 1. pip install 插件包
    await PluginLifecycle.install_package(plugin_key)

    # 2. 从 entry_points 重新发现（新安装的包会被扫描到）
    registry.discover_from_entry_points()

    # 3. 激活
    await registry.install(plugin_key, request.app, config)
    return {"status": "active", "plugin_key": plugin_key}

@router.post("/uninstall")
async def uninstall_plugin(body: dict, request: Request):
    """停用插件 → pip uninstall"""
    plugin_key = body["plugin_key"]

    # 1. 停用（释放显存、移除路由）
    await registry.uninstall(plugin_key, request.app)

    # 2. pip uninstall 插件包
    await PluginLifecycle.uninstall_package(plugin_key)

    return {"status": "deactivated", "plugin_key": plugin_key}

@router.get("/")
async def list_plugins():
    """列出所有插件状态"""
    return {
        "available": registry.list_available(),
        "active": registry.list_active()
    }

@router.get("/{plugin_key}/status")
async def plugin_status(plugin_key: str):
    """查询单个插件状态"""
    return {
        "plugin_key": plugin_key,
        "active": registry.is_active(plugin_key)
    }
```

## 启动流程

```
mcp-pyhost 启动:
  1. FastAPI 应用启动
  2. PluginRegistry.discover_from_entry_points()
  3. 扫描所有已安装的 entry_points['liteknow.plugins']
  4. 注册到 registry（不激活）
  5. 等待 api 的安装指令

安装 audio-transcription:
  1. api POST /mcp/market/{id}/install
  2. 后端 → mcp-pyhost POST /api/plugins/install
  3. PluginLifecycle.install_package()
     → pip install liteknow-plugin-audio-transcription
     → pip 自动下载依赖: whisperx, torch, fastapi ...
  4. registry.discover_from_entry_points()
     → 找到新安装的 audio-transcription 插件
  5. registry.install()
     a. AudioTranscriptionPlugin.on_activate()
        - huggingface-cli 下载模型（首次）
        - 加载 WhisperX 到 GPU
     b. app.include_router(router, prefix="/api/plugin/audio-transcription")
     c. 路由就绪: POST /api/plugin/audio-transcription/transcribe
  6. 返回 api: 安装成功

卸载 audio-transcription:
  1. api POST /mcp/market/{id}/uninstall
  2. 后端 → mcp-pyhost POST /api/plugins/uninstall
  3. registry.uninstall()
     a. AudioTranscriptionPlugin.on_deactivate()
        - 释放 GPU 显存
     b. 移除路由
  4. PluginLifecycle.uninstall_package()
     → pip uninstall -y liteknow-plugin-audio-transcription
  5. 返回 api: 卸载成功
```

## api 端适配

```yaml
# api application.yml
ailite:
  plugin:
    python-host-url: http://localhost:8002
```

```java
// McpMarketController 安装时追加 Python 端调用

@Value("${ailite.plugin.python-host-url:http://localhost:8002}")
private String pythonPluginHostUrl;

// install 方法中，在 bootstrap 安装成功后:
if (plugin.getHasPythonPlugin()) {
    var uri = URI.create(pythonPluginHostUrl + "/api/plugins/install");
    var body = Map.of(
        "plugin_key", pluginKey,
        "config", Map.of("language", "zh", "device", "cuda")
    );
    var request = HttpRequest.newBuilder(uri)
        .header("Content-Type", "application/json")
        .POST(BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
        .build();
    var response = client.send(request, BodyHandlers.ofString());
    log.info("Python 插件安装响应: status={}, body={}",
        response.statusCode(), response.body());
}

// uninstall 方法中，在 bootstrap 卸载后:
if (plugin.getHasPythonPlugin()) {
    var uri = URI.create(pythonPluginHostUrl + "/api/plugins/uninstall");
    var body = Map.of("plugin_key", pluginKey);
    var request = HttpRequest.newBuilder(uri)
        .header("Content-Type", "application/json")
        .POST(BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
        .build();
    client.send(request, BodyHandlers.ofString());
}
```

## 插件包开发指南

### 最小插件包

```
liteknow-plugin-audio-transcription/
├── pyproject.toml
├── liteknow_plugin_audio_transcription/
│   ├── __init__.py
│   ├── plugin.py
│   └── routes.py
```

```python
# liteknow_plugin_audio_transcription/plugin.py

from fastapi import APIRouter
from app.plugin.base import BasePlugin
from . import routes

class AudioTranscriptionPlugin(BasePlugin):

    def get_plugin_key(self) -> str:
        return "audio-transcription"

    def get_routes(self) -> APIRouter:
        return routes.router

    async def on_activate(self, config: dict = None):
        import whisperx
        device = (config or {}).get("device", "cuda")
        language = (config or {}).get("language", "zh")
        self.model = whisperx.load_model(
            "small", device=device,
            compute_type="float16", language=language,
        )

    async def on_deactivate(self):
        import torch
        del self.model
        torch.cuda.empty_cache()
```

```python
# liteknow_plugin_audio_transcription/routes.py

from fastapi import APIRouter

router = APIRouter(tags=["audio-transcription"])

@router.post("/transcribe")
async def transcribe(audio_url: str, language: str = "auto",
                     speaker_detection: bool = True):
    """同步转写"""
    ...

@router.post("/transcribe/async")
async def transcribe_async(audio_url: str, language: str = "auto",
                           speaker_detection: bool = True):
    """异步提交转写"""
    ...

@router.get("/transcribe/{task_id}")
async def get_status(task_id: str):
    """查询异步任务状态"""
    ...
```

### 依赖注意事项

- 插件包的 `dependencies` 中声明其 pip 依赖（whisperx、torch 等）
- `pip install` 时自动解析并安装所有依赖，无需宿主干预
- 如果依赖系统级库（如 ffmpeg），在插件文档中说明

## DB 字段补充

`mcp_plugin` 表新增字段标识 Python 端存在：

| 字段 | 类型 | 说明 |
|------|------|------|
| `has_python_plugin` | tinyint(1) | 是否包含 Python 插件，默认 0 |
| `python_package` | varchar(100) | Python 包名，如 `liteknow-plugin-audio-transcription` |

## 与 Java 端协作流程

```
                    Java (mcp-jhost)             Python (mcp-pyhost)
                    ───────────────             ─────────────────────────
安装方式             下载 JAR → URLClassLoader    pip install → entry_points
发现机制             ServiceLoader SPI            importlib.metadata
工具定义 (tool def)  √ - 名称/参数/描述         不需要 - 路由自带 schema
参数校验             √ - LLM 生成参数            校验 HTTP 请求
业务编排             √ - 转发到 Python           不需要
实际计算             不需要                      √ - 模型推理
返回结果             √ - 透传 LLM               直接返回结果

调用链路:
  LLM → MCP Server → Java 工具实现 → HTTP 调用 → Python 插件路由
                                                    → WhisperX 推理
                                                    → 返回结果
                              ←─────────────────────
                             → 返回 LLM
```

## 关键设计决策

| 决策 | 选择 | 理由 |
|------|------|------|
| **插件即 Python 包** | `pip install/uninstall` | 依赖由 pip 自动管理，版本可追溯，第三方可独立发布 |
| **发现机制** | `entry_points['liteknow.plugins']` | 与 Java SPI 对称，安装即发现，无需扫描目录 |
| **独立进程** | 单独 FastAPI 服务 | 依赖隔离（PyTorch 不与 ai 冲突），独立扩缩容 |
| **路由注册** | FastAPI `include_router` | 与 Java `DynamicToolRegistry` 对称，激活时注册/卸载时移除 |
| **模型管理** | 插件自行在 `on_activate` 中管理 | 模型差异大，统一抽象反而限制 |
| **GPU 显存** | `on_deactivate` 中显式释放 | 卸载后必须释放显存供其他插件使用 |
| **与 ai 关系** | 完全独立 | ai 专注 LLM/RAG，mcp-pyhost 专注插件 |
