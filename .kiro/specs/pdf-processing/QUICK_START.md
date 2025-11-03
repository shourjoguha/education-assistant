# PDF Processing System - Quick Start Guide

## Overview

This guide helps you get started with implementing the PDF processing system using 100% free, open-source models.

---

## Prerequisites

### System Requirements
- **Hardware:** M3 MacBook Pro (or similar ARM64 Mac)
- **RAM:** 16GB minimum, 32GB recommended
- **Storage:** 10GB free space for models and cache
- **OS:** macOS 13+ (Ventura or later)

### Software Requirements
- **Node.js:** 18+ (already installed)
- **Python:** 3.11+ (install via Homebrew)
- **Docker:** Latest version
- **Git:** For version control

---

## Installation Steps

### Step 1: Install Python 3.11

```bash
# Using Homebrew
brew install python@3.11

# Verify installation
python3.11 --version
```

### Step 2: Create Python Service Directory

```bash
cd backend
mkdir -p python-services/pdf-processor
cd python-services/pdf-processor
```

### Step 3: Set Up Python Virtual Environment

```bash
# Create virtual environment
python3.11 -m venv venv

# Activate virtual environment
source venv/bin/activate

# Upgrade pip
pip install --upgrade pip
```

### Step 4: Install Python Dependencies

Create `requirements.txt`:
```txt
fastapi==0.109.0
uvicorn[standard]==0.27.0
pymupdf==1.23.8
pdfplumber==0.10.3
sentence-transformers==2.3.1
transformers==4.36.0
torch==2.1.2
pytesseract==0.3.10
pdf2image==1.17.0
pillow==10.2.0
python-multipart==0.0.6
psutil==5.9.8
python-json-logger==2.0.7
```

Install:
```bash
pip install -r requirements.txt
```

### Step 5: Install System Dependencies

```bash
# Install Tesseract OCR
brew install tesseract

# Install Poppler (for pdf2image)
brew install poppler

# Verify installations
tesseract --version
pdfinfo -v
```

### Step 6: Download Models (First Time)

```bash
# Create model cache directory
mkdir -p models

# Download embedding model
python3 -c "from sentence_transformers import SentenceTransformer; \
    SentenceTransformer('all-MiniLM-L6-v2', cache_folder='./models')"

# This will download ~80MB and cache locally
```

---

## Quick Test

### Test 1: Python Environment

```bash
# Activate venv if not already
source venv/bin/activate

# Test imports
python3 -c "
import fitz
import pdfplumber
from sentence_transformers import SentenceTransformer
print('✅ All imports successful!')
"
```

### Test 2: PDF Extraction

Create `test_extraction.py`:
```python
import fitz

# Test with a sample PDF
doc = fitz.open("../../../document repo/sample.pdf")
print(f"Pages: {len(doc)}")
print(f"Text preview: {doc[0].get_text()[:200]}")
doc.close()
print("✅ PDF extraction working!")
```

Run:
```bash
python test_extraction.py
```

### Test 3: Embedding Generation

Create `test_embeddings.py`:
```python
from sentence_transformers import SentenceTransformer

model = SentenceTransformer('all-MiniLM-L6-v2')
texts = ["Machine learning is fascinating", "AI transforms education"]
embeddings = model.encode(texts)

print(f"✅ Generated embeddings: {embeddings.shape}")
print(f"Dimension: {embeddings.shape[1]}")
```

Run:
```bash
python test_embeddings.py
```

---

## Development Workflow

### Start Python Service (Development)

```bash
# In python-services/pdf-processor directory
source venv/bin/activate

# Run with auto-reload
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Start Node.js Backend

```bash
# In backend directory
npm run dev
```

### Test Service Communication

```bash
# Check Python service health
curl http://localhost:8000/health

# Test from Node.js
node -e "
const axios = require('axios');
axios.get('http://localhost:8000/health')
  .then(r => console.log('✅ Service healthy:', r.data))
  .catch(e => console.log('❌ Service error:', e.message));
"
```

---

## Docker Setup (Production)

### Build Docker Image

```bash
# In python-services/pdf-processor
docker build -t pdf-processor:latest .
```

### Run with Docker Compose

```bash
# In project root
docker-compose up -d pdf-processor
```

### Check Logs

```bash
docker logs -f education-pdf-processor
```

---

## Common Issues & Solutions

### Issue 1: Model Download Fails

**Problem:** Slow or failed model download

**Solution:**
```bash
# Set Hugging Face cache directory
export HF_HOME=./models

# Download with progress
python3 -c "
from sentence_transformers import SentenceTransformer
import logging
logging.basicConfig(level=logging.INFO)
model = SentenceTransformer('all-MiniLM-L6-v2', cache_folder='./models')
"
```

### Issue 2: Tesseract Not Found

**Problem:** `pytesseract.TesseractNotFoundError`

**Solution:**
```bash
# Find Tesseract path
which tesseract

# Set in Python
import pytesseract
pytesseract.pytesseract.tesseract_cmd = '/opt/homebrew/bin/tesseract'
```

### Issue 3: Memory Issues on M3

**Problem:** Out of memory during processing

**Solution:**
```python
# Reduce batch size
batch_size = 16  # Instead of 32

# Enable garbage collection
import gc
gc.collect()

# Use smaller model
model = SentenceTransformer('all-MiniLM-L6-v2')  # 384 dims instead of 768
```

### Issue 4: Slow Processing

**Problem:** Processing takes too long

**Solution:**
```python
# Enable MPS (Metal Performance Shaders) for M3
import torch
device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
model = model.to(device)

# Use multi-threading
import torch
torch.set_num_threads(4)
```

---

## Performance Tuning for M3

### Optimal Settings

```python
# config.py
CONFIG = {
    'batch_size': 32,  # Adjust based on memory
    'max_workers': 4,  # M3 has 8 performance cores
    'use_mps': True,  # Enable GPU acceleration
    'chunk_size': 1000,  # Characters per chunk
    'chunk_overlap': 200,  # Overlap for context
}
```

### Memory Management

```python
# Monitor memory usage
import psutil

def check_memory():
    mem = psutil.virtual_memory()
    print(f"Memory: {mem.percent}% used")
    if mem.percent > 85:
        print("⚠️ High memory usage!")
        return False
    return True
```

---

## Next Steps

1. ✅ **Complete Module 9:** Set up Python microservice infrastructure
2. ✅ **Complete Module 10:** Implement PDF extraction
3. ✅ **Complete Module 11:** Integrate document understanding
4. ✅ **Complete Module 12:** Implement embedding generation
5. ✅ **Complete Module 13:** Update database schema
6. ✅ **Complete Module 14:** Update Node.js integration
7. ✅ **Complete Module 15:** Implement resource management
8. ✅ **Complete Module 16:** Add comprehensive testing
9. ✅ **Complete Module 17:** Create documentation

---

## Useful Commands

```bash
# Check Python service status
curl http://localhost:8000/health

# Test PDF extraction
curl -X POST -F "file=@test.pdf" http://localhost:8000/api/extract

# Generate embeddings
curl -X POST http://localhost:8000/api/embed \
  -H "Content-Type: application/json" \
  -d '{"texts": ["test text"]}'

# Check resource usage
curl http://localhost:8000/api/status

# View logs
tail -f logs/pdf-processor.log

# Restart service
docker-compose restart pdf-processor
```

---

## Resources

- **Sentence Transformers:** https://www.sbert.net/
- **Hugging Face Models:** https://huggingface.co/models
- **PyMuPDF Docs:** https://pymupdf.readthedocs.io/
- **pdfplumber Docs:** https://github.com/jsvine/pdfplumber
- **Tesseract Docs:** https://tesseract-ocr.github.io/
- **FastAPI Docs:** https://fastapi.tiangolo.com/

---

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review the design document
3. Check model documentation on Hugging Face
4. Review Python service logs

**Remember:** All models and libraries are free and open-source! 🎉
