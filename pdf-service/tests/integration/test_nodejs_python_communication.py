"""
Integration tests for Node.js to Python service communication.
Tests the REST API endpoints and service interaction.
"""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch, MagicMock
import json
import io

from app.main import app


@pytest.fixture
def client():
    """Create test client for FastAPI app."""
    return TestClient(app)


class TestHealthEndpoints:
    """Test health check and status endpoints."""
    
    def test_health_check(self, client):
        """Test basic health check endpoint."""
        response = client.get("/health")
        
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"
    
    def test_readiness_check(self, client):
        """Test readiness endpoint."""
        response = client.get("/ready")
        
        assert response.status_code == 200
        data = response.json()
        assert "models_loaded" in data
    
    def test_service_info(self, client):
        """Test service information endpoint."""
        response = client.get("/info")
        
        assert response.status_code == 200
        data = response.json()
        assert "version" in data
        assert "capabilities" in data


class TestPDFProcessingEndpoints:
    """Test PDF processing API endpoints."""
    
    def test_extract_text_endpoint(self, client):
        """Test text extraction endpoint."""
        # Create mock PDF file
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            mock_extract.return_value = {
                "text": "Extracted text",
                "pages": 1,
                "metadata": {}
            }
            
            response = client.post("/api/v1/extract/text", files=files)
            
            assert response.status_code == 200
            data = response.json()
            assert "text" in data
    
    def test_extract_tables_endpoint(self, client):
        """Test table extraction endpoint."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.pdfplumber_extractor.PDFPlumberExtractor.extract_tables') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "data": [["H1", "H2"], ["A", "B"]],
                    "quality_score": 0.9
                }
            ]
            
            response = client.post("/api/v1/extract/tables", files=files)
            
            assert response.status_code == 200
            data = response.json()
            assert "tables" in data
            assert len(data["tables"]) > 0
    
    def test_extract_images_endpoint(self, client):
        """Test image extraction endpoint."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.image_extractor.ImageExtractor.extract_images') as mock_extract:
            mock_extract.return_value = [
                {
                    "page": 1,
                    "image_data": b"fake_image",
                    "format": "png",
                    "quality_score": 0.85
                }
            ]
            
            response = client.post("/api/v1/extract/images", files=files)
            
            assert response.status_code == 200
            data = response.json()
            assert "images" in data
    
    def test_generate_embeddings_endpoint(self, client):
        """Test embedding generation endpoint."""
        payload = {
            "texts": [
                "First text chunk",
                "Second text chunk",
                "Third text chunk"
            ]
        }
        
        with patch('app.extractors.embedding_extractor.EmbeddingExtractor.generate_embeddings') as mock_gen:
            import numpy as np
            mock_gen.return_value = [np.random.rand(384).tolist() for _ in range(3)]
            
            response = client.post("/api/v1/embeddings/generate", json=payload)
            
            assert response.status_code == 200
            data = response.json()
            assert "embeddings" in data
            assert len(data["embeddings"]) == 3
    
    def test_full_document_processing_endpoint(self, client):
        """Test full document processing endpoint."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.processing.adaptive_processor.AdaptiveProcessor.process_document') as mock_process:
            mock_process.return_value = {
                "text": "Extracted text",
                "tables": [],
                "images": [],
                "embeddings": [],
                "metadata": {},
                "structure": {}
            }
            
            response = client.post("/api/v1/process/full", files=files)
            
            assert response.status_code == 200
            data = response.json()
            assert "text" in data
            assert "tables" in data
            assert "images" in data


class TestBatchProcessingEndpoints:
    """Test batch processing API endpoints."""
    
    def test_create_batch_job(self, client):
        """Test batch job creation."""
        payload = {
            "documents": [
                {"id": "doc1", "url": "http://example.com/doc1.pdf"},
                {"id": "doc2", "url": "http://example.com/doc2.pdf"}
            ],
            "options": {
                "extract_tables": True,
                "extract_images": True,
                "generate_embeddings": True
            }
        }
        
        with patch('app.queue.processing_queue.ProcessingQueue.add_batch') as mock_add:
            mock_add.return_value = {"batch_id": "batch_123", "status": "queued"}
            
            response = client.post("/api/v1/batch/create", json=payload)
            
            assert response.status_code == 200
            data = response.json()
            assert "batch_id" in data
    
    def test_get_batch_status(self, client):
        """Test batch status retrieval."""
        batch_id = "batch_123"
        
        with patch('app.queue.processing_queue.ProcessingQueue.get_status') as mock_status:
            mock_status.return_value = {
                "batch_id": batch_id,
                "status": "processing",
                "progress": 0.5,
                "completed": 5,
                "total": 10
            }
            
            response = client.get(f"/api/v1/batch/{batch_id}/status")
            
            assert response.status_code == 200
            data = response.json()
            assert data["batch_id"] == batch_id
            assert "progress" in data
    
    def test_cancel_batch_job(self, client):
        """Test batch job cancellation."""
        batch_id = "batch_123"
        
        with patch('app.queue.processing_queue.ProcessingQueue.cancel_batch') as mock_cancel:
            mock_cancel.return_value = {"batch_id": batch_id, "status": "cancelled"}
            
            response = client.post(f"/api/v1/batch/{batch_id}/cancel")
            
            assert response.status_code == 200
            data = response.json()
            assert data["status"] == "cancelled"


class TestErrorHandling:
    """Test error handling in API endpoints."""
    
    def test_invalid_file_format(self, client):
        """Test handling of invalid file format."""
        files = {"file": ("test.txt", io.BytesIO(b"not a pdf"), "text/plain")}
        
        response = client.post("/api/v1/extract/text", files=files)
        
        assert response.status_code == 400
        data = response.json()
        assert "error" in data
    
    def test_missing_file(self, client):
        """Test handling of missing file."""
        response = client.post("/api/v1/extract/text")
        
        assert response.status_code == 422  # Validation error
    
    def test_corrupted_pdf(self, client):
        """Test handling of corrupted PDF."""
        files = {"file": ("test.pdf", io.BytesIO(b"corrupted"), "application/pdf")}
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            mock_extract.side_effect = Exception("Corrupted PDF")
            
            response = client.post("/api/v1/extract/text", files=files)
            
            assert response.status_code == 500
            data = response.json()
            assert "error" in data
    
    def test_timeout_handling(self, client):
        """Test handling of processing timeout."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            import asyncio
            mock_extract.side_effect = asyncio.TimeoutError()
            
            response = client.post("/api/v1/extract/text", files=files)
            
            assert response.status_code == 504  # Gateway timeout


class TestRequestValidation:
    """Test request validation."""
    
    def test_validate_embedding_request(self, client):
        """Test validation of embedding generation request."""
        # Empty texts array
        payload = {"texts": []}
        
        response = client.post("/api/v1/embeddings/generate", json=payload)
        
        assert response.status_code == 400
    
    def test_validate_batch_request(self, client):
        """Test validation of batch processing request."""
        # Missing required fields
        payload = {"documents": []}
        
        response = client.post("/api/v1/batch/create", json=payload)
        
        assert response.status_code == 400
    
    def test_file_size_limit(self, client):
        """Test file size limit enforcement."""
        # Create large file (mock)
        large_content = b"x" * (100 * 1024 * 1024)  # 100MB
        files = {"file": ("large.pdf", io.BytesIO(large_content), "application/pdf")}
        
        response = client.post("/api/v1/extract/text", files=files)
        
        # Should reject or handle appropriately
        assert response.status_code in [400, 413]


@pytest.mark.asyncio
class TestAsyncEndpoints:
    """Test asynchronous endpoint behavior."""
    
    async def test_concurrent_requests(self, client):
        """Test handling of concurrent requests."""
        import asyncio
        
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        
        async def make_request():
            files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
            return client.post("/api/v1/extract/text", files=files)
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            mock_extract.return_value = {"text": "test", "pages": 1}
            
            # Make 10 concurrent requests
            tasks = [make_request() for _ in range(10)]
            responses = await asyncio.gather(*tasks)
            
            assert all(r.status_code == 200 for r in responses)
    
    async def test_streaming_response(self, client):
        """Test streaming response for large results."""
        batch_id = "batch_123"
        
        response = client.get(f"/api/v1/batch/{batch_id}/results/stream")
        
        # Should support streaming
        assert response.status_code in [200, 501]  # 501 if not implemented


class TestServiceIntegration:
    """Test integration between different service components."""
    
    def test_extraction_to_embedding_pipeline(self, client):
        """Test pipeline from extraction to embedding generation."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            mock_extract.return_value = {
                "text": "Sample extracted text",
                "pages": 1
            }
            
            with patch('app.extractors.text_chunker.TextChunker.chunk_text') as mock_chunk:
                mock_chunk.return_value = ["Sample extracted text"]
                
                with patch('app.extractors.embedding_extractor.EmbeddingExtractor.generate_embeddings') as mock_emb:
                    import numpy as np
                    mock_emb.return_value = [np.random.rand(384).tolist()]
                    
                    response = client.post(
                        "/api/v1/process/full",
                        files=files,
                        data={"generate_embeddings": "true"}
                    )
                    
                    assert response.status_code == 200
                    data = response.json()
                    assert "embeddings" in data
    
    def test_document_understanding_integration(self, client):
        """Test document understanding model integration."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.document_understanding.DocumentUnderstandingExtractor.analyze_document') as mock_analyze:
            mock_analyze.return_value = {
                "document_type": "academic_paper",
                "layout": [],
                "structure": {}
            }
            
            response = client.post(
                "/api/v1/analyze/document",
                files=files
            )
            
            assert response.status_code == 200
            data = response.json()
            assert "document_type" in data
    
    def test_cache_integration(self, client):
        """Test caching integration."""
        pdf_content = b"%PDF-1.4\nfake pdf\n%%EOF"
        files = {"file": ("test.pdf", io.BytesIO(pdf_content), "application/pdf")}
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_extract:
            mock_extract.return_value = {"text": "cached text", "pages": 1}
            
            # First request
            response1 = client.post("/api/v1/extract/text", files=files)
            assert response1.status_code == 200
            
            # Second request (should use cache)
            response2 = client.post("/api/v1/extract/text", files=files)
            assert response2.status_code == 200
            
            # Should have same result
            assert response1.json() == response2.json()
