"""PDF handler: text extraction, page rendering, OCR fallback for scanned docs."""

import logging
import tempfile
from pathlib import Path

logger = logging.getLogger(__name__)


def is_pdf(file_path: str | Path) -> bool:
    """Check if file is a PDF based on extension."""
    return str(file_path).lower().endswith(".pdf")


def get_page_count(file_path: str | Path) -> int:
    """Get the number of pages in a PDF."""
    import fitz

    doc = fitz.open(str(file_path))
    count = doc.page_count
    doc.close()
    return count


def extract_text_pages(file_path: str | Path) -> list[dict]:
    """Extract text directly from a text-based PDF.

    Returns:
        list of dicts: [{page, width, height, text}]
    """
    import fitz

    doc = fitz.open(str(file_path))
    pages = []
    for page_num in range(doc.page_count):
        page = doc[page_num]
        text = page.get_text("text")
        rect = page.rect
        pages.append({
            "page": page_num + 1,
            "width": int(rect.width),
            "height": int(rect.height),
            "text": text.strip(),
            "has_text": bool(text.strip()),
        })
    doc.close()
    return pages


def render_page_as_image(file_path: str | Path, page_number: int,
                         dpi: int = 200) -> Path:
    """Render a specific PDF page as an image file.

    Returns:
        Path to the rendered PNG image.
    """
    import fitz

    doc = fitz.open(str(file_path))
    if page_number < 0 or page_number >= doc.page_count:
        doc.close()
        raise ValueError(f"Page {page_number} out of range (0-{doc.page_count - 1})")

    page = doc[page_number]
    zoom = dpi / 72
    mat = fitz.Matrix(zoom, zoom)
    pix = page.get_pixmap(matrix=mat)

    out = Path(tempfile.mkdtemp(prefix="ocr_pdf_")) / f"page_{page_number + 1}.png"
    pix.save(str(out))
    doc.close()
    return out


def split_pdf_pages(file_path: str | Path,
                    max_pages: int = 50) -> list[Path]:
    """Split PDF into individual page images.

    Returns:
        list of Paths to rendered page images.
    """
    import fitz

    doc = fitz.open(str(file_path))
    total = min(doc.page_count, max_pages)
    out_dir = Path(tempfile.mkdtemp(prefix="ocr_pdf_split_"))
    zoom = 200 / 72
    mat = fitz.Matrix(zoom, zoom)

    paths = []
    for i in range(total):
        page = doc[i]
        pix = page.get_pixmap(matrix=mat)
        out = out_dir / f"page_{i + 1}.png"
        pix.save(str(out))
        paths.append(out)

    doc.close()
    return paths
