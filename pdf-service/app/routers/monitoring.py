"""Monitoring and resource management endpoints"""

from fastapi import APIRouter, HTTPException
from typing import Dict, Any, List
from pydantic import BaseModel
import logging

from app.monitoring.resource_monitor import get_monitor
from app.queue.processing_queue import get_queue
from app.scheduler.batch_scheduler import get_scheduler
from app.processing import get_adaptive_processor, ProcessingMode

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/monitoring", tags=["monitoring"])


class ProcessingModeRequest(BaseModel):
    """Request to set processing mode"""
    mode: ProcessingMode
    manual: bool = True


class AutoProcessingRequest(BaseModel):
    """Request to enable auto-processing"""
    enabled: bool
    schedule_hour: int = 22  # 10 PM default
    schedule_minute: int = 0


@router.get("/health")
async def health_check() -> Dict[str, Any]:
    """
    Health check endpoint
    
    Returns:
        Health status and basic metrics
    """
    try:
        monitor = get_monitor()
        metrics = monitor.get_current_metrics()
        
        if metrics is None:
            return {
                "status": "starting",
                "message": "Resource monitor initializing"
            }
        
        # Determine health status
        status = "healthy"
        if metrics.is_memory_critical():
            status = "critical"
        elif metrics.is_memory_high():
            status = "degraded"
        
        return {
            "status": status,
            "timestamp": metrics.timestamp.isoformat(),
            "memory_percent": metrics.memory_percent,
            "cpu_percent": metrics.cpu_percent
        }
        
    except Exception as e:
        logger.error(f"Health check failed: {str(e)}")
        return {
            "status": "error",
            "message": str(e)
        }


@router.get("/metrics")
async def get_metrics() -> Dict[str, Any]:
    """
    Get current resource metrics
    
    Returns:
        Detailed resource usage metrics
    """
    try:
        monitor = get_monitor()
        return monitor.get_metrics_dict()
        
    except Exception as e:
        logger.error(f"Failed to get metrics: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/queue/stats")
async def get_queue_stats() -> Dict[str, Any]:
    """
    Get processing queue statistics
    
    Returns:
        Queue status and job counts
    """
    try:
        queue = get_queue()
        return await queue.get_queue_stats()
        
    except Exception as e:
        logger.error(f"Failed to get queue stats: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/queue/analytics")
async def get_queue_analytics() -> Dict[str, Any]:
    """
    Get detailed queue analytics
    
    Returns:
        Queue analytics including wait times and processing times
    """
    try:
        queue = get_queue()
        return await queue.get_queue_analytics()
        
    except Exception as e:
        logger.error(f"Failed to get queue analytics: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/queue/jobs/{job_id}")
async def get_job_status(job_id: str) -> Dict[str, Any]:
    """
    Get status of a specific job
    
    Args:
        job_id: Job identifier
    
    Returns:
        Job status information
    """
    try:
        queue = get_queue()
        status = await queue.get_status(job_id)
        
        if status is None:
            raise HTTPException(status_code=404, detail="Job not found")
        
        return status
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get job status: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/queue/jobs/{job_id}")
async def cancel_job(job_id: str) -> Dict[str, Any]:
    """
    Cancel a queued or running job
    
    Args:
        job_id: Job identifier
    
    Returns:
        Cancellation status
    """
    try:
        queue = get_queue()
        success = await queue.cancel_job(job_id)
        
        if not success:
            raise HTTPException(status_code=404, detail="Job not found")
        
        return {
            "success": True,
            "message": f"Job {job_id} cancelled"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to cancel job: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scheduler/batches")
async def get_scheduled_batches() -> Dict[str, Any]:
    """
    Get list of scheduled batches
    
    Returns:
        List of scheduled batch jobs
    """
    try:
        scheduler = get_scheduler()
        batches = scheduler.get_scheduled_batches()
        
        return {
            "scheduled_batches": batches,
            "count": len(batches)
        }
        
    except Exception as e:
        logger.error(f"Failed to get scheduled batches: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/scheduler/batches/{batch_id}")
async def cancel_scheduled_batch(batch_id: str) -> Dict[str, Any]:
    """
    Cancel a scheduled batch
    
    Args:
        batch_id: Batch identifier
    
    Returns:
        Cancellation status
    """
    try:
        scheduler = get_scheduler()
        success = await scheduler.cancel_batch(batch_id)
        
        if not success:
            raise HTTPException(status_code=404, detail="Batch not found")
        
        return {
            "success": True,
            "message": f"Batch {batch_id} cancelled"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to cancel batch: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/dashboard")
async def get_dashboard_data() -> Dict[str, Any]:
    """
    Get comprehensive dashboard data
    
    Returns:
        Combined metrics, queue stats, and system status
    """
    try:
        monitor = get_monitor()
        queue = get_queue()
        scheduler = get_scheduler()
        processor = get_adaptive_processor()
        
        # Get all data
        metrics = monitor.get_metrics_dict()
        queue_stats = await queue.get_queue_stats()
        scheduled_batches = scheduler.get_scheduled_batches()
        alerts = monitor.get_alerts(limit=10)
        bottleneck_analysis = monitor.get_bottleneck_analysis()
        tradeoff = processor.get_quality_vs_speed_tradeoff()
        
        # Determine overall status
        current_metrics = monitor.get_current_metrics()
        if current_metrics:
            if current_metrics.is_memory_critical():
                status = "critical"
            elif current_metrics.is_memory_high():
                status = "degraded"
            else:
                status = "healthy"
        else:
            status = "starting"
        
        return {
            "status": status,
            "metrics": metrics,
            "queue": queue_stats,
            "scheduled_batches": {
                "count": len(scheduled_batches),
                "batches": scheduled_batches
            },
            "alerts": alerts,
            "bottleneck_analysis": bottleneck_analysis,
            "processing": tradeoff
        }
        
    except Exception as e:
        logger.error(f"Failed to get dashboard data: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/processing/mode")
async def get_processing_mode() -> Dict[str, Any]:
    """
    Get current processing mode and configuration
    
    Returns:
        Processing mode and tradeoff information
    """
    try:
        processor = get_adaptive_processor()
        
        return {
            "current_mode": processor.get_current_mode(),
            "tradeoff": processor.get_quality_vs_speed_tradeoff()
        }
        
    except Exception as e:
        logger.error(f"Failed to get processing mode: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/processing/mode")
async def set_processing_mode(request: ProcessingModeRequest) -> Dict[str, Any]:
    """
    Set processing mode
    
    Args:
        request: Processing mode request
    
    Returns:
        Updated processing configuration
    """
    try:
        processor = get_adaptive_processor()
        processor.set_mode(request.mode, manual=request.manual)
        
        return {
            "success": True,
            "mode": request.mode,
            "manual": request.manual,
            "tradeoff": processor.get_quality_vs_speed_tradeoff()
        }
        
    except Exception as e:
        logger.error(f"Failed to set processing mode: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/alerts")
async def get_alerts(limit: int = 20) -> Dict[str, Any]:
    """
    Get recent performance alerts
    
    Args:
        limit: Maximum number of alerts to return
    
    Returns:
        List of recent alerts
    """
    try:
        monitor = get_monitor()
        alerts = monitor.get_alerts(limit=limit)
        
        return {
            "alerts": alerts,
            "count": len(alerts)
        }
        
    except Exception as e:
        logger.error(f"Failed to get alerts: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/bottlenecks")
async def get_bottleneck_analysis() -> Dict[str, Any]:
    """
    Get bottleneck analysis
    
    Returns:
        Bottleneck analysis results
    """
    try:
        monitor = get_monitor()
        return monitor.get_bottleneck_analysis()
        
    except Exception as e:
        logger.error(f"Failed to get bottleneck analysis: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/throughput")
async def get_throughput_metrics() -> Dict[str, Any]:
    """
    Get throughput metrics
    
    Returns:
        Processing throughput statistics
    """
    try:
        monitor = get_monitor()
        return monitor.get_throughput_metrics()
        
    except Exception as e:
        logger.error(f"Failed to get throughput metrics: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/throughput/reset")
async def reset_throughput_metrics() -> Dict[str, Any]:
    """
    Reset throughput metrics
    
    Returns:
        Success status
    """
    try:
        monitor = get_monitor()
        monitor.reset_throughput_metrics()
        
        return {
            "success": True,
            "message": "Throughput metrics reset"
        }
        
    except Exception as e:
        logger.error(f"Failed to reset throughput metrics: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scheduler/reports")
async def get_batch_reports(limit: int = 10) -> Dict[str, Any]:
    """
    Get recent batch processing reports
    
    Args:
        limit: Maximum number of reports to return
    
    Returns:
        List of batch reports
    """
    try:
        scheduler = get_scheduler()
        reports = scheduler.get_batch_reports(limit=limit)
        
        return {
            "reports": reports,
            "count": len(reports)
        }
        
    except Exception as e:
        logger.error(f"Failed to get batch reports: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scheduler/reports/{batch_id}")
async def get_batch_report(batch_id: str) -> Dict[str, Any]:
    """
    Get report for a specific batch
    
    Args:
        batch_id: Batch identifier
    
    Returns:
        Batch report
    """
    try:
        scheduler = get_scheduler()
        report = scheduler.get_batch_report(batch_id)
        
        if report is None:
            raise HTTPException(status_code=404, detail="Batch report not found")
        
        return report
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get batch report: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/scheduler/auto-processing")
async def configure_auto_processing(request: AutoProcessingRequest) -> Dict[str, Any]:
    """
    Configure automatic overnight processing
    
    Args:
        request: Auto-processing configuration
    
    Returns:
        Configuration status
    """
    try:
        scheduler = get_scheduler()
        
        if request.enabled:
            from datetime import time
            
            # TODO: Get the actual processing callback from batch_processing module
            # For now, this is a placeholder
            async def auto_process_callback():
                logger.info("Auto-processing triggered")
                # This would call the actual batch processing logic
                return {
                    "documents_processed": 0,
                    "documents_failed": 0,
                    "total_pages": 0
                }
            
            schedule_time = time(request.schedule_hour, request.schedule_minute)
            scheduler.enable_auto_processing(auto_process_callback, schedule_time)
            
            return {
                "success": True,
                "enabled": True,
                "schedule_time": schedule_time.strftime("%H:%M")
            }
        else:
            scheduler.disable_auto_processing()
            
            return {
                "success": True,
                "enabled": False
            }
        
    except Exception as e:
        logger.error(f"Failed to configure auto-processing: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
