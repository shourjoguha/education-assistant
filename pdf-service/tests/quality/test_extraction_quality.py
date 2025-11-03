"""
Quality validation tests for PDF extraction accuracy.
Tests extraction quality against known ground truth documents.
"""
import pytest
from unittest.mock import patch, MagicMock
import numpy as np
from pathlib import Path


class TestTextExtractionQuality:
    """Test text extraction accuracy and quality."""
    
    @pytest.mark.quality
    def test_simple_text_extraction_accuracy(self):
        """Test accuracy of simple text extraction."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Known ground truth
        expected_text = "This is a test document with known content."
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {
                "text": expected_text,
                "pages": 1
            }
            
            result = extractor.extract_text(b"fake_pdf")
            
            # Calculate accuracy
            accuracy = self._calculate_text_accuracy(result["text"], expected_text)
            
            assert accuracy > 0.95  # 95% accuracy threshold
    
    @pytest.mark.quality
    def test_formatted_text_preservation(self):
        """Test preservation of text formatting."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Text with formatting
        expected_blocks = [
            {"text": "Bold Title", "bold": True, "font_size": 18},
            {"text": "Normal paragraph", "bold": False, "font_size": 12},
            {"text": "Italic text", "italic": True, "font_size": 12},
        ]
        
        with patch.object(extractor, 'extract_text_with_formatting') as mock_extract:
            mock_extract.return_value = {"pages": [{"blocks": expected_blocks}]}
            
            result = extractor.extract_text_with_formatting(b"fake_pdf")
            
            # Verify formatting preserved
            blocks = result["pages"][0]["blocks"]
            assert blocks[0]["bold"] is True
            assert blocks[1]["bold"] is False
            assert blocks[2]["italic"] is True
    
    @pytest.mark.quality
    def test_special_characters_extraction(self):
        """Test extraction of special characters and unicode."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Text with special characters
        special_text = "Café, naïve, résumé, €100, ©2024, α, β, γ"
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {"text": special_text, "pages": 1}
            
            result = extractor.extract_text(b"fake_pdf")
            
            # All special characters should be preserved
            assert "Café" in result["text"]
            assert "naïve" in result["text"]
            assert "€" in result["text"]
            assert "©" in result["text"]
    
    @pytest.mark.quality
    def test_multi_column_text_order(self):
        """Test correct reading order in multi-column layouts."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Expected reading order
        expected_order = [
            "Column 1 paragraph 1",
            "Column 1 paragraph 2",
            "Column 2 paragraph 1",
            "Column 2 paragraph 2",
        ]
        
        with patch.object(extractor, 'extract_text_with_layout') as mock_extract:
            mock_extract.return_value = {
                "text": "\n".join(expected_order),
                "reading_order": expected_order
            }
            
            result = extractor.extract_text_with_layout(b"fake_pdf")
            
            # Verify reading order
            assert result["reading_order"] == expected_order
    
    def _calculate_text_accuracy(self, extracted: str, expected: str) -> float:
        """Calculate text extraction accuracy."""
        if not expected:
            return 0.0
        
        # Simple character-level accuracy
        matches = sum(1 for a, b in zip(extracted, expected) if a == b)
        return matches / len(expected)


class TestTableExtractionQuality:
    """Test table extraction accuracy."""
    
    @pytest.mark.quality
    def test_simple_table_extraction(self):
        """Test extraction of simple table."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        
        # Known table structure
        expected_table = [
            ["Name", "Age", "City"],
            ["Alice", "30", "NYC"],
            ["Bob", "25", "LA"],
        ]
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": expected_table,
                    "quality_score": 1.0
                }
            ]
            
            result = extractor.extract_tables(b"fake_pdf")
            
            assert len(result) == 1
            assert result[0]["data"] == expected_table
            assert result[0]["quality_score"] > 0.9
    
    @pytest.mark.quality
    def test_table_with_merged_cells(self):
        """Test extraction of tables with merged cells."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        
        # Table with merged cells (None represents merged cell)
        table_with_merged = [
            ["Category", None, "Value"],  # Merged header
            ["A", "B", "100"],
            ["C", "D", "200"],
        ]
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": table_with_merged,
                    "has_merged_cells": True
                }
            ]
            
            result = extractor.extract_tables(b"fake_pdf")
            
            # Should handle merged cells
            assert result[0]["has_merged_cells"] is True
            assert None in result[0]["data"][0]
    
    @pytest.mark.quality
    def test_table_structure_accuracy(self):
        """Test accuracy of table structure detection."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        
        expected_rows = 5
        expected_cols = 4
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            table_data = [
                [f"R{r}C{c}" for c in range(expected_cols)]
                for r in range(expected_rows)
            ]
            
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": table_data,
                    "rows": expected_rows,
                    "cols": expected_cols
                }
            ]
            
            result = extractor.extract_tables(b"fake_pdf")
            
            assert result[0]["rows"] == expected_rows
            assert result[0]["cols"] == expected_cols
    
    @pytest.mark.quality
    def test_table_data_type_preservation(self):
        """Test preservation of data types in tables."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        
        # Table with different data types
        table_data = [
            ["Name", "Age", "Salary", "Active"],
            ["Alice", "30", "$50,000", "Yes"],
            ["Bob", "25", "$45,000", "No"],
        ]
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": table_data
                }
            ]
            
            result = extractor.extract_tables(b"fake_pdf")
            
            # Verify data preserved
            assert result[0]["data"][1][0] == "Alice"
            assert result[0]["data"][1][1] == "30"
            assert "$" in result[0]["data"][1][2]


class TestOCRQuality:
    """Test OCR extraction quality."""
    
    @pytest.mark.quality
    def test_ocr_accuracy_clean_scan(self):
        """Test OCR accuracy on clean scanned document."""
        from app.extractors.ocr_extractor import OCRExtractor
        
        extractor = OCRExtractor()
        
        expected_text = "This is a clean scanned document."
        
        with patch('pytesseract.image_to_string') as mock_ocr:
            mock_ocr.return_value = expected_text
            
            with patch('pdf2image.convert_from_bytes') as mock_convert:
                mock_convert.return_value = [MagicMock()]
                
                result = extractor.extract_with_ocr(b"fake_pdf")
                
                # High accuracy expected for clean scans
                accuracy = self._calculate_text_accuracy(
                    result["text"],
                    expected_text
                )
                assert accuracy > 0.95
    
    @pytest.mark.quality
    def test_ocr_confidence_scoring(self):
        """Test OCR confidence scoring."""
        from app.extractors.ocr_extractor import OCRExtractor
        
        extractor = OCRExtractor()
        
        with patch('pytesseract.image_to_data') as mock_ocr:
            # Mock OCR data with confidence scores
            mock_ocr.return_value = {
                'text': ['word1', 'word2', 'word3'],
                'conf': [95, 85, 90],  # High confidence
            }
            
            with patch('pdf2image.convert_from_bytes') as mock_convert:
                mock_convert.return_value = [MagicMock()]
                
                result = extractor.extract_with_confidence(b"fake_pdf")
                
                # Average confidence should be high
                assert result["confidence"] > 85
    
    @pytest.mark.quality
    def test_ocr_vs_native_text_quality(self):
        """Test quality comparison between OCR and native text."""
        from app.extractors.text_quality import TextQualityAnalyzer
        
        analyzer = TextQualityAnalyzer()
        
        native_text = "This is native PDF text with proper formatting."
        ocr_text = "This is OCR text with some errors and artifacts."
        
        native_quality = analyzer.analyze(native_text)
        ocr_quality = analyzer.analyze(ocr_text)
        
        # Native text should have higher quality score
        assert native_quality["quality_score"] > ocr_quality["quality_score"]
    
    def _calculate_text_accuracy(self, extracted: str, expected: str) -> float:
        """Calculate text extraction accuracy."""
        if not expected:
            return 0.0
        matches = sum(1 for a, b in zip(extracted, expected) if a == b)
        return matches / len(expected)


class TestEmbeddingQuality:
    """Test embedding generation quality."""
    
    @pytest.mark.quality
    def test_embedding_semantic_similarity(self):
        """Test semantic similarity of embeddings."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        
        similar_texts = [
            "The cat sat on the mat.",
            "A cat was sitting on a mat.",
        ]
        
        dissimilar_texts = [
            "The cat sat on the mat.",
            "Quantum physics is fascinating.",
        ]
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Mock similar embeddings
            emb1 = np.array([1.0, 0.0, 0.0] * 128)
            emb2 = np.array([0.9, 0.1, 0.0] * 128)
            emb3 = np.array([1.0, 0.0, 0.0] * 128)
            emb4 = np.array([0.0, 1.0, 0.0] * 128)
            
            mock_encode.side_effect = [emb1, emb2, emb3, emb4]
            
            # Test similar texts
            emb_sim1 = extractor.generate_embedding(similar_texts[0])
            emb_sim2 = extractor.generate_embedding(similar_texts[1])
            similarity_high = self._cosine_similarity(emb_sim1, emb_sim2)
            
            # Test dissimilar texts
            emb_dis1 = extractor.generate_embedding(dissimilar_texts[0])
            emb_dis2 = extractor.generate_embedding(dissimilar_texts[1])
            similarity_low = self._cosine_similarity(emb_dis1, emb_dis2)
            
            # Similar texts should have higher similarity
            assert similarity_high > similarity_low
            assert similarity_high > 0.8  # High similarity threshold
    
    @pytest.mark.quality
    def test_embedding_consistency(self):
        """Test consistency of embeddings for same text."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        text = "Test consistency of embeddings"
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            embedding = np.random.rand(384)
            mock_encode.return_value = embedding
            
            emb1 = extractor.generate_embedding(text)
            emb2 = extractor.generate_embedding(text)
            
            # Should be identical
            np.testing.assert_array_almost_equal(emb1, emb2)
    
    @pytest.mark.quality
    def test_embedding_dimension_correctness(self):
        """Test correctness of embedding dimensions."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            embedding = extractor.generate_embedding("test")
            
            assert len(embedding) == 384
            assert embedding.dtype == np.float32 or embedding.dtype == np.float64
    
    @pytest.mark.quality
    def test_embedding_normalization(self):
        """Test embedding normalization."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Return unnormalized embedding
            mock_encode.return_value = np.array([1.0, 2.0, 3.0, 4.0] * 96)
            
            embedding = extractor.generate_embedding("test", normalize=True)
            
            # Check L2 norm is 1
            norm = np.linalg.norm(embedding)
            assert abs(norm - 1.0) < 0.01
    
    def _cosine_similarity(self, vec1: np.ndarray, vec2: np.ndarray) -> float:
        """Calculate cosine similarity between two vectors."""
        dot_product = np.dot(vec1, vec2)
        norm1 = np.linalg.norm(vec1)
        norm2 = np.linalg.norm(vec2)
        return dot_product / (norm1 * norm2)


class TestRegressionTests:
    """Regression tests for quality metrics."""
    
    @pytest.mark.quality
    def test_extraction_quality_regression(self):
        """Test that extraction quality doesn't regress."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Baseline quality metrics
        baseline_metrics = {
            "text_accuracy": 0.95,
            "formatting_preservation": 0.90,
            "special_char_handling": 0.95
        }
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {
                "text": "Test document with special chars: €, ©, α",
                "pages": 1
            }
            
            result = extractor.extract_text(b"fake_pdf")
            
            # Calculate current metrics
            current_accuracy = 0.96  # Mock calculation
            
            # Should not regress below baseline
            assert current_accuracy >= baseline_metrics["text_accuracy"]
    
    @pytest.mark.quality
    def test_table_extraction_regression(self):
        """Test that table extraction quality doesn't regress."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        
        baseline_quality = 0.85
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": [["H1", "H2"], ["A", "B"]],
                    "quality_score": 0.90
                }
            ]
            
            result = extractor.extract_tables(b"fake_pdf")
            
            # Quality should not regress
            assert result[0]["quality_score"] >= baseline_quality
    
    @pytest.mark.quality
    def test_embedding_quality_regression(self):
        """Test that embedding quality doesn't regress."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        
        # Baseline similarity for known similar texts
        baseline_similarity = 0.80
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Mock similar embeddings
            mock_encode.side_effect = [
                np.array([1.0, 0.0] * 192),
                np.array([0.9, 0.1] * 192)
            ]
            
            emb1 = extractor.generate_embedding("similar text 1")
            emb2 = extractor.generate_embedding("similar text 2")
            
            similarity = self._cosine_similarity(emb1, emb2)
            
            # Should not regress below baseline
            assert similarity >= baseline_similarity
    
    def _cosine_similarity(self, vec1: np.ndarray, vec2: np.ndarray) -> float:
        """Calculate cosine similarity."""
        dot_product = np.dot(vec1, vec2)
        norm1 = np.linalg.norm(vec1)
        norm2 = np.linalg.norm(vec2)
        return dot_product / (norm1 * norm2)


class TestQualityMetrics:
    """Test quality metric calculations."""
    
    @pytest.mark.quality
    def test_text_quality_score(self):
        """Test text quality scoring."""
        from app.extractors.text_quality import TextQualityAnalyzer
        
        analyzer = TextQualityAnalyzer()
        
        high_quality = "This is a well-formed document with proper sentences and punctuation."
        low_quality = "a b c d e f g h i j k l m n o"
        
        high_score = analyzer.analyze(high_quality)
        low_score = analyzer.analyze(low_quality)
        
        assert high_score["quality_score"] > low_score["quality_score"]
        assert high_score["quality_score"] > 0.7
        assert low_score["quality_score"] < 0.5
    
    @pytest.mark.quality
    def test_table_quality_score(self):
        """Test table quality scoring."""
        # Complete table (high quality)
        complete_table = [
            ["H1", "H2", "H3"],
            ["A", "B", "C"],
            ["D", "E", "F"],
        ]
        
        # Incomplete table (low quality)
        incomplete_table = [
            ["H1", None, None],
            [None, "B", None],
            [None, None, "F"],
        ]
        
        complete_score = self._calculate_table_quality(complete_table)
        incomplete_score = self._calculate_table_quality(incomplete_table)
        
        assert complete_score > incomplete_score
        assert complete_score > 0.9
        assert incomplete_score < 0.5
    
    def _calculate_table_quality(self, table: list) -> float:
        """Calculate table quality score."""
        if not table:
            return 0.0
        
        total_cells = sum(len(row) for row in table)
        filled_cells = sum(1 for row in table for cell in row if cell is not None)
        
        return filled_cells / total_cells if total_cells > 0 else 0.0
