# PDF Service Operational Guide

## Table of Contents
- [Resource Monitoring](#resource-monitoring)
- [Performance Tuning](#performance-tuning)
- [Troubleshooting](#troubleshooting)
- [Backup and Recovery](#backup-and-recovery)
- [Maintenance](#maintenance)

## Resource Monitoring

### Real-Time Monitoring

#### Access Monitoring Dashboard

```bash
# Prometheus metrics endpoint
curl http://localhost:9090/metrics

# Resource monitoring API
curl http://localhost:8000/api/v1/monitoring/resources
```

#### Key Metrics to Monitor

**System Resources**:
- CPU Usage: Should stay below 80% for optimal performance
- Memory Usage: Monitor for memory leaks (gradual increase)
- GPU Usage: M3 GPU utilization (if enabled)
- Disk I/O: Cache and temporary file operations

**Application Metrics**:
- Request Rate: Requests per second
- Processing Time: Average document processing time
- Queue Size: Number of pending documents
- Error Rate: Failed processing attempts
- Cache Hit Rate: Embedding cache effectiveness

**Model Performance**:
- Inference Time: Time per model prediction
- Batch Size: Current batch processing size
- Model Memory: Memory used by loaded models
- GPU Memory: VRAM usage (if applicable)

### Monitoring Tools

#### Built-in Resource Monitor

```python
# View current resource usage
from app.monitoring.resource_monitor import ResourceMonitor

monitor = ResourceMonitor()
stats = monitor.get_current_stats()

print(f"CPU: {stats['cpu_percent']}%")
print(f"Memory: {stats['memory_used_mb']}MB / {stats['memory_total_mb']}MB")
print(f"Queue Size: {stats['queue_size']}")
```

#### Prometheus Integration

Add to `prometheus.yml`:

```yaml
scrape_configs:
  - job_name: 'pdf-service'
    static_configs:
      - targets: ['localhost:9090']
    scrape_interval: 15s
```

#### Grafana Dashboard

Import the provided dashboard template:

```bash
# Import dashboard
curl -X POST http://localhost:3000/api/dashboards/db \
  -H "Content-Type: application/json" \
  -d @monitoring/grafana-dashboard.json
```

### Alert Configuration

#### Memory Alerts

```yaml
# Alert when memory usage exceeds 90%
- alert: HighMemoryUsage
  expr: memory_usage_percent > 90
  for: 5m
  annotations:
    summary: "High memory usage detected"
    description: "Memory usage is {{ $value }}%"
```

#### Queue Alerts

```yaml
# Alert when queue size is too large
- alert: LargeProcessingQueue
  expr: queue_size > 50
  for: 10m
  annotations:
    summary: "Processing queue is backing up"
    description: "Queue size: {{ $value }} documents"
```

#### Error Rate Alerts

```yaml
# Alert on high error rate
- alert: HighErrorRate
  expr: error_rate > 0.1
  for: 5m
  annotations:
    summary: "High error rate detected"
    description: "Error rate: {{ $value }}"
```

## Performance Tuning

### Optimization Strategies

#### 1. Batch Size Tuning

Adjust batch size based on available memory:

```bash
# For 16GB RAM
MAX_BATCH_SIZE=32

# For 32GB RAM
MAX_BATCH_SIZE=64

# For 8GB RAM (limited)
MAX_BATCH_SIZE=16
```

**Guidelines**:
- Larger batches = better throughput, more memory
- Smaller batches = lower latency, less memory
- Monitor memory usage and adjust accordingly

#### 2. Worker Configuration

```bash
# Number of concurrent workers
MAX_WORKERS=4  # Recommended: CPU cores - 1

# For CPU-bound tasks
MAX_WORKERS=8  # Can exceed CPU cores

# For memory-limited systems
MAX_WORKERS=2  # Reduce to prevent OOM
```

#### 3. Model Optimization

**Enable GPU Acceleration** (M3 Mac):
```bash
ENABLE_GPU=true
USE_MPS=true  # Metal Performance Shaders
```

**Model Quantization**:
```bash
# FP16 (half precision) - 50% memory reduction
MODEL_PRECISION=fp16

# INT8 (8-bit quantization) - 75% memory reduction, slight quality loss
MODEL_PRECISION=int8
```

**Model Selection**:
```bash
# Fast (90MB, 384 dims)
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2

# Balanced (420MB, 768 dims)
EMBEDDING_MODEL=sentence-transformers/all-mpnet-base-v2

# Quality (420MB, 768 dims, optimized for Q&A)
EMBEDDING_MODEL=sentence-transformers/multi-qa-mpnet-base-dot-v1
```

#### 4. Cache Configuration

```bash
# Enable embedding cache
ENABLE_EMBEDDING_CACHE=true

# Cache size limit
CACHE_MAX_SIZE_GB=5

# Cache eviction policy
CACHE_EVICTION_POLICY=lru  # Least Recently Used
```

**Cache Hit Rate Target**: > 60% for optimal performance

#### 5. Processing Mode Selection

```bash
# Fast mode (speed priority)
PROCESSING_MODE=fast
MAX_BATCH_SIZE=64
CHUNK_SIZE=256

# Balanced mode (default)
PROCESSING_MODE=balanced
MAX_BATCH_SIZE=32
CHUNK_SIZE=512

# Quality mode (accuracy priority)
PROCESSING_MODE=quality
MAX_BATCH_SIZE=16
CHUNK_SIZE=512
IMAGE_DPI=600
```

### Performance Benchmarks

#### Expected Performance (M3 MacBook Pro)

**Text Extraction**:
- Simple PDF: 0.5-1 second per page
- Complex PDF: 1-2 seconds per page
- OCR required: 2-5 seconds per page

**Table Extraction**:
- Simple tables: 0.2-0.5 seconds per table
- Complex tables: 0.5-1 second per table

**Embedding Generation**:
- Batch of 32 chunks: 0.5-1 second
- Single chunk: 0.05-0.1 seconds

**Full Document Processing**:
- 10-page document: 5-15 seconds
- 50-page document: 25-75 seconds
- 100-page document: 50-150 seconds

### Performance Profiling

```bash
# Enable profiling
ENABLE_PROFILING=true

# Run with profiler
python -m cProfile -o profile.stats app/main.py

# Analyze results
python -m pstats profile.stats
```

## Troubleshooting

### Common Issues and Solutions

#### Issue 1: Out of Memory Errors

**Symptoms**:
- Process crashes with "Killed" message
- "CUDA out of memory" or "MPS out of memory" errors
- System becomes unresponsive

**Solutions**:

1. Reduce batch size:
```bash
MAX_BATCH_SIZE=8
```

2. Disable GPU if causing issues:
```bash
ENABLE_GPU=false
```

3. Reduce worker count:
```bash
MAX_WORKERS=2
```

4. Enable memory limits:
```bash
MAX_MEMORY_MB=4096
```

5. Process documents sequentially:
```bash
# In code
for doc in documents:
    process_document(doc)
    gc.collect()  # Force garbage collection
```

#### Issue 2: Slow Processing

**Symptoms**:
- Processing takes much longer than expected
- High CPU usage but low throughput
- Queue backing up

**Solutions**:

1. Enable GPU acceleration:
```bash
ENABLE_GPU=true
```

2. Increase batch size:
```bash
MAX_BATCH_SIZE=64
```

3. Check model loading:
```python
# Verify models are cached
ls ~/.cache/huggingface/hub/
```

4. Optimize chunk size:
```bash
CHUNK_SIZE=256  # Smaller chunks = faster processing
```

5. Use faster model:
```bash
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
```

#### Issue 3: OCR Failures

**Symptoms**:
- "TesseractNotFoundError"
- Poor OCR quality
- OCR taking too long

**Solutions**:

1. Verify Tesseract installation:
```bash
tesseract --version
brew install tesseract
```

2. Install language packs:
```bash
brew install tesseract-lang
```

3. Adjust image preprocessing:
```bash
IMAGE_DPI=300  # Lower for speed, higher for quality
OCR_PREPROCESSING=true
```

4. Skip OCR for digital PDFs:
```bash
OCR_MODE=auto  # Only OCR when necessary
```

#### Issue 4: Model Download Failures

**Symptoms**:
- "Connection timeout" errors
- "Model not found" errors
- Slow download speeds

**Solutions**:

1. Use mirror site:
```bash
export HF_ENDPOINT=https://hf-mirror.com
```

2. Manual download:
```bash
python scripts/download_models.py
```

3. Pre-download models:
```bash
# Download to custom location
MODEL_CACHE_DIR=/path/to/models python scripts/download_models.py
```

4. Use offline mode (if models already downloaded):
```bash
TRANSFORMERS_OFFLINE=1
```

#### Issue 5: High Error Rate

**Symptoms**:
- Many documents failing to process
- Inconsistent results
- Error logs filling up

**Solutions**:

1. Check logs for patterns:
```bash
tail -f logs/pdf-service.log | grep ERROR
```

2. Validate input files:
```python
# Check PDF validity
from PyPDF2 import PdfReader
try:
    reader = PdfReader(file_path)
    print(f"Valid PDF with {len(reader.pages)} pages")
except Exception as e:
    print(f"Invalid PDF: {e}")
```

3. Enable retry logic:
```bash
MAX_RETRIES=3
RETRY_DELAY=5
```

4. Add file validation:
```python
# Validate before processing
if not is_valid_pdf(file_path):
    raise ValueError("Invalid PDF file")
```

### Debug Mode

Enable detailed logging:

```bash
# Set log level
LOG_LEVEL=DEBUG

# Enable verbose output
VERBOSE=true

# Log to file
LOG_FILE=logs/debug.log
```

View detailed logs:

```bash
# Tail logs
tail -f logs/pdf-service.log

# Filter by level
grep ERROR logs/pdf-service.log

# Search for specific errors
grep "OutOfMemory" logs/pdf-service.log
```

## Backup and Recovery

### Data Backup

#### Cache Backup

```bash
# Backup embedding cache
tar -czf cache-backup-$(date +%Y%m%d).tar.gz cache/

# Restore cache
tar -xzf cache-backup-20251013.tar.gz
```

#### Model Backup

```bash
# Backup downloaded models
tar -czf models-backup.tar.gz ~/.cache/huggingface/

# Restore models
tar -xzf models-backup.tar.gz -C ~/
```

#### Configuration Backup

```bash
# Backup configuration
cp .env .env.backup-$(date +%Y%m%d)

# Backup custom configs
tar -czf config-backup.tar.gz config/
```

### Disaster Recovery

#### Service Failure Recovery

1. Check service status:
```bash
curl http://localhost:8000/health
```

2. Restart service:
```bash
# Docker
docker-compose restart pdf-service

# Manual
pkill -f "uvicorn app.main"
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

3. Clear corrupted cache:
```bash
rm -rf cache/*
rm -rf /tmp/pdf-service-*
```

4. Reload models:
```bash
python scripts/download_models.py --force
```

#### Data Corruption Recovery

1. Validate cache integrity:
```python
from app.extractors.embedding_cache_manager import EmbeddingCacheManager

cache = EmbeddingCacheManager()
cache.validate_cache()
cache.cleanup_corrupted()
```

2. Rebuild cache:
```bash
# Clear and rebuild
rm -rf cache/embeddings/*
# Cache will rebuild automatically on next use
```

3. Reprocess failed documents:
```python
# Get failed documents
failed_docs = get_failed_documents()

# Reprocess
for doc in failed_docs:
    retry_processing(doc)
```

## Maintenance

### Regular Maintenance Tasks

#### Daily Tasks

1. Monitor resource usage:
```bash
curl http://localhost:8000/api/v1/monitoring/resources
```

2. Check error logs:
```bash
grep ERROR logs/pdf-service.log | tail -20
```

3. Verify service health:
```bash
curl http://localhost:8000/health
```

#### Weekly Tasks

1. Clean temporary files:
```bash
find /tmp -name "pdf-service-*" -mtime +7 -delete
```

2. Rotate logs:
```bash
logrotate /etc/logrotate.d/pdf-service
```

3. Review performance metrics:
```bash
# Check average processing time
grep "processing_time" logs/pdf-service.log | awk '{sum+=$NF; count++} END {print sum/count}'
```

4. Update cache statistics:
```python
from app.extractors.embedding_cache_manager import EmbeddingCacheManager

cache = EmbeddingCacheManager()
stats = cache.get_statistics()
print(f"Cache hit rate: {stats['hit_rate']:.2%}")
```

#### Monthly Tasks

1. Update dependencies:
```bash
pip list --outdated
pip install --upgrade -r requirements.txt
```

2. Clean old cache entries:
```python
cache.cleanup_old_entries(days=30)
```

3. Optimize database (if using local DB):
```bash
VACUUM ANALYZE;
```

4. Review and update configuration:
```bash
# Compare with defaults
diff .env .env.example
```

### Upgrade Procedures

#### Minor Version Upgrade

1. Backup current installation:
```bash
tar -czf pdf-service-backup-$(date +%Y%m%d).tar.gz .
```

2. Pull latest code:
```bash
git pull origin main
```

3. Update dependencies:
```bash
pip install --upgrade -r requirements.txt
```

4. Restart service:
```bash
docker-compose restart pdf-service
```

5. Verify upgrade:
```bash
curl http://localhost:8000/health
```

#### Major Version Upgrade

1. Review changelog and breaking changes
2. Backup all data and configuration
3. Test upgrade in staging environment
4. Schedule maintenance window
5. Perform upgrade
6. Run migration scripts (if any)
7. Verify all functionality
8. Monitor for issues

### Health Checks

#### Automated Health Checks

```bash
#!/bin/bash
# health-check.sh

# Check service availability
if ! curl -f http://localhost:8000/health > /dev/null 2>&1; then
    echo "Service is down!"
    # Send alert
    # Attempt restart
    docker-compose restart pdf-service
fi

# Check resource usage
MEMORY_USAGE=$(curl -s http://localhost:8000/api/v1/monitoring/resources | jq '.memory_percent')
if (( $(echo "$MEMORY_USAGE > 90" | bc -l) )); then
    echo "High memory usage: ${MEMORY_USAGE}%"
    # Send alert
fi

# Check queue size
QUEUE_SIZE=$(curl -s http://localhost:8000/api/v1/monitoring/resources | jq '.queue_size')
if [ "$QUEUE_SIZE" -gt 50 ]; then
    echo "Large queue: ${QUEUE_SIZE} documents"
    # Send alert
fi
```

Run health checks periodically:

```bash
# Add to crontab
*/5 * * * * /path/to/health-check.sh
```

## Next Steps

- [Setup Guide](./SETUP_GUIDE.md)
- [API Documentation](./API_DOCUMENTATION.md)
- [Deployment Guide](./DEPLOYMENT_GUIDE.md)
- [Troubleshooting Guide](./TROUBLESHOOTING_GUIDE.md)
