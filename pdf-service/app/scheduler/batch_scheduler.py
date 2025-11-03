"""Batch processing scheduler for overnight/background processing"""

import asyncio
import logging
from typing import Optional, List, Callable, Dict, Any
from datetime import datetime, time, timedelta
from dataclasses import dataclass, field
from enum import Enum

logger = logging.getLogger(__name__)


class BatchStatus(str, Enum):
    """Batch execution status"""
    SCHEDULED = "scheduled"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass
class ScheduledBatch:
    """Scheduled batch job"""
    batch_id: str
    schedule_time: datetime
    callback: Callable
    args: tuple
    kwargs: dict
    status: BatchStatus = BatchStatus.SCHEDULED
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error: Optional[str] = None
    result: Any = None
    retry_count: int = 0
    max_retries: int = 3


@dataclass
class BatchReport:
    """Batch execution report"""
    batch_id: str
    started_at: datetime
    completed_at: datetime
    status: BatchStatus
    documents_processed: int = 0
    documents_failed: int = 0
    total_pages: int = 0
    total_time_seconds: float = 0.0
    errors: List[str] = field(default_factory=list)
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            "batch_id": self.batch_id,
            "started_at": self.started_at.isoformat(),
            "completed_at": self.completed_at.isoformat(),
            "status": self.status,
            "documents_processed": self.documents_processed,
            "documents_failed": self.documents_failed,
            "total_pages": self.total_pages,
            "total_time_seconds": self.total_time_seconds,
            "success_rate": (
                self.documents_processed / (self.documents_processed + self.documents_failed) * 100
                if (self.documents_processed + self.documents_failed) > 0
                else 0
            ),
            "errors": self.errors
        }


class BatchScheduler:
    """
    Scheduler for batch processing jobs
    
    Supports:
    - Scheduled execution at specific times
    - Overnight processing mode
    - Recurring batch jobs
    - Automatic retry on failure
    - Batch reports and summaries
    """
    
    def __init__(self):
        self._scheduled_batches: List[ScheduledBatch] = []
        self._completed_batches: List[ScheduledBatch] = []
        self._batch_reports: List[BatchReport] = []
        self._running = False
        self._scheduler_task: Optional[asyncio.Task] = None
        
        # Auto-processing configuration
        self._auto_process_enabled = False
        self._auto_process_callback: Optional[Callable] = None
        self._auto_process_schedule: Optional[time] = None
        
        logger.info("Initialized batch scheduler")
    
    async def schedule_batch(
        self,
        batch_id: str,
        schedule_time: datetime,
        callback: Callable,
        max_retries: int = 3,
        *args,
        **kwargs
    ):
        """
        Schedule a batch for execution at a specific time
        
        Args:
            batch_id: Batch identifier
            schedule_time: When to execute the batch
            callback: Function to call
            max_retries: Maximum number of retry attempts
            *args: Positional arguments for callback
            **kwargs: Keyword arguments for callback
        """
        batch = ScheduledBatch(
            batch_id=batch_id,
            schedule_time=schedule_time,
            callback=callback,
            args=args,
            kwargs=kwargs,
            max_retries=max_retries
        )
        
        self._scheduled_batches.append(batch)
        
        logger.info(
            f"Scheduled batch {batch_id} for {schedule_time.isoformat()}"
        )
    
    async def schedule_overnight(
        self,
        batch_id: str,
        callback: Callable,
        start_hour: int = 22,  # 10 PM
        *args,
        **kwargs
    ):
        """
        Schedule a batch for overnight processing
        
        Args:
            batch_id: Batch identifier
            callback: Function to call
            start_hour: Hour to start (24-hour format)
            *args: Positional arguments for callback
            **kwargs: Keyword arguments for callback
        """
        now = datetime.now()
        
        # Calculate next occurrence of start_hour
        schedule_time = now.replace(
            hour=start_hour,
            minute=0,
            second=0,
            microsecond=0
        )
        
        # If time has passed today, schedule for tomorrow
        if schedule_time <= now:
            from datetime import timedelta
            schedule_time += timedelta(days=1)
        
        await self.schedule_batch(
            batch_id,
            schedule_time,
            callback,
            *args,
            **kwargs
        )
    
    async def cancel_batch(self, batch_id: str) -> bool:
        """Cancel a scheduled batch"""
        for i, batch in enumerate(self._scheduled_batches):
            if batch.batch_id == batch_id:
                del self._scheduled_batches[i]
                logger.info(f"Cancelled scheduled batch {batch_id}")
                return True
        
        return False
    
    def get_scheduled_batches(self) -> List[dict]:
        """Get list of scheduled batches"""
        return [
            {
                "batch_id": batch.batch_id,
                "schedule_time": batch.schedule_time.isoformat(),
                "status": batch.status,
                "retry_count": batch.retry_count,
                "max_retries": batch.max_retries
            }
            for batch in self._scheduled_batches
        ]
    
    def enable_auto_processing(
        self,
        callback: Callable,
        schedule_time: time = time(22, 0),  # 10 PM default
        *args,
        **kwargs
    ):
        """
        Enable automatic processing of pending documents
        
        Args:
            callback: Function to call for processing
            schedule_time: Time to run (default 10 PM)
            *args: Positional arguments for callback
            **kwargs: Keyword arguments for callback
        """
        self._auto_process_enabled = True
        self._auto_process_callback = callback
        self._auto_process_schedule = schedule_time
        
        logger.info(
            f"Enabled auto-processing at {schedule_time.strftime('%H:%M')}"
        )
    
    def disable_auto_processing(self):
        """Disable automatic processing"""
        self._auto_process_enabled = False
        logger.info("Disabled auto-processing")
    
    def get_batch_reports(self, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Get recent batch reports
        
        Args:
            limit: Maximum number of reports to return
        
        Returns:
            List of batch reports
        """
        reports = self._batch_reports[-limit:]
        return [report.to_dict() for report in reports]
    
    def get_batch_report(self, batch_id: str) -> Optional[Dict[str, Any]]:
        """
        Get report for a specific batch
        
        Args:
            batch_id: Batch identifier
        
        Returns:
            Batch report or None if not found
        """
        for report in self._batch_reports:
            if report.batch_id == batch_id:
                return report.to_dict()
        
        return None
    
    async def start(self):
        """Start the scheduler"""
        if self._running:
            logger.warning("Scheduler already running")
            return
        
        self._running = True
        self._scheduler_task = asyncio.create_task(self._scheduler_loop())
        logger.info("Started batch scheduler")
    
    async def stop(self):
        """Stop the scheduler"""
        if not self._running:
            return
        
        self._running = False
        
        if self._scheduler_task:
            self._scheduler_task.cancel()
            try:
                await self._scheduler_task
            except asyncio.CancelledError:
                pass
        
        logger.info("Stopped batch scheduler")
    
    async def _scheduler_loop(self):
        """Main scheduler loop"""
        logger.info("Scheduler loop started")
        
        while self._running:
            try:
                now = datetime.now()
                
                # Check for auto-processing schedule
                if self._auto_process_enabled and self._auto_process_callback:
                    await self._check_auto_processing(now)
                
                # Check for batches to execute
                batches_to_execute = []
                remaining_batches = []
                
                for batch in self._scheduled_batches:
                    if batch.schedule_time <= now and batch.status == BatchStatus.SCHEDULED:
                        batches_to_execute.append(batch)
                    else:
                        remaining_batches.append(batch)
                
                # Update scheduled batches
                self._scheduled_batches = remaining_batches
                
                # Execute due batches
                for batch in batches_to_execute:
                    await self._execute_batch(batch)
                
                # Sleep for a minute before next check
                await asyncio.sleep(60)
                
            except asyncio.CancelledError:
                logger.info("Scheduler cancelled")
                break
            except Exception as e:
                logger.error(f"Scheduler error: {str(e)}", exc_info=True)
                await asyncio.sleep(60)
        
        logger.info("Scheduler loop stopped")
    
    async def _check_auto_processing(self, now: datetime):
        """Check if auto-processing should run"""
        if not self._auto_process_schedule:
            return
        
        # Check if we're at the scheduled time (within 1 minute)
        current_time = now.time()
        schedule_time = self._auto_process_schedule
        
        # Create datetime objects for comparison
        scheduled_dt = now.replace(
            hour=schedule_time.hour,
            minute=schedule_time.minute,
            second=0,
            microsecond=0
        )
        
        # Check if we're within 1 minute of scheduled time
        time_diff = abs((now - scheduled_dt).total_seconds())
        
        if time_diff < 60:
            # Check if we already ran today
            batch_id = f"auto_process_{now.strftime('%Y%m%d')}"
            
            # Check if this batch already exists
            for batch in self._scheduled_batches + self._completed_batches:
                if batch.batch_id == batch_id:
                    return  # Already scheduled or completed
            
            # Schedule the auto-processing batch
            logger.info(f"Scheduling auto-processing batch {batch_id}")
            await self.schedule_batch(
                batch_id,
                now,
                self._auto_process_callback
            )
    
    async def _execute_batch(self, batch: ScheduledBatch):
        """Execute a batch with retry logic and reporting"""
        batch.status = BatchStatus.RUNNING
        batch.started_at = datetime.utcnow()
        
        report_start = datetime.utcnow()
        
        try:
            logger.info(f"Executing batch {batch.batch_id}")
            
            # Execute the callback
            result = await batch.callback(*batch.args, **batch.kwargs)
            
            # Update batch status
            batch.status = BatchStatus.COMPLETED
            batch.completed_at = datetime.utcnow()
            batch.result = result
            
            # Create report
            report = BatchReport(
                batch_id=batch.batch_id,
                started_at=batch.started_at,
                completed_at=batch.completed_at,
                status=BatchStatus.COMPLETED
            )
            
            # Extract metrics from result if available
            if isinstance(result, dict):
                report.documents_processed = result.get("documents_processed", 0)
                report.documents_failed = result.get("documents_failed", 0)
                report.total_pages = result.get("total_pages", 0)
                report.errors = result.get("errors", [])
            
            report.total_time_seconds = (
                batch.completed_at - batch.started_at
            ).total_seconds()
            
            self._batch_reports.append(report)
            self._completed_batches.append(batch)
            
            logger.info(
                f"Completed batch {batch.batch_id} - "
                f"Processed: {report.documents_processed}, "
                f"Failed: {report.documents_failed}, "
                f"Time: {report.total_time_seconds:.1f}s"
            )
            
            # TODO: Send notification (email, webhook, etc.)
            await self._send_batch_notification(report)
            
        except Exception as e:
            batch.error = str(e)
            batch.retry_count += 1
            
            logger.error(
                f"Batch {batch.batch_id} failed (attempt {batch.retry_count}/{batch.max_retries}): {str(e)}",
                exc_info=True
            )
            
            # Retry if we haven't exceeded max retries
            if batch.retry_count < batch.max_retries:
                # Reschedule with exponential backoff
                retry_delay = 2 ** batch.retry_count  # 2, 4, 8 minutes
                retry_time = datetime.utcnow() + timedelta(minutes=retry_delay)
                
                batch.schedule_time = retry_time
                batch.status = BatchStatus.SCHEDULED
                self._scheduled_batches.append(batch)
                
                logger.info(
                    f"Rescheduling batch {batch.batch_id} for {retry_time.isoformat()}"
                )
            else:
                # Max retries exceeded
                batch.status = BatchStatus.FAILED
                batch.completed_at = datetime.utcnow()
                
                # Create failure report
                report = BatchReport(
                    batch_id=batch.batch_id,
                    started_at=batch.started_at,
                    completed_at=batch.completed_at,
                    status=BatchStatus.FAILED,
                    errors=[str(e)]
                )
                
                self._batch_reports.append(report)
                self._completed_batches.append(batch)
                
                logger.error(f"Batch {batch.batch_id} failed permanently after {batch.retry_count} attempts")
                
                # TODO: Send failure notification
                await self._send_batch_notification(report)
    
    async def _send_batch_notification(self, report: BatchReport):
        """
        Send notification about batch completion
        
        Args:
            report: Batch report
        """
        # TODO: Implement notification system (email, webhook, etc.)
        # For now, just log
        logger.info(
            f"Batch notification: {report.batch_id} - "
            f"Status: {report.status}, "
            f"Processed: {report.documents_processed}, "
            f"Failed: {report.documents_failed}"
        )


# Global scheduler instance
batch_scheduler: Optional[BatchScheduler] = None


def get_scheduler() -> BatchScheduler:
    """Get the global batch scheduler"""
    global batch_scheduler
    
    if batch_scheduler is None:
        batch_scheduler = BatchScheduler()
    
    return batch_scheduler
