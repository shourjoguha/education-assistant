"""
Advanced embedding cache management with versioning and incremental updates.

This module provides sophisticated caching strategies for embeddings including
version management, incremental updates, and quality validation.
"""

import logging
import hashlib
import json
from typing import List, Dict, Optional, Tuple
from pathlib import Path
from datetime import datetime
import numpy as np
from dataclasses import dataclass, asdict

logger = logging.getLogger(__name__)


@dataclass
class EmbeddingMetadata:
    """Metadata for cached embeddings"""
    text_hash: str
    model_name: str
    model_version: str
    embedding_dim: int
    created_at: str
    quality_score: float
    normalized: bool
    
    def to_dict(self) -> Dict:
        return asdict(self)
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'EmbeddingMetadata':
        return cls(**data)


class EmbeddingCacheManager:
    """
    Advanced cache management for embeddings.
    
    Features:
    - Version-aware caching
    - Incremental updates for changed content
    - Quality validation before caching
    - Cache statistics and analytics
    - Automatic cache cleanup
    """
    
    def __init__(
        self,
        cache_dir: Path,
        model_name: str,
        model_version: str = "1.0",
        enable_validation: bool = True,
        max_cache_size_mb: int = 1000
    ):
        """
        Initialize cache manager.
        
        Args:
            cache_dir: Directory for cache storage
            model_name: Name of embedding model
            model_version: Version of embedding model
            enable_validation: Whether to validate embeddings before caching
            max_cache_size_mb: Maximum cache size in MB
        """
        self.cache_dir = Path(cache_dir)
        self.model_name = model_name
        self.model_version = model_version
        self.enable_validation = enable_validation
        self.max_cache_size_mb = max_cache_size_mb
        
        # Create cache directories
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.embeddings_dir = self.cache_dir / "embeddings"
        self.metadata_dir = self.cache_dir / "metadata"
        self.embeddings_dir.mkdir(exist_ok=True)
        self.metadata_dir.mkdir(exist_ok=True)
        
        # Cache statistics
        self.stats = {
            "hits": 0,
            "misses": 0,
            "invalidations": 0,
            "validations_passed": 0,
            "validations_failed": 0
        }
        
        logger.info(f"EmbeddingCacheManager initialized for model: {model_name} v{model_version}")
    
    def _get_cache_key(self, text: str) -> str:
        """Generate cache key for text"""
        # Include model name and version in hash
        content = f"{self.model_name}:{self.model_version}:{text}"
        return hashlib.sha256(content.encode()).hexdigest()
    
    def _get_text_hash(self, text: str) -> str:
        """Generate hash for text content only"""
        return hashlib.sha256(text.encode()).hexdigest()
    
    def get(self, text: str) -> Optional[Tuple[np.ndarray, EmbeddingMetadata]]:
        """
        Retrieve embedding from cache.
        
        Args:
            text: Input text
            
        Returns:
            Tuple of (embedding, metadata) if found, None otherwise
        """
        cache_key = self._get_cache_key(text)
        embedding_file = self.embeddings_dir / f"{cache_key}.npy"
        metadata_file = self.metadata_dir / f"{cache_key}.json"
        
        if not embedding_file.exists() or not metadata_file.exists():
            self.stats["misses"] += 1
            return None
        
        try:
            # Load embedding
            embedding = np.load(embedding_file)
            
            # Load metadata
            with open(metadata_file, 'r') as f:
                metadata_dict = json.load(f)
            metadata = EmbeddingMetadata.from_dict(metadata_dict)
            
            # Verify text hasn't changed
            text_hash = self._get_text_hash(text)
            if metadata.text_hash != text_hash:
                logger.debug(f"Text changed for cache key {cache_key[:8]}, invalidating")
                self.invalidate(text)
                self.stats["misses"] += 1
                return None
            
            # Verify model version
            if metadata.model_version != self.model_version:
                logger.debug(f"Model version mismatch for {cache_key[:8]}, invalidating")
                self.invalidate(text)
                self.stats["misses"] += 1
                return None
            
            self.stats["hits"] += 1
            logger.debug(f"Cache hit for key {cache_key[:8]}")
            return embedding, metadata
        
        except Exception as e:
            logger.error(f"Failed to load from cache: {e}")
            self.stats["misses"] += 1
            return None
    
    def put(
        self,
        text: str,
        embedding: np.ndarray,
        quality_score: Optional[float] = None
    ) -> bool:
        """
        Store embedding in cache.
        
        Args:
            text: Input text
            embedding: Embedding vector
            quality_score: Optional quality score
            
        Returns:
            True if cached successfully, False otherwise
        """
        # Validate embedding if enabled
        if self.enable_validation:
            is_valid, validation_info = self._validate_embedding(embedding)
            if not is_valid:
                logger.warning(f"Embedding validation failed: {validation_info}")
                self.stats["validations_failed"] += 1
                return False
            self.stats["validations_passed"] += 1
        
        cache_key = self._get_cache_key(text)
        embedding_file = self.embeddings_dir / f"{cache_key}.npy"
        metadata_file = self.metadata_dir / f"{cache_key}.json"
        
        try:
            # Save embedding
            np.save(embedding_file, embedding)
            
            # Create metadata
            metadata = EmbeddingMetadata(
                text_hash=self._get_text_hash(text),
                model_name=self.model_name,
                model_version=self.model_version,
                embedding_dim=embedding.shape[0],
                created_at=datetime.now().isoformat(),
                quality_score=quality_score or 1.0,
                normalized=self._is_normalized(embedding)
            )
            
            # Save metadata
            with open(metadata_file, 'w') as f:
                json.dump(metadata.to_dict(), f, indent=2)
            
            logger.debug(f"Cached embedding for key {cache_key[:8]}")
            
            # Check cache size
            self._check_cache_size()
            
            return True
        
        except Exception as e:
            logger.error(f"Failed to cache embedding: {e}")
            return False
    
    def get_batch(self, texts: List[str]) -> Tuple[List[Optional[np.ndarray]], List[str]]:
        """
        Retrieve multiple embeddings from cache.
        
        Args:
            texts: List of input texts
            
        Returns:
            Tuple of (embeddings list, uncached texts list)
            embeddings list contains None for cache misses
        """
        embeddings = []
        uncached_texts = []
        
        for text in texts:
            result = self.get(text)
            if result:
                embedding, _ = result
                embeddings.append(embedding)
            else:
                embeddings.append(None)
                uncached_texts.append(text)
        
        return embeddings, uncached_texts
    
    def put_batch(
        self,
        texts: List[str],
        embeddings: List[np.ndarray],
        quality_scores: Optional[List[float]] = None
    ) -> int:
        """
        Store multiple embeddings in cache.
        
        Args:
            texts: List of input texts
            embeddings: List of embedding vectors
            quality_scores: Optional list of quality scores
            
        Returns:
            Number of successfully cached embeddings
        """
        if len(texts) != len(embeddings):
            raise ValueError("texts and embeddings must have same length")
        
        cached_count = 0
        for i, (text, embedding) in enumerate(zip(texts, embeddings)):
            quality = quality_scores[i] if quality_scores else None
            if self.put(text, embedding, quality):
                cached_count += 1
        
        return cached_count
    
    def invalidate(self, text: str) -> bool:
        """
        Invalidate cache entry for text.
        
        Args:
            text: Input text
            
        Returns:
            True if invalidated, False if not found
        """
        cache_key = self._get_cache_key(text)
        embedding_file = self.embeddings_dir / f"{cache_key}.npy"
        metadata_file = self.metadata_dir / f"{cache_key}.json"
        
        removed = False
        if embedding_file.exists():
            embedding_file.unlink()
            removed = True
        if metadata_file.exists():
            metadata_file.unlink()
            removed = True
        
        if removed:
            self.stats["invalidations"] += 1
            logger.debug(f"Invalidated cache for key {cache_key[:8]}")
        
        return removed
    
    def invalidate_model_version(self, old_version: str):
        """Invalidate all cache entries for a specific model version"""
        invalidated = 0
        
        for metadata_file in self.metadata_dir.glob("*.json"):
            try:
                with open(metadata_file, 'r') as f:
                    metadata = json.load(f)
                
                if metadata.get("model_version") == old_version:
                    cache_key = metadata_file.stem
                    embedding_file = self.embeddings_dir / f"{cache_key}.npy"
                    
                    if embedding_file.exists():
                        embedding_file.unlink()
                    metadata_file.unlink()
                    invalidated += 1
            
            except Exception as e:
                logger.error(f"Failed to check metadata file: {e}")
        
        logger.info(f"Invalidated {invalidated} cache entries for model version {old_version}")
        return invalidated
    
    def clear(self):
        """Clear entire cache"""
        for file in self.embeddings_dir.glob("*.npy"):
            file.unlink()
        for file in self.metadata_dir.glob("*.json"):
            file.unlink()
        
        logger.info("Cache cleared")
    
    def _validate_embedding(self, embedding: np.ndarray) -> Tuple[bool, str]:
        """
        Validate embedding quality.
        
        Returns:
            Tuple of (is_valid, info_message)
        """
        # Check for NaN
        if np.isnan(embedding).any():
            return False, "Contains NaN values"
        
        # Check for infinity
        if np.isinf(embedding).any():
            return False, "Contains infinite values"
        
        # Check dimension
        if embedding.ndim != 1:
            return False, f"Invalid dimensions: {embedding.ndim}"
        
        # Check if all zeros
        if np.allclose(embedding, 0):
            return False, "All zero values"
        
        return True, "Valid"
    
    def _is_normalized(self, embedding: np.ndarray) -> bool:
        """Check if embedding is normalized"""
        norm = np.linalg.norm(embedding)
        return abs(norm - 1.0) < 0.01
    
    def _check_cache_size(self):
        """Check cache size and cleanup if needed"""
        total_size = sum(
            f.stat().st_size for f in self.embeddings_dir.glob("*.npy")
        ) / 1024 / 1024  # Convert to MB
        
        if total_size > self.max_cache_size_mb:
            logger.warning(f"Cache size ({total_size:.0f}MB) exceeds limit ({self.max_cache_size_mb}MB)")
            self._cleanup_old_entries()
    
    def _cleanup_old_entries(self, keep_ratio: float = 0.8):
        """Remove oldest cache entries to free space"""
        # Get all metadata files with timestamps
        entries = []
        for metadata_file in self.metadata_dir.glob("*.json"):
            try:
                with open(metadata_file, 'r') as f:
                    metadata = json.load(f)
                created_at = datetime.fromisoformat(metadata["created_at"])
                entries.append((created_at, metadata_file.stem))
            except Exception as e:
                logger.error(f"Failed to read metadata: {e}")
        
        # Sort by age (oldest first)
        entries.sort(key=lambda x: x[0])
        
        # Remove oldest entries
        remove_count = int(len(entries) * (1 - keep_ratio))
        for _, cache_key in entries[:remove_count]:
            embedding_file = self.embeddings_dir / f"{cache_key}.npy"
            metadata_file = self.metadata_dir / f"{cache_key}.json"
            
            if embedding_file.exists():
                embedding_file.unlink()
            if metadata_file.exists():
                metadata_file.unlink()
        
        logger.info(f"Cleaned up {remove_count} old cache entries")
    
    def get_stats(self) -> Dict:
        """Get cache statistics"""
        total_requests = self.stats["hits"] + self.stats["misses"]
        hit_rate = self.stats["hits"] / total_requests if total_requests > 0 else 0
        
        # Calculate cache size
        cache_size_mb = sum(
            f.stat().st_size for f in self.embeddings_dir.glob("*.npy")
        ) / 1024 / 1024
        
        # Count entries
        entry_count = len(list(self.embeddings_dir.glob("*.npy")))
        
        return {
            "hits": self.stats["hits"],
            "misses": self.stats["misses"],
            "hit_rate": hit_rate,
            "invalidations": self.stats["invalidations"],
            "validations_passed": self.stats["validations_passed"],
            "validations_failed": self.stats["validations_failed"],
            "cache_size_mb": cache_size_mb,
            "entry_count": entry_count,
            "model_name": self.model_name,
            "model_version": self.model_version
        }
    
    def get_quality_report(self) -> Dict:
        """Generate quality report for cached embeddings"""
        quality_scores = []
        normalized_count = 0
        total_count = 0
        
        for metadata_file in self.metadata_dir.glob("*.json"):
            try:
                with open(metadata_file, 'r') as f:
                    metadata = json.load(f)
                
                quality_scores.append(metadata.get("quality_score", 0))
                if metadata.get("normalized", False):
                    normalized_count += 1
                total_count += 1
            
            except Exception as e:
                logger.error(f"Failed to read metadata: {e}")
        
        if not quality_scores:
            return {
                "total_entries": 0,
                "avg_quality": 0,
                "min_quality": 0,
                "max_quality": 0,
                "normalized_ratio": 0
            }
        
        return {
            "total_entries": total_count,
            "avg_quality": sum(quality_scores) / len(quality_scores),
            "min_quality": min(quality_scores),
            "max_quality": max(quality_scores),
            "normalized_ratio": normalized_count / total_count if total_count > 0 else 0
        }
