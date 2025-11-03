"""
Batch embedding generation with memory management and progress tracking.

This module provides efficient batch processing of embeddings with resource
monitoring, queue management, and resumable processing.
"""

import logging
import time
import psutil
from typing import List, Dict, Optional, Callable, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
import json
import numpy as np
from datetime import datetime, timedelta

from .embedding_extractor import EmbeddingExtractor
from .text_chunker import TextChunk

logger = logging.getLogger(__name__)


class JobStatus(Enum):
    """Status of embedding generation job"""
    PENDING = "pending"
    RUNNING = "running"
    PAUSED = "paused"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class JobPriority(Enum):
    """Priority levels for jobs"""
    LOW = 1
    NORMAL = 2
    HIGH = 3
    URGENT = 4


@dataclass
class EmbeddingJob:
    """Represents a batch embedding generation job"""
    job_id: str
    chunks: List[TextChunk]
    priority: JobPriority = JobPriority.NORMAL
    status: JobStatus = JobStatus.PENDING
    progress: float = 0.0
    embeddings: List[np.ndarray] = field(default_factory=list)
    error: Optional[str] = None
    created_at: datetime = field(default_factory=datetime.now)
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    metadata: Dict = field(default_factory=dict)
    
    def to_dict(self) -> Dict:
        """Convert job to dictionary"""
        return {
            "job_id": self.job_id,
            "priority": self.priority.value,
            "status": self.status.value,
            "progress": self.progress,
            "total_chunks": len(self.chunks),
            "completed_chunks": len(self.embeddings),
            "error": self.error,
            "created_at": self.created_at.isoformat(),
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "metadata": self.metadata
        }


@dataclass
class BatchConfig:
    """Configuration for batch processing"""
    initial_batch_size: int = 32
    min_batch_size: int = 4
    max_batch_size: int = 128
    memory_threshold_mb: int = 1024  # Reduce batch size if memory exceeds this
    memory_critical_mb: int = 2048   # Pause processing if memory exceeds this
    adaptive_sizing: bool = True
    save_checkpoints: bool = True
    checkpoint_interval: int = 100   # Save every N chunks


class BatchEmbeddingGenerator:
    """
    Generate embeddings in batches with resource management.
    
    Features:
    - Adaptive batch sizing based on memory usage
    - Progress tracking and ETA calculation
    - Resumable processing with checkpoints
    - Priority queue for job management
    - Memory monitoring and throttling
    """
    
    def __init__(
        self,
        extractor: EmbeddingExtractor,
        config: Optional[BatchConfig] = None,
        checkpoint_dir: Optional[Path] = None
    ):
        """
        Initialize batch embedding generator.
        
        Args:
            extractor: EmbeddingExtractor instance
            config: Batch processing configuration
            checkpoint_dir: Directory for saving checkpoints
        """
        self.extractor = extractor
        self.config = config or BatchConfig()
        self.checkpoint_dir = Path(checkpoint_dir) if checkpoint_dir else Path("./checkpoints")
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        
        # Job queue (sorted by priority)
        self.jobs: List[EmbeddingJob] = []
        self.current_job: Optional[EmbeddingJob] = None
        
        # Performance tracking
        self.current_batch_size = self.config.initial_batch_size
        self.processing_times: List[float] = []
        
        logger.info(f"BatchEmbeddingGenerator initialized with batch size: {self.current_batch_size}")
    
    def add_job(
        self,
        job_id: str,
        chunks: List[TextChunk],
        priority: JobPriority = JobPriority.NORMAL,
        metadata: Optional[Dict] = None
    ) -> EmbeddingJob:
        """
        Add a new embedding generation job to the queue.
        
        Args:
            job_id: Unique job identifier
            chunks: List of text chunks to process
            priority: Job priority
            metadata: Optional metadata
            
        Returns:
            Created EmbeddingJob
        """
        job = EmbeddingJob(
            job_id=job_id,
            chunks=chunks,
            priority=priority,
            metadata=metadata or {}
        )
        
        self.jobs.append(job)
        self._sort_jobs()
        
        logger.info(f"Added job {job_id} with {len(chunks)} chunks (priority: {priority.name})")
        return job
    
    def _sort_jobs(self):
        """Sort jobs by priority (highest first)"""
        self.jobs.sort(key=lambda j: j.priority.value, reverse=True)
    
    def get_job_status(self, job_id: str) -> Optional[Dict]:
        """Get status of a specific job"""
        # Check current job
        if self.current_job and self.current_job.job_id == job_id:
            return self.current_job.to_dict()
        
        # Check queued jobs
        for job in self.jobs:
            if job.job_id == job_id:
                return job.to_dict()
        
        # Check completed jobs from checkpoints
        checkpoint_file = self.checkpoint_dir / f"{job_id}.json"
        if checkpoint_file.exists():
            with open(checkpoint_file, 'r') as f:
                return json.load(f)
        
        return None
    
    def cancel_job(self, job_id: str) -> bool:
        """Cancel a pending or running job"""
        # Cancel current job
        if self.current_job and self.current_job.job_id == job_id:
            self.current_job.status = JobStatus.CANCELLED
            logger.info(f"Cancelled current job: {job_id}")
            return True
        
        # Cancel queued job
        for i, job in enumerate(self.jobs):
            if job.job_id == job_id:
                job.status = JobStatus.CANCELLED
                self.jobs.pop(i)
                logger.info(f"Cancelled queued job: {job_id}")
                return True
        
        return False
    
    def process_job(
        self,
        job: EmbeddingJob,
        progress_callback: Optional[Callable[[float, str], None]] = None
    ) -> EmbeddingJob:
        """
        Process a single job.
        
        Args:
            job: Job to process
            progress_callback: Optional callback for progress updates
            
        Returns:
            Completed job with embeddings
        """
        self.current_job = job
        job.status = JobStatus.RUNNING
        job.started_at = datetime.now()
        
        logger.info(f"Processing job {job.job_id} with {len(job.chunks)} chunks")
        
        try:
            # Check for existing checkpoint
            checkpoint = self._load_checkpoint(job.job_id)
            if checkpoint:
                job.embeddings = checkpoint["embeddings"]
                start_idx = len(job.embeddings)
                logger.info(f"Resuming from checkpoint at chunk {start_idx}")
            else:
                start_idx = 0
            
            # Process chunks in batches
            total_chunks = len(job.chunks)
            
            for i in range(start_idx, total_chunks, self.current_batch_size):
                # Check if job was cancelled
                if job.status == JobStatus.CANCELLED:
                    logger.info(f"Job {job.job_id} was cancelled")
                    break
                
                # Check memory and adjust batch size
                self._check_memory_and_adjust()
                
                # Get batch
                batch_end = min(i + self.current_batch_size, total_chunks)
                batch_chunks = job.chunks[i:batch_end]
                batch_texts = [chunk.text for chunk in batch_chunks]
                
                # Generate embeddings
                start_time = time.time()
                batch_embeddings = self.extractor.encode_batch(
                    batch_texts,
                    batch_size=self.current_batch_size,
                    show_progress=False
                )
                batch_time = time.time() - start_time
                
                # Track performance
                self.processing_times.append(batch_time / len(batch_texts))
                
                # Store embeddings
                for embedding in batch_embeddings:
                    job.embeddings.append(embedding)
                
                # Update progress
                job.progress = len(job.embeddings) / total_chunks
                
                # Calculate ETA
                eta = self._calculate_eta(len(job.embeddings), total_chunks)
                
                # Progress callback
                if progress_callback:
                    progress_callback(job.progress, f"ETA: {eta}")
                
                # Log progress
                if (i // self.current_batch_size) % 10 == 0:
                    logger.info(
                        f"Job {job.job_id}: {len(job.embeddings)}/{total_chunks} chunks "
                        f"({job.progress*100:.1f}%) - ETA: {eta}"
                    )
                
                # Save checkpoint
                if self.config.save_checkpoints and len(job.embeddings) % self.config.checkpoint_interval == 0:
                    self._save_checkpoint(job)
            
            # Mark as completed
            if job.status != JobStatus.CANCELLED:
                job.status = JobStatus.COMPLETED
                job.completed_at = datetime.now()
                job.progress = 1.0
                
                # Save final checkpoint
                if self.config.save_checkpoints:
                    self._save_checkpoint(job)
                
                logger.info(f"Job {job.job_id} completed successfully")
        
        except Exception as e:
            job.status = JobStatus.FAILED
            job.error = str(e)
            logger.error(f"Job {job.job_id} failed: {e}", exc_info=True)
        
        finally:
            self.current_job = None
        
        return job
    
    def process_queue(
        self,
        progress_callback: Optional[Callable[[str, float, str], None]] = None
    ) -> List[EmbeddingJob]:
        """
        Process all jobs in the queue.
        
        Args:
            progress_callback: Optional callback(job_id, progress, message)
            
        Returns:
            List of completed jobs
        """
        completed_jobs = []
        
        while self.jobs:
            job = self.jobs.pop(0)
            
            # Create job-specific callback
            job_callback = None
            if progress_callback:
                job_callback = lambda p, m: progress_callback(job.job_id, p, m)
            
            # Process job
            completed_job = self.process_job(job, job_callback)
            completed_jobs.append(completed_job)
            
            # Stop if job was cancelled or failed
            if completed_job.status in [JobStatus.CANCELLED, JobStatus.FAILED]:
                logger.warning(f"Stopping queue processing due to job status: {completed_job.status.value}")
                break
        
        return completed_jobs
    
    def _check_memory_and_adjust(self):
        """Check memory usage and adjust batch size if needed"""
        memory_mb = psutil.Process().memory_info().rss / 1024 / 1024
        
        # Critical memory - pause processing
        if memory_mb > self.config.memory_critical_mb:
            logger.warning(f"Critical memory usage: {memory_mb:.0f}MB - pausing")
            time.sleep(2)  # Wait for GC
            return
        
        # High memory - reduce batch size
        if memory_mb > self.config.memory_threshold_mb and self.config.adaptive_sizing:
            if self.current_batch_size > self.config.min_batch_size:
                self.current_batch_size = max(
                    self.config.min_batch_size,
                    self.current_batch_size // 2
                )
                logger.info(f"Reduced batch size to {self.current_batch_size} (memory: {memory_mb:.0f}MB)")
        
        # Low memory - increase batch size
        elif memory_mb < self.config.memory_threshold_mb * 0.5 and self.config.adaptive_sizing:
            if self.current_batch_size < self.config.max_batch_size:
                self.current_batch_size = min(
                    self.config.max_batch_size,
                    self.current_batch_size * 2
                )
                logger.debug(f"Increased batch size to {self.current_batch_size}")
    
    def _calculate_eta(self, completed: int, total: int) -> str:
        """Calculate estimated time to completion"""
        if not self.processing_times or completed == 0:
            return "calculating..."
        
        # Average time per chunk
        avg_time = sum(self.processing_times[-100:]) / len(self.processing_times[-100:])
        
        # Remaining chunks
        remaining = total - completed
        
        # Estimated seconds
        eta_seconds = remaining * avg_time
        
        # Format as human-readable
        if eta_seconds < 60:
            return f"{eta_seconds:.0f}s"
        elif eta_seconds < 3600:
            return f"{eta_seconds/60:.1f}m"
        else:
            return f"{eta_seconds/3600:.1f}h"
    
    def _save_checkpoint(self, job: EmbeddingJob):
        """Save job checkpoint to disk"""
        checkpoint_file = self.checkpoint_dir / f"{job.job_id}.json"
        
        try:
            # Save embeddings separately (binary format)
            embeddings_file = self.checkpoint_dir / f"{job.job_id}_embeddings.npy"
            embeddings_array = np.array(job.embeddings)
            np.save(embeddings_file, embeddings_array)
            
            # Save job metadata
            checkpoint_data = {
                "job_id": job.job_id,
                "status": job.status.value,
                "progress": job.progress,
                "total_chunks": len(job.chunks),
                "completed_chunks": len(job.embeddings),
                "embeddings_file": str(embeddings_file),
                "created_at": job.created_at.isoformat(),
                "started_at": job.started_at.isoformat() if job.started_at else None,
                "metadata": job.metadata
            }
            
            with open(checkpoint_file, 'w') as f:
                json.dump(checkpoint_data, f, indent=2)
            
            logger.debug(f"Saved checkpoint for job {job.job_id}")
        
        except Exception as e:
            logger.error(f"Failed to save checkpoint: {e}")
    
    def _load_checkpoint(self, job_id: str) -> Optional[Dict]:
        """Load job checkpoint from disk"""
        checkpoint_file = self.checkpoint_dir / f"{job_id}.json"
        
        if not checkpoint_file.exists():
            return None
        
        try:
            with open(checkpoint_file, 'r') as f:
                checkpoint_data = json.load(f)
            
            # Load embeddings
            embeddings_file = Path(checkpoint_data["embeddings_file"])
            if embeddings_file.exists():
                embeddings_array = np.load(embeddings_file)
                embeddings = [emb for emb in embeddings_array]
                
                return {
                    "embeddings": embeddings,
                    "metadata": checkpoint_data
                }
        
        except Exception as e:
            logger.error(f"Failed to load checkpoint: {e}")
        
        return None
    
    def clear_checkpoints(self, job_id: Optional[str] = None):
        """Clear checkpoints for a specific job or all jobs"""
        if job_id:
            # Clear specific job
            checkpoint_file = self.checkpoint_dir / f"{job_id}.json"
            embeddings_file = self.checkpoint_dir / f"{job_id}_embeddings.npy"
            
            if checkpoint_file.exists():
                checkpoint_file.unlink()
            if embeddings_file.exists():
                embeddings_file.unlink()
            
            logger.info(f"Cleared checkpoint for job {job_id}")
        else:
            # Clear all checkpoints
            for file in self.checkpoint_dir.glob("*"):
                file.unlink()
            logger.info("Cleared all checkpoints")
    
    def get_stats(self) -> Dict:
        """Get processing statistics"""
        return {
            "current_batch_size": self.current_batch_size,
            "queued_jobs": len(self.jobs),
            "current_job": self.current_job.job_id if self.current_job else None,
            "avg_processing_time": sum(self.processing_times[-100:]) / len(self.processing_times[-100:]) if self.processing_times else 0,
            "memory_usage_mb": psutil.Process().memory_info().rss / 1024 / 1024
        }
