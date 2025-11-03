"""Configuration management for PDF processing service"""

from pydantic_settings import BaseSettings
from pydantic import Field, validator
from typing import Optional
import os
from pathlib import Path


class Settings(BaseSettings):
    """Application settings with validation"""
    
    # Service Configuration
    service_name: str = Field(default="pdf-processing-service", env="SERVICE_NAME")
    service_host: str = Field(default="0.0.0.0", env="SERVICE_HOST")
    service_port: int = Field(default=8000, env="SERVICE_PORT")
    log_level: str = Field(default="INFO", env="LOG_LEVEL")
    
    # Resource Limits
    max_workers: int = Field(default=2, env="MAX_WORKERS", ge=1, le=8)
    max_batch_size: int = Field(default=10, env="MAX_BATCH_SIZE", ge=1, le=100)
    max_memory_mb: int = Field(default=4096, env="MAX_MEMORY_MB", ge=512)
    enable_gpu: bool = Field(default=False, env="ENABLE_GPU")
    
    # Model Configuration
    embedding_model: str = Field(
        default="sentence-transformers/all-MiniLM-L6-v2",
        env="EMBEDDING_MODEL"
    )
    document_model: Optional[str] = Field(
        default="microsoft/layoutlmv3-base",
        env="DOCUMENT_MODEL"
    )
    model_cache_dir: Path = Field(default=Path("./models"), env="MODEL_CACHE_DIR")
    
    # Processing Configuration
    enable_ocr: bool = Field(default=True, env="ENABLE_OCR")
    ocr_language: str = Field(default="eng", env="OCR_LANGUAGE")
    max_file_size_mb: int = Field(default=100, env="MAX_FILE_SIZE_MB", ge=1, le=500)
    chunk_size: int = Field(default=512, env="CHUNK_SIZE", ge=128, le=2048)
    chunk_overlap: int = Field(default=50, env="CHUNK_OVERLAP", ge=0, le=256)
    
    # Backend Integration
    backend_url: str = Field(default="http://localhost:3001", env="BACKEND_URL")
    backend_api_key: str = Field(default="", env="BACKEND_API_KEY")
    
    # Monitoring
    enable_metrics: bool = Field(default=True, env="ENABLE_METRICS")
    metrics_port: int = Field(default=9090, env="METRICS_PORT")
    
    @validator("log_level")
    def validate_log_level(cls, v):
        """Validate log level"""
        valid_levels = ["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
        if v.upper() not in valid_levels:
            raise ValueError(f"Log level must be one of {valid_levels}")
        return v.upper()
    
    @validator("model_cache_dir")
    def create_cache_dir(cls, v):
        """Ensure model cache directory exists"""
        v = Path(v)
        v.mkdir(parents=True, exist_ok=True)
        return v
    
    @validator("chunk_overlap")
    def validate_chunk_overlap(cls, v, values):
        """Ensure chunk overlap is less than chunk size"""
        if "chunk_size" in values and v >= values["chunk_size"]:
            raise ValueError("Chunk overlap must be less than chunk size")
        return v
    
    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = False


# Global settings instance
settings = Settings()
