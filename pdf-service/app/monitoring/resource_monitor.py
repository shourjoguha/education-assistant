"""Resource monitoring and management"""

import asyncio
import logging
import psutil
import os
from typing import Dict, Any, Optional, List
from datetime import datetime, timedelta
from dataclasses import dataclass, field
from collections import deque

from app.config import settings

logger = logging.getLogger(__name__)


@dataclass
class ResourceMetrics:
    """Resource usage metrics"""
    timestamp: datetime
    cpu_percent: float
    memory_mb: float
    memory_percent: float
    available_memory_mb: float
    gpu_memory_mb: Optional[float]
    thread_count: int
    
    def is_memory_critical(self, threshold: float = 0.9) -> bool:
        """Check if memory usage is critical"""
        return self.memory_percent / 100.0 > threshold
    
    def is_memory_high(self, threshold: float = 0.75) -> bool:
        """Check if memory usage is high"""
        return self.memory_percent / 100.0 > threshold


@dataclass
class ThroughputMetrics:
    """Processing throughput metrics"""
    documents_processed: int = 0
    pages_processed: int = 0
    embeddings_generated: int = 0
    total_processing_time: float = 0.0
    last_reset: datetime = field(default_factory=datetime.utcnow)
    
    def get_documents_per_minute(self) -> float:
        """Calculate documents processed per minute"""
        elapsed = (datetime.utcnow() - self.last_reset).total_seconds() / 60
        if elapsed == 0:
            return 0.0
        return self.documents_processed / elapsed
    
    def get_pages_per_minute(self) -> float:
        """Calculate pages processed per minute"""
        elapsed = (datetime.utcnow() - self.last_reset).total_seconds() / 60
        if elapsed == 0:
            return 0.0
        return self.pages_processed / elapsed
    
    def get_avg_processing_time(self) -> float:
        """Calculate average processing time per document"""
        if self.documents_processed == 0:
            return 0.0
        return self.total_processing_time / self.documents_processed


@dataclass
class PerformanceAlert:
    """Performance alert"""
    timestamp: datetime
    level: str  # 'warning', 'critical'
    category: str  # 'memory', 'cpu', 'throughput'
    message: str
    metrics: Dict[str, Any]


class ResourceMonitor:
    """
    Monitor system resources and adjust processing accordingly
    """
    
    def __init__(self, check_interval: float = 5.0, history_size: int = 100):
        self.check_interval = check_interval
        self._running = False
        self._monitor_task: Optional[asyncio.Task] = None
        self._current_metrics: Optional[ResourceMetrics] = None
        self._process = psutil.Process(os.getpid())
        
        # Adaptive batch sizing
        self._current_batch_size = settings.max_batch_size
        self._min_batch_size = 1
        self._max_batch_size = settings.max_batch_size
        
        # Metrics history for trend analysis
        self._metrics_history: deque = deque(maxlen=history_size)
        
        # Throughput tracking
        self._throughput = ThroughputMetrics()
        
        # Performance alerts
        self._alerts: deque = deque(maxlen=50)
        self._alert_cooldown: Dict[str, datetime] = {}
        
        # Bottleneck detection
        self._bottleneck_samples: deque = deque(maxlen=20)
        
        logger.info(f"Initialized resource monitor (interval: {check_interval}s)")
    
    def get_current_metrics(self) -> Optional[ResourceMetrics]:
        """Get current resource metrics"""
        return self._current_metrics
    
    def get_recommended_batch_size(self) -> int:
        """Get recommended batch size based on current resources"""
        return self._current_batch_size
    
    def record_document_processed(self, pages: int, processing_time: float):
        """
        Record a processed document for throughput tracking
        
        Args:
            pages: Number of pages in document
            processing_time: Time taken to process (seconds)
        """
        self._throughput.documents_processed += 1
        self._throughput.pages_processed += pages
        self._throughput.total_processing_time += processing_time
    
    def record_embeddings_generated(self, count: int):
        """
        Record embeddings generated
        
        Args:
            count: Number of embeddings generated
        """
        self._throughput.embeddings_generated += count
    
    def get_throughput_metrics(self) -> Dict[str, Any]:
        """Get throughput metrics"""
        return {
            "documents_processed": self._throughput.documents_processed,
            "pages_processed": self._throughput.pages_processed,
            "embeddings_generated": self._throughput.embeddings_generated,
            "documents_per_minute": self._throughput.get_documents_per_minute(),
            "pages_per_minute": self._throughput.get_pages_per_minute(),
            "avg_processing_time": self._throughput.get_avg_processing_time(),
            "tracking_since": self._throughput.last_reset.isoformat()
        }
    
    def reset_throughput_metrics(self):
        """Reset throughput metrics"""
        self._throughput = ThroughputMetrics()
        logger.info("Reset throughput metrics")
    
    def get_alerts(self, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Get recent performance alerts
        
        Args:
            limit: Maximum number of alerts to return
        
        Returns:
            List of recent alerts
        """
        alerts = list(self._alerts)[-limit:]
        return [
            {
                "timestamp": alert.timestamp.isoformat(),
                "level": alert.level,
                "category": alert.category,
                "message": alert.message,
                "metrics": alert.metrics
            }
            for alert in alerts
        ]
    
    def get_bottleneck_analysis(self) -> Dict[str, Any]:
        """
        Analyze system for bottlenecks
        
        Returns:
            Bottleneck analysis results
        """
        if not self._bottleneck_samples:
            return {
                "status": "insufficient_data",
                "message": "Not enough samples for analysis"
            }
        
        # Analyze recent samples
        avg_cpu = sum(s["cpu"] for s in self._bottleneck_samples) / len(self._bottleneck_samples)
        avg_memory = sum(s["memory"] for s in self._bottleneck_samples) / len(self._bottleneck_samples)
        
        bottlenecks = []
        
        if avg_cpu > 80:
            bottlenecks.append({
                "type": "cpu",
                "severity": "high" if avg_cpu > 90 else "medium",
                "value": avg_cpu,
                "recommendation": "Consider reducing concurrent workers or batch sizes"
            })
        
        if avg_memory > 75:
            bottlenecks.append({
                "type": "memory",
                "severity": "high" if avg_memory > 85 else "medium",
                "value": avg_memory,
                "recommendation": "Reduce batch size or enable streaming processing"
            })
        
        # Check for I/O bottleneck (low CPU + low memory but slow processing)
        if avg_cpu < 50 and avg_memory < 60:
            if self._throughput.documents_processed > 0:
                avg_time = self._throughput.get_avg_processing_time()
                if avg_time > 30:  # More than 30 seconds per document
                    bottlenecks.append({
                        "type": "io",
                        "severity": "medium",
                        "value": avg_time,
                        "recommendation": "Possible I/O bottleneck - check disk speed and network"
                    })
        
        return {
            "status": "analyzed",
            "bottlenecks": bottlenecks,
            "avg_cpu_percent": avg_cpu,
            "avg_memory_percent": avg_memory,
            "sample_count": len(self._bottleneck_samples)
        }
    
    async def start(self):
        """Start resource monitoring"""
        if self._running:
            logger.warning("Resource monitor already running")
            return
        
        self._running = True
        self._monitor_task = asyncio.create_task(self._monitor_loop())
        logger.info("Started resource monitor")
    
    async def stop(self):
        """Stop resource monitoring"""
        if not self._running:
            return
        
        self._running = False
        
        if self._monitor_task:
            self._monitor_task.cancel()
            try:
                await self._monitor_task
            except asyncio.CancelledError:
                pass
        
        logger.info("Stopped resource monitor")
    
    async def _monitor_loop(self):
        """Main monitoring loop"""
        logger.info("Resource monitoring started")
        
        while self._running:
            try:
                # Collect metrics
                metrics = self._collect_metrics()
                self._current_metrics = metrics
                
                # Store in history
                self._metrics_history.append(metrics)
                
                # Store for bottleneck analysis
                self._bottleneck_samples.append({
                    "cpu": metrics.cpu_percent,
                    "memory": metrics.memory_percent,
                    "timestamp": metrics.timestamp
                })
                
                # Adjust batch size based on memory
                self._adjust_batch_size(metrics)
                
                # Check for alerts
                self._check_alerts(metrics)
                
                # Wait before next check
                await asyncio.sleep(self.check_interval)
                
            except asyncio.CancelledError:
                logger.info("Monitor cancelled")
                break
            except Exception as e:
                logger.error(f"Monitor error: {str(e)}", exc_info=True)
                await asyncio.sleep(self.check_interval)
        
        logger.info("Resource monitoring stopped")
    
    def _collect_metrics(self) -> ResourceMetrics:
        """Collect current resource metrics"""
        try:
            # Get process metrics
            memory_info = self._process.memory_info()
            cpu_percent = self._process.cpu_percent(interval=0.1)
            memory_percent = self._process.memory_percent()
            thread_count = self._process.num_threads()
            
            # Get system memory
            system_memory = psutil.virtual_memory()
            available_memory_mb = system_memory.available / 1024 / 1024
            
            # GPU memory (if available)
            gpu_memory_mb = None
            try:
                import torch
                if torch.cuda.is_available():
                    gpu_memory_mb = torch.cuda.memory_allocated() / 1024 / 1024
                elif torch.backends.mps.is_available():
                    # MPS doesn't provide memory stats easily
                    gpu_memory_mb = None
            except ImportError:
                pass
            
            return ResourceMetrics(
                timestamp=datetime.utcnow(),
                cpu_percent=cpu_percent,
                memory_mb=memory_info.rss / 1024 / 1024,
                memory_percent=memory_percent,
                available_memory_mb=available_memory_mb,
                gpu_memory_mb=gpu_memory_mb,
                thread_count=thread_count
            )
            
        except Exception as e:
            logger.error(f"Failed to collect metrics: {str(e)}")
            # Return default metrics
            return ResourceMetrics(
                timestamp=datetime.utcnow(),
                cpu_percent=0.0,
                memory_mb=0.0,
                memory_percent=0.0,
                available_memory_mb=0.0,
                gpu_memory_mb=None,
                thread_count=0
            )
    
    def _adjust_batch_size(self, metrics: ResourceMetrics):
        """Adjust batch size based on resource usage"""
        old_batch_size = self._current_batch_size
        
        if metrics.is_memory_critical(0.9):
            # Critical memory - reduce to minimum
            self._current_batch_size = self._min_batch_size
        elif metrics.is_memory_high(0.8):
            # High memory - reduce batch size
            self._current_batch_size = max(
                self._min_batch_size,
                self._current_batch_size // 2
            )
        elif metrics.memory_percent < 60:
            # Low memory usage - can increase batch size
            self._current_batch_size = min(
                self._max_batch_size,
                self._current_batch_size + 1
            )
        
        if old_batch_size != self._current_batch_size:
            logger.info(
                f"Adjusted batch size: {old_batch_size} -> {self._current_batch_size} "
                f"(memory: {metrics.memory_percent:.1f}%)"
            )
    
    def _check_alerts(self, metrics: ResourceMetrics):
        """Check for alert conditions"""
        now = datetime.utcnow()
        
        # Memory critical alert
        if metrics.is_memory_critical():
            self._add_alert(
                "critical",
                "memory",
                f"Critical memory usage: {metrics.memory_percent:.1f}%",
                {
                    "memory_percent": metrics.memory_percent,
                    "memory_mb": metrics.memory_mb,
                    "available_mb": metrics.available_memory_mb
                },
                cooldown_minutes=5
            )
        
        # Memory high alert
        elif metrics.is_memory_high():
            self._add_alert(
                "warning",
                "memory",
                f"High memory usage: {metrics.memory_percent:.1f}%",
                {
                    "memory_percent": metrics.memory_percent,
                    "memory_mb": metrics.memory_mb
                },
                cooldown_minutes=10
            )
        
        # CPU high alert
        if metrics.cpu_percent > 90:
            self._add_alert(
                "warning",
                "cpu",
                f"High CPU usage: {metrics.cpu_percent:.1f}%",
                {"cpu_percent": metrics.cpu_percent},
                cooldown_minutes=10
            )
        
        # Low throughput alert (if we have data)
        if self._throughput.documents_processed > 5:
            docs_per_min = self._throughput.get_documents_per_minute()
            if docs_per_min < 0.5:  # Less than 0.5 docs per minute
                self._add_alert(
                    "warning",
                    "throughput",
                    f"Low processing throughput: {docs_per_min:.2f} docs/min",
                    {
                        "documents_per_minute": docs_per_min,
                        "avg_processing_time": self._throughput.get_avg_processing_time()
                    },
                    cooldown_minutes=15
                )
    
    def _add_alert(
        self,
        level: str,
        category: str,
        message: str,
        metrics: Dict[str, Any],
        cooldown_minutes: int = 5
    ):
        """Add an alert with cooldown to prevent spam"""
        now = datetime.utcnow()
        alert_key = f"{category}_{level}"
        
        # Check cooldown
        if alert_key in self._alert_cooldown:
            last_alert = self._alert_cooldown[alert_key]
            if (now - last_alert).total_seconds() < cooldown_minutes * 60:
                return  # Still in cooldown
        
        # Create alert
        alert = PerformanceAlert(
            timestamp=now,
            level=level,
            category=category,
            message=message,
            metrics=metrics
        )
        
        self._alerts.append(alert)
        self._alert_cooldown[alert_key] = now
        
        # Log alert
        log_func = logger.critical if level == "critical" else logger.warning
        log_func(f"ALERT [{level.upper()}] {category}: {message}")
    
    def get_metrics_dict(self) -> Dict[str, Any]:
        """Get metrics as dictionary"""
        if self._current_metrics is None:
            return {}
        
        metrics = self._current_metrics
        
        # Calculate trends if we have history
        trends = {}
        if len(self._metrics_history) >= 2:
            recent = list(self._metrics_history)[-10:]  # Last 10 samples
            
            cpu_trend = recent[-1].cpu_percent - recent[0].cpu_percent
            memory_trend = recent[-1].memory_percent - recent[0].memory_percent
            
            trends = {
                "cpu_trend": "increasing" if cpu_trend > 5 else "decreasing" if cpu_trend < -5 else "stable",
                "memory_trend": "increasing" if memory_trend > 5 else "decreasing" if memory_trend < -5 else "stable"
            }
        
        return {
            "timestamp": metrics.timestamp.isoformat(),
            "cpu_percent": metrics.cpu_percent,
            "memory_mb": metrics.memory_mb,
            "memory_percent": metrics.memory_percent,
            "available_memory_mb": metrics.available_memory_mb,
            "gpu_memory_mb": metrics.gpu_memory_mb,
            "thread_count": metrics.thread_count,
            "recommended_batch_size": self._current_batch_size,
            "trends": trends,
            "throughput": self.get_throughput_metrics()
        }


# Global monitor instance
resource_monitor: Optional[ResourceMonitor] = None


def get_monitor() -> ResourceMonitor:
    """Get the global resource monitor"""
    global resource_monitor
    
    if resource_monitor is None:
        resource_monitor = ResourceMonitor()
    
    return resource_monitor
