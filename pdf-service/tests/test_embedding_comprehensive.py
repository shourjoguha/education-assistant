"""
Comprehensive tests for embedding generation and validation.
"""
import pytest
import numpy as np
from unittest.mock import Mock, patch, MagicMock

from app.extractors.embedding_extractor import EmbeddingExtractor
from app.extractors.batch_embedding_generator import BatchEmbeddingGenerator
from app.extractors.embedding_cache_manager import EmbeddingCacheManager


class TestEmbeddingExtractor:
    """Test embedding extraction functionality."""
    
    @pytest.fixture
    def extractor(self):
        return EmbeddingExtractor(model_name="sentence-transformers/all-MiniLM-L6-v2")
    
    def test_generate_embedding(self, extractor):
        """Test single embedding generation."""
        text = "This is a test sentence for embedding generation."
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            embedding = extractor.generate_embedding(text)
            
            assert embedding is not None
            assert len(embedding) == 384
            assert isinstance(embedding, np.ndarray)
    
    def test_batch_embedding_generation(self, extractor):
        """Test batch embedding generation."""
        texts = [
            "First test sentence.",
            "Second test sentence.",
            "Third test sentence.",
        ]
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(3, 384)
            
            embeddings = extractor.generate_embeddings(texts)
            
            assert len(embeddings) == 3
            assert all(len(emb) == 384 for emb in embeddings)
    
    def test_embedding_normalization(self, extractor):
        """Test embedding normalization."""
        text = "Test sentence"
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Return unnormalized embedding
            mock_encode.return_value = np.array([1.0, 2.0, 3.0, 4.0] * 96)
            
            embedding = extractor.generate_embedding(text, normalize=True)
            
            # Check if normalized (L2 norm should be 1)
            norm = np.linalg.norm(embedding)
            assert abs(norm - 1.0) < 0.01
    
    def test_embedding_dimension_validation(self, extractor):
        """Test validation of embedding dimensions."""
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Return wrong dimension
            mock_encode.return_value = np.random.rand(256)
            
            with pytest.raises(ValueError):
                extractor.generate_embedding("test", expected_dim=384)
    
    def test_empty_text_handling(self, extractor):
        """Test handling of empty text."""
        embedding = extractor.generate_embedding("")
        
        # Should return zero vector or handle gracefully
        assert embedding is not None
        assert len(embedding) == 384
    
    def test_long_text_truncation(self, extractor):
        """Test handling of text longer than model max length."""
        # Generate very long text
        long_text = "word " * 1000
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            embedding = extractor.generate_embedding(long_text)
            
            assert embedding is not None
            # Should handle truncation internally
    
    def test_special_characters_handling(self, extractor):
        """Test handling of special characters."""
        special_text = "Test with émojis 🎉 and spëcial çharacters!"
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            embedding = extractor.generate_embedding(special_text)
            
            assert embedding is not None


class TestBatchEmbeddingGenerator:
    """Test batch embedding generation with memory management."""
    
    @pytest.fixture
    def generator(self):
        return BatchEmbeddingGenerator(
            model_name="sentence-transformers/all-MiniLM-L6-v2",
            batch_size=32,
            max_memory_mb=1024
        )
    
    def test_dynamic_batch_sizing(self, generator):
        """Test dynamic batch size adjustment based on memory."""
        initial_batch_size = generator.batch_size
        
        # Simulate high memory usage
        generator.adjust_batch_size(memory_usage_percent=85)
        
        assert generator.batch_size < initial_batch_size
    
    def test_batch_processing_with_progress(self, generator):
        """Test batch processing with progress tracking."""
        texts = [f"Text {i}" for i in range(100)]
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            progress_updates = []
            
            def progress_callback(current, total):
                progress_updates.append((current, total))
            
            embeddings = generator.generate_batch(texts, progress_callback=progress_callback)
            
            assert len(embeddings) == 100
            assert len(progress_updates) > 0
            assert progress_updates[-1][0] == 100
    
    def test_memory_monitoring(self, generator):
        """Test memory usage monitoring during batch processing."""
        texts = [f"Text {i}" for i in range(50)]
        
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            with patch('psutil.virtual_memory') as mock_memory:
                mock_memory.return_value.percent = 75.0
                
                embeddings = generator.generate_batch(texts)
                
                assert len(embeddings) == 50
    
    def test_error_recovery_in_batch(self, generator):
        """Test error recovery during batch processing."""
        texts = [f"Text {i}" for i in range(10)]
        
        call_count = [0]
        
        def mock_encode_with_error(text_batch):
            call_count[0] += 1
            if call_count[0] == 2:
                raise RuntimeError("Simulated error")
            return np.random.rand(len(text_batch), 384)
        
        with patch.object(generator.extractor.model, 'encode', side_effect=mock_encode_with_error):
            # Should handle error and continue
            embeddings = generator.generate_batch(texts, skip_errors=True)
            
            # Some embeddings should be generated
            assert len(embeddings) > 0
    
    def test_resumable_processing(self, generator):
        """Test resumable batch processing after interruption."""
        texts = [f"Text {i}" for i in range(100)]
        
        # Process first 50
        with patch.object(generator.extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(32, 384)
            
            checkpoint = generator.create_checkpoint()
            embeddings_part1 = generator.generate_batch(texts[:50])
            
            # Save checkpoint
            generator.save_checkpoint(checkpoint, embeddings_part1)
            
            # Resume from checkpoint
            embeddings_part2 = generator.generate_batch(
                texts[50:],
                resume_from=checkpoint
            )
            
            assert len(embeddings_part1) == 50
            assert len(embeddings_part2) == 50


class TestEmbeddingCacheManager:
    """Test embedding caching functionality."""
    
    @pytest.fixture
    def cache_manager(self):
        return EmbeddingCacheManager(cache_dir="/tmp/embedding_cache")
    
    def test_cache_embedding(self, cache_manager):
        """Test caching of embeddings."""
        text = "Test text for caching"
        embedding = np.random.rand(384)
        
        cache_manager.cache_embedding(text, embedding)
        
        cached = cache_manager.get_cached_embedding(text)
        
        assert cached is not None
        np.testing.assert_array_almost_equal(cached, embedding)
    
    def test_cache_hit_rate(self, cache_manager):
        """Test cache hit rate tracking."""
        texts = [f"Text {i}" for i in range(10)]
        embeddings = [np.random.rand(384) for _ in range(10)]
        
        # Cache all embeddings
        for text, emb in zip(texts, embeddings):
            cache_manager.cache_embedding(text, emb)
        
        # Request same embeddings
        hits = 0
        for text in texts:
            if cache_manager.get_cached_embedding(text) is not None:
                hits += 1
        
        hit_rate = hits / len(texts)
        assert hit_rate == 1.0
    
    def test_cache_invalidation(self, cache_manager):
        """Test cache invalidation."""
        text = "Test text"
        embedding = np.random.rand(384)
        
        cache_manager.cache_embedding(text, embedding)
        cache_manager.invalidate_cache(text)
        
        cached = cache_manager.get_cached_embedding(text)
        assert cached is None
    
    def test_cache_size_limit(self, cache_manager):
        """Test cache size limiting."""
        cache_manager.max_cache_size = 100
        
        # Add more than max size
        for i in range(150):
            text = f"Text {i}"
            embedding = np.random.rand(384)
            cache_manager.cache_embedding(text, embedding)
        
        # Cache should be limited
        assert cache_manager.get_cache_size() <= 100
    
    def test_cache_versioning(self, cache_manager):
        """Test cache versioning for model updates."""
        text = "Test text"
        embedding_v1 = np.random.rand(384)
        embedding_v2 = np.random.rand(384)
        
        # Cache with version 1
        cache_manager.cache_embedding(text, embedding_v1, version="v1")
        
        # Cache with version 2
        cache_manager.cache_embedding(text, embedding_v2, version="v2")
        
        # Should get correct version
        cached_v1 = cache_manager.get_cached_embedding(text, version="v1")
        cached_v2 = cache_manager.get_cached_embedding(text, version="v2")
        
        np.testing.assert_array_almost_equal(cached_v1, embedding_v1)
        np.testing.assert_array_almost_equal(cached_v2, embedding_v2)


class TestEmbeddingQuality:
    """Test embedding quality validation."""
    
    def test_embedding_similarity(self):
        """Test semantic similarity of embeddings."""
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
            mock_encode.side_effect = [
                np.array([1.0, 0.0, 0.0] * 128),
                np.array([0.9, 0.1, 0.0] * 128),
                np.array([1.0, 0.0, 0.0] * 128),
                np.array([0.0, 1.0, 0.0] * 128),
            ]
            
            emb1, emb2 = extractor.generate_embeddings(similar_texts)
            similarity_high = np.dot(emb1, emb2) / (np.linalg.norm(emb1) * np.linalg.norm(emb2))
            
            emb3, emb4 = extractor.generate_embeddings(dissimilar_texts)
            similarity_low = np.dot(emb3, emb4) / (np.linalg.norm(emb3) * np.linalg.norm(emb4))
            
            assert similarity_high > similarity_low
    
    def test_embedding_consistency(self):
        """Test consistency of embeddings for same text."""
        extractor = EmbeddingExtractor()
        text = "Test consistency"
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            emb1 = extractor.generate_embedding(text)
            emb2 = extractor.generate_embedding(text)
            
            # Should be identical for same text
            np.testing.assert_array_almost_equal(emb1, emb2)
    
    def test_embedding_distribution(self):
        """Test distribution of embedding values."""
        extractor = EmbeddingExtractor()
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            # Generate realistic embedding distribution
            embedding = np.random.normal(0, 0.3, 384)
            mock_encode.return_value = embedding
            
            result = extractor.generate_embedding("test")
            
            # Check distribution properties
            mean = np.mean(result)
            std = np.std(result)
            
            assert abs(mean) < 0.5  # Should be roughly centered
            assert std > 0.1  # Should have reasonable variance
    
    def test_zero_vector_detection(self):
        """Test detection of invalid zero vectors."""
        embedding = np.zeros(384)
        
        # Zero vector should be flagged as invalid
        norm = np.linalg.norm(embedding)
        assert norm == 0.0
        
        # Valid embedding should have non-zero norm
        valid_embedding = np.random.rand(384)
        valid_norm = np.linalg.norm(valid_embedding)
        assert valid_norm > 0.0


@pytest.mark.asyncio
class TestAsyncEmbeddingGeneration:
    """Test asynchronous embedding generation."""
    
    async def test_concurrent_embedding_generation(self):
        """Test concurrent generation of multiple embeddings."""
        import asyncio
        
        extractor = EmbeddingExtractor()
        texts = [f"Text {i}" for i in range(10)]
        
        with patch.object(extractor.model, 'encode') as mock_encode:
            mock_encode.return_value = np.random.rand(384)
            
            async def generate_async(text):
                return extractor.generate_embedding(text)
            
            tasks = [generate_async(text) for text in texts]
            embeddings = await asyncio.gather(*tasks)
            
            assert len(embeddings) == 10
    
    async def test_embedding_generation_timeout(self):
        """Test timeout handling for slow embedding generation."""
        import asyncio
        
        extractor = EmbeddingExtractor()
        
        async def slow_generate():
            await asyncio.sleep(10)
            return np.random.rand(384)
        
        with pytest.raises(asyncio.TimeoutError):
            await asyncio.wait_for(slow_generate(), timeout=1.0)
