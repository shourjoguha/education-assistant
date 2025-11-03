"""Tests for embedding extraction"""

import pytest
import numpy as np
from pathlib import Path
import tempfile
import shutil

from app.extractors.embedding_extractor import EmbeddingExtractor


@pytest.fixture
def temp_cache_dir():
    """Create temporary cache directory"""
    temp_dir = tempfile.mkdtemp()
    yield Path(temp_dir)
    shutil.rmtree(temp_dir)


@pytest.fixture
def extractor(temp_cache_dir):
    """Create embedding extractor instance"""
    return EmbeddingExtractor(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        cache_dir=temp_cache_dir,
        enable_caching=True
    )


class TestEmbeddingExtractor:
    """Test embedding extraction functionality"""
    
    def test_initialization(self, extractor):
        """Test extractor initialization"""
        assert extractor.model is not None
        assert extractor.embedding_dim > 0
        assert extractor.max_seq_length > 0
        assert extractor.device in ["mps", "cuda", "cpu"]
    
    def test_model_info(self, extractor):
        """Test model information retrieval"""
        info = extractor.get_model_info()
        
        assert "model_name" in info
        assert "embedding_dimension" in info
        assert "max_sequence_length" in info
        assert "device" in info
        assert info["embedding_dimension"] == 384  # all-MiniLM-L6-v2
    
    def test_encode_single(self, extractor):
        """Test single text encoding"""
        text = "Machine learning is a subset of artificial intelligence."
        embedding = extractor.encode_single(text)
        
        assert isinstance(embedding, np.ndarray)
        assert embedding.shape == (extractor.embedding_dim,)
        assert not np.isnan(embedding).any()
        assert not np.isinf(embedding).any()
    
    def test_encode_batch(self, extractor):
        """Test batch encoding"""
        texts = [
            "Machine learning is a subset of artificial intelligence.",
            "Neural networks are inspired by biological brains.",
            "Deep learning uses multiple layers of neural networks."
        ]
        
        embeddings = extractor.encode_batch(texts, batch_size=2)
        
        assert isinstance(embeddings, np.ndarray)
        assert embeddings.shape == (len(texts), extractor.embedding_dim)
        assert not np.isnan(embeddings).any()
        assert not np.isinf(embeddings).any()
    
    def test_empty_batch(self, extractor):
        """Test encoding empty batch"""
        embeddings = extractor.encode_batch([])
        assert embeddings.shape == (0,)
    
    def test_caching(self, extractor):
        """Test embedding caching"""
        text = "This text should be cached."
        
        # First encoding - should cache
        embedding1 = extractor.encode_single(text, use_cache=True)
        
        # Second encoding - should use cache
        embedding2 = extractor.encode_single(text, use_cache=True)
        
        # Should be identical
        np.testing.assert_array_equal(embedding1, embedding2)
    
    def test_cache_disabled(self, temp_cache_dir):
        """Test with caching disabled"""
        extractor = EmbeddingExtractor(
            cache_dir=temp_cache_dir,
            enable_caching=False
        )
        
        text = "This text should not be cached."
        embedding = extractor.encode_single(text, use_cache=True)
        
        # Check that no cache files were created
        cache_files = list(extractor.embedding_cache_dir.glob("*.npy"))
        assert len(cache_files) == 0
    
    def test_validate_embedding(self, extractor):
        """Test embedding validation"""
        text = "Test text for validation."
        embedding = extractor.encode_single(text)
        
        validation = extractor.validate_embedding(embedding)
        
        assert validation["valid"] is True
        assert validation["dimension_correct"] is True
        assert validation["normalized"] is True
        assert validation["has_nan"] is False
        assert validation["has_inf"] is False
        assert len(validation["issues"]) == 0
    
    def test_validate_invalid_dimension(self, extractor):
        """Test validation with wrong dimension"""
        invalid_embedding = np.random.randn(100)  # Wrong dimension
        
        validation = extractor.validate_embedding(invalid_embedding)
        
        assert validation["valid"] is False
        assert validation["dimension_correct"] is False
        assert len(validation["issues"]) > 0
    
    def test_validate_nan_values(self, extractor):
        """Test validation with NaN values"""
        invalid_embedding = np.full(extractor.embedding_dim, np.nan)
        
        validation = extractor.validate_embedding(invalid_embedding)
        
        assert validation["valid"] is False
        assert validation["has_nan"] is True
    
    def test_compute_similarity(self, extractor):
        """Test similarity computation"""
        text1 = "Machine learning and artificial intelligence."
        text2 = "AI and ML are related fields."
        text3 = "The weather is nice today."
        
        emb1 = extractor.encode_single(text1)
        emb2 = extractor.encode_single(text2)
        emb3 = extractor.encode_single(text3)
        
        # Similar texts should have high similarity
        sim_related = extractor.compute_similarity(emb1, emb2)
        assert sim_related > 0.5
        
        # Unrelated texts should have lower similarity
        sim_unrelated = extractor.compute_similarity(emb1, emb3)
        assert sim_unrelated < sim_related
    
    def test_find_similar(self, extractor):
        """Test finding similar embeddings"""
        texts = [
            "Machine learning algorithms",
            "Neural network architectures",
            "Deep learning models",
            "Weather forecast",
            "Cooking recipes"
        ]
        
        embeddings = extractor.encode_batch(texts)
        query_embedding = extractor.encode_single("Artificial intelligence and ML")
        
        results = extractor.find_similar(query_embedding, embeddings, top_k=3)
        
        assert len(results) == 3
        
        # First result should be most similar
        top_idx, top_score = results[0]
        assert top_score > 0.5
        
        # Top results should be ML-related (indices 0, 1, 2)
        top_indices = [idx for idx, _ in results]
        assert all(idx < 3 for idx in top_indices)
    
    def test_normalization(self, extractor):
        """Test that embeddings are normalized"""
        text = "Test normalization of embeddings."
        embedding = extractor.encode_single(text)
        
        norm = np.linalg.norm(embedding)
        assert abs(norm - 1.0) < 0.01  # Should be close to 1
    
    def test_batch_with_cache(self, extractor):
        """Test batch encoding with partial cache hits"""
        texts = [
            "First text",
            "Second text",
            "Third text"
        ]
        
        # Encode first batch
        embeddings1 = extractor.encode_batch(texts[:2], use_cache=True)
        
        # Encode second batch with overlap
        embeddings2 = extractor.encode_batch(texts, use_cache=True)
        
        # First two embeddings should match
        np.testing.assert_array_almost_equal(embeddings1[0], embeddings2[0])
        np.testing.assert_array_almost_equal(embeddings1[1], embeddings2[1])
    
    def test_clear_cache(self, extractor):
        """Test cache clearing"""
        text = "Text to cache and clear."
        
        # Create cache
        extractor.encode_single(text, use_cache=True)
        
        # Verify cache exists
        cache_files = list(extractor.embedding_cache_dir.glob("*.npy"))
        assert len(cache_files) > 0
        
        # Clear cache
        extractor.clear_cache()
        
        # Verify cache is empty
        cache_files = list(extractor.embedding_cache_dir.glob("*.npy"))
        assert len(cache_files) == 0
    
    def test_long_text_handling(self, extractor):
        """Test handling of text longer than max sequence length"""
        # Create text longer than model's max length
        long_text = " ".join(["word"] * 1000)
        
        # Should not raise error
        embedding = extractor.encode_single(long_text)
        
        assert isinstance(embedding, np.ndarray)
        assert embedding.shape == (extractor.embedding_dim,)
    
    def test_special_characters(self, extractor):
        """Test handling of special characters"""
        texts = [
            "Text with émojis 😀 and spëcial çharacters",
            "Math symbols: ∑ ∫ ∂ √",
            "Code: def func(x): return x**2"
        ]
        
        embeddings = extractor.encode_batch(texts)
        
        assert embeddings.shape == (len(texts), extractor.embedding_dim)
        assert not np.isnan(embeddings).any()
    
    def test_consistency(self, extractor):
        """Test that same text produces same embedding"""
        text = "Consistency test text."
        
        embedding1 = extractor.encode_single(text, use_cache=False)
        embedding2 = extractor.encode_single(text, use_cache=False)
        
        np.testing.assert_array_almost_equal(embedding1, embedding2)


@pytest.mark.parametrize("model_name,expected_dim", [
    ("sentence-transformers/all-MiniLM-L6-v2", 384),
    ("sentence-transformers/all-mpnet-base-v2", 768),
])
def test_different_models(model_name, expected_dim, temp_cache_dir):
    """Test different embedding models"""
    extractor = EmbeddingExtractor(
        model_name=model_name,
        cache_dir=temp_cache_dir
    )
    
    assert extractor.embedding_dim == expected_dim
    
    text = "Test text for different models."
    embedding = extractor.encode_single(text)
    
    assert embedding.shape == (expected_dim,)
