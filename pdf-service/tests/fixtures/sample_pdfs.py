"""
Sample PDF fixtures for testing.
These represent different types of PDFs we need to handle.
"""
import os
from pathlib import Path

# Test fixtures directory
FIXTURES_DIR = Path(__file__).parent
TEST_PDFS_DIR = FIXTURES_DIR / "pdfs"

# Sample PDF metadata for testing
SAMPLE_PDFS = {
    "simple_text": {
        "filename": "simple_text.pdf",
        "description": "Simple text-only PDF with basic formatting",
        "expected_pages": 1,
        "has_tables": False,
        "has_images": False,
        "requires_ocr": False,
        "expected_text_length": 100,
    },
    "with_tables": {
        "filename": "with_tables.pdf",
        "description": "PDF containing tables",
        "expected_pages": 2,
        "has_tables": True,
        "has_images": False,
        "requires_ocr": False,
        "expected_tables": 2,
    },
    "with_images": {
        "filename": "with_images.pdf",
        "description": "PDF with embedded images",
        "expected_pages": 3,
        "has_tables": False,
        "has_images": True,
        "requires_ocr": False,
        "expected_images": 3,
    },
    "scanned": {
        "filename": "scanned.pdf",
        "description": "Scanned PDF requiring OCR",
        "expected_pages": 1,
        "has_tables": False,
        "has_images": False,
        "requires_ocr": True,
        "expected_text_length": 50,
    },
    "complex": {
        "filename": "complex.pdf",
        "description": "Complex PDF with mixed content",
        "expected_pages": 5,
        "has_tables": True,
        "has_images": True,
        "requires_ocr": False,
        "expected_tables": 3,
        "expected_images": 2,
    },
}


def get_sample_pdf_path(pdf_type: str) -> Path:
    """Get path to a sample PDF file."""
    if pdf_type not in SAMPLE_PDFS:
        raise ValueError(f"Unknown PDF type: {pdf_type}")
    
    return TEST_PDFS_DIR / SAMPLE_PDFS[pdf_type]["filename"]


def get_sample_pdf_metadata(pdf_type: str) -> dict:
    """Get metadata for a sample PDF."""
    if pdf_type not in SAMPLE_PDFS:
        raise ValueError(f"Unknown PDF type: {pdf_type}")
    
    return SAMPLE_PDFS[pdf_type].copy()


def sample_pdf_exists(pdf_type: str) -> bool:
    """Check if a sample PDF file exists."""
    try:
        path = get_sample_pdf_path(pdf_type)
        return path.exists()
    except ValueError:
        return False
