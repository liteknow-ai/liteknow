"""Markdown标准化渲染"""

from typing import List, Dict, Any, Optional
from .models import SectionIndex, TableIndex, ImageIndex, EquationIndex, HeadingNode


class MarkdownFormatter:
    """Markdown标准化渲染器

    职责：
    1. 目录层级MD转换
    2. 内嵌表格MD转换
    3. 图片公式MD渲染
    4. 排版规整
    5. 父级目录层级保留
    """

    @staticmethod
    def format_section(
        section: SectionIndex,
        content: str,
        tables: List[TableIndex] = None,
        images: List[ImageIndex] = None,
        equations: List[EquationIndex] = None,
        include_parent_hierarchy: bool = True,
    ) -> str:
        """格式化章节为Markdown

        核心改进：保留完整父级目录层级，解决信息丢失问题
        """
        lines = []

        # 添加父级目录层级（设计文档要求：完整标题路径）
        if include_parent_hierarchy and section.heading.parent:
            parent_chain = section.heading.get_title_chain()
            # 排除当前标题，只显示父级
            parent_titles = [h.title for h in parent_chain[:-1]]
            if parent_titles:
                # 添加父级目录层级注释，便于检索溯源
                lines.append(f"<!-- 父级目录: {' > '.join(parent_titles)} -->")
                lines.append("")

        # 添加标题
        heading_prefix = "#" * section.heading.level
        lines.append(f"{heading_prefix} {section.heading.title}")
        lines.append("")

        # 添加正文内容
        if content:
            paragraphs = content.strip().split("\n\n")
            for para in paragraphs:
                if para.strip():
                    lines.append(para.strip())
                    lines.append("")

        # 添加表格
        if tables:
            for table in tables:
                md_table = MarkdownFormatter.format_table(table)
                lines.append(md_table)
                lines.append("")

        # 添加图片
        if images:
            for image in images:
                md_image = MarkdownFormatter.format_image(image)
                lines.append(md_image)
                lines.append("")

        return "\n".join(lines).strip()

    @staticmethod
    def format_section_with_full_hierarchy(
        section: SectionIndex,
        content: str,
        tables: List[TableIndex] = None,
        images: List[ImageIndex] = None,
        equations: List[EquationIndex] = None,
        document_title: str = "",
    ) -> str:
        """格式化章节为Markdown，包含完整父级层级结构

        设计文档要求：分块保留完整父级目录信息
        - 显示文档标题（所有分块开头）
        - 显示所有父级标题
        - 图片按实际位置插入到内容中（而非章节末尾）
        - 便于用户理解内容在文档中的位置
        - 支持精准检索定位

        核心改进：图片根据start_offset在内容中插入，保持原文排版
        """
        lines = []

        # 1. 文档标题（所有分块开头必须显示）
        if document_title:
            lines.append(f"**文档标题：** {document_title}")
            lines.append("")
            lines.append("---")
            lines.append("")

        # 2. 获取完整标题链
        title_chain = section.heading.get_title_chain()

        # 3. 添加完整层级结构显示（清理文档名前缀）
        if len(title_chain) > 1:
            # 获取父级标题（排除当前标题和文档名）
            parent_titles = []
            for h in title_chain[:-1]:
                title = h.title
                # 清理：如果标题是文档名（包含.docx），跳过或清理
                if '.docx' in title or '.doc' in title or '.pdf' in title:
                    # 跳过文档名
                    continue
                parent_titles.append(title)

            if parent_titles:
                lines.append(f"**所属目录层级：** {' > '.join(parent_titles)}")
                lines.append("")
                lines.append("---")
                lines.append("")

        # 4. 添加当前标题
        heading_prefix = "#" * section.heading.level
        lines.append(f"{heading_prefix} {section.heading.title}")
        lines.append("")

        # 5. 添加正文内容，并在正确位置插入图片
        if content:
            # 图片按实际位置插入（传入标题信息以计算偏移）
            content_with_images = MarkdownFormatter._insert_images_at_positions(
                content, images, section.start_offset,
                section.heading.level, section.heading.title
            )
            paragraphs = content_with_images.strip().split("\n\n")
            for para in paragraphs:
                if para.strip():
                    lines.append(para.strip())
                    lines.append("")

        # 6. 添加表格（表格仍在末尾，因为表格是独立元素）
        if tables:
            for table in tables:
                md_table = MarkdownFormatter.format_table(table)
                lines.append(md_table)
                lines.append("")

        return "\n".join(lines).strip()

    @staticmethod
    def _insert_images_at_positions(
        content: str,
        images: List[ImageIndex],
        section_start_offset: int,
        heading_level: int = 0,
        heading_title: str = "",
    ) -> str:
        """在内容中的正确位置插入图片

        Args:
            content: 章节内容（从full_content切片而来，已去除标题行）
            images: 图片列表（start_offset是full_content中的位置）
            section_start_offset: 章节在full_content中的起始位置
            heading_level: 标题层级（用于计算被移除的标题长度）
            heading_title: 标题文本（用于计算被移除的标题长度）

        Returns:
            包含图片的完整内容
        """
        if not images:
            return content

        # 计算被移除的标题行长度
        # WordParser中标题格式: "# Level1 Title\n\n"
        heading_length = 0
        if heading_level > 0 and heading_title:
            heading_prefix = "#" * heading_level
            heading_md = f"{heading_prefix} {heading_title}\n\n"
            heading_length = len(heading_md)

        # 计算图片在章节内容中的相对位置（已去除标题）
        image_insertions = []  # [(relative_position, image_markdown)]

        for image in images:
            # 图片在full_content中的位置转换为章节内容中的相对位置
            relative_pos = image.start_offset - section_start_offset

            # 减去被移除的标题长度（因为content已经不含标题）
            if relative_pos >= heading_length:
                relative_pos -= heading_length
            else:
                # 图片位置在标题范围内，这不应该发生，跳过
                continue

            # 验证位置在有效范围内
            if relative_pos < 0 or relative_pos > len(content):
                # 位置超出范围，跳过（稍后在末尾添加）
                continue

            # 生成图片Markdown
            md_image = MarkdownFormatter.format_image(image)
            image_insertions.append((relative_pos, md_image))

        # 如果没有有效的插入位置，将图片添加在末尾
        if not image_insertions:
            sorted_images = sorted(images, key=lambda x: x.start_offset)
            image_block = "\n\n".join(MarkdownFormatter.format_image(img) for img in sorted_images)
            return content + "\n\n" + image_block

        # 按位置排序（从后往前插入，避免位置偏移）
        image_insertions.sort(key=lambda x: x[0], reverse=True)

        # 从后往前插入图片，保持位置不变
        result = content
        for pos, md_image in image_insertions:
            # 找到插入点附近的段落边界
            # 向后查找最近的段落结束位置（双换行或内容末尾）
            insert_pos = pos

            # 如果位置不在段落末尾，尝试找到段落边界
            # 向后搜索段落结束位置
            newline_search_start = pos
            next_newline = result.find("\n\n", newline_search_start)
            if next_newline == -1:
                next_newline = len(result)

            # 在段落边界插入图片
            insert_pos = next_newline

            # 插入图片
            result = result[:insert_pos] + "\n\n" + md_image + result[insert_pos:]

        return result

    @staticmethod
    def format_table(table: TableIndex) -> str:
        """格式化表格为Markdown"""
        if not table.rows_data:
            return ""

        lines = []

        # 添加表格标题
        if table.caption:
            lines.append(f"**{table.caption}**")
            lines.append("")

        # 构建Markdown表格
        if table.rows_data:
            # 表头
            header_row = table.rows_data[0]
            header = " | ".join(str(cell) for cell in header_row)
            separator = " | ".join("---" for _ in header_row)
            lines.append(f"| {header} |")
            lines.append(f"| {separator} |")

            # 数据行
            for row in table.rows_data[1:]:
                row_text = " | ".join(str(cell) if cell else "" for cell in row)
                lines.append(f"| {row_text} |")

        # 添加脚注
        if table.footnote:
            lines.append("")
            lines.append(f"*{table.footnote}*")

        return "\n".join(lines)

    @staticmethod
    def format_image(image: ImageIndex) -> str:
        """格式化图片为Markdown"""
        caption = image.caption or "图片"
        if image.image_path:
            return f"![{caption}]({image.image_path})"
        return f"*[{caption}]*"

    @staticmethod
    def format_equation(equation: EquationIndex) -> str:
        """格式化公式为Markdown"""
        if equation.equation_type == "inline":
            return f"$${equation.latex_content or ''}$$"
        else:
            return f"$$\n{equation.latex_content or ''}\n$$"

    @staticmethod
    def format_heading(heading: HeadingNode) -> str:
        """格式化标题为Markdown"""
        prefix = "#" * heading.level
        return f"{prefix} {heading.title}"


__all__ = ["MarkdownFormatter"]