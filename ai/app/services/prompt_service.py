"""
Prompt 模板渲染客户端

调用 Java 后端 PromptTemplateController 的渲染 API，
使 Python AI 服务可以获取渲染后的 prompt 模板。
"""

from typing import Optional
from dataclasses import dataclass, field

import httpx
from loguru import logger

from app.settings import settings


@dataclass
class RenderedTemplate:
    """渲染后的模板"""
    id: int
    name: str
    display_name: str
    description: str
    category: str
    content: str
    variables: list = field(default_factory=list)
    version: int = 1
    status: str = "draft"


class PromptServiceClient:
    """Java 后端 Prompt 模板渲染客户端"""

    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or settings.BACKEND_API_URL).rstrip("/") + "/api"

    def render(self, code: str, variables: Optional[dict] = None) -> Optional[str]:
        """
        按模板 code 渲染 prompt。

        Args:
            code: 模板 code（如 pipe.rag-chat, agent.task-decomposer）
            variables: 模板变量

        Returns:
            渲染后的文本，失败返回 None
        """
        url = f"{self.base_url}/prompt-templates/render/{code}"
        try:
            resp = httpx.post(url, json=variables or {}, timeout=10)
            body = resp.json()
            if body.get("code") == 200:
                return body.get("data")
            logger.warning(f"Prompt 渲染失败: code={code}, msg={body.get('msg', 'unknown')}")
            return None
        except Exception as e:
            logger.warning(f"Prompt 渲染请求异常: code={code}, error={e}")
            return None

    def get_template(self, code: str) -> Optional[RenderedTemplate]:
        """获取模板详情（已渲染）"""
        url = f"{self.base_url}/prompt-templates/render/{code}"
        try:
            resp = httpx.get(url, timeout=10)
            body = resp.json()
            if body.get("code") == 200 and body.get("data"):
                d = body["data"]
                return RenderedTemplate(
                    id=d["id"], name=d["name"], display_name=d.get("displayName", ""),
                    description=d.get("description", ""), category=d.get("category", ""),
                    content=d["content"], variables=d.get("variables", []),
                    version=d.get("version", 1), status=d.get("status", "draft"),
                )
            return None
        except Exception as e:
            logger.warning(f"获取模板失败: code={code}, error={e}")
            return None


# 全局单例
_service: Optional[PromptServiceClient] = None


def get_prompt_service() -> PromptServiceClient:
    """获取全局 PromptServiceClient 单例"""
    global _service
    if _service is None:
        _service = PromptServiceClient()
    return _service


def render_prompt(code: str, variables: Optional[dict] = None) -> Optional[str]:
    """便捷函数：渲染 prompt 模板"""
    return get_prompt_service().render(code, variables)


__all__ = [
    "RenderedTemplate",
    "PromptServiceClient",
    "get_prompt_service",
    "render_prompt",
]
