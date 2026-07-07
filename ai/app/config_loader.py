"""
配置加载器 - 统一的 YAML 配置管理模块

核心功能:
- 从 YAML 文件加载配置
- 支持配置热更新（无需重启）
- 配置文件不存在时返回空字典并打印警告
- 支持嵌套路径加载（如 config/agent/intent_keywords.yaml）

配置文件结构:
├── config/
│   ├── settings.yaml              # 主配置（RAG模式、模型、向量库）
│   ├── agent/
│   │   ├── intent_keywords.yaml   # 意图识别关键词
│   │   ├── content_weights.yaml   # 内容类型权重
│   │   └── redundant_patterns.yaml # 冗余内容模式
│   └── query/
│   │   ├── synonyms.yaml          # 同义词词典
│   │   ├── oral_terms.yaml        # 口语词词典
│   │   ├── business_relations.yaml # 业务关联词典
│   │   ├── constraints.yaml       # 约束关键词
│   │   └── type_weights.yaml      # 改写类型权重
"""

import os
import yaml
from typing import Dict, Any, Optional
from functools import lru_cache

from loguru import logger

# 配置根目录（config 在 ai-service 目录下）
_CONFIG_ROOT = os.path.join(os.path.dirname(__file__), "..", "config")


def get_config_path(filename: str) -> str:
    """获取配置文件的完整路径

    Args:
        filename: 配置文件名（可包含子目录，如 "agent/intent_keywords.yaml")

    Returns:
        str: 配置文件的完整路径
    """
    return os.path.join(_CONFIG_ROOT, filename)


def load_yaml_config(filename: str) -> Dict[str, Any]:
    """从 YAML 文件加载配置

    Args:
        filename: 配置文件名（相对于 config 目录）

    Returns:
        Dict[str, Any]: 加载的配置，文件不存在或加载失败时返回空字典
    """
    config_path = get_config_path(filename)

    try:
        if not os.path.exists(config_path):
            logger.warning(f"[ConfigLoader] 配置文件不存在: {filename}")
            return {}

        with open(config_path, 'r', encoding='utf-8') as f:
            config = yaml.safe_load(f)

            if config is None:
                logger.warning(f"[ConfigLoader] 配置文件为空: {filename}")
                return {}

            if not isinstance(config, dict):
                logger.warning(f"[ConfigLoader] 配置文件格式错误（非字典）: {filename}")
                return {}

            logger.info(f"[ConfigLoader] 加载配置成功: {filename}, 条目数={len(config)}")
            return config

    except yaml.YAMLError as e:
        logger.warning(f"[ConfigLoader] YAML解析错误 {filename}: {e}")
        return {}
    except Exception as e:
        logger.warning(f"[ConfigLoader] 加载配置失败 {filename}: {e}")
        return {}


@lru_cache(maxsize=32)
def cached_load_yaml_config(filename: str) -> Dict[str, Any]:
    """缓存版本的配置加载（避免重复读取文件）

    Args:
        filename: 配置文件名

    Returns:
        Dict[str, Any]: 加载的配置
    """
    return load_yaml_config(filename)


def clear_config_cache():
    """清除配置缓存（用于配置更新后刷新）"""
    cached_load_yaml_config.cache_clear()
    logger.info("[ConfigLoader] 配置缓存已清除")


def get_nested_config(filename: str, *keys: str, default: Any = None) -> Any:
    """获取嵌套配置值

    Args:
        filename: 配置文件名
        *keys: 配置键路径（如 "agent", "keywords"）
        default: 默认值

    Returns:
        Any: 配置值，不存在时返回默认值
    """
    config = cached_load_yaml_config(filename)

    for key in keys:
        if not isinstance(config, dict) or key not in config:
            return default
        config = config[key]

    return config


# ========== 主配置加载函数 ==========

def load_settings() -> Dict[str, Any]:
    """加载主配置"""
    return cached_load_yaml_config("settings.yaml")


# ========== Agent 配置加载函数 ==========

def load_intent_keywords() -> Dict[str, Any]:
    """加载意图识别关键词配置"""
    return cached_load_yaml_config("agent/intent_keywords.yaml")


def load_content_weights() -> Dict[str, Any]:
    """加载内容类型权重配置"""
    return cached_load_yaml_config("agent/content_weights.yaml")


def load_redundant_patterns() -> list:
    """加载冗余内容模式配置"""
    config = cached_load_yaml_config("agent/redundant_patterns.yaml")
    return config.get("patterns", [])


def load_core_keywords() -> list:
    """加载核心信息关键词配置"""
    config = cached_load_yaml_config("agent/core_keywords.yaml")
    return config.get("keywords", [])


# ========== Query 配置加载函数 ==========

def load_synonyms() -> Dict[str, list]:
    """加载同义词词典"""
    return cached_load_yaml_config("query/synonyms.yaml")


def load_oral_terms() -> Dict[str, str]:
    """加载口语词词典"""
    return cached_load_yaml_config("query/oral_terms.yaml")


def load_business_relations() -> Dict[str, list]:
    """加载业务关联词典"""
    return cached_load_yaml_config("query/business_relations.yaml")


def load_query_weights() -> Dict[str, float]:
    """加载改写类型权重"""
    return cached_load_yaml_config("query/type_weights.yaml")


def load_constraint_keywords() -> Dict[str, list]:
    """加载约束关键词"""
    config = cached_load_yaml_config("query/constraints.yaml")
    return config.get("keywords", {})


# ========== Parser 配置加载函数 ==========

def load_parser_config() -> Dict[str, Any]:
    """加载解析器配置

    从 settings.yaml 的 parser 字段读取配置
    包括 MinerU、Docling、Native 解析器配置
    """
    settings = cached_load_yaml_config("settings.yaml")
    return settings.get("parser", {})


def load_chunker_config() -> Dict[str, Any]:
    """加载分块器配置

    从 settings.yaml 的 chunker 字段读取配置
    """
    settings = cached_load_yaml_config("settings.yaml")
    return settings.get("chunker", {})


__all__ = [
    "load_yaml_config",
    "cached_load_yaml_config",
    "clear_config_cache",
    "get_nested_config",
    "get_config_path",
    # 主配置
    "load_settings",
    # Agent 配置
    "load_intent_keywords",
    "load_content_weights",
    "load_redundant_patterns",
    "load_core_keywords",
    # Query 配置
    "load_synonyms",
    "load_oral_terms",
    "load_business_relations",
    "load_query_weights",
    "load_constraint_keywords",
    # Parser 配置
    "load_parser_config",
    "load_chunker_config",
]