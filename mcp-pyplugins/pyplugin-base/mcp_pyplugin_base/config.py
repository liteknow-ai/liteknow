"""Config field definition — symmetrical to jplugin-common ConfigFieldDef."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


@dataclass
class ConfigFieldDef:
    """声明插件所需的配置字段，前端据此动态渲染安装表单。

    Attributes:
        key: 配置键名，如 "api_key"
        label: 展示标签，如 "API Key"
        type: 字段类型: "string" | "password" | "number" | "select"
        required: 是否必填
        default_value: 默认值
        description: 字段说明
        options: select 类型的选项 [{"label": "...", "value": "..."}]
    """
    key: str
    label: str
    type: Literal["string", "password", "number", "select"] = "string"
    required: bool = False
    default_value: str | None = None
    description: str | None = None
    options: list[dict] | None = field(default_factory=list)
