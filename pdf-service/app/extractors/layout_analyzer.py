"""Document layout analysis for understanding document structure"""

import logging
from typing import List, Dict, Tuple, Optional, Any
from dataclasses import dataclass, field
from enum import Enum
from PIL import Image
import numpy as np

from app.extractors.document_understanding import (
    DocumentUnderstandingModel,
    DocumentLayout
)

logger = logging.getLogger(__name__)


class LayoutElementType(str, Enum):
    """Types of layout elements"""
    TITLE = "title"
    HEADING = "heading"
    SUBHEADING = "subheading"
    PARAGRAPH = "paragraph"
    LIST = "list"
    LIST_ITEM = "list_item"
    TABLE = "table"
    FIGURE = "figure"
    CAPTION = "caption"
    HEADER = "header"
    FOOTER = "footer"
    PAGE_NUMBER = "page_number"
    EQUATION = "equation"
    CODE = "code"
    QUOTE = "quote"
    SIDEBAR = "sidebar"
    COLUMN = "column"
    UNKNOWN = "unknown"


class ReadingOrderStrategy(str, Enum):
    """Strategies for determining reading order"""
    TOP_TO_BOTTOM = "top_to_bottom"
    LEFT_TO_RIGHT = "left_to_right"
    COLUMN_BASED = "column_based"
    NATURAL = "natural"  # Uses model predictions


@dataclass
class BoundingBox:
    """Bounding box coordinates"""
    x1: int
    y1: int
    x2: int
    y2: int
    
    @property
    def width(self) -> int:
        return self.x2 - self.x1
    
    @property
    def height(self) -> int:
        return self.y2 - self.y1
    
    @property
    def area(self) -> int:
        return self.width * self.height
    
    @property
    def center(self) -> Tuple[float, float]:
        return ((self.x1 + self.x2) / 2, (self.y1 + self.y2) / 2)
    
    def overlaps(self, other: 'BoundingBox') -> bool:
        """Check if this box overlaps with another"""
        return not (self.x2 < other.x1 or self.x1 > other.x2 or
                   self.y2 < other.y1 or self.y1 > other.y2)
    
    def iou(self, other: 'BoundingBox') -> float:
        """Calculate Intersection over Union with another box"""
        # Calculate intersection
        x1 = max(self.x1, other.x1)
        y1 = max(self.y1, other.y1)
        x2 = min(self.x2, other.x2)
        y2 = min(self.y2, other.y2)
        
        if x2 < x1 or y2 < y1:
            return 0.0
        
        intersection = (x2 - x1) * (y2 - y1)
        union = self.area + other.area - intersection
        
        return intersection / union if union > 0 else 0.0


@dataclass
class LayoutElement:
    """A single layout element in the document"""
    element_type: LayoutElementType
    bbox: BoundingBox
    text: str = ""
    confidence: float = 1.0
    page_number: int = 0
    reading_order: int = -1
    parent_id: Optional[str] = None
    children_ids: List[str] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    
    @property
    def element_id(self) -> str:
        """Generate unique element ID"""
        return f"{self.element_type.value}_{self.page_number}_{self.reading_order}"


@dataclass
class VisualElement:
    """Visual element like figure, chart, or diagram"""
    element_type: str  # figure, chart, diagram, etc.
    bbox: BoundingBox
    caption: Optional[str] = None
    page_number: int = 0
    confidence: float = 1.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class DocumentStructure:
    """Complete document structure"""
    page_number: int
    elements: List[LayoutElement]
    visual_elements: List[VisualElement]
    columns: List[BoundingBox]
    reading_order: List[int]
    hierarchy: Dict[str, List[str]]  # parent_id -> [child_ids]
    metadata: Dict[str, Any] = field(default_factory=dict)


class LayoutAnalyzer:
    """Analyzes document layout and structure"""
    
    def __init__(
        self,
        model: Optional[DocumentUnderstandingModel] = None,
        reading_order_strategy: ReadingOrderStrategy = ReadingOrderStrategy.NATURAL
    ):
        self.model = model
        self.reading_order_strategy = reading_order_strategy
    
    def analyze_page(
        self,
        image: Image.Image,
        text: Optional[str] = None,
        page_number: int = 0
    ) -> DocumentStructure:
        """Analyze layout of a single page"""
        logger.info(f"Analyzing layout for page {page_number}")
        
        # Get layout from model if available
        if self.model:
            layout = self.model.analyze_layout(image, text)
            elements = self._extract_elements_from_model(layout, page_number)
            visual_elements = self._extract_visual_elements(layout, page_number)
        else:
            # Fallback to heuristic-based analysis
            elements = self._heuristic_layout_analysis(image, text, page_number)
            visual_elements = []
        
        # Detect columns
        columns = self._detect_columns(elements, image.size)
        
        # Determine reading order
        reading_order = self._determine_reading_order(elements, columns)
        
        # Build hierarchy
        hierarchy = self._build_hierarchy(elements)
        
        return DocumentStructure(
            page_number=page_number,
            elements=elements,
            visual_elements=visual_elements,
            columns=columns,
            reading_order=reading_order,
            hierarchy=hierarchy,
            metadata={
                "image_size": image.size,
                "num_elements": len(elements),
                "num_visual_elements": len(visual_elements),
                "num_columns": len(columns)
            }
        )
    
    def _extract_elements_from_model(
        self,
        layout: DocumentLayout,
        page_number: int
    ) -> List[LayoutElement]:
        """Extract layout elements from model output"""
        elements = []
        
        for idx, section in enumerate(layout.sections):
            element_type = self._map_section_type(section.get("type", "unknown"))
            
            # Extract bounding box
            bbox_data = section.get("bbox", [0, 0, 100, 100])
            bbox = BoundingBox(
                x1=bbox_data[0],
                y1=bbox_data[1],
                x2=bbox_data[2],
                y2=bbox_data[3]
            )
            
            element = LayoutElement(
                element_type=element_type,
                bbox=bbox,
                text=section.get("text", ""),
                confidence=section.get("confidence", layout.confidence),
                page_number=page_number,
                reading_order=idx,
                metadata=section
            )
            
            elements.append(element)
        
        return elements
    
    def _extract_visual_elements(
        self,
        layout: DocumentLayout,
        page_number: int
    ) -> List[VisualElement]:
        """Extract visual elements from layout"""
        visual_elements = []
        
        for ve in layout.visual_elements:
            bbox_data = ve.get("bbox", [0, 0, 100, 100])
            bbox = BoundingBox(
                x1=bbox_data[0],
                y1=bbox_data[1],
                x2=bbox_data[2],
                y2=bbox_data[3]
            )
            
            visual_element = VisualElement(
                element_type=ve.get("type", "figure"),
                bbox=bbox,
                caption=ve.get("caption"),
                page_number=page_number,
                confidence=ve.get("confidence", 0.8),
                metadata=ve
            )
            
            visual_elements.append(visual_element)
        
        return visual_elements
    
    def _heuristic_layout_analysis(
        self,
        image: Image.Image,
        text: Optional[str],
        page_number: int
    ) -> List[LayoutElement]:
        """Fallback heuristic-based layout analysis"""
        logger.info("Using heuristic layout analysis")
        
        elements = []
        
        if text:
            # Simple text-based analysis
            lines = text.split('\n')
            y_position = 0
            line_height = 20  # Approximate
            
            for idx, line in enumerate(lines):
                if not line.strip():
                    continue
                
                # Heuristic element type detection
                element_type = self._detect_element_type_heuristic(line)
                
                bbox = BoundingBox(
                    x1=0,
                    y1=y_position,
                    x2=image.width,
                    y2=y_position + line_height
                )
                
                element = LayoutElement(
                    element_type=element_type,
                    bbox=bbox,
                    text=line.strip(),
                    confidence=0.5,  # Lower confidence for heuristic
                    page_number=page_number,
                    reading_order=idx
                )
                
                elements.append(element)
                y_position += line_height
        
        return elements
    
    def _detect_element_type_heuristic(self, text: str) -> LayoutElementType:
        """Detect element type using heuristics"""
        text_lower = text.lower().strip()
        
        # Title detection (all caps, short)
        if text.isupper() and len(text.split()) <= 10:
            return LayoutElementType.TITLE
        
        # Heading detection (starts with number or short)
        if text[0].isdigit() or (len(text.split()) <= 8 and text[0].isupper()):
            return LayoutElementType.HEADING
        
        # List item detection
        if text.startswith(('•', '-', '*', '1.', '2.', '3.')):
            return LayoutElementType.LIST_ITEM
        
        # Default to paragraph
        return LayoutElementType.PARAGRAPH
    
    def _detect_columns(
        self,
        elements: List[LayoutElement],
        page_size: Tuple[int, int]
    ) -> List[BoundingBox]:
        """Detect column layout"""
        if not elements:
            return []
        
        # Group elements by horizontal position
        x_positions = [elem.bbox.center[0] for elem in elements]
        
        if not x_positions:
            return []
        
        # Simple column detection using clustering
        # For now, detect single or double column
        page_width = page_size[0]
        mid_point = page_width / 2
        
        left_elements = [x for x in x_positions if x < mid_point]
        right_elements = [x for x in x_positions if x >= mid_point]
        
        columns = []
        
        if len(left_elements) > len(elements) * 0.4 and len(right_elements) > len(elements) * 0.4:
            # Two column layout
            columns.append(BoundingBox(0, 0, mid_point, page_size[1]))
            columns.append(BoundingBox(mid_point, 0, page_width, page_size[1]))
        else:
            # Single column
            columns.append(BoundingBox(0, 0, page_width, page_size[1]))
        
        return columns
    
    def _determine_reading_order(
        self,
        elements: List[LayoutElement],
        columns: List[BoundingBox]
    ) -> List[int]:
        """Determine reading order of elements"""
        if not elements:
            return []
        
        if self.reading_order_strategy == ReadingOrderStrategy.NATURAL:
            # Use existing reading order from model
            return [elem.reading_order for elem in elements]
        
        elif self.reading_order_strategy == ReadingOrderStrategy.TOP_TO_BOTTOM:
            # Sort by vertical position
            sorted_elements = sorted(enumerate(elements), key=lambda x: x[1].bbox.y1)
            return [idx for idx, _ in sorted_elements]
        
        elif self.reading_order_strategy == ReadingOrderStrategy.LEFT_TO_RIGHT:
            # Sort by horizontal position
            sorted_elements = sorted(enumerate(elements), key=lambda x: x[1].bbox.x1)
            return [idx for idx, _ in sorted_elements]
        
        elif self.reading_order_strategy == ReadingOrderStrategy.COLUMN_BASED:
            # Sort by column, then by vertical position
            reading_order = []
            
            for column in columns:
                # Get elements in this column
                column_elements = [
                    (idx, elem) for idx, elem in enumerate(elements)
                    if column.overlaps(elem.bbox)
                ]
                
                # Sort by vertical position within column
                column_elements.sort(key=lambda x: x[1].bbox.y1)
                reading_order.extend([idx for idx, _ in column_elements])
            
            return reading_order
        
        return list(range(len(elements)))
    
    def _build_hierarchy(
        self,
        elements: List[LayoutElement]
    ) -> Dict[str, List[str]]:
        """Build hierarchical structure of elements"""
        hierarchy = {}
        
        # Simple hierarchy based on element types
        current_heading = None
        current_subheading = None
        
        for elem in elements:
            elem_id = elem.element_id
            
            if elem.element_type == LayoutElementType.TITLE:
                hierarchy[elem_id] = []
                current_heading = elem_id
                current_subheading = None
            
            elif elem.element_type == LayoutElementType.HEADING:
                if current_heading:
                    if current_heading not in hierarchy:
                        hierarchy[current_heading] = []
                    hierarchy[current_heading].append(elem_id)
                
                hierarchy[elem_id] = []
                current_subheading = elem_id
            
            elif elem.element_type == LayoutElementType.SUBHEADING:
                if current_subheading:
                    if current_subheading not in hierarchy:
                        hierarchy[current_subheading] = []
                    hierarchy[current_subheading].append(elem_id)
                elif current_heading:
                    if current_heading not in hierarchy:
                        hierarchy[current_heading] = []
                    hierarchy[current_heading].append(elem_id)
                
                hierarchy[elem_id] = []
            
            elif elem.element_type in [LayoutElementType.PARAGRAPH, LayoutElementType.LIST_ITEM]:
                # Add to current section
                if current_subheading:
                    if current_subheading not in hierarchy:
                        hierarchy[current_subheading] = []
                    hierarchy[current_subheading].append(elem_id)
                elif current_heading:
                    if current_heading not in hierarchy:
                        hierarchy[current_heading] = []
                    hierarchy[current_heading].append(elem_id)
        
        return hierarchy
    
    def _map_section_type(self, section_type: str) -> LayoutElementType:
        """Map model section type to LayoutElementType"""
        type_mapping = {
            "title": LayoutElementType.TITLE,
            "heading": LayoutElementType.HEADING,
            "subheading": LayoutElementType.SUBHEADING,
            "paragraph": LayoutElementType.PARAGRAPH,
            "list": LayoutElementType.LIST,
            "list_item": LayoutElementType.LIST_ITEM,
            "table": LayoutElementType.TABLE,
            "figure": LayoutElementType.FIGURE,
            "caption": LayoutElementType.CAPTION,
            "header": LayoutElementType.HEADER,
            "footer": LayoutElementType.FOOTER,
            "page_number": LayoutElementType.PAGE_NUMBER,
            "equation": LayoutElementType.EQUATION,
            "code": LayoutElementType.CODE,
            "quote": LayoutElementType.QUOTE,
        }
        
        return type_mapping.get(section_type.lower(), LayoutElementType.UNKNOWN)
    
    def get_semantic_structure(
        self,
        structure: DocumentStructure
    ) -> Dict[str, Any]:
        """Get semantic representation of document structure"""
        return {
            "page": structure.page_number,
            "layout": {
                "columns": len(structure.columns),
                "elements": len(structure.elements),
                "visual_elements": len(structure.visual_elements)
            },
            "content_types": self._count_element_types(structure.elements),
            "hierarchy_depth": self._calculate_hierarchy_depth(structure.hierarchy),
            "reading_flow": structure.reading_order,
            "metadata": structure.metadata
        }
    
    def _count_element_types(
        self,
        elements: List[LayoutElement]
    ) -> Dict[str, int]:
        """Count elements by type"""
        counts = {}
        for elem in elements:
            type_name = elem.element_type.value
            counts[type_name] = counts.get(type_name, 0) + 1
        return counts
    
    def _calculate_hierarchy_depth(
        self,
        hierarchy: Dict[str, List[str]]
    ) -> int:
        """Calculate maximum depth of hierarchy"""
        if not hierarchy:
            return 0
        
        def get_depth(node_id: str, visited: set) -> int:
            if node_id in visited or node_id not in hierarchy:
                return 0
            
            visited.add(node_id)
            children = hierarchy.get(node_id, [])
            
            if not children:
                return 1
            
            return 1 + max(get_depth(child, visited.copy()) for child in children)
        
        return max(get_depth(node_id, set()) for node_id in hierarchy.keys())


def analyze_document_layout(
    image: Image.Image,
    model: Optional[DocumentUnderstandingModel] = None,
    text: Optional[str] = None,
    page_number: int = 0,
    reading_order_strategy: ReadingOrderStrategy = ReadingOrderStrategy.NATURAL
) -> DocumentStructure:
    """Convenience function to analyze document layout"""
    analyzer = LayoutAnalyzer(model, reading_order_strategy)
    return analyzer.analyze_page(image, text, page_number)
