"""PyMuPDF-based text and metadata extraction"""

import fitz  # PyMuPDF
import logging
from typing import Dict, List, Optional, Tuple, Any
from pathlib import Path
from datetime import datetime
import hashlib

from app.exceptions import ProcessingException, FileException
from app.models import DocumentMetadata

logger = logging.getLogger(__name__)


class PyMuPDFExtractor:
    """
    High-quality PDF text and metadata extraction using PyMuPDF.
    
    Features:
    - Text extraction with position and formatting preservation
    - Document metadata extraction
    - Font and encoding detection
    - Page-by-page processing with memory management
    - Text quality assessment
    """
    
    def __init__(self):
        """Initialize the PyMuPDF extractor"""
        self.logger = logger
    
    def extract_metadata(self, pdf_path: Path) -> DocumentMetadata:
        """
        Extract document metadata from PDF.
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            DocumentMetadata object with extracted metadata
            
        Raises:
            FileException: If file cannot be opened
            ProcessingException: If metadata extraction fails
        """
        try:
            if not pdf_path.exists():
                raise FileException(
                    f"PDF file not found: {pdf_path}",
                    {"path": str(pdf_path)}
                )
            
            # Open PDF document
            doc = fitz.open(pdf_path)
            
            try:
                # Extract metadata
                metadata_dict = doc.metadata
                
                # Parse dates
                creation_date = self._parse_pdf_date(metadata_dict.get("creationDate"))
                modification_date = self._parse_pdf_date(metadata_dict.get("modDate"))
                
                # Get file size
                file_size = pdf_path.stat().st_size
                
                # Detect language (basic heuristic from first page)
                language = self._detect_language(doc)
                
                metadata = DocumentMetadata(
                    title=metadata_dict.get("title") or pdf_path.stem,
                    author=metadata_dict.get("author"),
                    subject=metadata_dict.get("subject"),
                    creator=metadata_dict.get("creator"),
                    producer=metadata_dict.get("producer"),
                    creation_date=creation_date,
                    modification_date=modification_date,
                    page_count=len(doc),
                    file_size=file_size,
                    language=language
                )
                
                self.logger.info(
                    f"Extracted metadata: {metadata.page_count} pages, "
                    f"{file_size / 1024:.1f} KB"
                )
                
                return metadata
                
            finally:
                doc.close()
                
        except FileException:
            raise
        except Exception as e:
            self.logger.error(f"Metadata extraction failed: {str(e)}", exc_info=True)
            raise ProcessingException(
                f"Failed to extract metadata: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def extract_text_with_positions(
        self,
        pdf_path: Path,
        page_numbers: Optional[List[int]] = None
    ) -> List[Dict[str, Any]]:
        """
        Extract text with position and formatting information.
        
        Args:
            pdf_path: Path to the PDF file
            page_numbers: Optional list of specific pages to extract (0-indexed)
            
        Returns:
            List of page data dictionaries containing text blocks with positions
            
        Raises:
            ProcessingException: If text extraction fails
        """
        try:
            doc = fitz.open(pdf_path)
            
            try:
                pages_data = []
                
                # Determine which pages to process
                if page_numbers is None:
                    page_numbers = range(len(doc))
                
                for page_num in page_numbers:
                    if page_num >= len(doc):
                        self.logger.warning(f"Page {page_num} out of range, skipping")
                        continue
                    
                    page_data = self._extract_page_text(doc, page_num)
                    pages_data.append(page_data)
                    
                    # Log progress for large documents
                    if (page_num + 1) % 10 == 0:
                        self.logger.debug(f"Processed {page_num + 1} pages")
                
                self.logger.info(f"Extracted text from {len(pages_data)} pages")
                return pages_data
                
            finally:
                doc.close()
                
        except Exception as e:
            self.logger.error(f"Text extraction failed: {str(e)}", exc_info=True)
            raise ProcessingException(
                f"Failed to extract text: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def _extract_page_text(self, doc: fitz.Document, page_num: int) -> Dict[str, Any]:
        """
        Extract text from a single page with detailed formatting.
        
        Args:
            doc: PyMuPDF document object
            page_num: Page number (0-indexed)
            
        Returns:
            Dictionary with page text and formatting information
        """
        page = doc[page_num]
        
        # Get page dimensions
        page_rect = page.rect
        page_width = page_rect.width
        page_height = page_rect.height
        
        # Extract text blocks with position information
        # Format: (x0, y0, x1, y1, "text", block_no, block_type, line_no)
        blocks = page.get_text("blocks")
        
        text_blocks = []
        full_text = []
        
        for block in blocks:
            if len(block) >= 5:
                x0, y0, x1, y1, text = block[:5]
                block_no = block[5] if len(block) > 5 else 0
                block_type = block[6] if len(block) > 6 else 0
                
                # Skip empty blocks
                if not text.strip():
                    continue
                
                # Normalize position to 0-1 range
                normalized_pos = {
                    "x0": x0 / page_width,
                    "y0": y0 / page_height,
                    "x1": x1 / page_width,
                    "y1": y1 / page_height,
                    "width": (x1 - x0) / page_width,
                    "height": (y1 - y0) / page_height
                }
                
                text_blocks.append({
                    "text": text.strip(),
                    "position": normalized_pos,
                    "block_no": block_no,
                    "block_type": block_type
                })
                
                full_text.append(text.strip())
        
        # Extract detailed text with formatting (dict format)
        text_dict = page.get_text("dict")
        fonts_used = self._extract_fonts_from_dict(text_dict)
        
        # Get raw text for quality assessment
        raw_text = page.get_text()
        
        return {
            "page_number": page_num,
            "dimensions": {
                "width": page_width,
                "height": page_height
            },
            "text_blocks": text_blocks,
            "full_text": "\n".join(full_text),
            "raw_text": raw_text,
            "fonts": fonts_used,
            "char_count": len(raw_text),
            "block_count": len(text_blocks)
        }
    
    def _extract_fonts_from_dict(self, text_dict: Dict) -> List[Dict[str, Any]]:
        """
        Extract font information from text dictionary.
        
        Args:
            text_dict: PyMuPDF text dictionary
            
        Returns:
            List of unique fonts used in the page
        """
        fonts = {}
        
        for block in text_dict.get("blocks", []):
            if "lines" not in block:
                continue
            
            for line in block["lines"]:
                for span in line.get("spans", []):
                    font_name = span.get("font", "unknown")
                    font_size = span.get("size", 0)
                    font_flags = span.get("flags", 0)
                    
                    font_key = f"{font_name}_{font_size}"
                    
                    if font_key not in fonts:
                        fonts[font_key] = {
                            "name": font_name,
                            "size": font_size,
                            "flags": font_flags,
                            "bold": bool(font_flags & 2**4),
                            "italic": bool(font_flags & 2**1),
                            "monospace": bool(font_flags & 2**0)
                        }
        
        return list(fonts.values())
    
    def extract_text_simple(self, pdf_path: Path) -> str:
        """
        Extract plain text from entire PDF (simple, fast extraction).
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            Extracted text as a single string
        """
        try:
            doc = fitz.open(pdf_path)
            
            try:
                text_parts = []
                
                for page_num in range(len(doc)):
                    page = doc[page_num]
                    text = page.get_text()
                    text_parts.append(text)
                
                full_text = "\n\n".join(text_parts)
                self.logger.info(f"Extracted {len(full_text)} characters")
                
                return full_text
                
            finally:
                doc.close()
                
        except Exception as e:
            self.logger.error(f"Simple text extraction failed: {str(e)}")
            raise ProcessingException(
                f"Failed to extract text: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def get_page_count(self, pdf_path: Path) -> int:
        """
        Get the number of pages in a PDF.
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            Number of pages
        """
        try:
            doc = fitz.open(pdf_path)
            try:
                return len(doc)
            finally:
                doc.close()
        except Exception as e:
            raise ProcessingException(
                f"Failed to get page count: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def extract_page_images_info(self, pdf_path: Path, page_num: int) -> List[Dict[str, Any]]:
        """
        Extract information about images on a specific page.
        
        Args:
            pdf_path: Path to the PDF file
            page_num: Page number (0-indexed)
            
        Returns:
            List of image information dictionaries
        """
        try:
            doc = fitz.open(pdf_path)
            
            try:
                if page_num >= len(doc):
                    return []
                
                page = doc[page_num]
                image_list = page.get_images()
                
                images_info = []
                for img_index, img in enumerate(image_list):
                    xref = img[0]
                    
                    # Get image properties
                    try:
                        base_image = doc.extract_image(xref)
                        
                        images_info.append({
                            "xref": xref,
                            "index": img_index,
                            "width": base_image.get("width"),
                            "height": base_image.get("height"),
                            "colorspace": base_image.get("colorspace"),
                            "bpc": base_image.get("bpc"),  # bits per component
                            "ext": base_image.get("ext"),  # file extension
                            "size": len(base_image.get("image", b""))
                        })
                    except Exception as e:
                        self.logger.warning(f"Failed to extract image {xref}: {str(e)}")
                        continue
                
                return images_info
                
            finally:
                doc.close()
                
        except Exception as e:
            self.logger.error(f"Image info extraction failed: {str(e)}")
            return []
    
    def _parse_pdf_date(self, date_str: Optional[str]) -> Optional[datetime]:
        """
        Parse PDF date string to datetime object.
        
        PDF dates are in format: D:YYYYMMDDHHmmSSOHH'mm'
        
        Args:
            date_str: PDF date string
            
        Returns:
            datetime object or None if parsing fails
        """
        if not date_str:
            return None
        
        try:
            # Remove 'D:' prefix if present
            if date_str.startswith("D:"):
                date_str = date_str[2:]
            
            # Extract date components (YYYYMMDDHHMMSS)
            if len(date_str) >= 14:
                year = int(date_str[0:4])
                month = int(date_str[4:6])
                day = int(date_str[6:8])
                hour = int(date_str[8:10])
                minute = int(date_str[10:12])
                second = int(date_str[12:14])
                
                return datetime(year, month, day, hour, minute, second)
            
            return None
            
        except (ValueError, IndexError) as e:
            self.logger.debug(f"Failed to parse PDF date '{date_str}': {str(e)}")
            return None
    
    def _detect_language(self, doc: fitz.Document) -> Optional[str]:
        """
        Detect document language from first page text.
        
        This is a simple heuristic - for better detection, use langdetect library.
        
        Args:
            doc: PyMuPDF document object
            
        Returns:
            Language code (e.g., 'en', 'es') or None
        """
        try:
            if len(doc) == 0:
                return None
            
            # Get text from first page
            first_page = doc[0]
            text = first_page.get_text()
            
            # Simple heuristic: check for common English words
            # For production, use langdetect or similar library
            if text:
                text_lower = text.lower()
                english_words = ["the", "and", "is", "in", "to", "of", "a"]
                english_count = sum(1 for word in english_words if word in text_lower)
                
                if english_count >= 3:
                    return "en"
            
            return None
            
        except Exception as e:
            self.logger.debug(f"Language detection failed: {str(e)}")
            return None
    
    def get_document_hash(self, pdf_path: Path) -> str:
        """
        Calculate SHA-256 hash of PDF file for deduplication.
        
        Args:
            pdf_path: Path to the PDF file
            
        Returns:
            Hexadecimal hash string
        """
        try:
            sha256_hash = hashlib.sha256()
            
            with open(pdf_path, "rb") as f:
                # Read in chunks to handle large files
                for byte_block in iter(lambda: f.read(4096), b""):
                    sha256_hash.update(byte_block)
            
            return sha256_hash.hexdigest()
            
        except Exception as e:
            self.logger.error(f"Hash calculation failed: {str(e)}")
            raise ProcessingException(
                f"Failed to calculate document hash: {str(e)}",
                {"path": str(pdf_path)}
            )
