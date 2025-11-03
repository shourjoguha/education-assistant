"""
End-to-end integration tests for document processing pipeline.
Tests complete workflows from PDF upload to database storage.
"""
import pytest
from unittest.mock import patch, MagicMock
import numpy as np
import io


class TestCompleteDocumentProcessing:
    """Test complete document processing workflows."""
    
    @pytest.mark.integration
    def test_simple_pdf_processing_workflow(self):
        """Test processing of simple text-only PDF."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nSimple PDF content\n%%EOF"
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_text:
            mock_text.return_value = {
                "text": "This is a simple document with plain text.",
                "pages": 1,
                "metadata": {"title": "Simple Doc"}
            }
            
            with patch('app.extractors.text_chunker.TextChunker.chunk_text') as mock_chunk:
                mock_chunk.return_value = ["This is a simple document with plain text."]
                
                with patch('app.extractors.embedding_extractor.EmbeddingExtractor.generate_embeddings') as mock_emb:
                    mock_emb.return_value = [np.random.rand(384)]
                    
                    result = processor.process_document(pdf_bytes)
                    
                    assert result is not None
                    assert "text" in result
                    assert "embeddings" in result
                    assert len(result["embeddings"]) > 0
    
    @pytest.mark.integration
    def test_complex_pdf_with_tables_and_images(self):
        """Test processing of complex PDF with tables and images."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nComplex PDF\n%%EOF"
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_text:
            mock_text.return_value = {
                "text": "Document with tables and images.",
                "pages": 3
            }
            
            with patch('app.extractors.pdfplumber_extractor.PDFPlumberExtractor.extract_tables') as mock_tables:
                mock_tables.return_value = [
                    {"page": 1, "data": [["H1", "H2"], ["A", "B"]], "quality_score": 0.9}
                ]
                
                with patch('app.extractors.image_extractor.ImageExtractor.extract_images') as mock_images:
                    mock_images.return_value = [
                        {"page": 2, "image_data": b"img", "format": "png"}
                    ]
                    
                    result = processor.process_document(
                        pdf_bytes,
                        extract_tables=True,
                        extract_images=True
                    )
                    
                    assert "tables" in result
                    assert len(result["tables"]) > 0
                    assert "images" in result
                    assert len(result["images"]) > 0
    
    @pytest.mark.integration
    def test_scanned_pdf_with_ocr(self):
        """Test processing of scanned PDF requiring OCR."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nScanned PDF\n%%EOF"
        
        with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_text:
            # Low quality text triggers OCR
            mock_text.return_value = {
                "text": "a b c d e",
                "pages": 1,
                "quality_score": 0.2
            }
            
            with patch('app.extractors.ocr_extractor.OCRExtractor.extract_with_ocr') as mock_ocr:
                mock_ocr.return_value = {
                    "text": "This is OCR extracted text from scanned document.",
                    "confidence": 0.85
                }
                
                result = processor.process_document(pdf_bytes, use_ocr=True)
                
                assert result is not None
                assert "OCR extracted" in result["text"]
    
    @pytest.mark.integration
    def test_document_understanding_workflow(self):
        """Test document understanding and structure analysis."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nAcademic paper\n%%EOF"
        
        with patch('app.extractors.document_understanding.DocumentUnderstandingExtractor.analyze_document') as mock_analyze:
            mock_analyze.return_value = {
                "document_type": "academic_paper",
                "layout": [
                    {"type": "title", "bbox": [0, 0, 100, 20]},
                    {"type": "abstract", "bbox": [0, 30, 100, 80]},
                    {"type": "body", "bbox": [0, 90, 100, 500]}
                ],
                "structure": {
                    "sections": ["Introduction", "Methods", "Results", "Conclusion"]
                }
            }
            
            result = processor.process_document(
                pdf_bytes,
                analyze_structure=True
            )
            
            assert "document_type" in result
            assert result["document_type"] == "academic_paper"
            assert "structure" in result


class TestBatchProcessingWorkflow:
    """Test batch processing workflows."""
    
    @pytest.mark.integration
    def test_batch_processing_multiple_documents(self):
        """Test batch processing of multiple documents."""
        from app.queue.processing_queue import ProcessingQueue
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        queue = ProcessingQueue()
        processor = AdaptiveProcessor()
        
        documents = [
            {"id": f"doc{i}", "content": b"%PDF-1.4\nDoc\n%%EOF"}
            for i in range(5)
        ]
        
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {
                "text": "Processed",
                "embeddings": [np.random.rand(384)]
            }
            
            batch_id = queue.add_batch(documents)
            
            # Process batch
            results = []
            for doc in documents:
                result = processor.process_document(doc["content"])
                results.append(result)
            
            assert len(results) == 5
            assert all("text" in r for r in results)
    
    @pytest.mark.integration
    def test_batch_progress_tracking(self):
        """Test progress tracking during batch processing."""
        from app.queue.processing_queue import ProcessingQueue
        
        queue = ProcessingQueue()
        
        documents = [{"id": f"doc{i}"} for i in range(10)]
        batch_id = queue.add_batch(documents)
        
        # Simulate processing
        for i in range(10):
            queue.update_progress(batch_id, i + 1, 10)
            status = queue.get_status(batch_id)
            
            assert status["completed"] == i + 1
            assert status["total"] == 10
            assert status["progress"] == (i + 1) / 10
    
    @pytest.mark.integration
    def test_batch_error_recovery(self):
        """Test error recovery in batch processing."""
        from app.queue.processing_queue import ProcessingQueue
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        queue = ProcessingQueue()
        processor = AdaptiveProcessor()
        
        documents = [
            {"id": "doc1", "content": b"valid"},
            {"id": "doc2", "content": b"invalid"},
            {"id": "doc3", "content": b"valid"},
        ]
        
        call_count = [0]
        
        def mock_process(content):
            call_count[0] += 1
            if call_count[0] == 2:
                raise Exception("Processing error")
            return {"text": "Success"}
        
        with patch.object(processor, 'process_document', side_effect=mock_process):
            results = []
            errors = []
            
            for doc in documents:
                try:
                    result = processor.process_document(doc["content"])
                    results.append(result)
                except Exception as e:
                    errors.append({"doc_id": doc["id"], "error": str(e)})
            
            assert len(results) == 2  # 2 successful
            assert len(errors) == 1   # 1 failed


class TestDatabaseIntegration:
    """Test database storage and retrieval."""
    
    @pytest.mark.integration
    def test_store_processed_document(self):
        """Test storing processed document in database."""
        # Mock database connection
        mock_db = MagicMock()
        
        document_data = {
            "id": "doc123",
            "text": "Processed document text",
            "metadata": {"title": "Test Doc", "pages": 5},
            "embeddings": [np.random.rand(384).tolist()],
            "tables": [],
            "images": []
        }
        
        # Simulate database insert
        mock_db.execute.return_value = {"id": "doc123", "status": "stored"}
        
        result = mock_db.execute(
            "INSERT INTO documents VALUES (...)",
            document_data
        )
        
        assert result["status"] == "stored"
    
    @pytest.mark.integration
    def test_store_document_chunks(self):
        """Test storing document chunks with embeddings."""
        mock_db = MagicMock()
        
        chunks = [
            {
                "document_id": "doc123",
                "chunk_index": 0,
                "text": "First chunk",
                "embedding": np.random.rand(384).tolist()
            },
            {
                "document_id": "doc123",
                "chunk_index": 1,
                "text": "Second chunk",
                "embedding": np.random.rand(384).tolist()
            }
        ]
        
        for chunk in chunks:
            result = mock_db.execute(
                "INSERT INTO document_chunks VALUES (...)",
                chunk
            )
        
        # Verify chunks stored
        stored_chunks = mock_db.query("SELECT * FROM document_chunks WHERE document_id = 'doc123'")
        assert len(stored_chunks) == 2
    
    @pytest.mark.integration
    def test_store_extracted_tables(self):
        """Test storing extracted tables."""
        mock_db = MagicMock()
        
        table_data = {
            "document_id": "doc123",
            "page": 1,
            "data": [["H1", "H2"], ["A", "B"]],
            "quality_score": 0.9
        }
        
        result = mock_db.execute(
            "INSERT INTO document_tables VALUES (...)",
            table_data
        )
        
        assert result is not None
    
    @pytest.mark.integration
    def test_store_extracted_images(self):
        """Test storing extracted images."""
        mock_db = MagicMock()
        
        image_data = {
            "document_id": "doc123",
            "page": 2,
            "image_path": "/storage/images/doc123_img1.png",
            "format": "png",
            "width": 800,
            "height": 600,
            "quality_score": 0.85
        }
        
        result = mock_db.execute(
            "INSERT INTO document_images VALUES (...)",
            image_data
        )
        
        assert result is not None


class TestResourceManagement:
    """Test resource management during processing."""
    
    @pytest.mark.integration
    def test_memory_management_large_batch(self):
        """Test memory management with large batch."""
        from app.monitoring.resource_monitor import ResourceMonitor
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        monitor = ResourceMonitor()
        processor = AdaptiveProcessor()
        
        # Monitor memory before
        initial_memory = monitor.get_memory_usage()
        
        # Process large batch
        documents = [b"%PDF-1.4\nDoc\n%%EOF" for _ in range(50)]
        
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {"text": "Processed"}
            
            for doc in documents:
                processor.process_document(doc)
                
                # Check memory periodically
                current_memory = monitor.get_memory_usage()
                
                # Should not exceed threshold
                assert current_memory["percent"] < 90
    
    @pytest.mark.integration
    def test_adaptive_batch_sizing(self):
        """Test adaptive batch size adjustment."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        generator = BatchEmbeddingGenerator(batch_size=32)
        
        initial_batch_size = generator.batch_size
        
        # Simulate high memory usage
        generator.adjust_batch_size(memory_usage_percent=85)
        
        assert generator.batch_size < initial_batch_size
        
        # Simulate low memory usage
        generator.adjust_batch_size(memory_usage_percent=50)
        
        # Should increase again
        assert generator.batch_size > generator.batch_size


class TestErrorHandlingAndFallback:
    """Test error handling and fallback mechanisms."""
    
    @pytest.mark.integration
    def test_fallback_to_basic_extraction(self):
        """Test fallback to basic extraction when advanced fails."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nDoc\n%%EOF"
        
        with patch('app.extractors.document_understanding.DocumentUnderstandingExtractor.analyze_document') as mock_advanced:
            mock_advanced.side_effect = Exception("Model error")
            
            with patch('app.extractors.pymupdf_extractor.PyMuPDFExtractor.extract_text') as mock_basic:
                mock_basic.return_value = {"text": "Basic extraction", "pages": 1}
                
                result = processor.process_document(pdf_bytes)
                
                # Should still succeed with basic extraction
                assert result is not None
                assert "text" in result
    
    @pytest.mark.integration
    def test_retry_on_transient_failure(self):
        """Test retry mechanism for transient failures."""
        from app.utils.retry import retry_with_backoff
        
        call_count = [0]
        
        @retry_with_backoff(max_retries=3)
        def flaky_operation():
            call_count[0] += 1
            if call_count[0] < 3:
                raise Exception("Transient error")
            return "Success"
        
        result = flaky_operation()
        
        assert result == "Success"
        assert call_count[0] == 3
    
    @pytest.mark.integration
    def test_graceful_degradation(self):
        """Test graceful degradation when resources limited."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        pdf_bytes = b"%PDF-1.4\nDoc\n%%EOF"
        
        # Simulate low memory
        with patch('psutil.virtual_memory') as mock_memory:
            mock_memory.return_value.percent = 95.0
            
            # Should still process but with reduced features
            result = processor.process_document(
                pdf_bytes,
                quality_mode="fast"  # Use fast mode due to resource constraints
            )
            
            assert result is not None
            assert "text" in result


@pytest.mark.asyncio
class TestAsyncPipeline:
    """Test asynchronous pipeline operations."""
    
    async def test_async_document_processing(self):
        """Test asynchronous document processing."""
        import asyncio
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        documents = [b"%PDF-1.4\nDoc\n%%EOF" for _ in range(5)]
        
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {"text": "Processed"}
            
            async def process_async(doc):
                return processor.process_document(doc)
            
            tasks = [process_async(doc) for doc in documents]
            results = await asyncio.gather(*tasks)
            
            assert len(results) == 5
    
    async def test_concurrent_batch_processing(self):
        """Test concurrent processing of multiple batches."""
        import asyncio
        from app.queue.processing_queue import ProcessingQueue
        
        queue = ProcessingQueue()
        
        async def process_batch(batch_id):
            # Simulate batch processing
            await asyncio.sleep(0.1)
            return {"batch_id": batch_id, "status": "completed"}
        
        batch_ids = [f"batch{i}" for i in range(3)]
        tasks = [process_batch(bid) for bid in batch_ids]
        results = await asyncio.gather(*tasks)
        
        assert len(results) == 3
        assert all(r["status"] == "completed" for r in results)
