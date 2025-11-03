"""Adaptive processing with dynamic resource management"""

import logging
from typing import Dict, Any, Optional, Callable
from enum import Enum
from dataclasses import dataclass

from app.monitoring import get_monitor
from app.config import settings

logger = logging.getLogger(__name__)


class ProcessingMode(str, Enum):
    """Processing mode selection"""
    FAST = "fast"  # Prioritize speed, lower quality
    BALANCED = "balanced"  # Balance speed and quality
    QUALITY = "quality"  # Prioritize quality, slower
    AUTO = "auto"  # Automatically adjust based on resources


@dataclass
class ProcessingConfig:
    """Configuration for adaptive processing"""
    mode: ProcessingMode
    batch_size: int
    use_ocr: bool
    use_document_understanding: bool
    embedding_model: str
    max_pages_per_batch: int
    enable_table_extraction: bool
    enable_image_extraction: bool
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            "mode": self.mode,
            "batch_size": self.batch_size,
            "use_ocr": self.use_ocr,
            "use_document_understanding": self.use_document_understanding,
            "embedding_model": self.embedding_model,
            "max_pages_per_batch": self.max_pages_per_batch,
            "enable_table_extraction": self.enable_table_extraction,
            "enable_image_extraction": self.enable_image_extraction
        }


class AdaptiveProcessor:
    """
    Adaptive processing manager that adjusts processing parameters
    based on system resources and requirements
    """
    
    def __init__(self):
        self._current_mode = ProcessingMode.BALANCED
        self._manual_mode = False  # If True, don't auto-adjust
        
        # Mode configurations
        self._mode_configs = {
            ProcessingMode.FAST: {
                "use_ocr": False,
                "use_document_understanding": False,
                "embedding_model": "all-MiniLM-L6-v2",  # Fastest, smallest
                "max_pages_per_batch": 20,
                "enable_table_extraction": False,
                "enable_image_extraction": False
            },
            ProcessingMode.BALANCED: {
                "use_ocr": True,
                "use_document_understanding": False,
                "embedding_model": "all-mpnet-base-v2",  # Good balance
                "max_pages_per_batch": 10,
                "enable_table_extraction": True,
                "enable_image_extraction": True
            },
            ProcessingMode.QUALITY: {
                "use_ocr": True,
                "use_document_understanding": True,
                "embedding_model": "multi-qa-mpnet-base-v2",  # Best quality
                "max_pages_per_batch": 5,
                "enable_table_extraction": True,
                "enable_image_extraction": True
            }
        }
        
        logger.info(f"Initialized adaptive processor (mode: {self._current_mode})")
    
    def set_mode(self, mode: ProcessingMode, manual: bool = True):
        """
        Set processing mode
        
        Args:
            mode: Processing mode to use
            manual: If True, prevent auto-adjustment
        """
        self._current_mode = mode
        self._manual_mode = manual
        
        logger.info(
            f"Set processing mode to {mode} "
            f"({'manual' if manual else 'auto-adjustable'})"
        )
    
    def get_current_mode(self) -> ProcessingMode:
        """Get current processing mode"""
        return self._current_mode
    
    def get_processing_config(
        self,
        document_pages: Optional[int] = None,
        force_mode: Optional[ProcessingMode] = None
    ) -> ProcessingConfig:
        """
        Get processing configuration based on current mode and resources
        
        Args:
            document_pages: Number of pages in document (for optimization)
            force_mode: Force a specific mode (overrides current)
        
        Returns:
            Processing configuration
        """
        # Determine mode to use
        mode = force_mode if force_mode else self._current_mode
        
        # Auto-adjust if in AUTO mode and not manually set
        if mode == ProcessingMode.AUTO and not self._manual_mode:
            mode = self._auto_select_mode()
        
        # Get base config for mode
        base_config = self._mode_configs.get(mode, self._mode_configs[ProcessingMode.BALANCED])
        
        # Get resource-based batch size
        monitor = get_monitor()
        batch_size = monitor.get_recommended_batch_size()
        
        # Adjust batch size based on document size
        if document_pages:
            if document_pages > 100:
                # Large document - reduce batch size
                batch_size = max(1, batch_size // 2)
            elif document_pages < 10:
                # Small document - can increase batch size
                batch_size = min(settings.max_batch_size, batch_size * 2)
        
        # Apply memory-based throttling
        batch_size = self._apply_memory_throttling(batch_size)
        
        # Create config
        config = ProcessingConfig(
            mode=mode,
            batch_size=batch_size,
            use_ocr=base_config["use_ocr"],
            use_document_understanding=base_config["use_document_understanding"],
            embedding_model=base_config["embedding_model"],
            max_pages_per_batch=base_config["max_pages_per_batch"],
            enable_table_extraction=base_config["enable_table_extraction"],
            enable_image_extraction=base_config["enable_image_extraction"]
        )
        
        return config
    
    def _auto_select_mode(self) -> ProcessingMode:
        """
        Automatically select processing mode based on system resources
        
        Returns:
            Recommended processing mode
        """
        monitor = get_monitor()
        metrics = monitor.get_current_metrics()
        
        if metrics is None:
            return ProcessingMode.BALANCED
        
        # Check memory pressure
        if metrics.is_memory_critical():
            logger.info("Auto-selecting FAST mode due to critical memory")
            return ProcessingMode.FAST
        
        if metrics.is_memory_high():
            logger.info("Auto-selecting BALANCED mode due to high memory")
            return ProcessingMode.BALANCED
        
        # Check CPU usage
        if metrics.cpu_percent > 80:
            logger.info("Auto-selecting BALANCED mode due to high CPU")
            return ProcessingMode.BALANCED
        
        # If resources are available, use quality mode
        if metrics.memory_percent < 60 and metrics.cpu_percent < 50:
            logger.info("Auto-selecting QUALITY mode - resources available")
            return ProcessingMode.QUALITY
        
        # Default to balanced
        return ProcessingMode.BALANCED
    
    def _apply_memory_throttling(self, batch_size: int) -> int:
        """
        Apply memory-based throttling to batch size
        
        Args:
            batch_size: Requested batch size
        
        Returns:
            Throttled batch size
        """
        monitor = get_monitor()
        metrics = monitor.get_current_metrics()
        
        if metrics is None:
            return batch_size
        
        # Aggressive throttling if memory is critical
        if metrics.is_memory_critical(0.95):
            throttled = 1
            logger.warning(
                f"Critical memory throttling: {batch_size} -> {throttled}"
            )
            return throttled
        
        # Moderate throttling if memory is high
        if metrics.is_memory_high(0.85):
            throttled = max(1, batch_size // 2)
            logger.info(
                f"Memory throttling: {batch_size} -> {throttled} "
                f"(memory: {metrics.memory_percent:.1f}%)"
            )
            return throttled
        
        return batch_size
    
    def should_switch_model(self) -> Optional[str]:
        """
        Check if we should switch to a lighter model due to resource constraints
        
        Returns:
            Model name to switch to, or None if no switch needed
        """
        monitor = get_monitor()
        metrics = monitor.get_current_metrics()
        
        if metrics is None:
            return None
        
        # If memory is critical, suggest lightest model
        if metrics.is_memory_critical():
            current_config = self.get_processing_config()
            if current_config.embedding_model != "all-MiniLM-L6-v2":
                logger.warning(
                    "Recommending model switch to all-MiniLM-L6-v2 due to memory pressure"
                )
                return "all-MiniLM-L6-v2"
        
        return None
    
    def get_quality_vs_speed_tradeoff(self) -> Dict[str, Any]:
        """
        Get current quality vs speed tradeoff information
        
        Returns:
            Tradeoff information
        """
        config = self.get_processing_config()
        
        # Calculate quality score (0-100)
        quality_score = 0
        if config.use_ocr:
            quality_score += 20
        if config.use_document_understanding:
            quality_score += 30
        if config.enable_table_extraction:
            quality_score += 20
        if config.enable_image_extraction:
            quality_score += 10
        if config.embedding_model == "multi-qa-mpnet-base-v2":
            quality_score += 20
        elif config.embedding_model == "all-mpnet-base-v2":
            quality_score += 10
        
        # Calculate speed score (inverse of quality, roughly)
        speed_score = 100 - quality_score
        
        return {
            "mode": config.mode,
            "quality_score": quality_score,
            "speed_score": speed_score,
            "features_enabled": {
                "ocr": config.use_ocr,
                "document_understanding": config.use_document_understanding,
                "table_extraction": config.enable_table_extraction,
                "image_extraction": config.enable_image_extraction
            },
            "embedding_model": config.embedding_model,
            "batch_size": config.batch_size
        }


# Global processor instance
adaptive_processor: Optional[AdaptiveProcessor] = None


def get_adaptive_processor() -> AdaptiveProcessor:
    """Get the global adaptive processor"""
    global adaptive_processor
    
    if adaptive_processor is None:
        adaptive_processor = AdaptiveProcessor()
    
    return adaptive_processor
