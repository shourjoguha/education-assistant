# Education Assistant - Complete Setup Guide

## Overview

This guide provides comprehensive setup instructions for the Education Assistant system, including both the Node.js backend and Python PDF processing service.

## System Requirements

### Hardware Requirements
- **Processor**: Apple Silicon (M3 recommended) or Intel x64
- **RAM**: 16GB minimum (32GB recommended for production)
- **Storage**: 20GB free space for models, cache, and documents
- **Network**: Broadband internet for initial model downloads

### Software Requirements
- **Operating System**: macOS 13.0+ (Ventura), Ubuntu 20.04+, or Windows 11
- **Node.js**: Version 18.0 or higher
- **Python**: Version 3.10 or higher
- **Docker**: Latest version with Docker Compose
- **Git**: For repository management

## Quick Start (5 Minutes)

For experienced developers who want to get running quickly:

```bash
# 1. Clone and setup
git clone <repository-url>
cd education-assistant

# 2. Install system dependencies (macOS)
brew install tesseract poppler postgresql redis neo4j

# 3. Start databases
npm run docker:up

# 4. Install all dependencies
npm run install:all

# 5. Start all services
npm run dev
```

**Services will be available at:**
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001
- PDF Service: http://localhost:8000
- Neo4j Browser: http://localhost:7474

## Detailed Setup Instructions

### Step 1: System Dependencies

#### macOS Setup
```bash
# Install Homebrew if not already installed
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install required system packages
brew install tesseract poppler postgresql redis neo4j
brew install node python@3.10

# Verify installations
tesseract --version    # Should show 5.0+
python3 --version      # Should show 3.10+
node --version         # Should show 18.0+
```

#### Ubuntu/Debian Setup
```bash
# Update package list
sudo apt update && sudo apt upgrade -y

# Install system dependencies
sudo apt install -y tesseract-ocr poppler-utils postgresql redis-server
sudo apt install -y python3.10 python3.10-venv python3-pip nodejs npm

# Install Neo4j
wget -O - https://debian.neo4j.com/neotechnology.gpg.key | sudo apt-key add -
echo 'deb https://debian.neo4j.com stable 4.4' | sudo tee /etc/apt/sources.list.d/neo4j.list
sudo apt update && sudo apt install neo4j

# Verify installations
tesseract --version
python3 --version
node --version
```

#### Windows Setup (WSL2 Recommended)
```powershell
# Install WSL2 and Ubuntu
wsl --install -d Ubuntu-22.04

# Then follow Ubuntu setup instructions inside WSL2
# Or use Windows-native installations:

# Install via Chocolatey
choco install tesseract poppler nodejs python postgresql redis neo4j-community

# Or install manually from official websites
```

### Step 2: Repository Setup

```bash
# Clone the repository
git clone <repository-url>
cd education-assistant

# Verify directory structure
ls -la
# Should see: backend/, frontend/, pdf-service/, docs/, docker-compose.yml
```

### Step 3: Database Setup

#### Option A: Docker Compose (Recommended)
```bash
# Start all databases with Docker
npm run docker:up

# Verify databases are running
docker ps
# Should see: postgres, neo4j, redis containers

# Check database connectivity
npm run db:check
```

#### Option B: Native Installation
```bash
# PostgreSQL setup
sudo -u postgres createuser -s $(whoami)
createdb education_assistant

# Redis setup (usually starts automatically)
redis-cli ping  # Should return PONG

# Neo4j setup
sudo systemctl start neo4j
# Access at http://localhost:7474 (neo4j/neo4j, then change password)
```

### Step 4: Backend Setup

```bash
cd backend

# Install Node.js dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Edit configuration (see Configuration section below)
nano .env

# Run database migrations
npm run migrate

# Verify backend setup
npm run test:quick
```

### Step 5: PDF Service Setup

```bash
cd pdf-service

# Create Python virtual environment
python3 -m venv venv

# Activate virtual environment
source venv/bin/activate  # macOS/Linux
# or
venv\Scripts\activate     # Windows

# Upgrade pip
pip install --upgrade pip

# Install Python dependencies
pip install -r requirements.txt

# Copy environment configuration
cp .env.example .env

# Edit PDF service configuration
nano .env

# Test PDF service
python -m pytest tests/ -v
```

### Step 6: Frontend Setup

```bash
cd frontend

# Install frontend dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Edit frontend configuration
nano .env

# Build frontend assets
npm run build
```

### Step 7: Start All Services

#### Development Mode
```bash
# From project root
npm run dev

# This starts:
# - Backend API (port 3001)
# - PDF Service (port 8000)  
# - Frontend (port 3000)
```

#### Individual Services
```bash
# Backend only
npm run backend:dev

# PDF service only
npm run pdf:dev

# Frontend only
npm run frontend:dev
```

## Configuration

### Backend Configuration (.env)

```bash
# Database Configuration
DATABASE_URL=postgresql://localhost:5432/education_assistant
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your_password
REDIS_URL=redis://localhost:6379

# PDF Service Configuration
PDF_SERVICE_URL=http://localhost:8000
PDF_SERVICE_TIMEOUT=300000
PDF_SERVICE_MAX_RETRIES=3

# Document Processing
DOCUMENT_REPO_PATH=../document repo
BLOB_STORAGE_PATH=./storage/blobs
MAX_FILE_SIZE=52428800  # 50MB

# Embedding Configuration
EMBEDDING_MODEL=local
VECTOR_DIMENSION=384

# Security
JWT_SECRET=your_jwt_secret_here
SESSION_SECRET=your_session_secret_here

# Logging
LOG_LEVEL=info
LOG_FILE=./logs/backend.log
```

### PDF Service Configuration (.env)

```bash
# Server Configuration
SERVICE_HOST=0.0.0.0
SERVICE_PORT=8000
SERVICE_NAME=pdf-processing-service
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
```

### Frontend Configuration (.env)

```bash
# API Configuration
REACT_APP_API_URL=http://localhost:3001
REACT_APP_PDF_SERVICE_URL=http://localhost:8000

# Feature Flags
REACT_APP_ENABLE_AUTH=true
REACT_APP_ENABLE_BATCH_PROCESSING=true
REACT_APP_ENABLE_ADVANCED_SEARCH=true

# UI Configuration
REACT_APP_THEME=earthy
REACT_APP_ENABLE_DARK_MODE=true
```

## Model Downloads and Caching

### Automatic Model Download
Models are downloaded automatically on first use:

```bash
# Start PDF service to trigger model downloads
cd pdf-service
source venv/bin/activate
python app/main.py

# Models will be downloaded to ~/.cache/huggingface/
# This may take 10-15 minutes for initial download
```

### Manual Model Download
```bash
# Download models manually (optional)
cd pdf-service
python scripts/download_models.py

# Verify models are available
python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"
```

### Model Storage Locations
- **Embedding Model**: ~/.cache/huggingface/sentence-transformers/
- **Document Model**: ~/.cache/huggingface/microsoft/
- **Cache Directory**: pdf-service/cache/
- **Total Size**: ~2-3GB

## Verification and Testing

### Health Checks
```bash
# Check all services are running
curl http://localhost:3001/api/health    # Backend
curl http://localhost:8000/health        # PDF Service
curl http://localhost:3000               # Frontend

# Check database connections
npm run db:check

# Check PDF service models
curl http://localhost:8000/models
```

### Run Tests
```bash
# Backend tests
cd backend
npm test

# PDF service tests
cd pdf-service
source venv/bin/activate
pytest tests/ -v

# Integration tests
npm run test:integration
```

### Process Test Document
```bash
# Test document processing
curl -X POST http://localhost:3001/api/documents/upload \
  -F "file=@sample.pdf" \
  -F "options={\"extract_tables\":true,\"extract_images\":true}"

# Check processing status
curl http://localhost:3001/api/documents/1
```

## Performance Tuning

### For M3 MacBook Pro
```bash
# PDF Service optimizations
export MAX_WORKERS=8
export MAX_BATCH_SIZE=64
export ENABLE_GPU=true
export USE_MPS=true

# Backend optimizations
export NODE_OPTIONS="--max-old-space-size=8192"
export UV_THREADPOOL_SIZE=16
```

### For Production Servers
```bash
# Increase resource limits
export MAX_WORKERS=16
export MAX_BATCH_SIZE=128
export MAX_MEMORY_MB=16384

# Database connection pooling
export DB_POOL_SIZE=20
export DB_MAX_CONNECTIONS=100
```

## Troubleshooting

### Common Issues

#### "ModuleNotFoundError: No module named 'fitz'"
```bash
cd pdf-service
pip install PyMuPDF
```

#### "TesseractNotFoundError"
```bash
# macOS
brew install tesseract

# Ubuntu
sudo apt install tesseract-ocr

# Verify installation
tesseract --version
```

#### "Connection refused" errors
```bash
# Check if databases are running
docker ps
npm run docker:up

# Check port conflicts
lsof -i :3000  # Frontend
lsof -i :3001  # Backend
lsof -i :8000  # PDF Service
```

#### Models not downloading
```bash
# Check internet connection and disk space
df -h
ping huggingface.co

# Manual download
cd pdf-service
python scripts/download_models.py
```

#### High memory usage
```bash
# Reduce batch sizes
export MAX_BATCH_SIZE=16
export MAX_WORKERS=2

# Monitor memory usage
htop
# or
docker stats
```

### Log Locations
- **Backend**: backend/logs/backend.log
- **PDF Service**: pdf-service/logs/
- **Frontend**: Browser developer console
- **Databases**: Docker logs via `docker logs <container_name>`

### Debug Mode
```bash
# Enable debug logging
export LOG_LEVEL=DEBUG
export REACT_APP_LOG_LEVEL=debug

# Start services with debug output
npm run dev:debug
```

## Production Deployment

### Docker Production Build
```bash
# Build production images
docker build -t education-assistant-backend ./backend
docker build -t education-assistant-pdf-service ./pdf-service
docker build -t education-assistant-frontend ./frontend

# Run with production compose
docker-compose -f docker-compose.production.yml up -d
```

### Environment Variables for Production
```bash
# Security
JWT_SECRET=<strong-random-secret>
SESSION_SECRET=<strong-random-secret>

# Database URLs (production)
DATABASE_URL=postgresql://user:pass@prod-db:5432/education_assistant
NEO4J_URI=bolt://prod-neo4j:7687
REDIS_URL=redis://prod-redis:6379

# Performance
NODE_ENV=production
LOG_LEVEL=warn
MAX_WORKERS=16
MAX_BATCH_SIZE=128
```

### Health Monitoring
```bash
# Set up health check endpoints
curl http://your-domain/api/health
curl http://your-domain/pdf-service/health

# Monitor with external tools
# - Prometheus + Grafana
# - New Relic
# - DataDog
```

## Maintenance

### Regular Tasks
```bash
# Update dependencies (monthly)
npm update
pip install --upgrade -r requirements.txt

# Clean up old logs (weekly)
find logs/ -name "*.log" -mtime +7 -delete

# Backup databases (daily)
pg_dump education_assistant > backup.sql
neo4j-admin dump --database=neo4j --to=neo4j-backup.dump

# Clean model cache (as needed)
rm -rf ~/.cache/huggingface/transformers/
```

### Performance Monitoring
```bash
# Monitor resource usage
htop
docker stats

# Check API performance
curl -w "@curl-format.txt" http://localhost:3001/api/health

# Monitor database performance
psql -c "SELECT * FROM pg_stat_activity;"
```

## Support

### Documentation
- **API Reference**: [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
- **Troubleshooting**: [TROUBLESHOOTING_GUIDE.md](./TROUBLESHOOTING_GUIDE.md)
- **Deployment**: [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)

### Getting Help
1. Check the troubleshooting guide for common issues
2. Review logs for error messages
3. Verify all dependencies are installed correctly
4. Test with sample documents to isolate issues
5. Check GitHub issues for similar problems

### Reporting Issues
When reporting issues, please include:
- Operating system and version
- Node.js and Python versions
- Error messages and stack traces
- Steps to reproduce the issue
- System resource usage (RAM, CPU, disk)

---

**Last Updated**: November 3, 2025  
**Guide Version**: 2.0.0  
**Tested On**: macOS 14.0, Ubuntu 22.04, Windows 11 (WSL2)