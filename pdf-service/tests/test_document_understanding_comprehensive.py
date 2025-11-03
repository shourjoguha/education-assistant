"""
Comprehensive tests for document understanding models.
"""
import pytest
from unittest.mock import Mock, patch, MagicMock
import numpy as np

from app.extractors.document_understanding import DocumentUnderstandingExtractor
from app.extractors.layout_analyzer import LayoutAnalyzer
from app.extractors.structure_analyzer import StructureAnalyzer
from app.extractors.information_extractor import InformationExtractor


class TestDocumentUnderstandingExtractor:
    """Test document understanding model integration."""
    
    @pytest.fixture
    def extractor(self):
        return DocumentUnderstandingExtractor(model_name="microsoft/layoutlmv3-base")
    
    def test_model_loading(self, extractor):
        """Test model loading and initialization."""
        assert extractor.model is not None
        assert extractor.processor is not None
    
    def test_document_classification(self, extractor):
        """Test document type classification."""
        mock_image = MagicMock()
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            # Mock classification output
            mock_output = MagicMock()
            mock_output.logits = [[0.1, 0.8, 0.1]]  # High score for class 1
            mock_forward.return_value = mock_output
            
            doc_type = extractor.classify_document(mock_image)
            
            assert doc_type is not None
            assert "type" in doc_type
            assert "confidence" in doc_type
    
    def test_layout_detection(self, extractor):
        """Test layout element detection."""
        mock_image = MagicMock()
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            # Mock layout detection output
            mock_output = MagicMock()
            mock_output.boxes = [[10, 10, 100, 50], [10, 60, 100, 100]]
            mock_output.labels = [0, 1]  # Different element types
            mock_output.scores = [0.95, 0.90]
            mock_forward.return_value = mock_output
            
            layout = extractor.detect_layout(mock_image)
            
            assert len(layout) == 2
            assert all("bbox" in elem for elem in layout)
            assert all("type" in elem for elem in layout)
    
    def test_reading_order_detection(self, extractor):
        """Test reading order determination."""
        layout_elements = [
            {"bbox": [10, 10, 100, 50], "type": "title"},
            {"bbox": [10, 60, 100, 100], "type": "text"},
            {"bbox": [10, 110, 100, 150], "type": "text"},
        ]
        
        ordered = extractor.determine_reading_order(layout_elements)
        
        assert len(ordered) == 3
        # Title should be first
        assert ordered[0]["type"] == "title"
    
    def test_multi_column_detection(self, extractor):
        """Test detection of multi-column layouts."""
        layout_elements = [
            {"bbox": [10, 10, 100, 200], "type": "text"},  # Left column
            {"bbox": [110, 10, 200, 200], "type": "text"},  # Right column
        ]
        
        columns = extractor.detect_columns(layout_elements)
        
        assert len(columns) == 2
    
    def test_figure_detection(self, extractor):
        """Test detection of figures and charts."""
        mock_image = MagicMock()
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            mock_output = MagicMock()
            mock_output.boxes = [[50, 50, 150, 150]]
            mock_output.labels = [5]  # Figure label
            mock_output.scores = [0.92]
            mock_forward.return_value = mock_output
            
            figures = extractor.detect_figures(mock_image)
            
            assert len(figures) > 0
            assert figures[0]["type"] == "figure"


class TestLayoutAnalyzer:
    """Test layout analysis functionality."""
    
    @pytest.fixture
    def analyzer(self):
        return LayoutAnalyzer()
    
    def test_analyze_page_layout(self, analyzer):
        """Test page layout analysis."""
        mock_page_image = MagicMock()
        
        with patch.object(analyzer, 'detect_regions') as mock_detect:
            mock_detect.return_value = [
                {"type": "header", "bbox": [0, 0, 200, 30]},
                {"type": "body", "bbox": [0, 40, 200, 180]},
                {"type": "footer", "bbox": [0, 190, 200, 200]},
            ]
            
            layout = analyzer.analyze_layout(mock_page_image)
            
            assert "header" in layout
            assert "body" in layout
            assert "footer" in layout
    
    def test_detect_text_blocks(self, analyzer):
        """Test text block detection."""
        mock_page_image = MagicMock()
        
        text_blocks = analyzer.detect_text_blocks(mock_page_image)
        
        assert isinstance(text_blocks, list)
    
    def test_spatial_relationships(self, analyzer):
        """Test detection of spatial relationships between elements."""
        elements = [
            {"bbox": [10, 10, 100, 50], "id": 1},
            {"bbox": [10, 60, 100, 100], "id": 2},
        ]
        
        relationships = analyzer.analyze_spatial_relationships(elements)
        
        assert len(relationships) > 0
        # Element 2 should be below element 1
        assert any(r["type"] == "below" for r in relationships)
    
    def test_margin_detection(self, analyzer):
        """Test page margin detection."""
        page_width = 612  # Standard letter width in points
        page_height = 792  # Standard letter height in points
        
        elements = [
            {"bbox": [50, 50, 562, 742]},  # Content with margins
        ]
        
        margins = analyzer.detect_margins(elements, page_width, page_height)
        
        assert "top" in margins
        assert "bottom" in margins
        assert "left" in margins
        assert "right" in margins
    
    def test_column_layout_detection(self, analyzer):
        """Test detection of column-based layouts."""
        elements = [
            {"bbox": [50, 100, 250, 500]},   # Left column
            {"bbox": [300, 100, 500, 500]},  # Right column
        ]
        
        layout_type = analyzer.detect_layout_type(elements)
        
        assert layout_type == "two-column"


class TestStructureAnalyzer:
    """Test document structure analysis."""
    
    @pytest.fixture
    def analyzer(self):
        return StructureAnalyzer()
    
    def test_detect_headings(self, analyzer):
        """Test heading detection."""
        text_blocks = [
            {"text": "Introduction", "font_size": 18, "bold": True},
            {"text": "This is body text.", "font_size": 12, "bold": False},
            {"text": "Methods", "font_size": 18, "bold": True},
        ]
        
        headings = analyzer.detect_headings(text_blocks)
        
        assert len(headings) == 2
        assert headings[0]["text"] == "Introduction"
        assert headings[1]["text"] == "Methods"
    
    def test_build_document_hierarchy(self, analyzer):
        """Test building document hierarchy."""
        headings = [
            {"text": "Chapter 1", "level": 1},
            {"text": "Section 1.1", "level": 2},
            {"text": "Section 1.2", "level": 2},
            {"text": "Chapter 2", "level": 1},
        ]
        
        hierarchy = analyzer.build_hierarchy(headings)
        
        assert len(hierarchy) == 2  # Two chapters
        assert len(hierarchy[0]["children"]) == 2  # Two sections in chapter 1
    
    def test_detect_lists(self, analyzer):
        """Test list detection."""
        text_blocks = [
            {"text": "• First item"},
            {"text": "• Second item"},
            {"text": "• Third item"},
            {"text": "Regular paragraph"},
        ]
        
        lists = analyzer.detect_lists(text_blocks)
        
        assert len(lists) == 1
        assert len(lists[0]["items"]) == 3
    
    def test_detect_code_blocks(self, analyzer):
        """Test code block detection."""
        text_blocks = [
            {"text": "def hello():", "font": "Courier"},
            {"text": "    print('Hello')", "font": "Courier"},
            {"text": "Regular text", "font": "Arial"},
        ]
        
        code_blocks = analyzer.detect_code_blocks(text_blocks)
        
        assert len(code_blocks) == 1
        assert "def hello()" in code_blocks[0]["code"]
    
    def test_extract_table_of_contents(self, analyzer):
        """Test table of contents extraction."""
        document_structure = {
            "headings": [
                {"text": "Introduction", "page": 1, "level": 1},
                {"text": "Background", "page": 2, "level": 2},
                {"text": "Methods", "page": 5, "level": 1},
            ]
        }
        
        toc = analyzer.extract_toc(document_structure)
        
        assert len(toc) > 0
        assert all("text" in item and "page" in item for item in toc)


class TestInformationExtractor:
    """Test information extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return InformationExtractor()
    
    def test_extract_key_value_pairs(self, extractor):
        """Test extraction of key-value pairs from forms."""
        text = """
        Name: John Doe
        Email: john@example.com
        Phone: 555-1234
        """
        
        pairs = extractor.extract_key_value_pairs(text)
        
        assert len(pairs) == 3
        assert pairs["Name"] == "John Doe"
        assert pairs["Email"] == "john@example.com"
    
    def test_extract_citations(self, extractor):
        """Test citation extraction."""
        text = """
        According to Smith et al. (2020), the results show...
        Previous work [1] demonstrated that...
        As noted in [Johnson, 2019], the method...
        """
        
        citations = extractor.extract_citations(text)
        
        assert len(citations) > 0
        assert any("Smith" in c for c in citations)
    
    def test_extract_equations(self, extractor):
        """Test mathematical equation extraction."""
        text = """
        The formula is: E = mc²
        We can also write: ∫f(x)dx = F(x) + C
        """
        
        equations = extractor.extract_equations(text)
        
        assert len(equations) > 0
        assert any("E = mc²" in eq for eq in equations)
    
    def test_extract_definitions(self, extractor):
        """Test definition extraction."""
        text = """
        Machine Learning is a subset of artificial intelligence.
        A neural network is defined as a computational model.
        """
        
        definitions = extractor.extract_definitions(text)
        
        assert len(definitions) > 0
        assert any("Machine Learning" in d["term"] for d in definitions)
    
    def test_extract_entities(self, extractor):
        """Test named entity extraction."""
        text = """
        The study was conducted at Stanford University in 2023.
        Dr. Jane Smith led the research team.
        """
        
        with patch.object(extractor, 'ner_model') as mock_ner:
            mock_ner.return_value = [
                {"text": "Stanford University", "type": "ORG"},
                {"text": "2023", "type": "DATE"},
                {"text": "Jane Smith", "type": "PERSON"},
            ]
            
            entities = extractor.extract_entities(text)
            
            assert len(entities) == 3
            assert any(e["type"] == "ORG" for e in entities)
    
    def test_extract_references(self, extractor):
        """Test reference section extraction."""
        text = """
        References
        
        [1] Smith, J. (2020). Title of Paper. Journal Name, 10(2), 123-145.
        [2] Johnson, A. (2019). Another Paper. Conference Proceedings.
        """
        
        references = extractor.extract_references(text)
        
        assert len(references) == 2
        assert all("author" in ref for ref in references)


class TestModelPerformance:
    """Test model performance and optimization."""
    
    def test_model_inference_speed(self):
        """Test model inference speed."""
        import time
        
        extractor = DocumentUnderstandingExtractor()
        mock_image = MagicMock()
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            mock_forward.return_value = MagicMock()
            
            start_time = time.time()
            extractor.classify_document(mock_image)
            end_time = time.time()
            
            inference_time = end_time - start_time
            
            # Should be reasonably fast (< 1 second for mock)
            assert inference_time < 1.0
    
    def test_batch_inference_efficiency(self):
        """Test efficiency of batch inference."""
        extractor = DocumentUnderstandingExtractor()
        mock_images = [MagicMock() for _ in range(10)]
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            mock_forward.return_value = MagicMock()
            
            # Batch processing should be more efficient
            import time
            
            # Single processing
            start_single = time.time()
            for img in mock_images:
                extractor.classify_document(img)
            time_single = time.time() - start_single
            
            # Batch processing
            start_batch = time.time()
            extractor.classify_documents_batch(mock_images)
            time_batch = time.time() - start_batch
            
            # Batch should be faster (or at least not much slower)
            assert time_batch <= time_single * 1.2
    
    def test_model_memory_usage(self):
        """Test model memory usage."""
        import psutil
        import os
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        extractor = DocumentUnderstandingExtractor()
        
        final_memory = process.memory_info().rss / 1024 / 1024  # MB
        memory_increase = final_memory - initial_memory
        
        # Model should not use excessive memory (< 2GB for base model)
        assert memory_increase < 2000


@pytest.mark.asyncio
class TestAsyncDocumentUnderstanding:
    """Test asynchronous document understanding operations."""
    
    async def test_async_layout_detection(self):
        """Test asynchronous layout detection."""
        import asyncio
        
        extractor = DocumentUnderstandingExtractor()
        mock_images = [MagicMock() for _ in range(5)]
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            mock_forward.return_value = MagicMock()
            
            async def detect_async(image):
                return extractor.detect_layout(image)
            
            tasks = [detect_async(img) for img in mock_images]
            results = await asyncio.gather(*tasks)
            
            assert len(results) == 5
    
    async def test_concurrent_processing_limit(self):
        """Test limiting concurrent processing."""
        import asyncio
        
        extractor = DocumentUnderstandingExtractor()
        semaphore = asyncio.Semaphore(2)  # Max 2 concurrent
        
        async def process_with_limit(image):
            async with semaphore:
                return extractor.classify_document(image)
        
        mock_images = [MagicMock() for _ in range(10)]
        
        with patch.object(extractor.model, 'forward') as mock_forward:
            mock_forward.return_value = MagicMock()
            
            tasks = [process_with_limit(img) for img in mock_images]
            results = await asyncio.gather(*tasks)
            
            assert len(results) == 10
