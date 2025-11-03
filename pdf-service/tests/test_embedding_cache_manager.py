"""Tests for embedding cache manager"""

import pytest
import tempfile
import shutil
from pathlib import Path
import numpy as np
import time

from app.extractors.embedding_cache_manager import (
    EmbeddingCacheManager,
    EmbeddingMetadata
)


@pytest.fixture
def temp_cache_dir():
    """Create temporary cache directory"""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir)


@pytest.fixture
def cache_manager(temp_cache_dir):
    """Create cache manager instance"""
    return EmbeddingCacheManager(
        cache_dir=temp_cache_dir,
        model_name="test-model",
        model_version="1.0",
        enable_validation=True
    )


@pytest.fixture
def sample_embedding():
    """Create sample embedding"""
    embedding = np.random.randn(384)
    # Normalize
    embedding = embedding / np.linalg.norm(embedding)
    return embedding


class TestEmbeddingCacheManager:
    """Test embedding cache management"""
    
    def test_initialization(self, cache_manager):
        """Test cache manager initialization"""
        assert cache_manager.cache_dir.exists()
        assert cache_manager.embeddings_dir.exists()
        assert cache_manager.metadata_dir.exists()
        assert cache_manager.model_name == "test-model"
        assert cache_manager.model_version == "1.0"
    
    def test_put_and_get(self, cache_manager, sample_embedding):
        """Test storing and retrieving embedding"""
        text = "Test text for caching"
        
        # Store embedding
        success = cache_manager.put(text, sample_embedding)
        assert success is True
        
        # Retrieve embedding
        result = cache_manager.get(text)
        assert result is not None
        
        embedding, metadata = result
        np.testing.assert_array_almost_equal(embedding, sample_embedding)
        assert metadata.model_name == "test-model"
        assert metadata.model_version == "1.0"
    
    def test_cache_miss(self, cache_manager):
        """Test cache miss for non-existent text"""
        result = cache_manager.get("Non-existent text")
        assert result is None
    
    def test_cache_hit_stats(self, cache_manager, sample_embedding):
        """Test cache hit/miss statistics"""
        text = "Test text"
        
        # Miss
        cache_manager.get(text)
        assert cache_manager.stats["misses"] == 1
        
        # Store
        cache_manager.put(text, sample_embedding)
        
        # Hit
        cache_manager.get(text)
        assert cache_manager.stats["hits"] == 1
    
    def test_text_change_invalidation(self, cache_manager, sample_embedding):
        """Test that changed text invalidates cache"""
        text1 = "Original text"
        text2 = "Modified text"
        
        # Cache original
        cache_manager.put(text1, sample_embedding)
        
        # Try to get with different text (same cache key won't match)
        result = cache_manager.get(text2)
        assert result is None
    
    def test_model_version_invalidation(self, temp_cache_dir, sample_embedding):
        """Test that model version change invalidates cache"""
        text = "Test text"
        
        # Cache with version 1.0
        manager_v1 = EmbeddingCacheManager(
            cache_dir=temp_cache_dir,
            model_name="test-model",
            model_version="1.0"
        )
        manager_v1.put(text, sample_embedding)
        
        # Try to get with version 2.0
        manager_v2 = EmbeddingCacheManager(
            cache_dir=temp_cache_dir,
            model_name="test-model",
            model_version="2.0"
        )
        result = manager_v2.get(text)
        assert result is None  # Should be invalidated
    
    def test_embedding_validation(self, cache_manager):
        """Test embedding validation"""
        text = "Test text"
        
        # Invalid embedding (contains NaN)
        invalid_embedding = np.array([np.nan] * 384)
        success = cache_manager.put(text, invalid_embedding)
        assert success is False
        assert cache_manager.stats["validations_failed"] > 0
        
        # Valid embedding
        valid_embedding = np.random.randn(384)
        valid_embedding = valid_embedding / np.linalg.norm(valid_embedding)
        success = cache_manager.put(text, valid_embedding)
        assert success is True
        assert cache_manager.stats["validations_passed"] > 0
    
    def test_validation_disabled(self, temp_cache_dir):
        """Test caching with validation disabled"""
        manager = EmbeddingCacheManager(
            cache_dir=temp_cache_dir,
            model_name="test-model",
            model_version="1.0",
            enable_validation=False
        )
        
        # Even invalid embedding should be cached
        invalid_embedding = np.array([np.nan] * 384)
        success = manager.put("test", invalid_embedding)
        assert success is True
    
    def test_batch_operations(self, cache_manager, sample_embedding):
        """Test batch get and put operations"""
        texts = ["Text 1", "Text 2", "Text 3"]
        embeddings = [sample_embedding.copy() for _ in texts]
        
        # Cache batch
        cached_count = cache_manager.put_batch(texts, embeddings)
        assert cached_count == len(texts)
        
        # Retrieve batch
        retrieved, uncached = cache_manager.get_batch(texts)
        assert len(retrieved) == len(texts)
        assert len(uncached) == 0
        assert all(e is not None for e in retrieved)
    
    def test_partial_batch_cache(self, cache_manager, sample_embedding):
        """Test batch retrieval with partial cache hits"""
        texts = ["Cached 1", "Uncached", "Cached 2"]
        
        # Cache only first and last
        cache_manager.put(texts[0], sample_embedding)
        cache_manager.put(texts[2], sample_embedding)
        
        # Retrieve batch
        retrieved, uncached = cache_manager.get_batch(texts)
        
        assert retrieved[0] is not None
        assert retrieved[1] is None
        assert retrieved[2] is not None
        assert uncached == ["Uncached"]
    
    def test_invalidate(self, cache_manager, sample_embedding):
        """Test cache invalidation"""
        text = "Test text"
        
        # Cache embedding
        cache_manager.put(text, sample_embedding)
        assert cache_manager.get(text) is not None
        
        # Invalidate
        success = cache_manager.invalidate(text)
        assert success is True
        assert cache_manager.get(text) is None
        assert cache_manager.stats["invalidations"] == 1
    
    def test_invalidate_model_version(self, cache_manager, sample_embedding):
        """Test invalidating all entries for a model version"""
        texts = ["Text 1", "Text 2", "Text 3"]
        
        # Cache multiple entries
        for text in texts:
            cache_manager.put(text, sample_embedding)
        
        # Invalidate all for this version
        count = cache_manager.invalidate_model_version("1.0")
        assert count == len(texts)
        
        # All should be gone
        for text in texts:
            assert cache_manager.get(text) is None
    
    def test_clear_cache(self, cache_manager, sample_embedding):
        """Test clearing entire cache"""
        texts = ["Text 1", "Text 2", "Text 3"]
        
        # Cache multiple entries
        for text in texts:
            cache_manager.put(text, sample_embedding)
        
        # Clear cache
        cache_manager.clear()
        
        # All should be gone
        for text in texts:
            assert cache_manager.get(text) is None
    
    def test_cache_stats(self, cache_manager, sample_embedding):
        """Test cache statistics"""
        # Perform some operations
        cache_manager.get("miss1")
        cache_manager.get("miss2")
        cache_manager.put("text1", sample_embedding)
        cache_manager.get("text1")
        
        stats = cache_manager.get_stats()
        
        assert stats["hits"] == 1
        assert stats["misses"] == 2
        assert stats["hit_rate"] == 1/3
        assert stats["entry_count"] == 1
        assert stats["model_name"] == "test-model"
    
    def test_quality_report(self, cache_manager, sample_embedding):
        """Test quality report generation"""
        texts = ["Text 1", "Text 2", "Text 3"]
        quality_scores = [0.9, 0.95, 0.85]
        
        # Cache with quality scores
        for text, score in zip(texts, quality_scores):
            cache_manager.put(text, sample_embedding, quality_score=score)
        
        report = cache_manager.get_quality_report()
        
        assert report["total_entries"] == len(texts)
        assert report["avg_quality"] == sum(quality_scores) / len(quality_scores)
        assert report["min_quality"] == min(quality_scores)
        assert report["max_quality"] == max(quality_scores)
    
    def test_metadata_persistence(self, cache_manager, sample_embedding):
        """Test that metadata is persisted correctly"""
        text = "Test text"
        quality_score = 0.95
        
        cache_manager.put(text, sample_embedding, quality_score=quality_score)
        
        result = cache_manager.get(text)
        assert result is not None
        
        _, metadata = result
        assert metadata.quality_score == quality_score
        assert metadata.embedding_dim == 384
        assert metadata.normalized is True
    
    def test_normalization_detection(self, cache_manager):
        """Test detection of normalized embeddings"""
        text = "Test text"
        
        # Normalized embedding
        normalized = np.random.randn(384)
        normalized = normalized / np.linalg.norm(normalized)
        cache_manager.put(text, normalized)
        
        _, metadata = cache_manager.get(text)
        assert metadata.normalized is True
        
        # Non-normalized embedding
        cache_manager.invalidate(text)
        non_normalized = np.random.randn(384) * 10
        cache_manager.put(text, non_normalized)
        
        _, metadata = cache_manager.get(text)
        assert metadata.normalized is False
    
    def test_cache_size_limit(self, temp_cache_dir, sample_embedding):
        """Test cache size limit enforcement"""
        manager = EmbeddingCacheManager(
            cache_dir=temp_cache_dir,
            model_name="test-model",
            model_version="1.0",
            max_cache_size_mb=1  # Very small limit
        )
        
        # Add many entries
        for i in range(100):
            manager.put(f"Text {i}", sample_embedding)
        
        # Cache should have been cleaned up
        stats = manager.get_stats()
        assert stats["cache_size_mb"] <= manager.max_cache_size_mb * 1.2  # Allow some tolerance
    
    def test_old_entry_cleanup(self, cache_manager, sample_embedding):
        """Test cleanup of old entries"""
        # Add entries with delays to create age difference
        for i in range(5):
            cache_manager.put(f"Text {i}", sample_embedding)
            time.sleep(0.01)  # Small delay
        
        initial_count = cache_manager.get_stats()["entry_count"]
        
        # Trigger cleanup
        cache_manager._cleanup_old_entries(keep_ratio=0.6)
        
        final_count = cache_manager.get_stats()["entry_count"]
        assert final_count < initial_count
    
    def test_concurrent_access(self, cache_manager, sample_embedding):
        """Test cache with concurrent-like access patterns"""
        texts = [f"Text {i}" for i in range(10)]
        
        # Simulate concurrent writes
        for text in texts:
            cache_manager.put(text, sample_embedding)
        
        # Simulate concurrent reads
        for text in texts:
            result = cache_manager.get(text)
            assert result is not None
    
    def test_embedding_metadata_class(self):
        """Test EmbeddingMetadata dataclass"""
        metadata = EmbeddingMetadata(
            text_hash="abc123",
            model_name="test-model",
            model_version="1.0",
            embedding_dim=384,
            created_at="2024-01-01T00:00:00",
            quality_score=0.95,
            normalized=True
        )
        
        # Test to_dict
        metadata_dict = metadata.to_dict()
        assert metadata_dict["text_hash"] == "abc123"
        assert metadata_dict["quality_score"] == 0.95
        
        # Test from_dict
        restored = EmbeddingMetadata.from_dict(metadata_dict)
        assert restored.text_hash == metadata.text_hash
        assert restored.quality_score == metadata.quality_score


@pytest.mark.parametrize("validation_enabled", [True, False])
def test_validation_modes(temp_cache_dir, sample_embedding, validation_enabled):
    """Test cache with different validation modes"""
    manager = EmbeddingCacheManager(
        cache_dir=temp_cache_dir,
        model_name="test-model",
        model_version="1.0",
        enable_validation=validation_enabled
    )
    
    success = manager.put("test", sample_embedding)
    assert success is True
    
    result = manager.get("test")
    assert result is not None
