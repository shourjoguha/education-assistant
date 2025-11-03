"""
Embedding generation for document chunks using sentence transformers.

This module provides high-quality embedding generation optimized for M3 MacBook Pro
with support for batch processing, caching, and quality validation.
"""

import logging
from typing import List, Dict, Optional, Tuple
import numpy as np
import torch
from sentence_transformers import SentenceTransformer
from pathlib import Path
import hashlib
import json
import time

logger = logging.getLogger(__name__)


class EmbeddingExtractor:
    """
    Generate embeddings for text chunks using sentence transformers.
    
    Optimized for M3 MacBook Pro with MPS acceleration support.
    """
    
    def __init__(
        self,
        model_name: str = "sentence-transformers/all-MiniLM-L6-v2",
        cache_dir: Optional[Path] = None,
        device: Optional[str] = None,
        enable_caching: bool = True
    ):
        """
        Initialize embedding extractor.
        
        Args:
            model_name: HuggingFace model identifier
            cache_dir: Directory for model and embedding cache
            device: Device to use ('mps', 'cuda', 'cpu', or None for auto)
            enable_caching: Whether to cache embeddings
        """
        self.model_name = model_name
        self.cache_dir = Path(cache_dir) if cache_dir else Path("./models")
        self.enable_caching = enable_caching
        
        # Create cache directories
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.embedding_cache_dir = self.cache_dir / "embeddings"
        if self.enable_caching:
            self.embedding_cache_dir.mkdir(parents=True, exist_ok=True)
        
        # Determine device
        if device is None:
            if torch.backends.mps.is_available():
                self.device = "mps"
            elif torch.cuda.is_available():
                self.device = "cuda"
            else:
                self.device = "cpu"
        else:
            self.device = device
        
        logger.info(f"Initializing EmbeddingExtractor with model: {model_name}")
        logger.info(f"Using device: {self.device}")
        
        # Load model
        self.model = None
        self._load_model()
        
        # Model metadata
        self.embedding_dim = self.model.get_sentence_embedding_dimension()
        self.max_seq_length = self.model.max_seq_length
        
        logger.info(f"Model loaded - Dimension: {self.embedding_dim}, Max length: {self.max_seq_length}")
    
    def _load_model(self):
        """Load the sentence transformer model"""
        try:
            start_time = time.time()
            
            self.model = SentenceTransformer(
                self.model_name,
                device=self.device,
                cache_folder=str(self.cache_dir)
            )
            
            load_time = time.time() - start_time
            logger.info(f"Model loaded in {load_time:.2f}s")
            
        except Exception as e:
            logger.error(f"Failed to load model {self.model_name}: {e}")
            raise
    
    def _get_cache_key(self, text: str) -> str:
        """Generate cache key for text"""
        # Include model name in hash to invalidate cache on model change
        content = f"{self.model_name}:{text}"
        return hashlib.sha256(content.encode()).hexdigest()
    
    def _get_cached_embedding(self, cache_key: str) -> Optional[np.ndarray]:
        """Retrieve cached embedding if available"""
        if not self.enable_caching:
            return None
        
        cache_file = self.embedding_cache_dir / f"{cache_key}.npy"
        if cache_file.exists():
            try:
                embedding = np.load(cache_file)
                logger.debug(f"Cache hit for key: {cache_key[:8]}...")
                return embedding
            except Exception as e:
                logger.warning(f"Failed to load cached embedding: {e}")
                return None
        
        return None
    
    def _cache_embedding(self, cache_key: str, embedding: np.ndarray):
        """Cache embedding to disk"""
        if not self.enable_caching:
            return
        
        cache_file = self.embedding_cache_dir / f"{cache_key}.npy"
        try:
            np.save(cache_file, embedding)
            logger.debug(f"Cached embedding: {cache_key[:8]}...")
        except Exception as e:
            logger.warning(f"Failed to cache embedding: {e}")
    
    def encode_single(self, text: str, use_cache: bool = True) -> np.ndarray:
        """
        Generate embedding for a single text.
        
        Args:
            text: Input text
            use_cache: Whether to use cached embeddings
            
        Returns:
            Embedding vector as numpy array
        """
        # Check cache
        if use_cache:
            cache_key = self._get_cache_key(text)
            cached = self._get_cached_embedding(cache_key)
            if cached is not None:
                return cached
        
        # Generate embedding
        embedding = self.model.encode(
            text,
            convert_to_numpy=True,
            show_progress_bar=False,
            normalize_embeddings=True
        )
        
        # Cache result
        if use_cache:
            self._cache_embedding(cache_key, embedding)
        
        return embedding
    
    def encode_batch(
        self,
        texts: List[str],
        batch_size: int = 32,
        show_progress: bool = False,
        use_cache: bool = True
    ) -> np.ndarray:
        """
        Generate embeddings for multiple texts in batches.
        
        Args:
            texts: List of input texts
            batch_size: Batch size for processing
            show_progress: Whether to show progress bar
            use_cache: Whether to use cached embeddings
            
        Returns:
            Array of embeddings with shape (len(texts), embedding_dim)
        """
        if not texts:
            return np.array([])
        
        embeddings = []
        cache_keys = []
        texts_to_encode = []
        indices_to_encode = []
        
        # Check cache for each text
        for i, text in enumerate(texts):
            if use_cache:
                cache_key = self._get_cache_key(text)
                cached = self._get_cached_embedding(cache_key)
                if cached is not None:
                    embeddings.append((i, cached))
                    continue
                cache_keys.append(cache_key)
            
            texts_to_encode.append(text)
            indices_to_encode.append(i)
        
        # Generate embeddings for uncached texts
        if texts_to_encode:
            logger.info(f"Generating embeddings for {len(texts_to_encode)}/{len(texts)} texts")
            
            new_embeddings = self.model.encode(
                texts_to_encode,
                batch_size=batch_size,
                convert_to_numpy=True,
                show_progress_bar=show_progress,
                normalize_embeddings=True
            )
            
            # Cache new embeddings
            if use_cache:
                for cache_key, embedding in zip(cache_keys, new_embeddings):
                    self._cache_embedding(cache_key, embedding)
            
            # Add to results with original indices
            for idx, embedding in zip(indices_to_encode, new_embeddings):
                embeddings.append((idx, embedding))
        
        # Sort by original index and extract embeddings
        embeddings.sort(key=lambda x: x[0])
        result = np.array([emb for _, emb in embeddings])
        
        return result
    
    def validate_embedding(self, embedding: np.ndarray) -> Dict[str, any]:
        """
        Validate embedding quality.
        
        Args:
            embedding: Embedding vector to validate
            
        Returns:
            Dictionary with validation results
        """
        validation = {
            "valid": True,
            "dimension_correct": False,
            "normalized": False,
            "has_nan": False,
            "has_inf": False,
            "norm": 0.0,
            "issues": []
        }
        
        # Check dimension
        if embedding.shape[-1] == self.embedding_dim:
            validation["dimension_correct"] = True
        else:
            validation["valid"] = False
            validation["issues"].append(
                f"Incorrect dimension: {embedding.shape[-1]} != {self.embedding_dim}"
            )
        
        # Check for NaN
        if np.isnan(embedding).any():
            validation["has_nan"] = True
            validation["valid"] = False
            validation["issues"].append("Contains NaN values")
        
        # Check for infinity
        if np.isinf(embedding).any():
            validation["has_inf"] = True
            validation["valid"] = False
            validation["issues"].append("Contains infinite values")
        
        # Check normalization
        norm = np.linalg.norm(embedding)
        validation["norm"] = float(norm)
        
        if abs(norm - 1.0) < 0.01:  # Allow small tolerance
            validation["normalized"] = True
        else:
            validation["issues"].append(f"Not normalized: norm = {norm:.4f}")
        
        return validation
    
    def compute_similarity(
        self,
        embedding1: np.ndarray,
        embedding2: np.ndarray
    ) -> float:
        """
        Compute cosine similarity between two embeddings.
        
        Args:
            embedding1: First embedding vector
            embedding2: Second embedding vector
            
        Returns:
            Cosine similarity score (0-1)
        """
        # Ensure embeddings are normalized
        emb1 = embedding1 / np.linalg.norm(embedding1)
        emb2 = embedding2 / np.linalg.norm(embedding2)
        
        similarity = np.dot(emb1, emb2)
        return float(similarity)
    
    def find_similar(
        self,
        query_embedding: np.ndarray,
        candidate_embeddings: np.ndarray,
        top_k: int = 5
    ) -> List[Tuple[int, float]]:
        """
        Find most similar embeddings to query.
        
        Args:
            query_embedding: Query embedding vector
            candidate_embeddings: Array of candidate embeddings
            top_k: Number of top results to return
            
        Returns:
            List of (index, similarity_score) tuples
        """
        # Normalize embeddings
        query_norm = query_embedding / np.linalg.norm(query_embedding)
        candidates_norm = candidate_embeddings / np.linalg.norm(
            candidate_embeddings, axis=1, keepdims=True
        )
        
        # Compute similarities
        similarities = np.dot(candidates_norm, query_norm)
        
        # Get top k indices
        top_indices = np.argsort(similarities)[-top_k:][::-1]
        
        results = [(int(idx), float(similarities[idx])) for idx in top_indices]
        return results
    
    def get_model_info(self) -> Dict[str, any]:
        """Get information about the loaded model"""
        return {
            "model_name": self.model_name,
            "embedding_dimension": self.embedding_dim,
            "max_sequence_length": self.max_seq_length,
            "device": self.device,
            "cache_enabled": self.enable_caching,
            "cache_dir": str(self.cache_dir)
        }
    
    def clear_cache(self):
        """Clear embedding cache"""
        if not self.enable_caching:
            logger.warning("Caching is disabled")
            return
        
        try:
            import shutil
            if self.embedding_cache_dir.exists():
                shutil.rmtree(self.embedding_cache_dir)
                self.embedding_cache_dir.mkdir(parents=True, exist_ok=True)
                logger.info("Embedding cache cleared")
        except Exception as e:
            logger.error(f"Failed to clear cache: {e}")
