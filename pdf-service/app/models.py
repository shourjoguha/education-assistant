"""Pydantic models for request/response validation"""

from pydantic import BaseModel, Field, validator
from typing import Optional, List, Dict, Any
from enum import Enum
from datetime import datetime


class ProcessingStatus(str, Enum):
    """Processing status enumeration"""
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ProcessingMode(str, Enum):
    """Processing mode enumeration"""
    FAST = "fast"
    BALANCED = "balanced"
    QUALITY = "quality"


class HealthStatus(BaseModel):
    """Health check response"""
    status: str
    service: str
    version: str
    timestamp: datetime
    models_loaded: Dict[str, bool]
    resource_usage: Dict[str, Any]


class ErrorResponse(BaseModel):
    """Error response model"""
    error: str
    message: str
    details: Optional[Dict[str, Any]] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)


class PDFProcessRequest(BaseModel):
    """PDF processing request"""
    document_id: Optional[str] = None
    enable_ocr: bool = True
    extract_tables: bool = True
    extract_images: bool = True
    generate_embeddings: bool = True
    processing_mode: ProcessingMode = ProcessingMode.BALANCED
    chunk_size: Optional[int] = None
    chunk_overlap: Optional[int] = None
    
    @validator("chunk_size")
    def validate_chunk_size(cls, v):
        if v is not None and (v < 128 or v > 2048):
            raise ValueError("Chunk size must be between 128 and 2048")
        return v


class DocumentMetadata(BaseModel):
    """Document metadata"""
    title: Optional[str] = None
    author: Optional[str] = None
    subject: Optional[str] = None
    creator: Optional[str] = None
    producer: Optional[str] = None
    creation_date: Optional[datetime] = None
    modification_date: Optional[datetime] = None
    page_count: int
    file_size: int
    language: Optional[str] = None


class TextChunk(BaseModel):
    """Text chunk with metadata"""
    chunk_id: str
    text: str
    page_number: int
    position: Dict[str, float]
    embedding: Optional[List[float]] = None
    metadata: Dict[str, Any] = {}


class TableData(BaseModel):
    """Extracted table data"""
    table_id: str
    page_number: int
    position: Dict[str, float]
    rows: List[List[str]]
    headers: Optional[List[str]] = None
    quality_score: float


class ImageData(BaseModel):
    """Extracted image data"""
    image_id: str
    page_number: int
    position: Dict[str, float]
    format: str
    width: int
    height: int
    file_path: Optional[str] = None
    caption: Optional[str] = None


class PDFProcessResponse(BaseModel):
    """PDF processing response"""
    document_id: str
    status: ProcessingStatus
    metadata: DocumentMetadata
    chunks: List[TextChunk]
    tables: List[TableData]
    images: List[ImageData]
    processing_time: float
    ocr_used: bool
    errors: List[str] = []


class BatchProcessRequest(BaseModel):
    """Batch processing request"""
    document_ids: List[str]
    processing_options: PDFProcessRequest
    priority: int = Field(default=5, ge=1, le=10)
    schedule_time: Optional[datetime] = None


class BatchStatus(BaseModel):
    """Batch processing status"""
    batch_id: str
    status: ProcessingStatus
    total_documents: int
    completed: int
    failed: int
    progress_percentage: float
    estimated_time_remaining: Optional[float] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class ResourceMetrics(BaseModel):
    """Resource usage metrics"""
    cpu_percent: float
    memory_mb: float
    memory_percent: float
    gpu_memory_mb: Optional[float] = None
    active_workers: int
    queue_size: int
    processing_rate: float
