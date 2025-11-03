"""Service registry for model management"""

import logging
from typing import Dict, Optional, Any
from pathlib import Path
import torch
from sentence_transformers import SentenceTransformer
from app.config import settings
from app.extractors.model_loader import (
    get_model_loader,
    ModelLoadConfig,
    QuantizationType
)

logger = logging.getLogger(__name__)


class ModelRegistry:
    """Registry for managing ML models"""
    
    def __init__(self):
        self._models: Dict[str, Any] = {}
        self._model_configs: Dict[str, Dict[str, Any]] = {}
        self._initialized = False
    
    def register_model(
        self,
        name: str,
        model_class: type,
        model_path: str,
        config: Optional[Dict[str, Any]] = None
    ) -> None:
        """Register a model configuration"""
        self._model_configs[name] = {
            "class": model_class,
            "path": model_path,
            "config": config or {},
            "loaded": False
        }
        logger.info(f"Registered model: {name}")
    
    def load_model(self, name: str) -> Any:
        """Load a model into memory"""
        if name not in self._model_configs:
            raise ValueError(f"Model {name} not registered")
        
        if name in self._models:
            logger.debug(f"Model {name} already loaded")
            return self._models[name]
        
        config = self._model_configs[name]
        logger.info(f"Loading model: {name} from {config['path']}")
        
        try:
            # Determine device
            device = self._get_device()
            
            # Load model based on class
            model_class = config["class"]
            if model_class == SentenceTransformer:
                model = SentenceTransformer(
                    config["path"],
                    cache_folder=str(settings.model_cache_dir),
                    device=device
                )
            else:
                # Generic model loading
                model = model_class.from_pretrained(
                    config["path"],
                    cache_dir=str(settings.model_cache_dir),
                    **config["config"]
                )
                model.to(device)
            
            self._models[name] = model
            self._model_configs[name]["loaded"] = True
            logger.info(f"Successfully loaded model: {name}")
            
            return model
            
        except Exception as e:
            logger.error(f"Failed to load model {name}: {str(e)}")
            raise
    
    def get_model(self, name: str) -> Any:
        """Get a loaded model"""
        if name not in self._models:
            return self.load_model(name)
        return self._models[name]
    
    def unload_model(self, name: str) -> None:
        """Unload a model from memory"""
        if name in self._models:
            del self._models[name]
            self._model_configs[name]["loaded"] = False
            logger.info(f"Unloaded model: {name}")
            
            # Clear CUDA cache if using GPU
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
    
    def is_loaded(self, name: str) -> bool:
        """Check if a model is loaded"""
        return name in self._models
    
    def get_loaded_models(self) -> Dict[str, bool]:
        """Get status of all registered models"""
        return {
            name: config["loaded"]
            for name, config in self._model_configs.items()
        }
    
    def _get_device(self) -> str:
        """Determine the best available device"""
        if settings.enable_gpu:
            if torch.cuda.is_available():
                return "cuda"
            elif torch.backends.mps.is_available():
                return "mps"  # Apple Silicon GPU
        return "cpu"
    
    def initialize_default_models(self) -> None:
        """Initialize default models"""
        if self._initialized:
            return
        
        logger.info("Initializing default models...")
        
        # Register embedding model
        self.register_model(
            name="embedding",
            model_class=SentenceTransformer,
            model_path=settings.embedding_model
        )
        
        # Optionally register and preload document understanding model
        if settings.document_model and settings.document_model.lower() != "none":
            logger.info(f"Document model configured: {settings.document_model}")
            
            # Register with model loader for optimized loading
            try:
                loader = get_model_loader()
                
                # Determine quantization based on device
                quantization = QuantizationType.NONE
                if settings.enable_gpu:
                    quantization = QuantizationType.FP16  # Use FP16 on GPU
                
                config = ModelLoadConfig(
                    model_name=settings.document_model,
                    device=self._get_device(),
                    quantization=quantization,
                    warmup=True,
                    enable_cache=True
                )
                
                # Preload model in background (optional)
                logger.info("Document model will be loaded on first use")
                
            except Exception as e:
                logger.warning(f"Failed to initialize document model: {str(e)}")
        
        self._initialized = True
        logger.info("Model registry initialized")


# Global model registry instance
model_registry = ModelRegistry()
