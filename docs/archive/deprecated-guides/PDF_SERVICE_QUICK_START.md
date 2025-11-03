# PDF Processing Service - Quick Start

## Overview

This Python microservice provides high-quality PDF processing with ML capabilities, optimized for Apple Silicon (M3 MacBook Pro).

## Features Implemented

### ✅ Task 9.1: Python Service Foundation
- FastAPI application with health checks and monitoring endpoints
- Configuration management with environment validation
- Structured logging with JSON formatting
- Service registry pattern for model management
- Custom exception handling

### ✅ Task 9.2: Docker and Dependencies
- Dockerfile optimized for ARM64 (Apple Silicon)
- Docker Compose configuration with resource limits
- System dependencies (Tesseract OCR, Poppler)
- Python dependencies (PyMuPDF, pdfplumber, transformers, torch)
- Model caching configuration
- Health checks and graceful shutdown

### ✅ Task 9.3: Service Communication Layer
- REST API endpoints for PDF processing operations
- File upload handling with streaming support
- Request queuing system with priority management
- Response formatting and error standardization
- Timeout handling and retry logic with exponential backoff
- Circuit breaker pattern implementation

### ✅ Task 9.4: Resource Management Framework
- Batch processing queue with configurable batch sizes
- Memory monitoring and automatic batch size adjustment
- Progress tracking and status reporting system
- Graceful degradation for resource constraints
- Overnight/background processing scheduler

## Quick Setup

### 1. Install System Dependencies (macOS)

```bash
brew install tesseract poppler
```

### 2. Run Setup Script

```bash
cd pdf-service
chmod +x scripts/setup.sh
./scripts/setup.sh
```

This will:
- Create a virtual environment
- Install Python dependencies
- Create necessary directories
- Copy environment configuration

### 3. Configure Environment

Edit `.env` file with your settings:

```bash
# Resource limits for M3 MacBook Pro
MAX_WORKERS=2
MAX_BATCH_SIZE=10
MAX_MEMORY_MB=4096
ENABLE_GPU=false  # Set to true for MPS acceleration

# Model configuration
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
CHUNK_SIZE=512
CHUNK_OVERLAP=50
```

### 4. Start the Service

```bash
source venv/bin/activate
python -m app.main
```

Or with uvicorn:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## API Endpoints

### Health & Monitoring

- `GET /` - Service info
- `GET /health` - Full health check with metrics
- `GET /health/ready` - Readiness check
- `GET /health/live` - Liveness check
- `GET /metrics` - Detailed metrics (CPU, memory, queue, resources)

### Model Management

- `GET /models` - List all models and their status
- `POST /models/{model_name}/load` - Load a specific model
- `POST /models/{model_name}/unload` - Unload a model

### PDF Processing

- `POST /api/pdf/upload` - Upload a PDF file
- `POST /api/pdf/process/{document_id}` - Start async processing
- `GET /api/pdf/status/{document_id}` - Check processing status
- `GET /api/pdf/result/{document_id}` - Get processing results
- `POST /api/pdf/process-sync/{document_id}` - Synchronous processing
- `DELETE /api/pdf/document/{document_id}` - Delete document

### Batch Processing

- `POST /api/batch/create` - Create batch job
- `GET /api/batch/status/{batch_id}` - Get batch status
- `POST /api/batch/cancel/{batch_id}` - Cancel batch
- `POST /api/batch/pause/{batch_id}` - Pause batch
- `POST /api/batch/resume/{batch_id}` - Resume batch
- `GET /api/batch/list` - List all batches

## Testing the Service

### 1. Check Health

```bash
curl http://localhost:8000/health
```

### 2. View API Documentation

Open in browser:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

### 3. Upload a PDF

```bash
curl -X POST "http://localhost:8000/api/pdf/upload" \
  -H "Content-Type: multipart/form-data" \
  -F "file=@/path/to/document.pdf"
```

### 4. Check Metrics

```bash
curl http://localhost:8000/metrics
```

## Docker Deployment

### Build Image

```bash
docker build -t pdf-service:latest .
```

### Run with Docker Compose

```bash
docker-compose up -d
```

### Check Logs

```bash
docker-compose logs -f pdf-service
```

## Architecture

```
pdf-service/
├── app/
│   ├── main.py                 # FastAPI application
│   ├── config.py               # Configuration management
│   ├── models.py               # Pydantic models
│   ├── service_registry.py     # Model management
│   ├── logging_config.py       # Logging setup
│   ├── exceptions.py           # Custom exceptions
│   ├── routers/                # API endpoints
│   │   ├── pdf_processing.py
│   │   └── batch_processing.py
│   ├── queue/                  # Processing queue
│   │   └── processing_queue.py
│   ├── monitoring/             # Resource monitoring
│   │   └── resource_monitor.py
│   ├── scheduler/              # Batch scheduler
│   │   └── batch_scheduler.py
│   └── utils/                  # Utilities
│       └── retry.py
├── scripts/
│   ├── setup.sh                # Setup script
│   └── download_models.py      # Model downloader
├── requirements.txt
├── Dockerfile
├── docker-compose.yml
└── README.md
```

## Key Features

### Resource Management
- Automatic memory monitoring
- Dynamic batch size adjustment
- Graceful degradation under load
- Configurable resource limits

### Processing Queue
- Priority-based job scheduling
- Concurrent processing with worker pool
- Job status tracking
- Cancellation support

### Model Management
- Lazy loading of ML models
- Model caching to avoid re-downloads
- Support for multiple models
- GPU acceleration (MPS for M3)

### Monitoring
- Real-time resource metrics
- Queue statistics
- Processing throughput
- Health checks for Kubernetes

## Next Steps

The infrastructure is now ready for:
- Task 10: Implement high-quality PDF extraction
- Task 11: Integrate document understanding models
- Task 12: Implement embedding generation system
- Task 13: Enhance database schema
- Task 14: Update Node.js integration layer

## Troubleshooting

### Models not downloading
```bash
python scripts/download_models.py
```

### Memory issues
Reduce `MAX_WORKERS` and `MAX_BATCH_SIZE` in `.env`

### Port already in use
Change `SERVICE_PORT` in `.env`

## Support

For issues or questions, check:
- API docs: http://localhost:8000/docs
- Logs: Check console output or `logs/` directory
- Metrics: http://localhost:8000/metrics
