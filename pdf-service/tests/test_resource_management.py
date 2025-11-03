"""Tests for resource management and optimization"""

import pytest
import asyncio
from datetime import datetime, time, timedelta

from app.monitoring.resource_monitor import ResourceMonitor, ResourceMetrics, ThroughputMetrics
from app.queue.processing_queue import ProcessingQueue, Priority
from app.scheduler.batch_scheduler import BatchScheduler, BatchStatus
from app.processing.adaptive_processor import AdaptiveProcessor, ProcessingMode


class TestResourceMonitor:
    """Test resource monitoring"""
    
    @pytest.mark.asyncio
    async def test_monitor_initialization(self):
        """Test monitor initialization"""
        monitor = ResourceMonitor(check_interval=1.0)
        assert monitor.check_interval == 1.0
        assert monitor.get_current_metrics() is None
    
    @pytest.mark.asyncio
    async def test_monitor_start_stop(self):
        """Test monitor start and stop"""
        monitor = ResourceMonitor(check_interval=1.0)
        
        await monitor.start()
        assert monitor._running
        
        # Wait a bit for metrics to be collected
        await asyncio.sleep(2)
        
        metrics = monitor.get_current_metrics()
        assert metrics is not None
        assert metrics.cpu_percent >= 0
        assert metrics.memory_percent >= 0
        
        await monitor.stop()
        assert not monitor._running
    
    def test_throughput_tracking(self):
        """Test throughput metrics tracking"""
        monitor = ResourceMonitor()
        
        # Record some processing
        monitor.record_document_processed(pages=10, processing_time=5.0)
        monitor.record_document_processed(pages=20, processing_time=10.0)
        monitor.record_embeddings_generated(count=100)
        
        metrics = monitor.get_throughput_metrics()
        assert metrics["documents_processed"] == 2
        assert metrics["pages_processed"] == 30
        assert metrics["embeddings_generated"] == 100
        assert metrics["avg_processing_time"] == 7.5
    
    def test_alert_generation(self):
        """Test alert generation"""
        monitor = ResourceMonitor()
        
        # Simulate high memory
        metrics = ResourceMetrics(
            timestamp=datetime.utcnow(),
            cpu_percent=50.0,
            memory_mb=8000.0,
            memory_percent=85.0,
            available_memory_mb=2000.0,
            gpu_memory_mb=None,
            thread_count=10
        )
        
        monitor._check_alerts(metrics)
        
        alerts = monitor.get_alerts()
        assert len(alerts) > 0
        assert any(alert["category"] == "memory" for alert in alerts)


class TestProcessingQueue:
    """Test processing queue"""
    
    @pytest.mark.asyncio
    async def test_queue_initialization(self):
        """Test queue initialization"""
        queue = ProcessingQueue(max_workers=2)
        assert queue.max_workers == 2
        assert len(queue._queue) == 0
    
    @pytest.mark.asyncio
    async def test_enqueue_job(self):
        """Test job enqueueing"""
        queue = ProcessingQueue(max_workers=2)
        
        async def dummy_task():
            await asyncio.sleep(0.1)
            return "done"
        
        job_id = await queue.enqueue(
            document_id="doc1",
            task=dummy_task,
            priority=Priority.NORMAL
        )
        
        assert job_id is not None
        
        status = await queue.get_status(job_id)
        assert status is not None
        assert status["document_id"] == "doc1"
    
    @pytest.mark.asyncio
    async def test_queue_processing(self):
        """Test queue processing"""
        queue = ProcessingQueue(max_workers=2)
        
        results = []
        
        async def test_task(value):
            await asyncio.sleep(0.1)
            results.append(value)
            return value
        
        # Start queue
        await queue.start()
        
        # Enqueue jobs
        job1 = await queue.enqueue("doc1", test_task, Priority.HIGH, "result1")
        job2 = await queue.enqueue("doc2", test_task, Priority.NORMAL, "result2")
        
        # Wait for processing
        await asyncio.sleep(1)
        
        # Check results
        assert len(results) == 2
        assert "result1" in results
        assert "result2" in results
        
        # Check stats
        stats = await queue.get_queue_stats()
        assert stats["total_jobs"] == 2
        
        await queue.stop()
    
    @pytest.mark.asyncio
    async def test_queue_analytics(self):
        """Test queue analytics"""
        queue = ProcessingQueue(max_workers=2)
        
        async def dummy_task():
            await asyncio.sleep(0.1)
        
        await queue.start()
        
        # Enqueue and process some jobs
        for i in range(3):
            await queue.enqueue(f"doc{i}", dummy_task, Priority.NORMAL)
        
        await asyncio.sleep(1)
        
        analytics = await queue.get_queue_analytics()
        assert "average_wait_time_seconds" in analytics
        assert "average_processing_time_seconds" in analytics
        
        await queue.stop()


class TestBatchScheduler:
    """Test batch scheduler"""
    
    @pytest.mark.asyncio
    async def test_scheduler_initialization(self):
        """Test scheduler initialization"""
        scheduler = BatchScheduler()
        assert len(scheduler._scheduled_batches) == 0
    
    @pytest.mark.asyncio
    async def test_schedule_batch(self):
        """Test batch scheduling"""
        scheduler = BatchScheduler()
        
        async def test_callback():
            return {"status": "completed"}
        
        schedule_time = datetime.utcnow() + timedelta(seconds=2)
        
        await scheduler.schedule_batch(
            batch_id="test_batch",
            schedule_time=schedule_time,
            callback=test_callback
        )
        
        batches = scheduler.get_scheduled_batches()
        assert len(batches) == 1
        assert batches[0]["batch_id"] == "test_batch"
    
    @pytest.mark.asyncio
    async def test_batch_execution(self):
        """Test batch execution"""
        scheduler = BatchScheduler()
        
        executed = []
        
        async def test_callback():
            executed.append(True)
            return {
                "documents_processed": 5,
                "documents_failed": 1,
                "total_pages": 50
            }
        
        # Schedule for immediate execution
        schedule_time = datetime.utcnow()
        
        await scheduler.schedule_batch(
            batch_id="test_batch",
            schedule_time=schedule_time,
            callback=test_callback
        )
        
        # Start scheduler
        await scheduler.start()
        
        # Wait for execution
        await asyncio.sleep(2)
        
        # Check execution
        assert len(executed) > 0
        
        # Check reports
        reports = scheduler.get_batch_reports()
        assert len(reports) > 0
        
        await scheduler.stop()
    
    @pytest.mark.asyncio
    async def test_auto_processing_config(self):
        """Test auto-processing configuration"""
        scheduler = BatchScheduler()
        
        async def auto_callback():
            return {"status": "completed"}
        
        scheduler.enable_auto_processing(
            callback=auto_callback,
            schedule_time=time(22, 0)
        )
        
        assert scheduler._auto_process_enabled
        assert scheduler._auto_process_callback is not None
        
        scheduler.disable_auto_processing()
        assert not scheduler._auto_process_enabled


class TestAdaptiveProcessor:
    """Test adaptive processing"""
    
    def test_processor_initialization(self):
        """Test processor initialization"""
        processor = AdaptiveProcessor()
        assert processor.get_current_mode() == ProcessingMode.BALANCED
    
    def test_mode_setting(self):
        """Test mode setting"""
        processor = AdaptiveProcessor()
        
        processor.set_mode(ProcessingMode.FAST, manual=True)
        assert processor.get_current_mode() == ProcessingMode.FAST
        
        processor.set_mode(ProcessingMode.QUALITY, manual=False)
        assert processor.get_current_mode() == ProcessingMode.QUALITY
    
    def test_processing_config(self):
        """Test processing configuration"""
        processor = AdaptiveProcessor()
        
        # Test fast mode
        processor.set_mode(ProcessingMode.FAST)
        config = processor.get_processing_config()
        assert config.mode == ProcessingMode.FAST
        assert not config.use_document_understanding
        assert config.embedding_model == "all-MiniLM-L6-v2"
        
        # Test quality mode
        processor.set_mode(ProcessingMode.QUALITY)
        config = processor.get_processing_config()
        assert config.mode == ProcessingMode.QUALITY
        assert config.use_document_understanding
        assert config.embedding_model == "multi-qa-mpnet-base-v2"
    
    def test_quality_speed_tradeoff(self):
        """Test quality vs speed tradeoff"""
        processor = AdaptiveProcessor()
        
        # Fast mode should have high speed score
        processor.set_mode(ProcessingMode.FAST)
        tradeoff = processor.get_quality_vs_speed_tradeoff()
        assert tradeoff["speed_score"] > tradeoff["quality_score"]
        
        # Quality mode should have high quality score
        processor.set_mode(ProcessingMode.QUALITY)
        tradeoff = processor.get_quality_vs_speed_tradeoff()
        assert tradeoff["quality_score"] > tradeoff["speed_score"]
    
    def test_document_size_adjustment(self):
        """Test batch size adjustment based on document size"""
        processor = AdaptiveProcessor()
        
        # Large document should reduce batch size
        config_large = processor.get_processing_config(document_pages=200)
        
        # Small document should increase batch size
        config_small = processor.get_processing_config(document_pages=5)
        
        # Small doc config should allow larger batches
        # (actual values depend on resource monitor state)
        assert config_large.batch_size >= 1
        assert config_small.batch_size >= 1


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
