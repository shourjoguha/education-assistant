"""Tests for document understanding models"""

import pytest
from pathlib import Path
from PIL import Image
import numpy as np

from app.extractors.document_understanding import (
    LayoutLMv3Model,
    DonutModel,
    DocumentModelType,
    create_document_model,
    DocumentLayout,
    ExtractedEntity
)


class TestDocumentUnderstandingModels:
    """Test document understanding model functionality"""
    
    def test_model_type_detection(self):
        """Test model type detection from name"""
        layoutlm_model = LayoutLMv3Model("microsoft/layoutlmv3-base")
        assert layoutlm_model.model_type == DocumentModelType.LAYOUTLMV3
        
        donut_model = DonutModel("naver-clova-ix/donut-base")
        assert donut_model.model_type == DocumentModelType.DONUT
    
    def test_create_document_model_layoutlmv3(self):
        """Test factory function creates LayoutLMv3 model"""
        model = create_document_model("microsoft/layoutlmv3-base", device="cpu")
        assert isinstance(model, LayoutLMv3Model)
        assert model.device == "cpu"
    
    def test_create_document_model_donut(self):
        """Test factory function creates Donut model"""
        model = create_document_model("naver-clova-ix/donut-base", device="cpu")
        assert isinstance(model, DonutModel)
        assert model.device == "cpu"
    
    def test_create_document_model_none(self):
        """Test factory function returns None when disabled"""
        model = create_document_model("none")
        assert model is None
    
    @pytest.mark.slow
    def test_layoutlmv3_model_loading(self):
        """Test LayoutLMv3 model can be loaded"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        
        # Load model
        model.load()
        
        assert model.model is not None
        assert model.processor is not None
        assert len(model.label_map) > 0
        
        # Unload model
        model.unload()
        
        assert model.model is None
        assert model.processor is None
    
    @pytest.mark.slow
    def test_layoutlmv3_layout_analysis(self):
        """Test LayoutLMv3 layout analysis"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        model.load()
        
        # Create dummy image
        dummy_image = Image.new('RGB', (800, 1000), color='white')
        
        try:
            # Analyze layout
            layout = model.analyze_layout(dummy_image)
            
            assert isinstance(layout, DocumentLayout)
            assert layout.page_number == 0
            assert isinstance(layout.sections, list)
            assert isinstance(layout.reading_order, list)
            assert isinstance(layout.visual_elements, list)
            assert isinstance(layout.bounding_boxes, list)
            assert 0 <= layout.confidence <= 1
            
        finally:
            model.unload()
    
    @pytest.mark.slow
    def test_layoutlmv3_entity_extraction(self):
        """Test LayoutLMv3 entity extraction"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        model.load()
        
        # Create dummy image
        dummy_image = Image.new('RGB', (800, 1000), color='white')
        
        try:
            # Extract entities
            entities = model.extract_entities(dummy_image, text="Sample text")
            
            assert isinstance(entities, list)
            # May be empty for dummy image, but should not error
            
            for entity in entities:
                assert isinstance(entity, ExtractedEntity)
                assert entity.entity_type
                assert 0 <= entity.confidence <= 1
            
        finally:
            model.unload()
    
    def test_document_layout_structure(self):
        """Test DocumentLayout data structure"""
        layout = DocumentLayout(
            page_number=1,
            sections=[{"type": "heading", "text": "Title"}],
            reading_order=[0, 1, 2],
            visual_elements=[{"type": "figure", "bbox": [0, 0, 100, 100]}],
            bounding_boxes=[{"token_idx": 0, "bbox": [10, 10, 50, 20]}],
            confidence=0.95
        )
        
        assert layout.page_number == 1
        assert len(layout.sections) == 1
        assert len(layout.reading_order) == 3
        assert len(layout.visual_elements) == 1
        assert len(layout.bounding_boxes) == 1
        assert layout.confidence == 0.95
    
    def test_extracted_entity_structure(self):
        """Test ExtractedEntity data structure"""
        entity = ExtractedEntity(
            entity_type="concept",
            text="Machine Learning",
            confidence=0.92,
            bbox=(10, 20, 100, 40),
            page=1
        )
        
        assert entity.entity_type == "concept"
        assert entity.text == "Machine Learning"
        assert entity.confidence == 0.92
        assert entity.bbox == (10, 20, 100, 40)
        assert entity.page == 1
    
    def test_model_unload_clears_memory(self):
        """Test that unloading model clears references"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        
        # Initially not loaded
        assert model.model is None
        assert model.processor is None
        
        # After unload (even without loading), should still be None
        model.unload()
        assert model.model is None
        assert model.processor is None


class TestModelFactory:
    """Test model factory function"""
    
    def test_factory_with_explicit_model(self):
        """Test factory with explicit model name"""
        model = create_document_model("microsoft/layoutlmv3-base", device="cpu")
        assert model is not None
        assert isinstance(model, LayoutLMv3Model)
    
    def test_factory_with_none(self):
        """Test factory returns None when disabled"""
        model = create_document_model("none")
        assert model is None
        
        model = create_document_model(None)
        # Depends on settings, but should handle gracefully
        assert model is None or isinstance(model, (LayoutLMv3Model, DonutModel))
    
    def test_factory_device_selection(self):
        """Test factory selects appropriate device"""
        model = create_document_model("microsoft/layoutlmv3-base", device="cpu")
        assert model.device == "cpu"


@pytest.mark.integration
class TestDocumentUnderstandingIntegration:
    """Integration tests with real PDFs"""
    
    @pytest.fixture
    def sample_pdf_path(self):
        """Get path to sample PDF"""
        pdf_path = Path("document repo/design-patterns-en.pdf")
        if not pdf_path.exists():
            pytest.skip("Sample PDF not found")
        return pdf_path
    
    @pytest.mark.slow
    def test_full_pipeline_with_layoutlmv3(self, sample_pdf_path):
        """Test full pipeline with LayoutLMv3"""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        # Extract text from PDF
        extractor = PyMuPDFExtractor()
        doc_info = extractor.extract_text(str(sample_pdf_path))
        
        assert len(doc_info.pages) > 0
        
        # Create document understanding model
        model = create_document_model("microsoft/layoutlmv3-base", device="cpu")
        
        if model is None:
            pytest.skip("Document model disabled")
        
        try:
            model.load()
            
            # For first page, analyze layout
            # Note: Would need to convert PDF page to image
            # This is a simplified test
            
            assert model.model is not None
            assert model.processor is not None
            
        finally:
            if model:
                model.unload()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
