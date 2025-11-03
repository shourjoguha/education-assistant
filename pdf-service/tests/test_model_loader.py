"""Tests for optimized model loader"""

import pytest
import time
from pathlib import Path
from PIL import Image

from app.extractors.model_loader import (
    OptimizedModelLoader,
    ModelCache,
    ModelLoadConfig,
    QuantizationType,
    ModelMetadata,
    BatchInferenceOptimizer,
    get_model_loader,
    load_optimized_model
)
from app.extractors.document_understanding import LayoutLMv3Model


class TestModelCache:
    """Test model cache functionality"""
    
    def test_cache_initialization(self, tmp_path):
        """Test cache initialization"""
        cache = ModelCache(cache_dir=tmp_path)
        assert cache.cache_dir == tmp_path
        assert cache.cache_dir.exists()
    
    def test_cache_put_and_get(self, tmp_path):
        """Test putting and getting from cache"""
        cache = ModelCache(cache_dir=tmp_path)
        
        # Create dummy model
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        metadata = ModelMetadata(
            model_name="test-model",
            device="cpu",
            quantization="none",
            load_time_seconds=1.0,
            memory_mb=100.0,
            warmup_completed=False,
            cache_hit=False,
            timestamp=time.time()
        )
        
        # Put in cache
        cache.put("test_key", model, metadata)
        
        # Get from cache
        cached_model = cache.get("test_key")
        assert cached_model is not None
        assert cached_model == model
        
        # Get metadata
        cached_metadata = cache.get_metadata("test_key")
        assert cached_metadata is not None
        assert cached_metadata.model_name == "test-model"
    
    def test_cache_remove(self, tmp_path):
        """Test removing from cache"""
        cache = ModelCache(cache_dir=tmp_path)
        
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        metadata = ModelMetadata(
            model_name="test-model",
            device="cpu",
            quantization="none",
            load_time_seconds=1.0,
            memory_mb=100.0,
            warmup_completed=False,
            cache_hit=False,
            timestamp=time.time()
        )
        
        cache.put("test_key", model, metadata)
        assert cache.get("test_key") is not None
        
        cache.remove("test_key")
        assert cache.get("test_key") is None
    
    def test_cache_clear(self, tmp_path):
        """Test clearing cache"""
        cache = ModelCache(cache_dir=tmp_path)
        
        # Add multiple models
        for i in range(3):
            model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
            metadata = ModelMetadata(
                model_name=f"model-{i}",
                device="cpu",
                quantization="none",
                load_time_seconds=1.0,
                memory_mb=100.0,
                warmup_completed=False,
                cache_hit=False,
                timestamp=time.time()
            )
            cache.put(f"key_{i}", model, metadata)
        
        assert len(cache.list_cached()) == 3
        
        cache.clear()
        assert len(cache.list_cached()) == 0
    
    def test_cache_list_cached(self, tmp_path):
        """Test listing cached models"""
        cache = ModelCache(cache_dir=tmp_path)
        
        # Initially empty
        assert len(cache.list_cached()) == 0
        
        # Add models
        for i in range(2):
            model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
            metadata = ModelMetadata(
                model_name=f"model-{i}",
                device="cpu",
                quantization="none",
                load_time_seconds=1.0,
                memory_mb=100.0,
                warmup_completed=False,
                cache_hit=False,
                timestamp=time.time()
            )
            cache.put(f"key_{i}", model, metadata)
        
        cached = cache.list_cached()
        assert len(cached) == 2
        assert "key_0" in cached
        assert "key_1" in cached


class TestModelLoadConfig:
    """Test model load configuration"""
    
    def test_default_config(self):
        """Test default configuration"""
        config = ModelLoadConfig(model_name="test-model")
        
        assert config.model_name == "test-model"
        assert config.device == "cpu"
        assert config.quantization == QuantizationType.NONE
        assert config.enable_cache is True
        assert config.warmup is True
        assert config.warmup_iterations == 3
    
    def test_custom_config(self):
        """Test custom configuration"""
        config = ModelLoadConfig(
            model_name="test-model",
            device="cuda",
            quantization=QuantizationType.FP16,
            enable_cache=False,
            warmup=False,
            warmup_iterations=5,
            max_memory_mb=2048
        )
        
        assert config.device == "cuda"
        assert config.quantization == QuantizationType.FP16
        assert config.enable_cache is False
        assert config.warmup is False
        assert config.warmup_iterations == 5
        assert config.max_memory_mb == 2048


class TestOptimizedModelLoader:
    """Test optimized model loader"""
    
    def test_loader_initialization(self, tmp_path):
        """Test loader initialization"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        assert loader.cache == cache
        assert isinstance(loader._loading_locks, dict)
    
    @pytest.mark.slow
    def test_load_model_basic(self, tmp_path):
        """Test basic model loading"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        config = ModelLoadConfig(
            model_name="microsoft/layoutlmv3-base",
            device="cpu",
            warmup=False  # Skip warmup for faster test
        )
        
        model, metadata = loader.load_model(config)
        
        assert model is not None
        assert metadata.model_name == "microsoft/layoutlmv3-base"
        assert metadata.device == "cpu"
        assert metadata.load_time_seconds > 0
        assert metadata.memory_mb > 0
        assert metadata.cache_hit is False
    
    @pytest.mark.slow
    def test_load_model_with_cache(self, tmp_path):
        """Test model loading with cache"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        config = ModelLoadConfig(
            model_name="microsoft/layoutlmv3-base",
            device="cpu",
            warmup=False,
            enable_cache=True
        )
        
        # First load
        model1, metadata1 = loader.load_model(config)
        assert metadata1.cache_hit is False
        
        # Second load (should hit cache)
        model2, metadata2 = loader.load_model(config)
        assert metadata2.cache_hit is True
        assert model1 == model2
    
    def test_get_loaded_models(self, tmp_path):
        """Test getting loaded models"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        # Initially empty
        loaded = loader.get_loaded_models()
        assert len(loaded) == 0
    
    def test_unload_all(self, tmp_path):
        """Test unloading all models"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        loader.unload_all()
        assert len(loader.get_loaded_models()) == 0


class TestQuantizationType:
    """Test quantization types"""
    
    def test_quantization_enum(self):
        """Test quantization enum values"""
        assert QuantizationType.NONE.value == "none"
        assert QuantizationType.FP16.value == "fp16"
        assert QuantizationType.INT8.value == "int8"
        assert QuantizationType.DYNAMIC.value == "dynamic"


class TestBatchInferenceOptimizer:
    """Test batch inference optimizer"""
    
    @pytest.mark.slow
    def test_optimizer_initialization(self):
        """Test optimizer initialization"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        optimizer = BatchInferenceOptimizer(model)
        
        assert optimizer.model == model
        assert optimizer.optimal_batch_size is None
    
    @pytest.mark.slow
    def test_find_optimal_batch_size(self):
        """Test finding optimal batch size"""
        model = LayoutLMv3Model("microsoft/layoutlmv3-base", device="cpu")
        model.load()
        
        try:
            optimizer = BatchInferenceOptimizer(model)
            
            # Find optimal batch size (with small max for faster test)
            optimal = optimizer.find_optimal_batch_size(
                max_batch_size=4,
                test_iterations=1
            )
            
            assert optimal >= 1
            assert optimal <= 4
            assert optimizer.optimal_batch_size == optimal
            
        finally:
            model.unload()


class TestGlobalFunctions:
    """Test global convenience functions"""
    
    def test_get_model_loader(self):
        """Test getting global model loader"""
        loader1 = get_model_loader()
        loader2 = get_model_loader()
        
        # Should return same instance
        assert loader1 is loader2
        assert isinstance(loader1, OptimizedModelLoader)
    
    @pytest.mark.slow
    def test_load_optimized_model(self):
        """Test convenience function for loading model"""
        model, metadata = load_optimized_model(
            model_name="microsoft/layoutlmv3-base",
            device="cpu",
            quantization=QuantizationType.NONE,
            warmup=False
        )
        
        assert model is not None
        assert metadata is not None
        assert metadata.model_name == "microsoft/layoutlmv3-base"


@pytest.mark.integration
class TestModelLoaderIntegration:
    """Integration tests for model loader"""
    
    @pytest.mark.slow
    def test_full_loading_pipeline(self, tmp_path):
        """Test full model loading pipeline"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        config = ModelLoadConfig(
            model_name="microsoft/layoutlmv3-base",
            device="cpu",
            quantization=QuantizationType.NONE,
            warmup=True,
            warmup_iterations=1,
            enable_cache=True
        )
        
        # Load model
        model, metadata = loader.load_model(config)
        
        # Verify model works
        dummy_image = Image.new('RGB', (800, 1000), color='white')
        layout = model.analyze_layout(dummy_image)
        
        assert layout is not None
        assert layout.confidence >= 0
        
        # Verify caching
        model2, metadata2 = loader.load_model(config)
        assert metadata2.cache_hit is True
        
        # Cleanup
        loader.unload_all()
    
    @pytest.mark.slow
    def test_preload_models(self, tmp_path):
        """Test preloading multiple models"""
        cache = ModelCache(cache_dir=tmp_path)
        loader = OptimizedModelLoader(cache=cache)
        
        configs = [
            ModelLoadConfig(
                model_name="microsoft/layoutlmv3-base",
                device="cpu",
                warmup=False
            )
        ]
        
        results = loader.preload_models(configs)
        
        assert len(results) > 0
        
        # Cleanup
        loader.unload_all()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
