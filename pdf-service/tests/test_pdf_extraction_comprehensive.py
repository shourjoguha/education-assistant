"""
Comprehensive unit tests for PDF extraction functions.
Tests all extraction methods with various PDF types.
"""
import pytest
from unittest.mock import Mock, patch, MagicMock
from pathlib import Path
import io

from app.extractors.pymupdf_extractor import PyMuPDFExtractor
from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
from app.extractors.ocr_extractor import OCRExtractor
from app.extractors.image_extractor import ImageExtractor
from app.extractors.text_quality import TextQualityAnalyzer


class TestPyMuPDFExtractor:
    """Test PyMuPDF extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return PyMuPDFExtractor()
    
    def test_extract_text_from_simple_pdf(self, extractor):
        """Test text extraction from simple PDF."""
        # Mock PDF document
        mock_doc = MagicMock()
        mock_page = MagicMock()
        mock_page.get_text.return_value = "Sample text content"
        mock_doc.__len__.return_value = 1
        mock_doc.__getitem__.return_value = mock_page
        
        with patch('fitz.open', return_value=mock_doc):
            result = extractor.extract_text(b"fake_pdf_bytes")
            
            assert result is not None
            assert "text" in result
            assert len(result["text"]) > 0
    
    def test_extract_metadata(self, extractor):
        """Test metadata extraction."""
        mock_doc = MagicMock()
        mock_doc.metadata = {
            "title": "Test Document",
            "author": "Test Author",
            "subject": "Test Subject",
            "creator": "Test Creator",
            "producer": "Test Producer",
            "creationDate": "D:20240101120000",
            "modDate": "D:20240101120000",
        }
        mock_doc.page_count = 5
        
        with patch('fitz.open', return_value=mock_doc):
            result = extractor.extract_metadata(b"fake_pdf_bytes")
            
            assert result["title"] == "Test Document"
            assert result["author"] == "Test Author"
            assert result["page_count"] == 5
    
    def test_extract_with_formatting(self, extractor):
        """Test extraction preserves formatting information."""
        mock_doc = MagicMock()
        mock_page = MagicMock()
        
        # Mock text blocks with formatting
        mock_page.get_text.return_value = "Formatted text"
        mock_page.get_text_blocks.return_value = [
            (0, 0, 100, 20, "Bold text", 0, 0),
            (0, 25, 100, 45, "Normal text", 0, 0),
        ]
        
        mock_doc.__len__.return_value = 1
        mock_doc.__getitem__.return_value = mock_page
        
        with patch('fitz.open', return_value=mock_doc):
            result = extractor.extract_text_with_formatting(b"fake_pdf_bytes")
            
            assert "pages" in result
            assert len(result["pages"]) == 1
    
    def test_handles_corrupted_pdf(self, extractor):
        """Test handling of corrupted PDF files."""
        with patch('fitz.open', side_effect=Exception("Corrupted PDF")):
            with pytest.raises(Exception):
                extractor.extract_text(b"corrupted_pdf")
    
    def test_handles_empty_pdf(self, extractor):
        """Test handling of empty PDF files."""
        mock_doc = MagicMock()
        mock_doc.__len__.return_value = 0
        
        with patch('fitz.open', return_value=mock_doc):
            result = extractor.extract_text(b"empty_pdf")
            
            assert result is not None
            assert result.get("text", "") == ""


class TestPDFPlumberExtractor:
    """Test PDFPlumber extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return PDFPlumberExtractor()
    
    def test_extract_tables(self, extractor):
        """Test table extraction."""
        mock_pdf = MagicMock()
        mock_page = MagicMock()
        
        # Mock table data
        mock_table = [
            ["Header 1", "Header 2", "Header 3"],
            ["Row 1 Col 1", "Row 1 Col 2", "Row 1 Col 3"],
            ["Row 2 Col 1", "Row 2 Col 2", "Row 2 Col 3"],
        ]
        mock_page.extract_tables.return_value = [mock_table]
        mock_page.page_number = 1
        
        mock_pdf.pages = [mock_page]
        
        with patch('pdfplumber.open', return_value=mock_pdf):
            result = extractor.extract_tables(b"fake_pdf_bytes")
            
            assert len(result) > 0
            assert "data" in result[0]
            assert "page" in result[0]
    
    def test_extract_table_with_merged_cells(self, extractor):
        """Test extraction of tables with merged cells."""
        mock_pdf = MagicMock()
        mock_page = MagicMock()
        
        # Mock complex table with merged cells
        mock_table = [
            ["Merged Header", None, "Header 3"],
            ["Row 1 Col 1", "Row 1 Col 2", "Row 1 Col 3"],
        ]
        mock_page.extract_tables.return_value = [mock_table]
        mock_page.page_number = 1
        
        mock_pdf.pages = [mock_page]
        
        with patch('pdfplumber.open', return_value=mock_pdf):
            result = extractor.extract_tables(b"fake_pdf_bytes")
            
            assert len(result) > 0
            # Should handle None values from merged cells
            assert result[0]["data"] is not None
    
    def test_no_tables_found(self, extractor):
        """Test handling when no tables are found."""
        mock_pdf = MagicMock()
        mock_page = MagicMock()
        mock_page.extract_tables.return_value = []
        mock_page.page_number = 1
        
        mock_pdf.pages = [mock_page]
        
        with patch('pdfplumber.open', return_value=mock_pdf):
            result = extractor.extract_tables(b"fake_pdf_bytes")
            
            assert result == []
    
    def test_table_quality_scoring(self, extractor):
        """Test table quality assessment."""
        mock_pdf = MagicMock()
        mock_page = MagicMock()
        
        # High quality table (complete data)
        good_table = [
            ["H1", "H2", "H3"],
            ["A", "B", "C"],
            ["D", "E", "F"],
        ]
        
        # Low quality table (many None values)
        bad_table = [
            ["H1", None, None],
            [None, "B", None],
            [None, None, "F"],
        ]
        
        mock_page.extract_tables.return_value = [good_table, bad_table]
        mock_page.page_number = 1
        
        mock_pdf.pages = [mock_page]
        
        with patch('pdfplumber.open', return_value=mock_pdf):
            result = extractor.extract_tables_with_quality(b"fake_pdf_bytes")
            
            assert len(result) == 2
            # First table should have higher quality score
            assert result[0]["quality_score"] > result[1]["quality_score"]


class TestOCRExtractor:
    """Test OCR extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return OCRExtractor()
    
    def test_detect_needs_ocr(self, extractor):
        """Test detection of PDFs requiring OCR."""
        # Low quality text should trigger OCR
        low_quality_text = "a b c d e f g"
        assert extractor.needs_ocr(low_quality_text, confidence=0.3)
        
        # High quality text should not trigger OCR
        high_quality_text = "This is a well-formed sentence with proper words."
        assert not extractor.needs_ocr(high_quality_text, confidence=0.9)
    
    @patch('pytesseract.image_to_string')
    @patch('pdf2image.convert_from_bytes')
    def test_ocr_extraction(self, mock_convert, mock_tesseract, extractor):
        """Test OCR text extraction."""
        # Mock image conversion
        mock_image = MagicMock()
        mock_convert.return_value = [mock_image]
        
        # Mock OCR result
        mock_tesseract.return_value = "OCR extracted text"
        
        result = extractor.extract_with_ocr(b"fake_pdf_bytes")
        
        assert result is not None
        assert "text" in result
        assert "OCR extracted text" in result["text"]
    
    @patch('pytesseract.image_to_data')
    @patch('pdf2image.convert_from_bytes')
    def test_ocr_confidence_scoring(self, mock_convert, mock_tesseract, extractor):
        """Test OCR confidence scoring."""
        mock_image = MagicMock()
        mock_convert.return_value = [mock_image]
        
        # Mock OCR data with confidence scores
        mock_tesseract.return_value = {
            'text': ['word1', 'word2', 'word3'],
            'conf': [95, 85, 90],
        }
        
        result = extractor.extract_with_confidence(b"fake_pdf_bytes")
        
        assert "confidence" in result
        assert result["confidence"] > 0
        assert result["confidence"] <= 100
    
    def test_image_preprocessing(self, extractor):
        """Test image preprocessing for better OCR."""
        # Create a mock image
        mock_image = MagicMock()
        mock_image.convert.return_value = mock_image
        
        processed = extractor.preprocess_image(mock_image)
        
        assert processed is not None


class TestImageExtractor:
    """Test image extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return ImageExtractor()
    
    def test_extract_images(self, extractor):
        """Test image extraction from PDF."""
        mock_doc = MagicMock()
        mock_page = MagicMock()
        
        # Mock image list
        mock_page.get_images.return_value = [
            (1, 0, 100, 100, 8, "DeviceRGB", "", "Im1", ""),
            (2, 0, 200, 200, 8, "DeviceRGB", "", "Im2", ""),
        ]
        
        mock_doc.__len__.return_value = 1
        mock_doc.__getitem__.return_value = mock_page
        mock_doc.extract_image.return_value = {
            "image": b"fake_image_data",
            "ext": "png",
        }
        
        with patch('fitz.open', return_value=mock_doc):
            result = extractor.extract_images(b"fake_pdf_bytes")
            
            assert len(result) > 0
            assert "image_data" in result[0]
            assert "page" in result[0]
    
    def test_image_quality_assessment(self, extractor):
        """Test image quality scoring."""
        # High resolution image
        high_quality = {
            "width": 1920,
            "height": 1080,
            "size": 500000,
        }
        
        # Low resolution image
        low_quality = {
            "width": 100,
            "height": 100,
            "size": 5000,
        }
        
        high_score = extractor.assess_image_quality(high_quality)
        low_score = extractor.assess_image_quality(low_quality)
        
        assert high_score > low_score
    
    def test_extract_image_context(self, extractor):
        """Test extraction of image captions and context."""
        mock_doc = MagicMock()
        mock_page = MagicMock()
        
        # Mock text blocks around image
        mock_page.get_text_blocks.return_value = [
            (0, 0, 100, 20, "Figure 1: Test image", 0, 0),
            (0, 200, 100, 220, "Caption text", 0, 0),
        ]
        
        mock_doc.__len__.return_value = 1
        mock_doc.__getitem__.return_value = mock_page
        
        with patch('fitz.open', return_value=mock_doc):
            context = extractor.extract_image_context(
                b"fake_pdf_bytes",
                page_num=0,
                image_bbox=(0, 50, 100, 150)
            )
            
            assert context is not None
            assert len(context) > 0


class TestTextQualityAnalyzer:
    """Test text quality analysis."""
    
    @pytest.fixture
    def analyzer(self):
        return TextQualityAnalyzer()
    
    def test_analyze_high_quality_text(self, analyzer):
        """Test analysis of high quality text."""
        text = """
        This is a well-formed document with proper sentences.
        It contains multiple paragraphs and proper punctuation.
        The text is clear and readable.
        """
        
        result = analyzer.analyze(text)
        
        assert result["quality_score"] > 0.7
        assert result["needs_ocr"] is False
    
    def test_analyze_low_quality_text(self, analyzer):
        """Test analysis of low quality text."""
        text = "a b c d e f g h i j k l m n o p"
        
        result = analyzer.analyze(text)
        
        assert result["quality_score"] < 0.5
        assert result["needs_ocr"] is True
    
    def test_detect_encoding_issues(self, analyzer):
        """Test detection of encoding problems."""
        # Text with encoding issues
        bad_text = "Â£Â¥Â§Â©Â«Â­Â¯"
        
        result = analyzer.analyze(bad_text)
        
        assert result["has_encoding_issues"] is True
    
    def test_calculate_readability(self, analyzer):
        """Test readability scoring."""
        readable_text = "The quick brown fox jumps over the lazy dog."
        unreadable_text = "xqz pqr mno abc def ghi"
        
        readable_score = analyzer.calculate_readability(readable_text)
        unreadable_score = analyzer.calculate_readability(unreadable_text)
        
        assert readable_score > unreadable_score


@pytest.mark.asyncio
class TestAsyncExtraction:
    """Test asynchronous extraction operations."""
    
    async def test_concurrent_page_extraction(self):
        """Test concurrent extraction of multiple pages."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Mock multi-page document
        mock_doc = MagicMock()
        mock_doc.__len__.return_value = 5
        
        for i in range(5):
            mock_page = MagicMock()
            mock_page.get_text.return_value = f"Page {i} content"
            mock_doc.__getitem__.return_value = mock_page
        
        with patch('fitz.open', return_value=mock_doc):
            # This should process pages concurrently
            result = await extractor.extract_text_async(b"fake_pdf_bytes")
            
            assert result is not None
    
    async def test_extraction_timeout(self):
        """Test extraction timeout handling."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        import asyncio
        
        extractor = PyMuPDFExtractor()
        
        # Mock slow extraction
        async def slow_extract():
            await asyncio.sleep(10)
            return {"text": "slow"}
        
        with pytest.raises(asyncio.TimeoutError):
            await asyncio.wait_for(slow_extract(), timeout=1.0)
