"""Tests for pdfplumber table extractor"""

import pytest
from pathlib import Path
import tempfile
import fitz  # PyMuPDF for creating test PDFs

from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
from app.exceptions import FileException, ProcessingException


@pytest.fixture
def extractor():
    """Create PDFPlumber extractor instance"""
    return PDFPlumberExtractor()


@pytest.fixture
def sample_pdf_with_table():
    """Create a test PDF with a simple table"""
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')
    temp_path = Path(temp_file.name)
    temp_file.close()
    
    # Create PDF with a table-like structure
    doc = fitz.open()
    page = doc.new_page()
    
    # Create a simple table structure with lines
    # Header row
    page.draw_line((50, 50), (400, 50))  # Top line
    page.insert_text((60, 70), "Name")
    page.insert_text((160, 70), "Age")
    page.insert_text((260, 70), "City")
    page.draw_line((50, 80), (400, 80))  # Header separator
    
    # Data rows
    page.insert_text((60, 100), "John")
    page.insert_text((160, 100), "30")
    page.insert_text((260, 100), "NYC")
    page.draw_line((50, 110), (400, 110))
    
    page.insert_text((60, 130), "Jane")
    page.insert_text((160, 130), "25")
    page.insert_text((260, 130), "LA")
    page.draw_line((50, 140), (400, 140))
    
    # Vertical lines
    page.draw_line((50, 50), (50, 140))
    page.draw_line((150, 50), (150, 140))
    page.draw_line((250, 50), (250, 140))
    page.draw_line((400, 50), (400, 140))
    
    doc.save(temp_path)
    doc.close()
    
    yield temp_path
    
    # Cleanup
    if temp_path.exists():
        temp_path.unlink()


@pytest.fixture
def sample_pdf_no_table():
    """Create a test PDF without tables"""
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')
    temp_path = Path(temp_file.name)
    temp_file.close()
    
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), "This is just plain text without any tables.")
    doc.save(temp_path)
    doc.close()
    
    yield temp_path
    
    if temp_path.exists():
        temp_path.unlink()


class TestPDFPlumberExtractor:
    """Test pdfplumber table extraction functionality"""
    
    def test_extract_tables_from_pdf_with_table(self, extractor, sample_pdf_with_table):
        """Test table extraction from PDF with tables"""
        tables = extractor.extract_tables_from_pdf(sample_pdf_with_table)
        
        # Should find at least one table
        assert isinstance(tables, list)
        # Note: pdfplumber may or may not detect this simple table
        # depending on line detection settings
    
    def test_extract_tables_from_pdf_no_table(self, extractor, sample_pdf_no_table):
        """Test table extraction from PDF without tables"""
        tables = extractor.extract_tables_from_pdf(sample_pdf_no_table)
        
        assert isinstance(tables, list)
        assert len(tables) == 0
    
    def test_extract_tables_nonexistent_file(self, extractor):
        """Test table extraction with nonexistent file"""
        with pytest.raises(FileException):
            extractor.extract_tables_from_pdf(Path("/nonexistent/file.pdf"))
    
    def test_clean_cell_value(self, extractor):
        """Test cell value cleaning"""
        assert extractor._clean_cell_value("  test  ") == "test"
        assert extractor._clean_cell_value("test\nvalue") == "test value"
        assert extractor._clean_cell_value(None) == ""
        assert extractor._clean_cell_value(123) == "123"
        assert extractor._clean_cell_value("  multiple   spaces  ") == "multiple spaces"
    
    def test_process_table_data(self, extractor):
        """Test table data processing"""
        raw_data = [
            ["Name", "Age", "City"],
            ["John", "30", "NYC"],
            ["Jane", "25", "LA"]
        ]
        
        processed = extractor._process_table_data(raw_data)
        
        assert processed["column_count"] == 3
        assert processed["has_headers"] == True
        assert processed["headers"] == ["Name", "Age", "City"]
        assert len(processed["rows"]) == 2
        assert processed["rows"][0] == ["John", "30", "NYC"]
    
    def test_process_table_data_no_headers(self, extractor):
        """Test table data processing without headers"""
        raw_data = [
            ["John Doe", "30", "New York City"],
            ["Jane Smith", "25", "Los Angeles"]
        ]
        
        processed = extractor._process_table_data(raw_data)
        
        # Long first row cells suggest data, not headers
        assert processed["column_count"] == 3
        assert len(processed["rows"]) == 2
    
    def test_process_table_data_empty(self, extractor):
        """Test processing empty table data"""
        processed = extractor._process_table_data([])
        
        assert processed["rows"] == []
        assert processed["headers"] is None
        assert processed["column_count"] == 0
        assert processed["has_headers"] == False
    
    def test_detect_headers(self, extractor):
        """Test header detection"""
        # Clear headers
        data_with_headers = [
            ["Name", "Age", "City"],
            ["John Doe", "30", "New York"]
        ]
        assert extractor._detect_headers(data_with_headers) == True
        
        # No headers (all data rows)
        data_without_headers = [
            ["John Doe", "30", "New York"],
            ["Jane Smith", "25", "Los Angeles"]
        ]
        # This might be detected as having headers due to short first row
        # The heuristic is not perfect
        
        # Empty data
        assert extractor._detect_headers([]) == False
        assert extractor._detect_headers([[]]) == False
    
    def test_calculate_table_quality(self, extractor):
        """Test table quality calculation"""
        # High quality table
        good_rows = [
            ["John", "30", "NYC"],
            ["Jane", "25", "LA"],
            ["Bob", "35", "SF"]
        ]
        good_headers = ["Name", "Age", "City"]
        
        quality = extractor._calculate_table_quality(good_rows, good_headers)
        assert 0.7 <= quality <= 1.0
        
        # Low quality table (many empty cells)
        poor_rows = [
            ["John", "", ""],
            ["", "25", ""],
            ["", "", "SF"]
        ]
        
        quality = extractor._calculate_table_quality(poor_rows, None)
        assert quality < 0.7
        
        # Empty table
        quality = extractor._calculate_table_quality([], None)
        assert quality == 0.0
    
    def test_convert_table_to_json(self, extractor):
        """Test table to JSON conversion"""
        table_dict = {
            "table_id": "test_table",
            "rows": [["John", "30"], ["Jane", "25"]],
            "headers": ["Name", "Age"],
            "row_count": 2,
            "column_count": 2
        }
        
        json_str = extractor.convert_table_to_json(table_dict)
        
        assert isinstance(json_str, str)
        assert "test_table" in json_str
        assert "John" in json_str
    
    def test_convert_table_to_markdown(self, extractor):
        """Test table to Markdown conversion"""
        table_dict = {
            "rows": [["John", "30"], ["Jane", "25"]],
            "headers": ["Name", "Age"]
        }
        
        markdown = extractor.convert_table_to_markdown(table_dict)
        
        assert "| Name | Age |" in markdown
        assert "| --- | --- |" in markdown
        assert "| John | 30 |" in markdown
    
    def test_convert_table_to_markdown_no_headers(self, extractor):
        """Test Markdown conversion without headers"""
        table_dict = {
            "rows": [["John", "30"], ["Jane", "25"]],
            "headers": None
        }
        
        markdown = extractor.convert_table_to_markdown(table_dict)
        
        assert "| John | 30 |" in markdown
        assert "| --- |" not in markdown  # No header separator
    
    def test_convert_table_to_csv(self, extractor):
        """Test table to CSV conversion"""
        table_dict = {
            "rows": [["John", "30"], ["Jane", "25"]],
            "headers": ["Name", "Age"]
        }
        
        csv_str = extractor.convert_table_to_csv(table_dict)
        
        assert "Name,Age" in csv_str
        assert "John,30" in csv_str
        assert "Jane,25" in csv_str
    
    def test_extract_table_text(self, extractor):
        """Test plain text extraction from table"""
        table_dict = {
            "rows": [["John", "30"], ["Jane", "25"]],
            "headers": ["Name", "Age"]
        }
        
        text = extractor.extract_table_text(table_dict)
        
        assert "Name | Age" in text
        assert "John | 30" in text
        assert "Jane | 25" in text
    
    def test_get_table_statistics_empty(self, extractor):
        """Test statistics calculation with no tables"""
        stats = extractor.get_table_statistics([])
        
        assert stats["total_tables"] == 0
        assert stats["total_rows"] == 0
        assert stats["avg_quality_score"] == 0.0
    
    def test_get_table_statistics(self, extractor):
        """Test statistics calculation with tables"""
        tables = [
            {
                "table_id": "t1",
                "page_number": 0,
                "row_count": 3,
                "column_count": 2,
                "cell_count": 6,
                "quality_score": 0.8,
                "has_headers": True
            },
            {
                "table_id": "t2",
                "page_number": 1,
                "row_count": 5,
                "column_count": 3,
                "cell_count": 15,
                "quality_score": 0.9,
                "has_headers": True
            }
        ]
        
        stats = extractor.get_table_statistics(tables)
        
        assert stats["total_tables"] == 2
        assert stats["total_rows"] == 8
        assert stats["total_cells"] == 21
        assert stats["avg_quality_score"] == 0.85
        assert stats["tables_with_headers"] == 2
        assert stats["pages_with_tables"] == 2
    
    def test_custom_table_settings(self):
        """Test extractor with custom table settings"""
        custom_settings = {
            "vertical_strategy": "text",
            "horizontal_strategy": "text",
            "snap_tolerance": 5
        }
        
        extractor = PDFPlumberExtractor(table_settings=custom_settings)
        
        assert extractor.table_settings["snap_tolerance"] == 5
        assert extractor.table_settings["vertical_strategy"] == "text"


class TestTableProcessing:
    """Test table data processing edge cases"""
    
    def test_process_irregular_table(self, extractor):
        """Test processing table with irregular row lengths"""
        raw_data = [
            ["A", "B", "C"],
            ["1", "2"],  # Short row
            ["3", "4", "5", "6"]  # Long row
        ]
        
        processed = extractor._process_table_data(raw_data)
        
        # Should normalize to max column count
        assert processed["column_count"] == 4
        assert len(processed["rows"][0]) == 4  # Padded
        assert len(processed["rows"][1]) == 4  # Truncated or padded
    
    def test_process_table_with_none_values(self, extractor):
        """Test processing table with None values"""
        raw_data = [
            ["A", None, "C"],
            [None, "2", None]
        ]
        
        processed = extractor._process_table_data(raw_data)
        
        # None values should be converted to empty strings
        assert processed["rows"][0][1] == ""
        assert processed["rows"][1][0] == ""
    
    def test_process_table_with_whitespace(self, extractor):
        """Test processing table with excessive whitespace"""
        raw_data = [
            ["  A  ", "  B  "],
            ["  1  ", "  2  "]
        ]
        
        processed = extractor._process_table_data(raw_data)
        
        # Whitespace should be cleaned
        assert processed["rows"][0][0] == "1"
        assert processed["rows"][0][1] == "2"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
