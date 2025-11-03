# PDF Processing Microservice

High-quality PDF processing microservice with ML capabilities, optimized for Apple Silicon (M3).

## Features

- **High-Quality PDF Extraction**: PyMuPDF and pdfplumber for text and tables
- **OCR Support**: Tesseract OCR for scanned documents
- **Document Understanding**: LayoutLMv3 for document structure analysis
- **Embedding Generation**: Sentence transformers for semantic search
- **Resource Management**: Adaptive batch processing and memory management
- **Apple Silicon Optimized**: MPS acceleration for M3 MacBook Pro

## Documentation

📚 **[Complete Documentation](./docs/README.md)** - Comprehensive guides for setup, usage, and deployment

### Quick Links

- **[Setup Guide](./docs/SETUP_GUIDE.md)** - Installation and configuration for M3 Mac
- **[API Documentation](./docs/API_DOCUMENTATION.md)** - Complete API reference and examples
- **[Operational Guide](./docs/OPERATIONAL_GUIDE.md)** - Monitoring, tuning, and maintenance
- **[Troubleshooting Guide](./docs/TROUBLESHOOTING_GUIDE.md)** - Common issues and solutions
- **[Deployment Guide](./docs/DEPLOYMENT_GUIDE.md)** - Production deployment instructions
- **[Model Selection Guide](./docs/MODEL_SELECTION_GUIDE.md)** - Choosing the right ML models
- **[Dependencies Guide](./docs/DEPENDENCIES_GUIDE.md)** - Understanding dependencies
- **[PyTorch FAQ](./docs/PYTORCH_FAQ.md)** - Common PyTorch questions answered

## Quick Start

For detailed setup instructions, see the [Setup Guide](./docs/SETUP_GUIDE.md).

### Prerequisites

- Python 3.10+
- Tesseract OCR
- Poppler (for pdf2image)

### Installation

1. Install system dependencies (macOS):
```bash
brew install tesseract poppler
```

2. Create virtual environment:
```bash
python3 -m venv venv
source venv/bin/activate
```

3. Install Python dependencies:
```bash
pip install -r requirements.txt
```

4. Configure environment:
```bash
cp .env.example .env
# Edit .env with your settings
```

### Running the Service

Development mode:
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### API Documentation

Once running, visit:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
- [Full API Documentation](./docs/API_DOCUMENTATION.md)

## Configuration

For complete configuration options, see the [Setup Guide](./docs/SETUP_GUIDE.md#configuration-options).

Key environment variables:

- `MAX_WORKERS`: Number of concurrent workers (default: 2)
- `MAX_BATCH_SIZE`: Maximum batch size (default: 10)
- `MAX_MEMORY_MB`: Memory limit in MB (default: 4096)
- `ENABLE_GPU`: Enable GPU acceleration (default: false)
- `EMBEDDING_MODEL`: Sentence transformer model
- `CHUNK_SIZE`: Text chunk size for embeddings (default: 512)

See [Performance Tuning](./docs/OPERATIONAL_GUIDE.md#performance-tuning) for optimization strategies.

## Health Checks

- `/health` - Full health check with resource metrics
- `/health/ready` - Readiness check for Kubernetes
- `/health/live` - Liveness check for Kubernetes

## Monitoring

- `/metrics` - Prometheus-compatible metrics endpoint

## Architecture

```
pdf-service/
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPI application
│   ├── config.py            # Configuration management
│   ├── models.py            # Pydantic models
│   ├── service_registry.py  # Model management
│   ├── logging_config.py    # Logging setup
│   └── exceptions.py        # Custom exceptions
├── requirements.txt
├── .env.example
└── README.md
```

## Development

Run tests:
```bash
pytest
```

Format code:
```bash
black app/
isort app/
```

Lint:
```bash
flake8 app/
mypy app/
```

## Docker

For production deployment, see the [Deployment Guide](./docs/DEPLOYMENT_GUIDE.md).

Build:
```bash
docker build -t pdf-service:latest .
```

Run:
```bash
docker-compose up -d
```

## Troubleshooting

Having issues? Check the [Troubleshooting Guide](./docs/TROUBLESHOOTING_GUIDE.md) for solutions to common problems.

## Support

- 📖 [Documentation](./docs/README.md)
- 🐛 [Report Issues](https://github.com/your-org/education-assistant/issues)
- 💬 [Discussions](https://github.com/your-org/education-assistant/discussions)

## License

MIT
