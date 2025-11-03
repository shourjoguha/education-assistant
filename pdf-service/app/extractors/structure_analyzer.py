"""Document structure analysis and hierarchy extraction"""

import logging
import re
from typing import Dict, List, Optional, Any, Tuple
from pathlib import Path
from enum import Enum
from dataclasses import dataclass

logger = logging.getLogger(__name__)


class ElementType(str, Enum):
    """Document element types"""
    TITLE = "title"
    HEADING1 = "heading1"
    HEADING2 = "heading2"
    HEADING3 = "heading3"
    HEADING4 = "heading4"
    PARAGRAPH = "paragraph"
    LIST_ITEM = "list_item"
    CODE_BLOCK = "code_block"
    QUOTE = "quote"
    TABLE = "table"
    IMAGE = "image"
    CAPTION = "caption"
    FOOTER = "footer"
    HEADER = "header"
    PAGE_NUMBER = "page_number"


class DocumentType(str, Enum):
    """Document type classification"""
    ACADEMIC_PAPER = "academic_paper"
    TEXTBOOK = "textbook"
    PRESENTATION = "presentation"
    REPORT = "report"
    ARTICLE = "article"
    MANUAL = "manual"
    UNKNOWN = "unknown"


@dataclass
class StructureElement:
    """Document structure element"""
    element_type: ElementType
    text: str
    level: int  # Hierarchy level (0 = root, 1 = top-level, etc.)
    page_number: int
    position: Dict[str, float]
    font_info: Optional[Dict[str, Any]] = None
    parent_id: Optional[str] = None
    element_id: Optional[str] = None
    confidence: float = 1.0


class DocumentStructureAnalyzer:
    """
    Analyze document structure and extract hierarchy.
    
    Features:
    - Detect document sections (headings, paragraphs, lists)
    - Identify document type
    - Extract document hierarchy and table of contents
    - Detect and preserve formatting
    - Create structured document representation
    """
    
    # Font size thresholds for heading detection
    TITLE_SIZE_THRESHOLD = 18
    HEADING1_SIZE_THRESHOLD = 16
    HEADING2_SIZE_THRESHOLD = 14
    HEADING3_SIZE_THRESHOLD = 12
    
    # Heading patterns
    HEADING_PATTERNS = [
        r'^\d+\.\s+',  # 1. Introduction
        r'^\d+\.\d+\s+',  # 1.1 Background
        r'^[A-Z][A-Z\s]+$',  # ALL CAPS
        r'^Chapter\s+\d+',  # Chapter 1
        r'^Section\s+\d+',  # Section 1
        r'^Part\s+[IVX]+',  # Part I
    ]
    
    # List patterns
    LIST_PATTERNS = [
        r'^\s*[-•●○]\s+',  # Bullet points
        r'^\s*\d+\.\s+',  # Numbered lists
        r'^\s*[a-z]\)\s+',  # a) b) c)
        r'^\s*\([a-z]\)\s+',  # (a) (b) (c)
    ]
    
    def __init__(self):
        """Initialize the structure analyzer"""
        self.logger = logger
    
    def analyze_document_structure(
        self,
        pages_data: List[Dict[str, Any]],
        tables: Optional[List[Dict[str, Any]]] = None,
        images: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        """
        Analyze complete document structure.
        
        Args:
            pages_data: List of page data from PyMuPDF extraction
            tables: Optional list of extracted tables
            images: Optional list of extracted images
            
        Returns:
            Dictionary with document structure analysis
        """
        try:
            # Detect document type
            doc_type = self._detect_document_type(pages_data)
            
            # Extract structure elements
            elements = self._extract_structure_elements(pages_data)
            
            # Build hierarchy
            hierarchy = self._build_hierarchy(elements)
            
            # Extract table of contents
            toc = self._extract_table_of_contents(elements)
            
            # Integrate tables and images
            if tables:
                self._integrate_tables(elements, tables)
            
            if images:
                self._integrate_images(elements, images)
            
            # Detect formatting patterns
            formatting = self._detect_formatting_patterns(pages_data)
            
            return {
                "document_type": doc_type,
                "elements": [self._element_to_dict(e) for e in elements],
                "hierarchy": hierarchy,
                "table_of_contents": toc,
                "formatting_patterns": formatting,
                "statistics": self._calculate_structure_statistics(elements)
            }
            
        except Exception as e:
            self.logger.error(f"Structure analysis failed: {str(e)}", exc_info=True)
            return {
                "document_type": DocumentType.UNKNOWN,
                "elements": [],
                "hierarchy": {},
                "table_of_contents": [],
                "error": str(e)
            }
    
    def _detect_document_type(self, pages_data: List[Dict[str, Any]]) -> DocumentType:
        """
        Detect document type based on structure and content.
        
        Args:
            pages_data: List of page data
            
        Returns:
            DocumentType enum value
        """
        if not pages_data:
            return DocumentType.UNKNOWN
        
        # Combine text from first few pages
        sample_text = ""
        for page in pages_data[:3]:
            sample_text += page.get("full_text", "") + "\n"
        
        sample_lower = sample_text.lower()
        
        # Academic paper indicators
        academic_keywords = ["abstract", "introduction", "methodology", "results", "conclusion", "references"]
        academic_score = sum(1 for kw in academic_keywords if kw in sample_lower)
        
        # Textbook indicators
        textbook_keywords = ["chapter", "exercise", "summary", "review questions"]
        textbook_score = sum(1 for kw in textbook_keywords if kw in sample_lower)
        
        # Presentation indicators
        presentation_keywords = ["slide", "agenda", "overview"]
        presentation_score = sum(1 for kw in presentation_keywords if kw in sample_lower)
        
        # Report indicators
        report_keywords = ["executive summary", "findings", "recommendations"]
        report_score = sum(1 for kw in report_keywords if kw in sample_lower)
        
        # Manual indicators
        manual_keywords = ["installation", "configuration", "troubleshooting", "appendix"]
        manual_score = sum(1 for kw in manual_keywords if kw in sample_lower)
        
        # Determine type based on scores
        scores = {
            DocumentType.ACADEMIC_PAPER: academic_score,
            DocumentType.TEXTBOOK: textbook_score,
            DocumentType.PRESENTATION: presentation_score,
            DocumentType.REPORT: report_score,
            DocumentType.MANUAL: manual_score
        }
        
        max_score = max(scores.values())
        if max_score >= 2:
            return max(scores, key=scores.get)
        
        # Check page count for presentation
        if len(pages_data) < 20 and presentation_score > 0:
            return DocumentType.PRESENTATION
        
        return DocumentType.ARTICLE if max_score > 0 else DocumentType.UNKNOWN
    
    def _extract_structure_elements(
        self,
        pages_data: List[Dict[str, Any]]
    ) -> List[StructureElement]:
        """
        Extract structure elements from pages.
        
        Args:
            pages_data: List of page data
            
        Returns:
            List of StructureElement objects
        """
        elements = []
        element_counter = 0
        
        for page_data in pages_data:
            page_num = page_data["page_number"]
            text_blocks = page_data.get("text_blocks", [])
            fonts = page_data.get("fonts", [])
            
            # Get average font size for reference
            avg_font_size = self._get_average_font_size(fonts)
            
            for block in text_blocks:
                text = block.get("text", "").strip()
                if not text:
                    continue
                
                position = block.get("position", {})
                
                # Detect element type
                element_type, confidence = self._detect_element_type(
                    text, position, fonts, avg_font_size
                )
                
                # Determine hierarchy level
                level = self._determine_hierarchy_level(element_type)
                
                # Create element
                element = StructureElement(
                    element_type=element_type,
                    text=text,
                    level=level,
                    page_number=page_num,
                    position=position,
                    font_info=self._get_block_font_info(block, fonts),
                    element_id=f"elem_{element_counter}",
                    confidence=confidence
                )
                
                elements.append(element)
                element_counter += 1
        
        return elements
    
    def _detect_element_type(
        self,
        text: str,
        position: Dict[str, float],
        fonts: List[Dict[str, Any]],
        avg_font_size: float
    ) -> Tuple[ElementType, float]:
        """
        Detect element type based on text and formatting.
        
        Args:
            text: Element text
            position: Element position
            fonts: Page fonts
            avg_font_size: Average font size on page
            
        Returns:
            Tuple of (ElementType, confidence)
        """
        # Check for page numbers
        if self._is_page_number(text, position):
            return ElementType.PAGE_NUMBER, 0.9
        
        # Check for headers/footers
        if position.get("y0", 0) < 0.1:
            return ElementType.HEADER, 0.8
        if position.get("y1", 1) > 0.9:
            return ElementType.FOOTER, 0.8
        
        # Check for headings based on patterns
        for pattern in self.HEADING_PATTERNS:
            if re.match(pattern, text):
                # Determine heading level
                if re.match(r'^\d+\.\s+', text):
                    return ElementType.HEADING1, 0.9
                elif re.match(r'^\d+\.\d+\s+', text):
                    return ElementType.HEADING2, 0.9
                elif re.match(r'^\d+\.\d+\.\d+\s+', text):
                    return ElementType.HEADING3, 0.9
                else:
                    return ElementType.HEADING1, 0.7
        
        # Check for list items
        for pattern in self.LIST_PATTERNS:
            if re.match(pattern, text):
                return ElementType.LIST_ITEM, 0.9
        
        # Check for code blocks (monospace font, indented)
        if self._is_code_block(text, position):
            return ElementType.CODE_BLOCK, 0.8
        
        # Check for quotes (indented, possibly italic)
        if position.get("x0", 0) > 0.15:  # Indented
            return ElementType.QUOTE, 0.6
        
        # Check for captions (starts with Figure, Table, etc.)
        caption_keywords = ["figure", "fig.", "table", "image", "diagram"]
        if any(text.lower().startswith(kw) for kw in caption_keywords):
            return ElementType.CAPTION, 0.9
        
        # Check for title (large font, top of first page)
        if fonts and position.get("y0", 1) < 0.2:
            max_font_size = max((f.get("size", 0) for f in fonts), default=0)
            if max_font_size > self.TITLE_SIZE_THRESHOLD:
                return ElementType.TITLE, 0.8
        
        # Default to paragraph
        return ElementType.PARAGRAPH, 0.7
    
    def _is_page_number(self, text: str, position: Dict[str, float]) -> bool:
        """Check if text is a page number"""
        # Short numeric text at top or bottom
        if len(text) <= 5 and text.strip().isdigit():
            y_pos = position.get("y0", 0.5)
            if y_pos < 0.1 or y_pos > 0.9:
                return True
        return False
    
    def _is_code_block(self, text: str, position: Dict[str, float]) -> bool:
        """Check if text is a code block"""
        # Indented, contains code-like patterns
        if position.get("x0", 0) > 0.1:
            code_indicators = ["{", "}", "(", ")", ";", "def ", "class ", "function", "var ", "const "]
            if any(indicator in text for indicator in code_indicators):
                return True
        return False
    
    def _determine_hierarchy_level(self, element_type: ElementType) -> int:
        """Determine hierarchy level for element type"""
        level_map = {
            ElementType.TITLE: 0,
            ElementType.HEADING1: 1,
            ElementType.HEADING2: 2,
            ElementType.HEADING3: 3,
            ElementType.HEADING4: 4,
            ElementType.PARAGRAPH: 5,
            ElementType.LIST_ITEM: 5,
            ElementType.CODE_BLOCK: 5,
            ElementType.QUOTE: 5,
            ElementType.TABLE: 5,
            ElementType.IMAGE: 5,
            ElementType.CAPTION: 6,
            ElementType.HEADER: 7,
            ElementType.FOOTER: 7,
            ElementType.PAGE_NUMBER: 7
        }
        return level_map.get(element_type, 5)
    
    def _get_average_font_size(self, fonts: List[Dict[str, Any]]) -> float:
        """Calculate average font size"""
        if not fonts:
            return 12.0
        
        sizes = [f.get("size", 12) for f in fonts]
        return sum(sizes) / len(sizes) if sizes else 12.0
    
    def _get_block_font_info(
        self,
        block: Dict[str, Any],
        fonts: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        """Get font information for a text block"""
        # This is simplified - in practice, would match block to specific font
        if fonts:
            return fonts[0]  # Return first font as approximation
        return None
    
    def _build_hierarchy(self, elements: List[StructureElement]) -> Dict[str, Any]:
        """
        Build document hierarchy from elements.
        
        Args:
            elements: List of structure elements
            
        Returns:
            Hierarchical structure dictionary
        """
        hierarchy = {
            "root": {
                "type": "document",
                "children": []
            }
        }
        
        # Stack to track current parent at each level
        parent_stack = [hierarchy["root"]]
        
        for element in elements:
            # Skip non-structural elements
            if element.element_type in [ElementType.HEADER, ElementType.FOOTER, ElementType.PAGE_NUMBER]:
                continue
            
            # Create node
            node = {
                "id": element.element_id,
                "type": element.element_type,
                "text": element.text[:100],  # Truncate for hierarchy
                "page": element.page_number,
                "level": element.level,
                "children": []
            }
            
            # Find appropriate parent
            while len(parent_stack) > element.level + 1:
                parent_stack.pop()
            
            # Add to parent
            parent = parent_stack[-1]
            parent["children"].append(node)
            
            # If this is a heading, it can be a parent
            if element.element_type in [ElementType.TITLE, ElementType.HEADING1, 
                                       ElementType.HEADING2, ElementType.HEADING3, ElementType.HEADING4]:
                parent_stack.append(node)
        
        return hierarchy
    
    def _extract_table_of_contents(self, elements: List[StructureElement]) -> List[Dict[str, Any]]:
        """
        Extract table of contents from headings.
        
        Args:
            elements: List of structure elements
            
        Returns:
            List of TOC entries
        """
        toc = []
        
        heading_types = [ElementType.TITLE, ElementType.HEADING1, ElementType.HEADING2, ElementType.HEADING3]
        
        for element in elements:
            if element.element_type in heading_types:
                toc.append({
                    "level": element.level,
                    "type": element.element_type,
                    "text": element.text,
                    "page": element.page_number,
                    "element_id": element.element_id
                })
        
        return toc
    
    def _integrate_tables(self, elements: List[StructureElement], tables: List[Dict[str, Any]]):
        """Integrate table information into structure elements"""
        for table in tables:
            # Create table element
            table_element = StructureElement(
                element_type=ElementType.TABLE,
                text=f"Table on page {table['page_number']}",
                level=5,
                page_number=table["page_number"],
                position=table.get("position", {}),
                element_id=table.get("table_id")
            )
            elements.append(table_element)
    
    def _integrate_images(self, elements: List[StructureElement], images: List[Dict[str, Any]]):
        """Integrate image information into structure elements"""
        for image in images:
            # Create image element
            image_element = StructureElement(
                element_type=ElementType.IMAGE,
                text=image.get("caption", f"Image on page {image['page_number']}"),
                level=5,
                page_number=image["page_number"],
                position=image.get("position", {}),
                element_id=image.get("image_id")
            )
            elements.append(image_element)
    
    def _detect_formatting_patterns(self, pages_data: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Detect formatting patterns in document.
        
        Args:
            pages_data: List of page data
            
        Returns:
            Dictionary with formatting patterns
        """
        patterns = {
            "has_bold": False,
            "has_italic": False,
            "has_monospace": False,
            "common_fonts": [],
            "font_sizes": []
        }
        
        all_fonts = []
        for page in pages_data:
            all_fonts.extend(page.get("fonts", []))
        
        if not all_fonts:
            return patterns
        
        # Check for formatting
        patterns["has_bold"] = any(f.get("bold", False) for f in all_fonts)
        patterns["has_italic"] = any(f.get("italic", False) for f in all_fonts)
        patterns["has_monospace"] = any(f.get("monospace", False) for f in all_fonts)
        
        # Get common fonts
        font_names = [f.get("name", "unknown") for f in all_fonts]
        font_counts = {}
        for name in font_names:
            font_counts[name] = font_counts.get(name, 0) + 1
        
        patterns["common_fonts"] = sorted(font_counts.items(), key=lambda x: x[1], reverse=True)[:5]
        
        # Get font sizes
        font_sizes = list(set(f.get("size", 12) for f in all_fonts))
        patterns["font_sizes"] = sorted(font_sizes, reverse=True)
        
        return patterns
    
    def _calculate_structure_statistics(self, elements: List[StructureElement]) -> Dict[str, Any]:
        """Calculate statistics about document structure"""
        if not elements:
            return {}
        
        # Count element types
        type_counts = {}
        for element in elements:
            type_counts[element.element_type] = type_counts.get(element.element_type, 0) + 1
        
        # Count headings
        heading_types = [ElementType.TITLE, ElementType.HEADING1, ElementType.HEADING2, ElementType.HEADING3]
        heading_count = sum(type_counts.get(ht, 0) for ht in heading_types)
        
        return {
            "total_elements": len(elements),
            "element_types": {k.value: v for k, v in type_counts.items()},
            "heading_count": heading_count,
            "paragraph_count": type_counts.get(ElementType.PARAGRAPH, 0),
            "list_item_count": type_counts.get(ElementType.LIST_ITEM, 0),
            "table_count": type_counts.get(ElementType.TABLE, 0),
            "image_count": type_counts.get(ElementType.IMAGE, 0)
        }
    
    def _element_to_dict(self, element: StructureElement) -> Dict[str, Any]:
        """Convert StructureElement to dictionary"""
        return {
            "element_id": element.element_id,
            "element_type": element.element_type.value,
            "text": element.text,
            "level": element.level,
            "page_number": element.page_number,
            "position": element.position,
            "font_info": element.font_info,
            "parent_id": element.parent_id,
            "confidence": element.confidence
        }
