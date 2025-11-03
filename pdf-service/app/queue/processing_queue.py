"""Processing queue with priority management"""

import asyncio
import logging
import json
import os
from pathlib import Path
from typing import Dict, List, Optional, Callable, Any
from dataclasses import dataclass, field, asdict
from datetime import datetime
from enum import Enum
import heapq
from uuid import uuid4

from app.models import ProcessingStatus
from app.config import settings

logger = logging.getLogger(__name__)


class Priority(int, Enum):
    """Priority levels for queue items"""
    CRITICAL = 1
    HIGH = 3
    NORMAL = 5
    LOW = 7
    BACKGROUND = 10


@dataclass(order=True)
class QueueItem:
    """Item in the processing queue"""
    priority: int
    timestamp: datetime = field(compare=False)
    job_id: str = field(compare=False)
    document_id: str = field(compare=False)
    task: Callable = field(compare=False)
    args: tuple = field(default_factory=tuple, compare=False)
    kwargs: dict = field(default_factory=dict, compare=False)
    status: ProcessingStatus = field(default=ProcessingStatus.PENDING, compare=False)
    result: Any = field(default=None, compare=False)
    error: Optional[str] = field(default=None, compare=False)
    started_at: Optional[datetime] = field(default=None, compare=False)
    completed_at: Optional[datetime] = field(default=None, compare=False)


class ProcessingQueue:
    """
    Priority queue for document processing with resource management
    """
    
    def __init__(self, max_workers: int = 2, persistence_path: Optional[str] = None):
        self.max_workers = max_workers
        self._queue: List[QueueItem] = []
        self._jobs: Dict[str, QueueItem] = {}
        self._active_jobs: Dict[str, asyncio.Task] = {}
        self._lock = asyncio.Lock()
        self._worker_semaphore = asyncio.Semaphore(max_workers)
        self._running = False
        self._worker_task: Optional[asyncio.Task] = None
        
        # Queue persistence for crash recovery
        self._persistence_path = persistence_path or os.path.join(
            os.path.dirname(__file__),
            "../../storage/queue_state.json"
        )
        self._persistence_enabled = True
        
        # Analytics
        self._total_processed = 0
        self._total_failed = 0
        self._total_cancelled = 0
        self._queue_start_time = datetime.utcnow()
        
        logger.info(f"Initialized processing queue with {max_workers} workers")
        
        # Try to restore from persistence
        self._restore_queue()
    
    async def enqueue(
        self,
        document_id: str,
        task: Callable,
        priority: int = Priority.NORMAL,
        *args,
        **kwargs
    ) -> str:
        """
        Add a task to the queue
        
        Args:
            document_id: Document identifier
            task: Callable to execute
            priority: Priority level (lower = higher priority)
            *args: Positional arguments for task
            **kwargs: Keyword arguments for task
        
        Returns:
            job_id: Unique job identifier
        """
        async with self._lock:
            job_id = str(uuid4())
            
            item = QueueItem(
                priority=priority,
                timestamp=datetime.utcnow(),
                job_id=job_id,
                document_id=document_id,
                task=task,
                args=args,
                kwargs=kwargs
            )
            
            heapq.heappush(self._queue, item)
            self._jobs[job_id] = item
            
            logger.info(
                f"Enqueued job {job_id} for document {document_id} "
                f"with priority {priority}. Queue size: {len(self._queue)}"
            )
            
            return job_id
    
    async def get_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """Get status of a job"""
        async with self._lock:
            if job_id not in self._jobs:
                return None
            
            item = self._jobs[job_id]
            
            return {
                "job_id": job_id,
                "document_id": item.document_id,
                "status": item.status,
                "priority": item.priority,
                "enqueued_at": item.timestamp,
                "started_at": item.started_at,
                "completed_at": item.completed_at,
                "error": item.error
            }
    
    async def cancel_job(self, job_id: str) -> bool:
        """Cancel a job"""
        async with self._lock:
            if job_id not in self._jobs:
                return False
            
            item = self._jobs[job_id]
            
            # If job is active, cancel the task
            if job_id in self._active_jobs:
                self._active_jobs[job_id].cancel()
                del self._active_jobs[job_id]
            
            # Update status
            item.status = ProcessingStatus.CANCELLED
            item.completed_at = datetime.utcnow()
            
            logger.info(f"Cancelled job {job_id}")
            return True
    
    async def get_queue_stats(self) -> Dict[str, Any]:
        """Get queue statistics"""
        async with self._lock:
            pending = sum(1 for item in self._jobs.values() if item.status == ProcessingStatus.PENDING)
            processing = sum(1 for item in self._jobs.values() if item.status == ProcessingStatus.PROCESSING)
            completed = sum(1 for item in self._jobs.values() if item.status == ProcessingStatus.COMPLETED)
            failed = sum(1 for item in self._jobs.values() if item.status == ProcessingStatus.FAILED)
            cancelled = sum(1 for item in self._jobs.values() if item.status == ProcessingStatus.CANCELLED)
            
            # Calculate uptime
            uptime_seconds = (datetime.utcnow() - self._queue_start_time).total_seconds()
            
            # Calculate success rate
            total_finished = completed + failed + cancelled
            success_rate = (completed / total_finished * 100) if total_finished > 0 else 0
            
            return {
                "queue_size": len(self._queue),
                "active_workers": len(self._active_jobs),
                "max_workers": self.max_workers,
                "total_jobs": len(self._jobs),
                "pending": pending,
                "processing": processing,
                "completed": completed,
                "failed": failed,
                "cancelled": cancelled,
                "analytics": {
                    "total_processed": self._total_processed,
                    "total_failed": self._total_failed,
                    "total_cancelled": self._total_cancelled,
                    "success_rate": success_rate,
                    "uptime_seconds": uptime_seconds
                }
            }
    
    async def get_queue_analytics(self) -> Dict[str, Any]:
        """Get detailed queue analytics"""
        async with self._lock:
            # Calculate average wait time
            wait_times = []
            processing_times = []
            
            for item in self._jobs.values():
                if item.started_at:
                    wait_time = (item.started_at - item.timestamp).total_seconds()
                    wait_times.append(wait_time)
                
                if item.completed_at and item.started_at:
                    proc_time = (item.completed_at - item.started_at).total_seconds()
                    processing_times.append(proc_time)
            
            avg_wait_time = sum(wait_times) / len(wait_times) if wait_times else 0
            avg_processing_time = sum(processing_times) / len(processing_times) if processing_times else 0
            
            # Priority distribution
            priority_dist = {}
            for item in self._queue:
                priority_dist[item.priority] = priority_dist.get(item.priority, 0) + 1
            
            return {
                "average_wait_time_seconds": avg_wait_time,
                "average_processing_time_seconds": avg_processing_time,
                "priority_distribution": priority_dist,
                "total_jobs_processed": self._total_processed,
                "total_jobs_failed": self._total_failed,
                "total_jobs_cancelled": self._total_cancelled
            }
    
    async def start(self):
        """Start the queue worker"""
        if self._running:
            logger.warning("Queue worker already running")
            return
        
        self._running = True
        self._worker_task = asyncio.create_task(self._worker())
        logger.info("Started queue worker")
    
    async def stop(self):
        """Stop the queue worker"""
        if not self._running:
            return
        
        self._running = False
        
        # Persist queue state before stopping
        self._persist_queue()
        
        # Cancel all active jobs
        for task in self._active_jobs.values():
            task.cancel()
        
        # Wait for worker to finish
        if self._worker_task:
            await self._worker_task
        
        logger.info("Stopped queue worker")
    
    async def _worker(self):
        """Main worker loop"""
        logger.info("Queue worker started")
        
        while self._running:
            try:
                # Get next item from queue
                item = await self._get_next_item()
                
                if item is None:
                    # No items in queue, wait a bit
                    await asyncio.sleep(1)
                    continue
                
                # Process item
                await self._process_item(item)
                
            except asyncio.CancelledError:
                logger.info("Worker cancelled")
                break
            except Exception as e:
                logger.error(f"Worker error: {str(e)}", exc_info=True)
                await asyncio.sleep(1)
        
        logger.info("Queue worker stopped")
    
    async def _get_next_item(self) -> Optional[QueueItem]:
        """Get next item from queue"""
        async with self._lock:
            if not self._queue:
                return None
            
            # Get highest priority item
            item = heapq.heappop(self._queue)
            return item
    
    async def _process_item(self, item: QueueItem):
        """Process a queue item"""
        # Acquire worker semaphore
        async with self._worker_semaphore:
            try:
                # Update status
                item.status = ProcessingStatus.PROCESSING
                item.started_at = datetime.utcnow()
                
                logger.info(f"Processing job {item.job_id} for document {item.document_id}")
                
                # Create task
                task = asyncio.create_task(
                    item.task(*item.args, **item.kwargs)
                )
                
                # Track active job
                async with self._lock:
                    self._active_jobs[item.job_id] = task
                
                # Wait for completion
                result = await task
                
                # Update status
                item.status = ProcessingStatus.COMPLETED
                item.result = result
                item.completed_at = datetime.utcnow()
                
                # Update analytics
                self._total_processed += 1
                
                logger.info(f"Completed job {item.job_id}")
                
            except asyncio.CancelledError:
                item.status = ProcessingStatus.CANCELLED
                item.completed_at = datetime.utcnow()
                
                # Update analytics
                self._total_cancelled += 1
                
                logger.info(f"Job {item.job_id} was cancelled")
                
            except Exception as e:
                item.status = ProcessingStatus.FAILED
                item.error = str(e)
                item.completed_at = datetime.utcnow()
                
                # Update analytics
                self._total_failed += 1
                
                logger.error(f"Job {item.job_id} failed: {str(e)}", exc_info=True)
                
            finally:
                # Remove from active jobs
                async with self._lock:
                    if item.job_id in self._active_jobs:
                        del self._active_jobs[item.job_id]
                
                # Persist queue state periodically
                if self._total_processed % 10 == 0:
                    self._persist_queue()
    
    def _persist_queue(self):
        """Persist queue state to disk for crash recovery"""
        if not self._persistence_enabled:
            return
        
        try:
            # Create directory if it doesn't exist
            Path(self._persistence_path).parent.mkdir(parents=True, exist_ok=True)
            
            # Serialize queue state (only pending jobs)
            state = {
                "timestamp": datetime.utcnow().isoformat(),
                "pending_jobs": []
            }
            
            for item in self._queue:
                if item.status == ProcessingStatus.PENDING:
                    # We can't serialize the task callable, so we skip it
                    # In a real implementation, you'd need a way to reconstruct tasks
                    state["pending_jobs"].append({
                        "job_id": item.job_id,
                        "document_id": item.document_id,
                        "priority": item.priority,
                        "timestamp": item.timestamp.isoformat()
                    })
            
            # Write to file
            with open(self._persistence_path, 'w') as f:
                json.dump(state, f, indent=2)
            
            logger.debug(f"Persisted queue state ({len(state['pending_jobs'])} pending jobs)")
            
        except Exception as e:
            logger.error(f"Failed to persist queue state: {str(e)}")
    
    def _restore_queue(self):
        """Restore queue state from disk"""
        if not self._persistence_enabled:
            return
        
        try:
            if not os.path.exists(self._persistence_path):
                logger.info("No persisted queue state found")
                return
            
            with open(self._persistence_path, 'r') as f:
                state = json.load(f)
            
            pending_count = len(state.get("pending_jobs", []))
            
            if pending_count > 0:
                logger.info(
                    f"Found {pending_count} pending jobs from previous session. "
                    "Note: Tasks cannot be automatically restored and must be re-enqueued."
                )
            
            # Clean up the persistence file
            os.remove(self._persistence_path)
            
        except Exception as e:
            logger.error(f"Failed to restore queue state: {str(e)}")


# Global queue instance
processing_queue: Optional[ProcessingQueue] = None


def get_queue() -> ProcessingQueue:
    """Get the global processing queue"""
    global processing_queue
    
    if processing_queue is None:
        from app.config import settings
        processing_queue = ProcessingQueue(max_workers=settings.max_workers)
    
    return processing_queue
