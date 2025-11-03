# PDF Service Setup Guide

## Table of Contents
- [Prerequisites](#prerequisites)
- [M3 Mac Setup](#m3-mac-setup)
- [Model Download and Caching](#model-download-and-caching)
- [Configuration Options](#configuration-options)
- [Docker Setup](#docker-setup)
- [Quick Start](#quick-start)

## Prerequisites

### System Requirements
- **Hardware**: M3 MacBook Pro (or Apple Silicon Mac)
- **OS**: macOS 13.0 (Ventura) or later
- **RAM**: Minimum 16GB (32GB recommended for large documents)
- **Storage**: 10GB free space for models and cache

### Software Requirements
- Python 3.10 or higher
- pip (Python package manager)
- Docker Desktop for Mac (optional, for containerized deployment)
- Homebrew (recommended for system dependencies)

## M3 Mac Setup

### 1. Install System Dependencies

```bash
# Install Homebrew if not already installed
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install Tesseract OCR
brew install tesseract

# Install Poppler (for PDF to image conversion)
brew install poppler

# Install image processing libraries
brew install jpeg libpng libtiff
```

### 2. Set Up Python Environment

```bash
# Navigate to pdf-service directory
cd pdf-service

# Create virtual environment
python3 -m venv venv

# Activate virtual environment
source venv/bin/activate

# Upgrade pip
pip install --upgrade pip

# Install dependencies
pip install -r requirements.txt
```

### 3. Verify Installation

```bash
# Check Python version
python --version  # Should be 3.10+

# Check Tesseract installation
tesseract --version

# Check Poppler installation
pdfinfo -v
```

## Model Download and Caching

### Automatic Model Download

The service automatically downloads required models on first use. Models are cached to avoid repeated downloads.

### Model Storage Locations

```bash
# Default cache directory
~/.cache/huggingface/hub/

# Custom cache directory (set in .env)
MODEL_CACHE_DIR=/path/to/custom/cache
```

### Pre-download Models (Recommended)

To avoid delays during first use, pre-download models:

```bash
# Activate virtual environment
source venv/bin/activate

# Run model download script
python scripts/download_models.py
```

This will download:
- **Embedding Model**: `sentence-transformers/all-MiniLM-L6-v2` (~90MB)
- **Document Understanding Model**: `microsoft/layoutlmv3-base` (~500MB)
- **OCR Language Data**: Tesseract English language pack

### Model Selection

The service supports multiple models. Configure in `.env`:

```bash
# Embedding model options:
# - sentence-transformers/all-MiniLM-L6-v2 (fast, 384 dims)
# - sentence-transformers/all-mpnet-base-v2 (balanced, 768 dims)
# - sentence-transformers/multi-qa-mpnet-base-dot-v1 (quality, 768 dims)
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2

# Document understanding model options:
# - microsoft/layoutlmv3-base (recommended)
# - naver-clova-ix/donut-base (alternative)
DOCUMENT_MODEL=microsoft/layoutlmv3-base
```

### Model Optimization for M3

The service automatically optimizes models for Apple Silicon:

- **MPS Acceleration**: Uses Metal Performance Shaders for GPU acceleration
- **FP16 Precision**: Reduces memory usage by 50% with minimal quality loss
- **Batch Processing**: Optimizes throughput for multiple documents

## Configuration Options

### Environment Variables

Create a `.env` file in the `pdf-service` directory:

```bash
# Server Configuration
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=INFO

# Model Configuration
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
DOCUMENT_MODEL=microsoft/layoutlmv3-base
MODEL_CACHE_DIR=~/.cache/huggingface

# Resource Management
MAX_BATCH_SIZE=32
MAX_MEMORY_MB=8192
MAX_WORKERS=4
ENABLE_GPU=true

# Processing Configuration
CHUNK_SIZE=512
CHUNK_OVERLAP=50
OCR_LANGUAGE=eng
IMAGE_DPI=300

# Cache Configuration
ENABLE_EMBEDDING_CACHE=true
CACHE_DIR=./cache
CACHE_MAX_SIZE_GB=5

# Queue Configuration
QUEUE_MAX_SIZE=100
QUEUE_TIMEOUT_SECONDS=300
ENABLE_PRIORITY_QUEUE=true

# Monitoring
ENABLE_METRICS=true
METRICS_PORT=9090
```

### Configuration Tuning

#### For Speed (Fast Processing)
```bash
MAX_BATCH_SIZE=64
CHUNK_SIZE=256
ENABLE_GPU=true
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
```

#### For Quality (Best Results)
```bash
MAX_BATCH_SIZE=16
CHUNK_SIZE=512
IMAGE_DPI=600
EMBEDDING_MODEL=sentence-transformers/all-mpnet-base-v2
```

#### For Memory Efficiency (Limited RAM)
```bash
MAX_BATCH_SIZE=8
MAX_MEMORY_MB=4096
MAX_WORKERS=2
ENABLE_GPU=false
```

## Docker Setup

### Build Docker Image

```bash
# Build for Apple Silicon (ARM64)
docker build -t pdf-service:latest .

# Build with specific Python version
docker build --build-arg PYTHON_VERSION=3.10 -t pdf-service:latest .
```

### Run with Docker Compose

```bash
# Start service
docker-compose up -d

# View logs
docker-compose logs -f pdf-service

# Stop service
docker-compose down
```

### Docker Configuration

Edit `docker-compose.yml` for custom settings:

```yaml
version: '3.8'

services:
  pdf-service:
    build: .
    ports:
      - "8000:8000"
      - "9090:9090"  # Metrics
    volumes:
      - ./cache:/app/cache
      - ~/.cache/huggingface:/root/.cache/huggingface
    environment:
      - HOST=0.0.0.0
      - PORT=8000
      - MAX_BATCH_SIZE=32
      - ENABLE_GPU=true
    deploy:
      resources:
        limits:
          memory: 8G
        reservations:
          memory: 4G
```

## Quick Start

### Development Mode

```bash
# 1. Activate virtual environment
source venv/bin/activate

# 2. Start the service
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# 3. Access API documentation
open http://localhost:8000/docs
```

### Production Mode

```bash
# 1. Activate virtual environment
source venv/bin/activate

# 2. Start with Gunicorn (production server)
gunicorn app.main:app \
  --workers 4 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8000 \
  --timeout 300 \
  --access-logfile - \
  --error-logfile -
```

### Verify Installation

```bash
# Health check
curl http://localhost:8000/health

# Expected response:
# {"status": "healthy", "version": "1.0.0"}

# Test PDF processing
curl -X POST http://localhost:8000/api/v1/process \
  -F "file=@test.pdf" \
  -F "extract_text=true" \
  -F "extract_tables=true"
```

## Troubleshooting

### Common Issues

#### 1. Tesseract Not Found
```bash
# Error: TesseractNotFoundError
# Solution: Install Tesseract
brew install tesseract
```

#### 2. Model Download Fails
```bash
# Error: Connection timeout
# Solution: Set proxy or use manual download
export HF_ENDPOINT=https://hf-mirror.com
python scripts/download_models.py
```

#### 3. Out of Memory
```bash
# Error: CUDA out of memory / MPS out of memory
# Solution: Reduce batch size
# In .env:
MAX_BATCH_SIZE=8
MAX_MEMORY_MB=4096
```

#### 4. Slow Processing
```bash
# Check GPU availability
python -c "import torch; print(torch.backends.mps.is_available())"

# Enable GPU in .env
ENABLE_GPU=true
```

### Getting Help

- Check logs: `tail -f logs/pdf-service.log`
- Enable debug mode: `LOG_LEVEL=DEBUG`
- Review API docs: `http://localhost:8000/docs`
- Check resource usage: `http://localhost:9090/metrics`

## Next Steps

- [API Documentation](./API_DOCUMENTATION.md)
- [Operational Guide](./OPERATIONAL_GUIDE.md)
- [Deployment Guide](./DEPLOYMENT_GUIDE.md)
- [Troubleshooting Guide](./TROUBLESHOOTING_GUIDE.md)
