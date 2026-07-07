"""公式/图片处理工具

处理文档中的公式和图片，支持延迟解析和Markdown渲染
"""
from typing import List, Dict, Any, Optional
from loguru import logger
import re


class FormulaImageHandler:
    """公式/图片处理器

    核心能力：
    1. 公式识别与LaTeX转换
    2. 图片占位与描述生成
    3. 行内/块级公式区分
    4. Markdown标准渲染
    """

    # 公式识别正则
    INLINE_FORMULA_PATTERN = r'\$([^\$]+)\$'
    BLOCK_FORMULA_PATTERN = r'\$\$([^\$]+)\$\$'

    # 图片识别正则
    IMAGE_PATTERN = r'!\[([^\]]*)\]\(([^\)]+)\)'

    def extract_formulas(
        self,
        content: str,
    ) -> List[Dict[str, Any]]:
        """提取公式

        Returns:
            公式列表，每个包含：
            - type: inline/block
            - latex: LaTeX源码
            - position: 位置信息
        """
        formulas = []

        # 提取块级公式
        for match in re.finditer(self.BLOCK_FORMULA_PATTERN, content):
            formulas.append({
                'type': 'block',
                'latex': match.group(1).strip(),
                'position': match.start(),
            })

        # 提取行内公式
        for match in re.finditer(self.INLINE_FORMULA_PATTERN, content):
            # 排除块级公式内的匹配
            latex = match.group(1).strip()
            if not latex.startswith('$'):  # 非块级公式
                formulas.append({
                    'type': 'inline',
                    'latex': latex,
                    'position': match.start(),
                })

        return formulas

    def extract_images(
        self,
        content: str,
    ) -> List[Dict[str, Any]]:
        """提取图片

        Returns:
            图片列表，每个包含：
            - caption: 图片描述
            - path: 图片路径
            - position: 位置信息
        """
        images = []

        for match in re.finditer(self.IMAGE_PATTERN, content):
            images.append({
                'caption': match.group(1),
                'path': match.group(2),
                'position': match.start(),
            })

        return images

    def render_formula_markdown(
        self,
        formula: Dict[str, Any],
    ) -> str:
        """渲染公式为Markdown

        Args:
            formula: 公式信息

        Returns:
            Markdown格式公式
        """
        latex = formula.get('latex', '')
        formula_type = formula.get('type', 'inline')

        if formula_type == 'block':
            return f"$$\n{latex}\n$$"
        else:
            return f"$${latex}$$"

    def render_image_markdown(
        self,
        image: Dict[str, Any],
        alt_text: Optional[str] = None,
    ) -> str:
        """渲染图片为Markdown

        Args:
            image: 图片信息
            alt_text: 可选替代文本

        Returns:
            Markdown格式图片
        """
        caption = alt_text or image.get('caption', '图片')
        path = image.get('path', '')

        if path:
            return f"![{caption}]({path})"
        else:
            return f"*[{caption}]*"  # 无路径时使用占位文本

    def generate_image_description(
        self,
        image: Dict[str, Any],
        context: str = "",
    ) -> str:
        """生成图片描述（用于RAG检索）

        Args:
            image: 图片信息
            context: 上下文文本

        Returns:
            图片描述文本
        """
        caption = image.get('caption', '')

        if caption:
            return f"[图片: {caption}]"

        # 无图注时，基于上下文生成简单描述
        if context:
            return f"[图片: {context[:50]}]"

        return "[图片内容]"

    def protect_formula_in_chunk(
        self,
        content: str,
        formulas: List[Dict[str, Any]],
    ) -> str:
        """保护公式不被分块截断

        确保公式完整性，不在公式内部切割
        """
        # 标记公式位置为不可切割区域
        protected_content = content

        for formula in formulas:
            start = formula.get('position', 0)
            latex_len = len(formula.get('latex', '')) + 4  # 包含$符号

            # 标记保护区
            protected_content = protected_content[:start] + \
                               "⟨FORMULA_START⟩" + \
                               protected_content[start:start+latex_len] + \
                               "⟨FORMULA_END⟩" + \
                               protected_content[start+latex_len:]

        return protected_content

    def restore_formula_markers(
        self,
        content: str,
    ) -> str:
        """恢复公式标记为原始格式"""
        return content.replace("⟨FORMULA_START⟩", "").replace("⟨FORMULA_END⟩", "")


__all__ = ["FormulaImageHandler"]