"""策略匹配配置

定义各分块器的匹配规则和优先级配置
"""
from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class StrategyConfig:
    """策略匹配配置

    定义：
    - 分块器优先级顺序
    - 各分块器匹配条件
    - 降级策略配置
    """
    # 优先级顺序（数值越小优先级越高）
    priority_order: Dict[str, int] = field(default_factory=lambda: {
        "table_atomic": 1,
        "slide_page": 2,
        "structured_hierarchy": 3,
        "paragraph": 4,
        "semantic": 5,
    })

    # 策略匹配规则
    match_rules: Dict[str, List[str]] = field(default_factory=lambda: {
        "table_atomic": ["has_tables"],
        "slide_page": ["is_ppt"],
        "structured_hierarchy": ["has_headings", "not_ppt"],
        "paragraph": ["no_structure"],
        "semantic": ["always"],
    })

    # 降级配置
    fallback_strategy: str = "paragraph"
    fallback_on_parse_failure: bool = True
    fallback_on_chunk_failure: bool = True

    @classmethod
    def from_dict(cls, data: dict) -> 'StrategyConfig':
        return cls(**{k: v for k, v in data.items() if hasattr(cls, k)})


__all__ = ["StrategyConfig"]