"""Tests for document layout analyzer"""

import pytest
from PIL import Image
import numpy as np

from app.extractors.layout_analyzer import (
    LayoutAnalyzer,
    LayoutElement,
    LayoutElementType,
    BoundingBox,
    VisualElement,
    DocumentStructure,
    ReadingOrderStrategy,
    analyze_document_layout
)
from app.extractors.document_understanding import (
    DocumentLayout,
    LayoutLMv3Model
)


class TestBoundingBox:
    """Test bounding box functionality"""
    
    def test_bounding_box_properties(self):
        """Test bounding box properties"""
        bbox = BoundingBox(x1=10, y1=20, x2=110, y2=120)
        
        assert bbox.width == 100
        assert bbox.height == 100
        assert bbox.area == 10000
        assert bbox.center == (60.0, 70.0)
    
    def test_bounding_box_overlaps(self):
        """Test bounding box overlap detection"""
        bbox1 = BoundingBox(0, 0, 100, 100)
        bbox2 = BoundingBox(50, 50, 150, 150)
        bbox3 = BoundingBox(200, 200, 300, 300)
        
        assert bbox1.overlaps(bbox2)
        assert bbox2.overlaps(bbox1)
        assert not bbox1.overlaps(bbox3)
        assert not bbox3.overlaps(bbox1)
    
    def test_bounding_box_iou(self):
        """Test Intersection over Union calculation"""
        bbox1 = BoundingBox(0, 0, 100, 100)
        bbox2 = BoundingBox(50, 50, 150, 150)
        
        iou = bbox1.iou(bbox2)
        
        # Intersection: 50x50 = 2500
        # Union: 10000 + 10000 - 2500 = 17500
        # IOU: 2500 / 17500 = 0.142857...
        assert 0.14 < iou < 0.15
    
    def test_bounding_box_no_overlap_iou(self):
        """Test IOU with no overlap"""
        bbox1 = BoundingBox(0, 0, 100, 100)
        bbox2 = BoundingBox(200, 200, 300, 300)
        
        assert bbox1.iou(bbox2) == 0.0


class TestLayoutElement:
    """Test layout element"""
    
    def test_layout_element_creation(self):
        """Test creating layout element"""
        bbox = BoundingBox(0, 0, 100, 100)
        element = LayoutElement(
            element_type=LayoutElementType.HEADING,
            bbox=bbox,
            text="Test Heading",
            confidence=0.95,
            page_number=1,
            reading_order=0
        )
        
        assert element.element_type == LayoutElementType.HEADING
        assert element.text == "Test Heading"
        assert element.confidence == 0.95
        assert element.page_number == 1
        assert element.reading_order == 0
    
    def test_element_id_generation(self):
        """Test element ID generation"""
        bbox = BoundingBox(0, 0, 100, 100)
        element = LayoutElement(
            element_type=LayoutElementType.PARAGRAPH,
            bbox=bbox,
            page_number=2,
            reading_order=5
        )
        
        assert element.element_id == "paragraph_2_5"


class TestVisualElement:
    """Test visual element"""
    
    def test_visual_element_creation(self):
        """Test creating visual element"""
        bbox = BoundingBox(0, 0, 200, 200)
        visual = VisualElement(
            element_type="figure",
            bbox=bbox,
            caption="Figure 1: Test",
            page_number=1,
            confidence=0.9
        )
        
        assert visual.element_type == "figure"
        assert visual.caption == "Figure 1: Test"
        assert visual.confidence == 0.9


class TestLayoutAnalyzer:
    """Test layout analyzer"""
    
    def test_analyzer_initialization(self):
        """Test analyzer initialization"""
        analyzer = LayoutAnalyzer()
        
        assert analyzer.model is None
        assert analyzer.reading_order_strategy == ReadingOrderStrategy.NATURAL
    
    def test_analyzer_with_custom_strategy(self):
        """Test analyzer with custom reading order strategy"""
        analyzer = LayoutAnalyzer(
            reading_order_strategy=ReadingOrderStrategy.TOP_TO_BOTTOM
        )
        
        assert analyzer.reading_order_strategy == ReadingOrderStrategy.TOP_TO_BOTTOM
    
    def test_heuristic_layout_analysis(self):
        """Test heuristic-based layout analysis"""
        analyzer = LayoutAnalyzer()
        
        # Create dummy image
        image = Image.new('RGB', (800, 1000), color='white')
        
        # Sample text
        text = """TITLE TEXT
        
        1. Introduction
        
        This is a paragraph of text.
        
        • List item 1
        • List item 2
        """
        
        elements = analyzer._heuristic_layout_analysis(image, text, page_number=0)
        
        assert len(elements) > 0
        
        # Check element types
        element_types = [elem.element_type for elem in elements]
        assert LayoutElementType.TITLE in element_types
        assert LayoutElementType.HEADING in element_types
        assert LayoutElementType.PARAGRAPH in element_types
        assert LayoutElementType.LIST_ITEM in element_types
    
    def test_detect_element_type_heuristic(self):
        """Test heuristic element type detection"""
        analyzer = LayoutAnalyzer()
        
        # Title (all caps)
        assert analyzer._detect_element_type_heuristic("TITLE TEXT") == LayoutElementType.TITLE
        
        # Heading (starts with number)
        assert analyzer._detect_element_type_heuristic("1. Introduction") == LayoutElementType.HEADING
        
        # List item
        assert analyzer._detect_element_type_heuristic("• Item") == LayoutElementType.LIST_ITEM
        assert analyzer._detect_element_type_heuristic("- Item") == LayoutElementType.LIST_ITEM
        
        # Paragraph (default)
        assert analyzer._detect_element_type_heuristic("Regular text") == LayoutElementType.PARAGRAPH
    
    def test_detect_columns_single(self):
        """Test single column detection"""
        analyzer = LayoutAnalyzer()
        
        # Create elements in single column
        elements = [
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(100, i*50, 700, (i+1)*50),
                page_number=0,
                reading_order=i
            )
            for i in range(5)
        ]
        
        columns = analyzer._detect_columns(elements, (800, 1000))
        
        assert len(columns) == 1
        assert columns[0].width == 800
    
    def test_detect_columns_double(self):
        """Test double column detection"""
        analyzer = LayoutAnalyzer()
        
        # Create elements in two columns
        elements = []
        
        # Left column
        for i in range(3):
            elements.append(LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(50, i*50, 350, (i+1)*50),
                page_number=0,
                reading_order=i
            ))
        
        # Right column
        for i in range(3):
            elements.append(LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(450, i*50, 750, (i+1)*50),
                page_number=0,
                reading_order=i+3
            ))
        
        columns = analyzer._detect_columns(elements, (800, 1000))
        
        assert len(columns) == 2
    
    def test_reading_order_top_to_bottom(self):
        """Test top-to-bottom reading order"""
        analyzer = LayoutAnalyzer(
            reading_order_strategy=ReadingOrderStrategy.TOP_TO_BOTTOM
        )
        
        # Create elements in random vertical order
        elements = [
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 200, 100, 250),
                page_number=0,
                reading_order=0
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 50, 100, 100),
                page_number=0,
                reading_order=1
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 400, 100, 450),
                page_number=0,
                reading_order=2
            )
        ]
        
        reading_order = analyzer._determine_reading_order(elements, [])
        
        # Should be sorted by y1 position: [1, 0, 2]
        assert reading_order == [1, 0, 2]
    
    def test_reading_order_left_to_right(self):
        """Test left-to-right reading order"""
        analyzer = LayoutAnalyzer(
            reading_order_strategy=ReadingOrderStrategy.LEFT_TO_RIGHT
        )
        
        # Create elements in random horizontal order
        elements = [
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(200, 0, 300, 50),
                page_number=0,
                reading_order=0
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(50, 0, 150, 50),
                page_number=0,
                reading_order=1
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(400, 0, 500, 50),
                page_number=0,
                reading_order=2
            )
        ]
        
        reading_order = analyzer._determine_reading_order(elements, [])
        
        # Should be sorted by x1 position: [1, 0, 2]
        assert reading_order == [1, 0, 2]
    
    def test_build_hierarchy(self):
        """Test building document hierarchy"""
        analyzer = LayoutAnalyzer()
        
        elements = [
            LayoutElement(
                element_type=LayoutElementType.TITLE,
                bbox=BoundingBox(0, 0, 100, 50),
                page_number=0,
                reading_order=0
            ),
            LayoutElement(
                element_type=LayoutElementType.HEADING,
                bbox=BoundingBox(0, 60, 100, 110),
                page_number=0,
                reading_order=1
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 120, 100, 170),
                page_number=0,
                reading_order=2
            )
        ]
        
        hierarchy = analyzer._build_hierarchy(elements)
        
        assert len(hierarchy) > 0
        
        # Title should have heading as child
        title_id = elements[0].element_id
        assert title_id in hierarchy
    
    def test_count_element_types(self):
        """Test counting element types"""
        analyzer = LayoutAnalyzer()
        
        elements = [
            LayoutElement(
                element_type=LayoutElementType.HEADING,
                bbox=BoundingBox(0, 0, 100, 50),
                page_number=0,
                reading_order=0
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 60, 100, 110),
                page_number=0,
                reading_order=1
            ),
            LayoutElement(
                element_type=LayoutElementType.PARAGRAPH,
                bbox=BoundingBox(0, 120, 100, 170),
                page_number=0,
                reading_order=2
            )
        ]
        
        counts = analyzer._count_element_types(elements)
        
        assert counts["heading"] == 1
        assert counts["paragraph"] == 2
    
    def test_analyze_page_without_model(self):
        """Test analyzing page without model"""
        analyzer = LayoutAnalyzer()
        
        image = Image.new('RGB', (800, 1000), color='white')
        text = "Test text\n\nMore text"
        
        structure = analyzer.analyze_page(image, text, page_number=1)
        
        assert isinstance(structure, DocumentStructure)
        assert structure.page_number == 1
        assert len(structure.elements) > 0
        assert isinstance(structure.metadata, dict)
    
    def test_get_semantic_structure(self):
        """Test getting semantic structure"""
        analyzer = LayoutAnalyzer()
        
        image = Image.new('RGB', (800, 1000), color='white')
        text = "Test"
        
        structure = analyzer.analyze_page(image, text, page_number=0)
        semantic = analyzer.get_semantic_structure(structure)
        
        assert "page" in semantic
        assert "layout" in semantic
        assert "content_types" in semantic
        assert "hierarchy_depth" in semantic


class TestConvenienceFunction:
    """Test convenience function"""
    
    def test_analyze_document_layout(self):
        """Test convenience function"""
        image = Image.new('RGB', (800, 1000), color='white')
        text = "Test text"
        
        structure = analyze_document_layout(
            image=image,
            text=text,
            page_number=0,
            reading_order_strategy=ReadingOrderStrategy.TOP_TO_BOTTOM
        )
        
        assert isinstance(structure, DocumentStructure)
        assert structure.page_number == 0


@pytest.mark.integration
class TestLayoutAnalyzerIntegration:
    """Integration tests with real models"""
    
    @pytest.mark.slow
    def test_analyze_with_model(self):
        """Test layout analysis with real model"""
        from app.extractors.document_understanding import create_document_model
        
        model = create_document_model("microsoft/layoutlmv3-base", device="cpu")
        
        if model is None:
            pytest.skip("Document model not available")
        
        try:
            model.load()
            
            analyzer = LayoutAnalyzer(model=model)
            
            image = Image.new('RGB', (800, 1000), color='white')
            structure = analyzer.analyze_page(image, page_number=0)
            
            assert isinstance(structure, DocumentStructure)
            assert structure.page_number == 0
            
        finally:
            if model:
                model.unload()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
