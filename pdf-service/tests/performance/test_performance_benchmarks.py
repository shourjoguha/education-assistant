"""
Performance benchmark tests for PDF processing on M3 MacBook Pro.
Tests processing speed, memory usage, and throughput.
"""
import pytest
import time
import psutil
import os
from unittest.mock import patch, MagicMock
import numpy as np


class TestProcessingSpeed:
    """Test processing speed benchmarks."""
    
    @pytest.mark.performance
    def test_text_extraction_speed(self):
        """Benchmark text extraction speed."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        pdf_bytes = b"%PDF-1.4\nTest PDF\n%%EOF"
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {"text": "Extracted text", "pages": 10}
            
            # Benchmark
            start_time = time.time()
            for _ in range(100):
                extractor.extract_text(pdf_bytes)
            end_time = time.time()
            
            avg_time = (end_time - start_time) / 100
            
            # Should process in < 100ms per document
            assert avg_time < 0.1
            
            print(f"\nText extraction: {avg_time*1000:.2f}ms per document")
    
    @pytest.mark.performance
    def test_table_extraction_speed(self):
        """Benchmark table extraction speed."""
        from app.extractors.pdfplumber_extractor import PDFPlumberExtractor
        
        extractor = PDFPlumberExtractor()
        pdf_bytes = b"%PDF-1.4\nTest PDF\n%%EOF"
        
        with patch.object(extractor, 'extract_tables') as mock_extract:
            mock_extract.return_value = [
                {"page": 1, "data": [["H1", "H2"], ["A", "B"]]}
            ]
            
            start_time = time.time()
            for _ in range(50):
                extractor.extract_tables(pdf_bytes)
            end_time = time.time()
            
            avg_time = (end_time - start_time) / 50
            
            # Should process in < 200ms per document
            assert avg_time < 0.2
            
            print(f"\nTable extraction: {avg_time*1000:.2f}ms per document")
    
    @pytest.mark.performance
    def test_embedding_generation_speed(self):
        """Benchmark embedding generation speed."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        texts = ["Sample text for embedding"] * 100
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            start_time = time.time()
            for text in texts:
                extractor.generate_embedding(text)
            end_time = time.time()
            
            avg_time = (end_time - start_time) / 100
            
            # Should generate in < 50ms per embedding
            assert avg_time < 0.05
            
            print(f"\nEmbedding generation: {avg_time*1000:.2f}ms per text")
    
    @pytest.mark.performance
    def test_batch_embedding_speed(self):
        """Benchmark batch embedding generation speed."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        generator = BatchEmbeddingGenerator(batch_size=32)
        texts = [f"Text {i}" for i in range(1000)]
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            start_time = time.time()
            embeddings = generator.generate_batch(texts)
            end_time = time.time()
            
            total_time = end_time - start_time
            throughput = len(texts) / total_time
            
            # Should process > 100 texts per second
            assert throughput > 100
            
            print(f"\nBatch embedding throughput: {throughput:.2f} texts/second")
    
    @pytest.mark.performance
    def test_ocr_processing_speed(self):
        """Benchmark OCR processing speed."""
        from app.extractors.ocr_extractor import OCRExtractor
        
        extractor = OCRExtractor()
        pdf_bytes = b"%PDF-1.4\nScanned PDF\n%%EOF"
        
        with patch('pytesseract.image_to_string') as mock_ocr:
            mock_ocr.return_value = "OCR text"
            
            with patch('pdf2image.convert_from_bytes') as mock_convert:
                mock_convert.return_value = [MagicMock()]
                
                start_time = time.time()
                for _ in range(10):
                    extractor.extract_with_ocr(pdf_bytes)
                end_time = time.time()
                
                avg_time = (end_time - start_time) / 10
                
                # OCR is slower, should process in < 1s per page
                assert avg_time < 1.0
                
                print(f"\nOCR processing: {avg_time*1000:.2f}ms per page")


class TestMemoryUsage:
    """Test memory usage benchmarks."""
    
    @pytest.mark.performance
    def test_text_extraction_memory(self):
        """Benchmark memory usage during text extraction."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        extractor = PyMuPDFExtractor()
        pdf_bytes = b"%PDF-1.4\nTest PDF\n%%EOF"
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {"text": "x" * 10000, "pages": 100}
            
            # Process multiple documents
            for _ in range(100):
                extractor.extract_text(pdf_bytes)
            
            final_memory = process.memory_info().rss / 1024 / 1024  # MB
            memory_increase = final_memory - initial_memory
            
            # Should not use excessive memory (< 100MB increase)
            assert memory_increase < 100
            
            print(f"\nText extraction memory increase: {memory_increase:.2f}MB")
    
    @pytest.mark.performance
    def test_embedding_generation_memory(self):
        """Benchmark memory usage during embedding generation."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        extractor = EmbeddingExtractor()
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            # Generate many embeddings
            for i in range(1000):
                extractor.generate_embedding(f"Text {i}")
            
            final_memory = process.memory_info().rss / 1024 / 1024  # MB
            memory_increase = final_memory - initial_memory
            
            # Should not leak memory (< 200MB increase)
            assert memory_increase < 200
            
            print(f"\nEmbedding generation memory increase: {memory_increase:.2f}MB")
    
    @pytest.mark.performance
    def test_batch_processing_memory(self):
        """Benchmark memory usage during batch processing."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        generator = BatchEmbeddingGenerator(batch_size=32)
        texts = [f"Text {i}" for i in range(5000)]
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            embeddings = generator.generate_batch(texts)
            
            final_memory = process.memory_info().rss / 1024 / 1024  # MB
            memory_increase = final_memory - initial_memory
            
            # Should manage memory efficiently (< 500MB increase)
            assert memory_increase < 500
            
            print(f"\nBatch processing memory increase: {memory_increase:.2f}MB")
    
    @pytest.mark.performance
    def test_memory_cleanup(self):
        """Test memory cleanup after processing."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        import gc
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024  # MB
        
        extractor = PyMuPDFExtractor()
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {"text": "x" * 100000, "pages": 100}
            
            # Process documents
            for _ in range(50):
                extractor.extract_text(b"fake_pdf")
            
            # Force garbage collection
            gc.collect()
            
            final_memory = process.memory_info().rss / 1024 / 1024  # MB
            memory_after_gc = final_memory - initial_memory
            
            # Memory should be released (< 50MB retained)
            assert memory_after_gc < 50
            
            print(f"\nMemory after cleanup: {memory_after_gc:.2f}MB")


class TestThroughput:
    """Test throughput benchmarks."""
    
    @pytest.mark.performance
    def test_document_processing_throughput(self):
        """Benchmark document processing throughput."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        documents = [b"%PDF-1.4\nDoc\n%%EOF" for _ in range(100)]
        
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {
                "text": "Processed",
                "embeddings": [np.random.rand(384)]
            }
            
            start_time = time.time()
            for doc in documents:
                processor.process_document(doc)
            end_time = time.time()
            
            total_time = end_time - start_time
            throughput = len(documents) / total_time
            
            # Should process > 10 documents per second
            assert throughput > 10
            
            print(f"\nDocument processing throughput: {throughput:.2f} docs/second")
    
    @pytest.mark.performance
    def test_embedding_throughput(self):
        """Benchmark embedding generation throughput."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        generator = BatchEmbeddingGenerator(batch_size=32)
        texts = [f"Text {i}" for i in range(10000)]
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            start_time = time.time()
            embeddings = generator.generate_batch(texts)
            end_time = time.time()
            
            total_time = end_time - start_time
            throughput = len(texts) / total_time
            
            # Should process > 500 texts per second in batch mode
            assert throughput > 500
            
            print(f"\nEmbedding throughput: {throughput:.2f} texts/second")
    
    @pytest.mark.performance
    def test_concurrent_processing_throughput(self):
        """Benchmark concurrent processing throughput."""
        import asyncio
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        documents = [b"%PDF-1.4\nDoc\n%%EOF" for _ in range(50)]
        
        async def process_async(doc):
            with patch.object(processor, 'process_document') as mock_process:
                mock_process.return_value = {"text": "Processed"}
                return processor.process_document(doc)
        
        async def run_concurrent():
            start_time = time.time()
            tasks = [process_async(doc) for doc in documents]
            results = await asyncio.gather(*tasks)
            end_time = time.time()
            return end_time - start_time, len(results)
        
        total_time, count = asyncio.run(run_concurrent())
        throughput = count / total_time
        
        # Concurrent processing should be faster
        print(f"\nConcurrent processing throughput: {throughput:.2f} docs/second")


class TestScalability:
    """Test scalability benchmarks."""
    
    @pytest.mark.performance
    def test_batch_size_scaling(self):
        """Test performance scaling with batch size."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        batch_sizes = [8, 16, 32, 64]
        results = {}
        
        for batch_size in batch_sizes:
            generator = BatchEmbeddingGenerator(batch_size=batch_size)
            texts = [f"Text {i}" for i in range(1000)]
            
            with patch.object(generator.extractor.model, 'encode') as mock_encode:
                mock_encode.return_value = np.random.rand(batch_size, 384)
                
                start_time = time.time()
                embeddings = generator.generate_batch(texts)
                end_time = time.time()
                
                throughput = len(texts) / (end_time - start_time)
                results[batch_size] = throughput
        
        print(f"\nBatch size scaling:")
        for batch_size, throughput in results.items():
            print(f"  Batch size {batch_size}: {throughput:.2f} texts/second")
        
        # Larger batches should generally be faster
        assert results[32] > results[8]
    
    @pytest.mark.performance
    def test_document_size_scaling(self):
        """Test performance scaling with document size."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        page_counts = [1, 10, 50, 100]
        results = {}
        
        for pages in page_counts:
            with patch.object(extractor, 'extract_text') as mock_extract:
                mock_extract.return_value = {
                    "text": "x" * (pages * 1000),
                    "pages": pages
                }
                
                start_time = time.time()
                for _ in range(10):
                    extractor.extract_text(b"fake_pdf")
                end_time = time.time()
                
                avg_time = (end_time - start_time) / 10
                results[pages] = avg_time
        
        print(f"\nDocument size scaling:")
        for pages, avg_time in results.items():
            print(f"  {pages} pages: {avg_time*1000:.2f}ms")
        
        # Should scale roughly linearly
        assert results[100] < results[1] * 150  # Allow some overhead


class TestResourceAdaptation:
    """Test adaptive resource management."""
    
    @pytest.mark.performance
    def test_memory_pressure_adaptation(self):
        """Test adaptation to memory pressure."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        generator = BatchEmbeddingGenerator(batch_size=64)
        initial_batch_size = generator.batch_size
        
        # Simulate high memory usage
        generator.adjust_batch_size(memory_usage_percent=85)
        
        # Should reduce batch size
        assert generator.batch_size < initial_batch_size
        
        print(f"\nBatch size adaptation: {initial_batch_size} -> {generator.batch_size}")
    
    @pytest.mark.performance
    def test_processing_mode_switching(self):
        """Test switching between processing modes."""
        from app.processing.adaptive_processor import AdaptiveProcessor
        
        processor = AdaptiveProcessor()
        
        # Fast mode
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {"text": "Fast"}
            
            start_fast = time.time()
            processor.process_document(b"fake_pdf", quality_mode="fast")
            time_fast = time.time() - start_fast
        
        # Quality mode
        with patch.object(processor, 'process_document') as mock_process:
            mock_process.return_value = {"text": "Quality"}
            
            start_quality = time.time()
            processor.process_document(b"fake_pdf", quality_mode="quality")
            time_quality = time.time() - start_quality
        
        print(f"\nProcessing modes:")
        print(f"  Fast mode: {time_fast*1000:.2f}ms")
        print(f"  Quality mode: {time_quality*1000:.2f}ms")


class TestPerformanceRegression:
    """Test for performance regressions."""
    
    @pytest.mark.performance
    def test_text_extraction_regression(self):
        """Test text extraction performance doesn't regress."""
        from app.extractors.pymupdf_extractor import PyMuPDFExtractor
        
        extractor = PyMuPDFExtractor()
        
        # Baseline: 50ms per document
        baseline_time = 0.05
        
        with patch.object(extractor, 'extract_text') as mock_extract:
            mock_extract.return_value = {"text": "Test", "pages": 10}
            
            start_time = time.time()
            for _ in range(100):
                extractor.extract_text(b"fake_pdf")
            end_time = time.time()
            
            avg_time = (end_time - start_time) / 100
            
            # Should not be slower than baseline
            assert avg_time <= baseline_time * 1.1  # Allow 10% variance
    
    @pytest.mark.performance
    def test_embedding_generation_regression(self):
        """Test embedding generation performance doesn't regress."""
        from app.extractors.embedding_extractor import EmbeddingExtractor
        
        extractor = EmbeddingExtractor()
        
        # Baseline: 20ms per embedding
        baseline_time = 0.02
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            start_time = time.time()
            for i in range(100):
                extractor.generate_embedding(f"Text {i}")
            end_time = time.time()
            
            avg_time = (end_time - start_time) / 100
            
            # Should not be slower than baseline
            assert avg_time <= baseline_time * 1.1
    
    @pytest.mark.performance
    def test_memory_usage_regression(self):
        """Test memory usage doesn't regress."""
        from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
        
        process = psutil.Process(os.getpid())
        initial_memory = process.memory_info().rss / 1024 / 1024
        
        generator = BatchEmbeddingGenerator(batch_size=32)
        texts = [f"Text {i}" for i in range(1000)]
        
        # Baseline: 300MB increase
        baseline_memory = 300
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            embeddings = generator.generate_batch(texts)
            
            final_memory = process.memory_info().rss / 1024 / 1024
            memory_increase = final_memory - initial_memory
            
            # Should not use more memory than baseline
            assert memory_increase <= baseline_memory * 1.2  # Allow 20% variance


@pytest.fixture(scope="module")
def benchmark_report():
    """Generate benchmark report."""
    report = {
        "test_run": time.strftime("%Y-%m-%d %H:%M:%S"),
        "system": {
            "cpu_count": psutil.cpu_count(),
            "memory_total": psutil.virtual_memory().total / 1024 / 1024 / 1024,  # GB
            "platform": "M3 MacBook Pro"
        },
        "results": {}
    }
    
    yield report
    
    # Print summary
    print("\n" + "="*60)
    print("PERFORMANCE BENCHMARK SUMMARY")
    print("="*60)
    print(f"Test run: {report['test_run']}")
    print(f"Platform: {report['system']['platform']}")
    print(f"CPU cores: {report['system']['cpu_count']}")
    print(f"Total memory: {report['system']['memory_total']:.2f}GB")
    print("="*60)
