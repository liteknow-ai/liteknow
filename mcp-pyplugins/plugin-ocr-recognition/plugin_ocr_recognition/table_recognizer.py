"""Table recognition: structure analysis, cell OCR, Markdown formatting."""

import logging
import re

import numpy as np

logger = logging.getLogger(__name__)


def recognize_table(region_img: np.ndarray) -> str:
    """Recognize table structure and content, return Markdown table string.

    Uses PaddleOCR's table recognition if available, falls back to heuristic.
    """
    try:
        return _paddle_table(region_img)
    except Exception as e:
        logger.warning("Table recognition failed, using fallback: %s", e)
        return _fallback_table()


def _paddle_table(region_img: np.ndarray) -> str:
    """Use PaddleOCR PP-Structure table recognition."""
    from paddleocr import PPStructure

    engine = PPStructure(show_log=False, lang='ch')
    result = engine(region_img)

    for item in result:
        if item.get("type") == "table":
            html = item.get("res", {}).get("html", "")
            if html:
                return _html_table_to_markdown(html)

    return _fallback_table()


def _html_table_to_markdown(html: str) -> str:
    """Convert simple HTML table to Markdown table format."""
    rows = re.findall(r'<tr>(.*?)</tr>', html, re.DOTALL)
    if not rows:
        return html

    md_rows = []
    for i, row in enumerate(rows):
        cells = re.findall(r'<td[^>]*>(.*?)</td>', row, re.DOTALL)
        cells = [re.sub(r'<[^>]+>', '', c).strip() for c in cells]
        md_rows.append("| " + " | ".join(cells) + " |")

        if i == 0:
            separator = "| " + " | ".join(["---"] * len(cells)) + " |"
            md_rows.append(separator)

    return "\n".join(md_rows) if md_rows else html


def _fallback_table() -> str:
    """Placeholder when table recognition is unavailable."""
    return "<!-- Table content could not be recognized -->"
