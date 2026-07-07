"""MCP Protocol Server for Python plugins — Streamable HTTP transport.

Implements the Model Context Protocol (MCP) over Streamable HTTP transport.
Each plugin instance handles JSON-RPC requests at POST /mcp/{instance_id}.

The client sends a POST request with JSON-RPC body and receives an SSE stream response.
Unlike the old SSE transport, there is no long-lived GET SSE connection — each request
is a self-contained HTTP POST that returns the response as an SSE stream.

Backward compat: old /mcp/{plugin_key} routes still work for legacy instances.
"""

import json
import logging
from typing import Any

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.responses import StreamingResponse

logger = logging.getLogger(__name__)

# ── Tool registry (instance-keyed) ────────────────────────────────────
# {instance_id: [{name, description, inputSchema, handler}]}
_tool_registry: dict[str, list[dict[str, Any]]] = {}

def register_instance_tools(instance_id: str, tools: list[dict[str, Any]]):
    """Register MCP tool definitions for a plugin instance."""
    _tool_registry[instance_id] = tools
    logger.info("Registered %d MCP tools for instance: %s", len(tools), instance_id)

def unregister_instance_tools(instance_id: str):
    _tool_registry.pop(instance_id, None)
    logger.info("Unregistered MCP tools for instance: %s", instance_id)

# ── Backward compat: plugin_key-keyed tool registry ──────────────────
_legacy_tool_registry: dict[str, list[dict[str, Any]]] = {}

def register_plugin_tools(plugin_key: str, tools: list[dict[str, Any]]):
    """Legacy: register tools by plugin_key."""
    _legacy_tool_registry[plugin_key] = tools

def unregister_plugin_tools(plugin_key: str):
    _legacy_tool_registry.pop(plugin_key, None)

# ── JSON-RPC request handler ──────────────────────────────────────────

async def handle_jsonrpc(resource_id: str, body: dict) -> dict | None:
    """Process a single JSON-RPC request and return the response dict.

    Returns None for notifications (no id) — caller should return 202 Accepted.
    """
    method = body.get("method", "")
    msg_id = body.get("id")
    params = body.get("params", {})

    logger.debug("MCP request: resource=%s method=%s id=%s", resource_id, method, msg_id)

    # Notifications — no response
    if msg_id is None:
        if method == "notifications/initialized":
            logger.debug("MCP initialized notification received")
        else:
            logger.debug("MCP notification: %s", method)
        return None

    # Try instance-keyed registry first, fall back to legacy plugin_key registry
    tools = _tool_registry.get(resource_id) or _legacy_tool_registry.get(resource_id, [])
    display_name = f"mcp-{resource_id}"

    try:
        if method == "initialize":
            return _build_response(msg_id, {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": display_name, "version": "1.0.0"},
            })

        elif method == "tools/list":
            safe_tools = []
            for t in tools:
                safe_tools.append({
                    "name": t["name"],
                    "description": t.get("description", ""),
                    "inputSchema": t.get("inputSchema", {"type": "object", "properties": {}, "required": []}),
                })
            return _build_response(msg_id, {"tools": safe_tools})

        elif method == "tools/call":
            tool_name = params.get("name", "")
            arguments = params.get("arguments", {})

            tool_def = None
            for t in tools:
                if t["name"] == tool_name:
                    tool_def = t
                    break

            if not tool_def:
                return _build_error(msg_id, -32602, f"Tool not found: {tool_name}")

            handler = tool_def["handler"]
            import asyncio
            result = await handler(arguments) if asyncio.iscoroutinefunction(handler) else handler(arguments)
            result_text = json.dumps(result, ensure_ascii=False) if not isinstance(result, str) else result
            return _build_response(msg_id, {
                "content": [{"type": "text", "text": result_text}],
            })

        elif method == "ping":
            return _build_response(msg_id, {})

        else:
            return _build_error(msg_id, -32601, f"Method not found: {method}")

    except Exception as e:
        logger.error("MCP request handling error: resource=%s method=%s error=%s", resource_id, method, e)
        return _build_error(msg_id, -32603, f"Internal error: {e}")



# ── Streamable HTTP endpoint handlers ────────────────────────────────

def _build_response(msg_id, result: dict) -> dict:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}

def _build_error(msg_id, code: int, message: str) -> dict:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


async def streamable_http_handler(resource_id: str, body: dict) -> Response:
    """Streamable HTTP endpoint: handles a POST JSON-RPC request.

    Returns:
      - 200 with SSE stream for regular requests (with id)
      - 202 Accepted for notifications (no id)
    """
    response = await handle_jsonrpc(resource_id, body)

    # Notifications — no response body
    if response is None:
        return Response(status_code=202)

    # Regular request — return SSE stream
    async def event_stream():
        yield f"data: {json.dumps(response, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )


# ── Router factories ──────────────────────────────────────────────────

def create_plugin_mcp_router(plugin_key: str) -> APIRouter:
    """Legacy: create MCP router for a plugin_key (backward compat).

    Mounted at /mcp/{plugin_key}. Uses Streamable HTTP (POST only).
    """
    factory = _PLUGIN_TOOL_FACTORIES.get(plugin_key)
    if factory:
        tools = factory()
        register_plugin_tools(plugin_key, tools)

    router = APIRouter()

    @router.post("", status_code=200)
    async def handle(request: Request):
        body = await request.json()
        return await streamable_http_handler(plugin_key, body)

    return router


def create_instance_mcp_router(instance_id: str, plugin_key: str) -> APIRouter:
    """Create an MCP protocol router for a specific plugin instance.

    The router is mounted at /mcp/{instance_id} and handles Streamable HTTP:
    - POST /mcp/{instance_id} → JSON-RPC request, SSE stream response

    Tools are registered from the factory if available, keyed by instance_id.
    """
    # Register tools: look up by plugin_key from factory, store by instance_id
    factory = _PLUGIN_TOOL_FACTORIES.get(plugin_key)
    if factory:
        tools = factory()
        register_instance_tools(instance_id, tools)

    # Track instance-to-plugin mapping
    _instance_plugin_map[instance_id] = plugin_key

    router = APIRouter()

    @router.post("", status_code=200)
    async def handle(request: Request):
        body = await request.json()
        return await streamable_http_handler(instance_id, body)

    return router


# ── Tool definitions for each Python plugin ──────────────────────────

def _get_ocr_tools() -> list[dict]:
    """MCP tool definitions for ocr-recognition plugin."""
    from plugin_ocr_recognition.service import recognize
    from plugin_ocr_recognition.task_manager import task_manager
    from plugin_ocr_recognition.languages import LANGUAGE_INFO

    async def handle_recognize(args: dict) -> dict:
        result = await recognize(
            image_url=args["image_url"],
            language=args.get("language", "auto"),
            page_number=args.get("page_number", 0),
            table_recognition=args.get("table_recognition", True),
            layout_analysis=args.get("layout_analysis", True),
            response_format=args.get("response_format", "markdown"),
        )
        return result.model_dump() if hasattr(result, "model_dump") else result

    async def handle_recognize_async(args: dict) -> dict:
        async def run():
            return await recognize(
                image_url=args["image_url"],
                language=args.get("language", "auto"),
                page_number=args.get("page_number", 0),
                table_recognition=args.get("table_recognition", True),
                layout_analysis=args.get("layout_analysis", True),
                response_format=args.get("response_format", "markdown"),
            )
        task_id = task_manager.create_task(run)
        return {"task_id": task_id, "status": "pending"}

    async def handle_get_status(args: dict) -> dict:
        status = task_manager.get_status(args["task_id"])
        if status is None:
            return {"status": "error", "message": "Task not found"}
        return status if isinstance(status, dict) else status.model_dump() if hasattr(status, "model_dump") else {"status": str(status)}

    async def handle_get_languages(args: dict) -> dict:
        return {"languages": [{"code": lang["code"], "name": lang["name"]} for lang in LANGUAGE_INFO],
                "default_language": "auto", "engine": "PaddleOCR"}

    return [
        {
            "name": "ocr_recognize",
            "description": "对图片/PDF进行文字识别，支持中英文及多语言混合识别、表格识别、版面分析。支持格式：jpg/png/bmp/tiff/webp/pdf",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "image_url": {"type": "string", "description": "图片或PDF文件的HTTP URL"},
                    "language": {"type": "string", "description": "语言代码: auto/ch/en/japan/korean/fr/de/es/pt/it/ru/ar/hi/th/vi/tr/nl"},
                    "page_number": {"type": "integer", "description": "PDF页码（从1开始），0表示所有页"},
                    "table_recognition": {"type": "boolean", "description": "是否启用表格识别"},
                    "layout_analysis": {"type": "boolean", "description": "是否启用版面分析"},
                    "response_format": {"type": "string", "description": "输出格式: text/markdown/json"},
                },
                "required": ["image_url"],
            },
            "handler": handle_recognize,
        },
        {
            "name": "ocr_recognize_async",
            "description": "异步提交OCR识别任务，适合大文件。返回 task_id，通过 get_ocr_status 查询进度",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "image_url": {"type": "string", "description": "图片或PDF文件的HTTP URL"},
                    "language": {"type": "string", "description": "语言代码"},
                    "page_number": {"type": "integer", "description": "PDF页码，0表示所有页"},
                    "table_recognition": {"type": "boolean"},
                    "layout_analysis": {"type": "boolean"},
                    "response_format": {"type": "string"},
                },
                "required": ["image_url"],
            },
            "handler": handle_recognize_async,
        },
        {
            "name": "get_ocr_status",
            "description": "查询异步OCR识别任务的状态和结果",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string", "description": "异步任务ID"},
                },
                "required": ["task_id"],
            },
            "handler": handle_get_status,
        },
        {
            "name": "ocr_get_supported_languages",
            "description": "查询OCR引擎支持的语言列表",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "required": [],
            },
            "handler": handle_get_languages,
        },
    ]


def _get_audio_transcription_tools() -> list[dict]:
    """MCP tool definitions for audio-transcription plugin."""
    from plugin_audio_transcription.service import transcribe
    from plugin_audio_transcription.task_manager import task_manager

    async def handle_transcribe(args: dict) -> dict:
        result = await transcribe(
            audio_url=args["audio_url"],
            language=args.get("language", "auto"),
            speaker_detection=args.get("speaker_detection", True),
            response_format=args.get("response_format", "json"),
        )
        return result.model_dump() if hasattr(result, "model_dump") else result

    async def handle_transcribe_async(args: dict) -> dict:
        async def run():
            return await transcribe(
                audio_url=args["audio_url"],
                language=args.get("language", "auto"),
                speaker_detection=args.get("speaker_detection", True),
                response_format=args.get("response_format", "json"),
            )
        task_id = task_manager.create_task(run)
        return {"task_id": task_id, "status": "pending"}

    async def handle_get_transcribe_status(args: dict) -> dict:
        status = task_manager.get_status(args["task_id"])
        if status is None:
            return {"status": "error", "message": "Task not found"}
        return status if isinstance(status, dict) else status.model_dump() if hasattr(status, "model_dump") else {"status": str(status)}

    return [
        {
            "name": "transcribe_audio",
            "description": "将录音/音频文件转写为文字，支持说话人识别和标点恢复。适合短音频（<30min）",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "audio_url": {"type": "string", "description": "音频文件的HTTP URL"},
                    "language": {"type": "string", "description": "语言: auto/zh/en/multilingual"},
                    "speaker_detection": {"type": "boolean", "description": "是否启用说话人识别"},
                    "response_format": {"type": "string", "description": "输出格式: json/text/srt"},
                },
                "required": ["audio_url"],
            },
            "handler": handle_transcribe,
        },
        {
            "name": "transcribe_audio_async",
            "description": "异步提交录音转写任务，适合长音频（>30min）。返回 task_id",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "audio_url": {"type": "string"},
                    "language": {"type": "string"},
                    "speaker_detection": {"type": "boolean"},
                },
                "required": ["audio_url"],
            },
            "handler": handle_transcribe_async,
        },
        {
            "name": "get_transcribe_status",
            "description": "查询异步转写任务的状态和结果",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": {"type": "string", "description": "异步任务ID"},
                },
                "required": ["task_id"],
            },
            "handler": handle_get_transcribe_status,
        },
    ]


# ── Known plugin tool factories ──────────────────────────────────────
_PLUGIN_TOOL_FACTORIES: dict[str, callable] = {
    "ocr-recognition": _get_ocr_tools,
    "audio-transcription": _get_audio_transcription_tools,
}

# ── Instance-to-plugin mapping for new-style routing ─────────────────
_instance_plugin_map: dict[str, str] = {}
