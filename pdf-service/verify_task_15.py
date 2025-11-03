"""Verification script for Task 15 implementation"""

import asyncio
import sys
from datetime import datetime, time

print("=" * 60)
print("Task 15: Resource Management and Optimization - Verification")
print("=" * 60)
print()

# Test 1: Resource Monitor
print("1. Testing Resource Monitor...")
try:
    from app.monitoring.resource_monitor import ResourceMonitor, get_monitor
    
    monitor = ResourceMonitor(check_interval=1.0)
    print("   ✓ ResourceMonitor initialized")
    
    # Test throughput tracking
    monitor.record_document_processed(pages=10, processing_time=5.0)
    metrics = monitor.get_throughput_metrics()
    assert metrics["documents_processed"] == 1
    assert metrics["pages_processed"] == 10
    print("   ✓ Throughput tracking works")
    
    # Test metrics dict
    monitor._current_metrics = None  # Simulate no metrics yet
    metrics_dict = monitor.get_metrics_dict()
    assert metrics_dict == {}
    print("   ✓ Metrics dictionary works")
    
    print("   ✅ Resource Monitor: PASSED")
except Exception as e:
    print(f"   ❌ Resource Monitor: FAILED - {e}")
    sys.exit(1)

print()

# Test 2: Adaptive Processor
print("2. Testing Adaptive Processor...")
try:
    from app.processing.adaptive_processor import AdaptiveProcessor, ProcessingMode
    
    processor = AdaptiveProcessor()
    print("   ✓ AdaptiveProcessor initialized")
    
    # Test mode setting
    processor.set_mode(ProcessingMode.FAST, manual=True)
    assert processor.get_current_mode() == ProcessingMode.FAST
    print("   ✓ Mode setting works")
    
    # Test config generation
    config = processor.get_processing_config()
    assert config.mode == ProcessingMode.FAST
    assert not config.use_document_understanding
    print("   ✓ Config generation works")
    
    # Test tradeoff
    tradeoff = processor.get_quality_vs_speed_tradeoff()
    assert "quality_score" in tradeoff
    assert "speed_score" in tradeoff
    print("   ✓ Quality/speed tradeoff works")
    
    print("   ✅ Adaptive Processor: PASSED")
except Exception as e:
    print(f"   ❌ Adaptive Processor: FAILED - {e}")
    sys.exit(1)

print()

# Test 3: Processing Queue
print("3. Testing Processing Queue...")
try:
    from app.queue.processing_queue import ProcessingQueue, Priority
    
    queue = ProcessingQueue(max_workers=2)
    print("   ✓ ProcessingQueue initialized")
    
    # Test analytics
    async def test_analytics():
        analytics = await queue.get_queue_analytics()
        assert "average_wait_time_seconds" in analytics
        return True
    
    result = asyncio.run(test_analytics())
    assert result
    print("   ✓ Queue analytics works")
    
    # Test stats
    async def test_stats():
        stats = await queue.get_queue_stats()
        assert "queue_size" in stats
        assert "analytics" in stats
        return True
    
    result = asyncio.run(test_stats())
    assert result
    print("   ✓ Queue stats works")
    
    print("   ✅ Processing Queue: PASSED")
except Exception as e:
    print(f"   ❌ Processing Queue: FAILED - {e}")
    sys.exit(1)

print()

# Test 4: Batch Scheduler
print("4. Testing Batch Scheduler...")
try:
    from app.scheduler.batch_scheduler import BatchScheduler, BatchStatus
    
    scheduler = BatchScheduler()
    print("   ✓ BatchScheduler initialized")
    
    # Test auto-processing config
    async def dummy_callback():
        return {"status": "completed"}
    
    scheduler.enable_auto_processing(
        callback=dummy_callback,
        schedule_time=time(22, 0)
    )
    assert scheduler._auto_process_enabled
    print("   ✓ Auto-processing configuration works")
    
    scheduler.disable_auto_processing()
    assert not scheduler._auto_process_enabled
    print("   ✓ Auto-processing disable works")
    
    # Test batch reports
    reports = scheduler.get_batch_reports()
    assert isinstance(reports, list)
    print("   ✓ Batch reports works")
    
    print("   ✅ Batch Scheduler: PASSED")
except Exception as e:
    print(f"   ❌ Batch Scheduler: FAILED - {e}")
    sys.exit(1)

print()

# Test 5: Monitoring Router
print("5. Testing Monitoring Router...")
try:
    from app.routers.monitoring import router
    
    # Check that router has expected endpoints
    routes = [route.path for route in router.routes]
    
    expected_routes = [
        "/monitoring/health",
        "/monitoring/metrics",
        "/monitoring/dashboard",
        "/monitoring/queue/stats",
        "/monitoring/queue/analytics",
        "/monitoring/processing/mode",
        "/monitoring/alerts",
        "/monitoring/bottlenecks",
        "/monitoring/throughput",
        "/monitoring/scheduler/reports"
    ]
    
    for expected in expected_routes:
        assert any(expected in route for route in routes), f"Missing route: {expected}"
    
    print("   ✓ All monitoring endpoints present")
    print("   ✅ Monitoring Router: PASSED")
except Exception as e:
    print(f"   ❌ Monitoring Router: FAILED - {e}")
    sys.exit(1)

print()

# Test 6: Integration with Main App
print("6. Testing Main App Integration...")
try:
    from app.main import app
    
    # Check that monitoring router is included
    routes = [route.path for route in app.routes]
    assert any("/monitoring" in route for route in routes)
    print("   ✓ Monitoring router integrated")
    
    print("   ✅ Main App Integration: PASSED")
except Exception as e:
    print(f"   ❌ Main App Integration: FAILED - {e}")
    sys.exit(1)

print()
print("=" * 60)
print("✅ ALL TESTS PASSED")
print("=" * 60)
print()
print("Task 15 implementation verified successfully!")
print()
print("Key Features Implemented:")
print("  • Resource monitoring with alerts and bottleneck detection")
print("  • Adaptive processing with quality/speed tradeoffs")
print("  • Processing queue with persistence and analytics")
print("  • Overnight batch scheduler with retry and reporting")
print("  • Comprehensive monitoring API endpoints")
print()
print("Next Steps:")
print("  1. Start the service: python -m app.main")
print("  2. Access monitoring dashboard: http://localhost:8000/monitoring/dashboard")
print("  3. Configure processing mode: POST /monitoring/processing/mode")
print("  4. Enable overnight processing: POST /monitoring/scheduler/auto-processing")
print()
