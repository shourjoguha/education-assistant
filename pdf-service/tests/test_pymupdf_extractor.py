"""Tests for PyMuPDF extractor"""

import pytest
from pathlib import Path
import tempfile
import fitz  # PyMuPDF

from app.extractors.pymupdf_extractor import PyMuPDFExtractor
from app.extractors.text_quality import TextQualityAssessor
from app.exceptions import FileException, ProcessingException


@pytest.fixture
def extractor():
    """Create PyMuPDF extractor instance"""
    return PyMuPDFExtractor()


@pytest.fixture
def quality_assessor():
    """Create text quality assessor instance"""
    return TextQualityAssessor()


@pytest.fixture
def sample_pdf():
    """Create a simple test PDF"""
    # Create a temporary PDF file
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')
    temp_path = Path(temp_file.name)
    temp_file.close()
    
    # Create PDF with PyMuPDF
    doc = fitz.open()
    page = doc.new_page()
    
    # Add some text
    text = "This is a test PDF document.\nIt has multiple lines.\nAnd some content for testing."
    page.insert_text((50, 50), text)
    
    # Add metadata
    doc.set_metadata({
        "title": "Test Document",
        "author": "Test Author",
        "subject": "Testing",
        "creator": "PyMuPDF Test"
    })
    
    doc.save(temp_path)
    doc.close()
    
    yield temp_path
    
    # Cleanup
    if temp_path.exists():
        temp_path.unlink()


class TestPyMuPDFExtractor:
    """Test PyMuPDF extraction functionality"""
    
    def test_extract_metadata(self, extractor, sample_pdf):
        """Test metadata extraction"""
        metadata = extractor.extract_metadata(sample_pdf)
        
        assert metadata is not None
        assert metadata.title == "Test Document"
        assert metadata.author == "Test Author"
        assert metadata.subject == "Testing"
        assert metadata.page_count == 1
        assert metadata.file_size > 0
    
    def test_extract_metadata_nonexistent_file(self, extractor):
        """Test metadata extraction with nonexistent file"""
        with pytest.raises(FileException):
            extractor.extract_metadata(Path("/nonexistent/file.pdf"))
    
    def test_get_page_count(self, extractor, sample_pdf):
        """Test page count retrieval"""
        count = extractor.get_page_count(sample_pdf)
        assert count == 1
    
    def test_extract_text_simple(self, extractor, sample_pdf):
        """Test simple text extraction"""
        text = extractor.extract_text_simple(sample_pdf)
        
        assert text is not None
        assert len(text) > 0
        assert "test PDF document" in text
        assert "multiple lines" in text
    
    def test_extract_text_with_positions(self, extractor, sample_pdf):
        """Test text extraction with position information"""
        pages_data = extractor.extract_text_with_positions(sample_pdf)
        
        assert len(pages_data) == 1
        
        page_data = pages_data[0]
        assert page_data["page_number"] == 0
        assert "dimensions" in page_data
        assert "text_blocks" in page_data
        assert "full_text" in page_data
        assert len(page_data["text_blocks"]) > 0
        
        # Check text block structure
        block = page_data["text_blocks"][0]
        assert "text" in block
        assert "position" in block
        assert "x0" in block["position"]
        assert "y0" in block["position"]
    
    def test_extract_specific_pages(self, extractor, sample_pdf):
        """Test extraction of specific pages"""
        pages_data = extractor.extract_text_with_positions(sample_pdf, page_numbers=[0])
        
        assert len(pages_data) == 1
        assert pages_data[0]["page_number"] == 0
    
    def test_extract_fonts(self, extractor, sample_pdf):
        """Test font extraction"""
        pages_data = extractor.extract_text_with_positions(sample_pdf)
        
        page_data = pages_data[0]
        assert "fonts" in page_data
        # Fonts list may be empty for simple text insertion
        assert isinstance(page_data["fonts"], list)
    
    def test_get_document_hash(self, extractor, sample_pdf):
        """Test document hash calculation"""
        hash1 = extractor.get_document_hash(sample_pdf)
        hash2 = extractor.get_document_hash(sample_pdf)
        
        assert hash1 == hash2
        assert len(hash1) == 64  # SHA-256 hex length
    
    def test_extract_page_images_info(self, extractor, sample_pdf):
        """Test image info extraction"""
        images_info = extractor.extract_page_images_info(sample_pdf, 0)
        
        # Sample PDF has no images
        assert isinstance(images_info, list)
        assert len(images_info) == 0


class TestTextQualityAssessor:
    """Test text quality assessment functionality"""
    
    def test_assess_good_quality_text(self, quality_assessor):
        """Test assessment of good quality text"""
        text = """
        This is a well-formatted document with proper text.
        It contains multiple sentences and paragraphs.
        The text is readable and contains normal words.
        """
        
        metrics = quality_assessor.assess_text_quality(text)
        
        assert metrics.quality_score > 0.6
        assert metrics.readable_word_ratio > 0.7
        assert not metrics.needs_ocr
        assert metrics.word_count > 0
    
    def test_assess_poor_quality_text(self, quality_assessor):
        """Test assessment of poor quality text"""
        text = "!@#$%^&*()_+{}|:<>?~`-=[]\\;',./aaaaaaa bbbbbbb"
        
        metrics = quality_assessor.assess_text_quality(text)
        
        assert metrics.quality_score < 0.6
        assert metrics.special_char_ratio > 0.3 or metrics.readable_word_ratio < 0.7
        assert metrics.needs_ocr
    
    def test_assess_empty_text(self, quality_assessor):
        """Test assessment of empty text"""
        metrics = quality_assessor.assess_text_quality("")
        
        assert metrics.quality_score == 0.0
        assert metrics.needs_ocr
        assert metrics.confidence == 1.0
    
    def test_assess_minimal_text(self, quality_assessor):
        """Test assessment of minimal text"""
        text = "abc"
        
        metrics = quality_assessor.assess_text_quality(text)
        
        assert metrics.char_count == 3
        assert metrics.needs_ocr  # Too little text
    
    def test_readable_word_detection(self, quality_assessor):
        """Test readable word detection"""
        assert quality_assessor._is_readable_word("hello")
        assert quality_assessor._is_readable_word("world")
        assert quality_assessor._is_readable_word("the")
        
        assert not quality_assessor._is_readable_word("aaaa")
        assert not quality_assessor._is_readable_word("xyz123")
        assert not quality_assessor._is_readable_word("a")
    
    def test_excessive_repeats_detection(self, quality_assessor):
        """Test excessive character repeat detection"""
        assert quality_assessor._has_excessive_repeats("aaaa")
        assert quality_assessor._has_excessive_repeats("bbbbbb")
        
        assert not quality_assessor._has_excessive_repeats("hello")
        assert not quality_assessor._has_excessive_repeats("book")
    
    def test_assess_page_quality(self, quality_assessor):
        """Test page quality assessment"""
        page_data = {
            "page_number": 0,
            "full_text": "This is a test page with good quality text.",
            "char_count": 44
        }
        
        metrics = quality_assessor.assess_page_quality(page_data)
        
        assert metrics.quality_score > 0.5
        assert metrics.char_count == 44
    
    def test_assess_document_quality(self, quality_assessor):
        """Test document-level quality assessment"""
        pages_data = [
            {
                "page_number": 0,
                "full_text": "This is page one with good text.",
                "char_count": 33
            },
            {
                "page_number": 1,
                "full_text": "This is page two with more good text.",
                "char_count": 38
            }
        ]
        
        result = quality_assessor.assess_document_quality(pages_data)
        
        assert "overall_quality_score" in result
        assert "needs_ocr" in result
        assert "total_pages" in result
        assert result["total_pages"] == 2
        assert isinstance(result["pages_needing_ocr"], list)
    
    def test_assess_document_quality_empty(self, quality_assessor):
        """Test document quality assessment with no pages"""
        result = quality_assessor.assess_document_quality([])
        
        assert result["overall_quality_score"] == 0.0
        assert result["needs_ocr"]
        assert result["total_pages"] == 0


class TestIntegration:
    """Integration tests for extractor and quality assessor"""
    
    def test_extract_and_assess_quality(self, extractor, quality_assessor, sample_pdf):
        """Test full extraction and quality assessment pipeline"""
        # Extract text
        pages_data = extractor.extract_text_with_positions(sample_pdf)
        
        assert len(pages_data) > 0
        
        # Assess quality
        quality_result = quality_assessor.assess_document_quality(pages_data)
        
        assert "overall_quality_score" in quality_result
        assert "needs_ocr" in quality_result
        
        # Sample PDF should have decent quality
        assert quality_result["overall_quality_score"] > 0.3


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
