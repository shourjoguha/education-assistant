"""Optimized model loading with caching and quantization"""

import logging
import time
from typing import Optional, Dict, Any, Callable
from pathlib import Path
import torch
from transformers import AutoConfig
import json
from dataclasses import dataclass, asdict
from enum import Enum
import threading

from app.config import settings
from app.extractors.document_understanding import (
    DocumentUnderstandingModel,
    create_document_model
)

logger = logging.getLogger(__name__)


class QuantizationType(str, Enum):
    """Model quantization types"""
    NONE = "none"
    FP16 = "fp16"
    INT8 = "int8"
    DYNAMIC = "dynamic"


@dataclass
class ModelLoadConfig:
    """Configuration for model loading"""
    model_name: str
    device: str = "cpu"
    quantization: QuantizationType = QuantizationType.NONE
    enable_cache: bool = True
    warmup: bool = True
    warmup_iterations: int = 3
    max_memory_mb: Optional[int] = None
    fallback_to_cpu: bool = True


@dataclass
class ModelMetadata:
    """Metadata about loaded model"""
    model_name: str
    device: str
    quantization: str
    load_time_seconds: float
    memory_mb: float
    warmup_completed: bool
    cache_hit: bool
    timestamp: float


class ModelCache:
    """Cache for loaded models"""
    
    def __init__(self, cache_dir: Optional[Path] = None):
        self.cache_dir = cache_dir or settings.model_cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._memory_cache: Dict[str, DocumentUnderstandingModel] = {}
        self._metadata_cache: Dict[str, ModelMetadata] = {}
        self._lock = threading.Lock()
    
    def get(self, cache_key: str) -> Optional[DocumentUnderstandingModel]:
        """Get model from cache"""
        with self._lock:
            return self._memory_cache.get(cache_key)
    
    def put(
        self,
        cache_key: str,
        model: DocumentUnderstandingModel,
        metadata: ModelMetadata
    ) -> None:
        """Put model in cache"""
        with self._lock:
            self._memory_cache[cache_key] = model
            self._metadata_cache[cache_key] = metadata
            
            # Save metadata to disk
            self._save_metadata(cache_key, metadata)
    
    def remove(self, cache_key: str) -> None:
        """Remove model from cache"""
        with self._lock:
            if cache_key in self._memory_cache:
                model = self._memory_cache[cache_key]
                model.unload()
                del self._memory_cache[cache_key]
            
            if cache_key in self._metadata_cache:
                del self._metadata_cache[cache_key]
    
    def clear(self) -> None:
        """Clear all cached models"""
        with self._lock:
            for model in self._memory_cache.values():
                model.unload()
            
            self._memory_cache.clear()
            self._metadata_cache.clear()
    
    def get_metadata(self, cache_key: str) -> Optional[ModelMetadata]:
        """Get model metadata"""
        with self._lock:
            return self._metadata_cache.get(cache_key)
    
    def list_cached(self) -> Dict[str, ModelMetadata]:
        """List all cached models"""
        with self._lock:
            return self._metadata_cache.copy()
    
    def _save_metadata(self, cache_key: str, metadata: ModelMetadata) -> None:
        """Save metadata to disk"""
        try:
            metadata_file = self.cache_dir / f"{cache_key}_metadata.json"
            with open(metadata_file, 'w') as f:
                json.dump(asdict(metadata), f, indent=2)
        except Exception as e:
            logger.warning(f"Failed to save metadata: {str(e)}")
    
    def _generate_cache_key(self, config: ModelLoadConfig) -> str:
        """Generate cache key from config"""
        return f"{config.model_name}_{config.device}_{config.quantization.value}"


class OptimizedModelLoader:
    """Optimized model loader with caching and quantization"""
    
    def __init__(self, cache: Optional[ModelCache] = None):
        self.cache = cache or ModelCache()
        self._loading_locks: Dict[str, threading.Lock] = {}
        self._global_lock = threading.Lock()
    
    def load_model(
        self,
        config: ModelLoadConfig
    ) -> tuple[DocumentUnderstandingModel, ModelMetadata]:
        """Load model with optimization"""
        cache_key = self.cache._generate_cache_key(config)
        
        # Check cache first
        if config.enable_cache:
            cached_model = self.cache.get(cache_key)
            if cached_model is not None:
                logger.info(f"Model loaded from cache: {cache_key}")
                metadata = self.cache.get_metadata(cache_key)
                metadata.cache_hit = True
                return cached_model, metadata
        
        # Get or create lock for this model
        with self._global_lock:
            if cache_key not in self._loading_locks:
                self._loading_locks[cache_key] = threading.Lock()
            lock = self._loading_locks[cache_key]
        
        # Load model with lock to prevent duplicate loading
        with lock:
            # Double-check cache after acquiring lock
            if config.enable_cache:
                cached_model = self.cache.get(cache_key)
                if cached_model is not None:
                    metadata = self.cache.get_metadata(cache_key)
                    metadata.cache_hit = True
                    return cached_model, metadata
            
            # Load model
            logger.info(f"Loading model: {config.model_name} on {config.device}")
            start_time = time.time()
            
            try:
                # Create model
                model = self._create_model(config)
                
                # Apply quantization
                if config.quantization != QuantizationType.NONE:
                    model = self._apply_quantization(model, config)
                
                # Warmup
                warmup_completed = False
                if config.warmup:
                    warmup_completed = self._warmup_model(model, config)
                
                # Calculate metrics
                load_time = time.time() - start_time
                memory_mb = self._get_memory_usage()
                
                # Create metadata
                metadata = ModelMetadata(
                    model_name=config.model_name,
                    device=config.device,
                    quantization=config.quantization.value,
                    load_time_seconds=load_time,
                    memory_mb=memory_mb,
                    warmup_completed=warmup_completed,
                    cache_hit=False,
                    timestamp=time.time()
                )
                
                # Cache model
                if config.enable_cache:
                    self.cache.put(cache_key, model, metadata)
                
                logger.info(
                    f"Model loaded successfully: {config.model_name} "
                    f"({load_time:.2f}s, {memory_mb:.0f}MB)"
                )
                
                return model, metadata
                
            except Exception as e:
                logger.error(f"Failed to load model: {str(e)}")
                
                # Try fallback to CPU
                if config.fallback_to_cpu and config.device != "cpu":
                    logger.info("Attempting fallback to CPU...")
                    config.device = "cpu"
                    return self.load_model(config)
                
                raise
    
    def _create_model(self, config: ModelLoadConfig) -> DocumentUnderstandingModel:
        """Create model instance"""
        model = create_document_model(config.model_name, config.device)
        
        if model is None:
            raise ValueError(f"Failed to create model: {config.model_name}")
        
        # Load model weights
        model.load()
        
        return model
    
    def _apply_quantization(
        self,
        model: DocumentUnderstandingModel,
        config: ModelLoadConfig
    ) -> DocumentUnderstandingModel:
        """Apply quantization to model"""
        logger.info(f"Applying {config.quantization.value} quantization")
        
        try:
            if config.quantization == QuantizationType.FP16:
                # Half precision (FP16)
                if config.device in ["cuda", "mps"]:
                    model.model.half()
                    logger.info("Applied FP16 quantization")
                else:
                    logger.warning("FP16 only supported on GPU, skipping")
            
            elif config.quantization == QuantizationType.INT8:
                # INT8 quantization (CPU only)
                if config.device == "cpu":
                    model.model = torch.quantization.quantize_dynamic(
                        model.model,
                        {torch.nn.Linear},
                        dtype=torch.qint8
                    )
                    logger.info("Applied INT8 quantization")
                else:
                    logger.warning("INT8 only supported on CPU, skipping")
            
            elif config.quantization == QuantizationType.DYNAMIC:
                # Dynamic quantization
                model.model = torch.quantization.quantize_dynamic(
                    model.model,
                    {torch.nn.Linear, torch.nn.LSTM},
                    dtype=torch.qint8
                )
                logger.info("Applied dynamic quantization")
            
        except Exception as e:
            logger.error(f"Quantization failed: {str(e)}")
            logger.warning("Continuing without quantization")
        
        return model
    
    def _warmup_model(
        self,
        model: DocumentUnderstandingModel,
        config: ModelLoadConfig
    ) -> bool:
        """Warmup model with dummy inputs"""
        logger.info(f"Warming up model ({config.warmup_iterations} iterations)...")
        
        try:
            from PIL import Image
            import numpy as np
            
            # Create dummy image
            dummy_image = Image.new('RGB', (800, 1000), color='white')
            
            # Run warmup iterations
            for i in range(config.warmup_iterations):
                start = time.time()
                _ = model.analyze_layout(dummy_image)
                elapsed = time.time() - start
                logger.debug(f"Warmup iteration {i+1}: {elapsed:.3f}s")
            
            logger.info("Model warmup completed")
            return True
            
        except Exception as e:
            logger.warning(f"Model warmup failed: {str(e)}")
            return False
    
    def _get_memory_usage(self) -> float:
        """Get current memory usage in MB"""
        import psutil
        import os
        
        process = psutil.Process(os.getpid())
        return process.memory_info().rss / 1024 / 1024
    
    def preload_models(self, model_configs: list[ModelLoadConfig]) -> Dict[str, ModelMetadata]:
        """Preload multiple models"""
        logger.info(f"Preloading {len(model_configs)} models...")
        
        results = {}
        for config in model_configs:
            try:
                _, metadata = self.load_model(config)
                cache_key = self.cache._generate_cache_key(config)
                results[cache_key] = metadata
            except Exception as e:
                logger.error(f"Failed to preload {config.model_name}: {str(e)}")
        
        logger.info(f"Preloaded {len(results)}/{len(model_configs)} models")
        return results
    
    def unload_model(self, cache_key: str) -> None:
        """Unload specific model"""
        self.cache.remove(cache_key)
        logger.info(f"Unloaded model: {cache_key}")
    
    def unload_all(self) -> None:
        """Unload all models"""
        self.cache.clear()
        logger.info("Unloaded all models")
    
    def get_loaded_models(self) -> Dict[str, ModelMetadata]:
        """Get information about loaded models"""
        return self.cache.list_cached()


class BatchInferenceOptimizer:
    """Optimizer for batch inference"""
    
    def __init__(self, model: DocumentUnderstandingModel):
        self.model = model
        self.optimal_batch_size = None
    
    def find_optimal_batch_size(
        self,
        max_batch_size: int = 32,
        test_iterations: int = 3
    ) -> int:
        """Find optimal batch size for this model"""
        logger.info("Finding optimal batch size...")
        
        from PIL import Image
        
        # Create dummy images
        dummy_image = Image.new('RGB', (800, 1000), color='white')
        
        best_batch_size = 1
        best_throughput = 0
        
        for batch_size in [1, 2, 4, 8, 16, 32]:
            if batch_size > max_batch_size:
                break
            
            try:
                # Test this batch size
                total_time = 0
                for _ in range(test_iterations):
                    start = time.time()
                    
                    # Simulate batch processing
                    for _ in range(batch_size):
                        _ = self.model.analyze_layout(dummy_image)
                    
                    total_time += time.time() - start
                
                # Calculate throughput (images per second)
                throughput = (batch_size * test_iterations) / total_time
                
                logger.info(f"Batch size {batch_size}: {throughput:.2f} images/sec")
                
                if throughput > best_throughput:
                    best_throughput = throughput
                    best_batch_size = batch_size
                
            except Exception as e:
                logger.warning(f"Batch size {batch_size} failed: {str(e)}")
                break
        
        self.optimal_batch_size = best_batch_size
        logger.info(f"Optimal batch size: {best_batch_size}")
        
        return best_batch_size
    
    def process_batch(
        self,
        images: list,
        batch_size: Optional[int] = None
    ) -> list:
        """Process images in optimal batches"""
        if batch_size is None:
            batch_size = self.optimal_batch_size or 1
        
        results = []
        
        for i in range(0, len(images), batch_size):
            batch = images[i:i + batch_size]
            
            for image in batch:
                result = self.model.analyze_layout(image)
                results.append(result)
        
        return results


# Global model loader instance
_global_loader: Optional[OptimizedModelLoader] = None


def get_model_loader() -> OptimizedModelLoader:
    """Get global model loader instance"""
    global _global_loader
    
    if _global_loader is None:
        _global_loader = OptimizedModelLoader()
    
    return _global_loader


def load_optimized_model(
    model_name: str,
    device: Optional[str] = None,
    quantization: QuantizationType = QuantizationType.NONE,
    warmup: bool = True
) -> tuple[DocumentUnderstandingModel, ModelMetadata]:
    """Convenience function to load optimized model"""
    
    if device is None:
        device = "mps" if torch.backends.mps.is_available() and settings.enable_gpu else "cpu"
    
    config = ModelLoadConfig(
        model_name=model_name,
        device=device,
        quantization=quantization,
        warmup=warmup
    )
    
    loader = get_model_loader()
    return loader.load_model(config)
