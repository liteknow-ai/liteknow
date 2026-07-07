"""文档类型检测器

根据文档内容特征自动识别语义文档类型，用于分块策略选择

检测规则：
- QA: 匹配问答格式模式
- LAWS: 匹配法律法规编号模式
- PAPER: 匹配学术论文特征
- MANUAL: 匹配操作手册特征
- TABLE: 表格占比超过阈值
- BOOK: 层级标题结构清晰
- GENERAL: 无明显特征，兜底
"""
import re
from typing import Optional, Dict, List
from enum import Enum
from loguru import logger

from ..models import SemanticDocumentType


class DocumentTypeDetector:
    """文档类型检测器

    根据内容样本检测语义文档类型
    """

    # 各类型检测模式
    PATTERNS: Dict[SemanticDocumentType, List[str]] = {
        SemanticDocumentType.QA: [
            r'Q[:：]\s*.+?\n+A[:：]\s*',      # Q: xxx A: xxx
            r'问[:：]\s*.+?\n+答[:：]\s*',     # 问: xxx 答: xxx
            r'问题[:：]\s*.+?\n+答案[:：]\s*',  # 问题: xxx 答案: xxx
            r'\d+[:：\.]\s*.+?\n+答案[:：]',   # 1: xxx 答案:
            r'Q\d+[:：].+?\n+A\d+[:：]',       # Q1: xxx A1: xxx
        ],

        SemanticDocumentType.LAWS: [
            r'第[一二三四五六七八九十百]+[章条节部]',    # 第一章、第一条
            r'第\d+[章条节部]',                        # 第1章、第1条
            r'[一二三四五六七八九十]+[、是]',           # 一、二是
            r'法律|法规|条例|办法|规定',                # 法律关键词
            r'本[法条例规定]',                          # 本法、本条例
        ],

        SemanticDocumentType.PAPER: [
            r'(Abstract|摘要|ABSTRACT)',             # 摘要
            r'(Keywords|关键词|KEYWORDS)',            # 关键词
            r'(引言|Introduction|INTRODUCTION)',      # 引言
            r'第\d+章\s+(引言|研究背景|文献综述)',       # 论文章节结构
            r'(研究方法|Research Method)',            # 研究方法
            r'(结论|Conclusion|CONCLUSION)',          # 结论
            r'(参考文献|References|REFERENCES)',       # 参考文献
        ],

        SemanticDocumentType.MANUAL: [
            r'(步骤\s*\d+|Step\s*\d+)',              # 步骤1、Step 1
            r'(操作指南|使用说明|操作步骤)',            # 操作指南关键词
            r'(一、|二、|三、|四、).*步骤',             # 中文步骤编号
            r'(注意|提示|警告|Note|Warning)',         # 注意事项
            r'(安装|配置|部署|Install|Setup)',        # 安装配置
        ],

        SemanticDocumentType.TABLE: [
            r'[\|│]\s*[\|│]',                        # 表格分隔符
            r'^[\|│].+[\|│]$',                       # 表格行
            r'\d+\s*[\|│]\s*\d+',                    # 数字表格
        ],

        SemanticDocumentType.BOOK: [
            r'^第[一二三四五六七八九十]+章',            # 章标题
            r'^第\d+章',                               # 数字章节
            r'^\d+\.\d+',                              # 层级编号
            r'^[一二三四五六七八九十]+\.',              # 中文层级
        ],
    }

    # 检测权重（优先级）
    PRIORITY_ORDER = [
        SemanticDocumentType.QA,      # 最高优先级，格式最明确
        SemanticDocumentType.LAWS,    # 法律文档特征明显
        SemanticDocumentType.PAPER,   # 论文特征明显
        SemanticDocumentType.MANUAL,  # 手册特征明显
        SemanticDocumentType.TABLE,   # 表格检测需要阈值
        SemanticDocumentType.BOOK,    # 书籍需要多层标题
        SemanticDocumentType.GENERAL, # 兜底
    ]

    def __init__(self, table_threshold: float = 0.3, book_min_levels: int = 3):
        """初始化检测器

        Args:
            table_threshold: 表格内容占比阈值（超过此值判定为TABLE）
            book_min_levels: 最少层级数（超过此值判定为BOOK）
        """
        self.table_threshold = table_threshold
        self.book_min_levels = book_min_levels

    def detect(self, content_sample: str) -> SemanticDocumentType:
        """检测文档语义类型

        Args:
            content_sample: 文档内容样本（建议取前2000字符）

        Returns:
            检测到的语义文档类型
        """
        if not content_sample:
            return SemanticDocumentType.GENERAL

        # 截取样本
        sample = content_sample[:2000]

        # 按优先级检测
        for doc_type in self.PRIORITY_ORDER[:-1]:  # 排除GENERAL
            patterns = self.PATTERNS.get(doc_type, [])

            for pattern in patterns:
                matches = re.findall(pattern, sample, re.IGNORECASE | re.MULTILINE)
                if len(matches) >= 2:  # 至少匹配2次才确认
                    logger.info(f"[DocumentTypeDetector] 检测类型: {doc_type.value}, pattern={pattern}, matches={len(matches)}")
                    return doc_type

        # 特殊检测：表格占比
        if self._check_table_ratio(sample):
            logger.info(f"[DocumentTypeDetector] 检测类型: {SemanticDocumentType.TABLE.value}, ratio>{self.table_threshold}")
            return SemanticDocumentType.TABLE

        # 特殊检测：层级结构
        if self._check_hierarchy_structure(sample):
            logger.info(f"[DocumentTypeDetector] 检测类型: {SemanticDocumentType.BOOK.value}, levels>{self.book_min_levels}")
            return SemanticDocumentType.BOOK

        return SemanticDocumentType.GENERAL

    def detect_from_full_content(self, full_content: str) -> SemanticDocumentType:
        """从完整内容检测（更精确）

        Args:
            full_content: 文档完整内容

        Returns:
            检测到的语义文档类型
        """
        # 先用样本快速检测
        result = self.detect(full_content)

        # TABLE类型需要验证表格占比
        if result == SemanticDocumentType.GENERAL:
            if self._check_table_ratio(full_content):
                return SemanticDocumentType.TABLE

        # BOOK类型需要验证层级数量
        if result == SemanticDocumentType.GENERAL:
            if self._check_hierarchy_structure(full_content, min_levels=4):
                return SemanticDocumentType.BOOK

        return result

    def _check_table_ratio(self, content: str) -> bool:
        """检查表格占比是否超过阈值"""
        # 计算表格分隔符密度
        table_chars = len(re.findall(r'[\|│]', content))
        total_chars = len(content)

        if total_chars == 0:
            return False

        ratio = table_chars / total_chars
        return ratio > self.table_threshold

    def _check_hierarchy_structure(self, content: str, min_levels: int = None) -> bool:
        """检查是否有足够层级结构"""
        min_levels = min_levels or self.book_min_levels

        # 检测不同层级标题
        level_patterns = [
            r'^第[一二三四五六七八九十]+章',  # 第一章
            r'^第\d+章',                     # 第1章
            r'^\d+\.\d+',                    # 1.1
            r'^[一二三四五六七八九十]+\.',    # 一、
        ]

        levels_found = 0
        for pattern in level_patterns:
            if re.search(pattern, content[:5000], re.MULTILINE):
                levels_found += 1

        return levels_found >= min_levels

    def get_recommended_chunker(self, semantic_type: SemanticDocumentType) -> str:
        """获取推荐的分块器名称

        Args:
            semantic_type: 语义文档类型

        Returns:
            推荐的分块器名称
        """
        CHUNKER_MAP = {
            SemanticDocumentType.QA: "qa_chunker",
            SemanticDocumentType.LAWS: "structured_hierarchy",
            SemanticDocumentType.PAPER: "structured_hierarchy",
            SemanticDocumentType.MANUAL: "step_chunker",
            SemanticDocumentType.TABLE: "table_atomic",
            SemanticDocumentType.BOOK: "structured_hierarchy",
            SemanticDocumentType.GENERAL: "paragraph",
        }
        return CHUNKER_MAP.get(semantic_type, "paragraph")


def detect_document_type(content: str) -> SemanticDocumentType:
    """便捷函数：检测文档类型"""
    detector = DocumentTypeDetector()
    return detector.detect(content)


__all__ = ["DocumentTypeDetector", "SemanticDocumentType", "detect_document_type"]