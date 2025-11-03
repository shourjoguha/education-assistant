# PDF Service Documentation

Welcome to the PDF Service documentation. This comprehensive guide covers everything you need to know about setting up, using, and maintaining the PDF processing microservice.

## Documentation Overview

### Getting Started
- **[Setup Guide](./SETUP_GUIDE.md)** - Complete installation and configuration instructions for M3 Mac
  - System requirements and prerequisites
  - Python environment setup
  - Model download and caching
  - Configuration options and tuning
  - Docker setup and deployment
  - Quick start guide

### Integration
- **[API Documentation](./API_DOCUMENTATION.md)** - Complete API reference and integration guide
  - API endpoints and parameters
  - Request/response formats
  - Node.js integration examples
  - Batch processing API
  - Common use cases with code examples
  - Error handling and versioning

### Operations
- **[Operational Guide](./OPERATIONAL_GUIDE.md)** - Day-to-day operations and maintenance
  - Resource monitoring and metrics
  - Performance tuning strategies
  - Backup and recovery procedures
  - Maintenance schedules
  - Health checks and alerts

- **[Troubleshooting Guide](./TROUBLESHOOTING_GUIDE.md)** - Solutions to common problems
  - Quick diagnostics
  - Common errors and solutions
  - Performance issues
  - Model and integration issues
  - System troubleshooting

### Deployment
- **[Deployment Guide](./DEPLOYMENT_GUIDE.md)** - Production deployment instructions
  - Production deployment steps
  - Scaling and load balancing
  - Monitoring and alerting setup
  - Security best practices
  - Disaster recovery procedures

### Reference
- **[Model Selection Guide](./MODEL_SELECTION_GUIDE.md)** - Guide to choosing ML models
  - Supported models and their characteristics
  - Performance benchmarks on M3
  - Configuration recommendations

- **[Dependencies Guide](./DEPENDENCIES_GUIDE.md)** - Understanding dependencies
  - Full vs test-only dependencies
  - PyTorch requirements explained
  - Installation options

- **[PyTorch FAQ](./PYTORCH_FAQ.md)** - Common questions about PyTorch
  - Do I need PyTorch?
  - Two requirements files explained
  - When to use each
  
- **[Implementation Status](./IMPLEMENTATION_STATUS.md)** - Initial implementation details
- **[Implementation Complete](./IMPLEMENTATION_COMPLETE.md)** - Final implementation summary
- **[Test Verification Report](./TEST_VERIFICATION_REPORT.md)** - Testing verification results
- **[Implementation History](./archive/)** - Historical task summaries and milestones

## Quick Links

### For Developers
- [Quick Start](./SETUP_GUIDE.md#quick-start) - Get up and running in 5 minutes
- [API Examples](./API_DOCUMENTATION.md#common-use-cases) - Code examples for common tasks
- [Node.js Integration](./API_DOCUMENTATION.md#nodejs-integration) - Integrate with backend

### For DevOps
- [Production Deployment](./DEPLOYMENT_GUIDE.md#production-deployment) - Deploy to production
- [Monitoring Setup](./DEPLOYMENT_GUIDE.md#monitoring-and-alerting) - Configure monitoring
- [Scaling Guide](./DEPLOYMENT_GUIDE.md#scaling-and-load-balancing) - Scale the service

### For Operations
- [Resource Monitoring](./OPERATIONAL_GUIDE.md#resource-monitoring) - Monitor system resources
- [Performance Tuning](./OPERATIONAL_GUIDE.md#performance-tuning) - Optimize performance
- [Common Issues](./TROUBLESHOOTING_GUIDE.md#common-errors) - Troubleshoot problems

## Architecture Overview

The PDF Service is a Python-based microservice that provides advanced PDF processing capabilities:

```
┌─────────────────────────────────────────────────────────┐
│                    Node.js Backend                       │
│                  (Orchestration Layer)                   │
└────────────────────┬────────────────────────────────────┘
                     │ HTTP/REST API
                     ▼
┌─────────────────────────────────────────────────────────┐
│                  Python PDF Service                      │
│                   (FastAPI Server)                       │
├─────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ PDF Extract  │  │   Document   │  │  Embedding   │  │
│  │   (PyMuPDF,  │  │ Understanding│  │  Generation  │  │
│  │  pdfplumber) │  │ (LayoutLMv3) │  │ (Sentence-T) │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │     OCR      │  │    Table     │  │    Image     │  │
│  │ (Tesseract)  │  │  Extraction  │  │  Extraction  │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  │
├─────────────────────────────────────────────────────────┤
│           Resource Management & Monitoring               │
│     (Batch Processing, Queue, Cache, Metrics)           │
└─────────────────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│              PostgreSQL Database                         │
│    (Document metadata, chunks, embeddings, tables)      │
└─────────────────────────────────────────────────────────┘
```

## Key Features

### PDF Processing
- **Text Extraction**: High-quality text extraction with position and formatting preservation
- **Table Detection**: Automatic table detection and structured data extraction
- **OCR Support**: Tesseract OCR for scanned documents with quality assessment
- **Image Extraction**: Extract and process embedded images with metadata

### Document Understanding
- **Layout Analysis**: Detect document structure (sections, headings, paragraphs)
- **Document Classification**: Identify document types (papers, textbooks, presentations)
- **Entity Extraction**: Extract key information (citations, equations, code blocks)
- **Structure Preservation**: Maintain document hierarchy and relationships

### Embedding Generation
- **Semantic Chunking**: Intelligent text chunking based on document structure
- **Vector Embeddings**: Generate embeddings using sentence transformers
- **Batch Processing**: Efficient batch processing with memory management
- **Caching**: Smart caching to avoid recomputation

### Resource Management
- **M3 Optimization**: Optimized for Apple Silicon with MPS acceleration
- **Adaptive Processing**: Dynamic batch sizing based on system resources
- **Queue Management**: Priority-based processing queue
- **Monitoring**: Real-time resource monitoring and metrics

## Technology Stack

- **Framework**: FastAPI (Python 3.10+)
- **PDF Processing**: PyMuPDF, pdfplumber
- **OCR**: Tesseract OCR
- **ML Models**: Hugging Face Transformers
  - Document Understanding: LayoutLMv3
  - Embeddings: Sentence Transformers
- **Optimization**: Apple MPS (Metal Performance Shaders)
- **Monitoring**: Prometheus metrics
- **Containerization**: Docker

## System Requirements

### Minimum Requirements
- **Hardware**: M3 MacBook Pro or Apple Silicon Mac
- **RAM**: 16GB (32GB recommended)
- **Storage**: 10GB free space
- **OS**: macOS 13.0 (Ventura) or later

### Software Requirements
- Python 3.10+
- Tesseract OCR
- Poppler utilities
- Docker (optional)

## Getting Help

### Documentation
- Read the relevant guide for your use case
- Check the troubleshooting guide for common issues
- Review API documentation for integration questions

### Support Channels
- GitHub Issues: Report bugs and request features
- Documentation: Check this documentation first
- Logs: Enable debug logging for detailed information

### Reporting Issues

When reporting issues, please include:
1. Error message and stack trace
2. System information (OS, RAM, Python version)
3. Configuration (.env file, sanitized)
4. Steps to reproduce
5. Recent logs

## Contributing

We welcome contributions! Please see:
- Code style guidelines
- Testing requirements
- Pull request process
- Documentation standards

## License

[Your License Here]

## Changelog

See [CHANGELOG.md](../CHANGELOG.md) for version history and updates.

## Additional Resources

### External Documentation
- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [PyMuPDF Documentation](https://pymupdf.readthedocs.io/)
- [Sentence Transformers](https://www.sbert.net/)
- [Tesseract OCR](https://github.com/tesseract-ocr/tesseract)

### Related Projects
- [Education Assistant Backend](../../backend/README.md)
- [Frontend Application](../../frontend/README.md)

---

**Last Updated**: October 13, 2025  
**Version**: 1.0.0
