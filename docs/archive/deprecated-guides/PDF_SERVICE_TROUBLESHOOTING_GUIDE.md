# PDF Service Troubleshooting Guide

## Table of Contents
- [Quick Diagnostics](#quick-diagnostics)
- [Common Errors](#common-errors)
- [Performance Issues](#performance-issues)
- [Model Issues](#model-issues)
- [Integration Issues](#integration-issues)
- [System Issues](#system-issues)

## Quick Diagnostics

### Health Check

```bash
# Basic health check
curl http://localhost:8000/health

# Expected response:
# {"status": "healthy", "version": "1.0.0", "models_loaded": true}
```

### Service Status

```bash
# Check if service is running
ps aux | grep uvicorn

# Check Docker container
docker ps | grep pdf-service

# Check logs
tail -f logs/pdf-service.log
```

### Resource Check

```bash
# Check resource usage
curl http://localhost:8000/api/v1/monitoring/resources

# Check system resources
top -l 1 | grep -E "^CPU|^PhysMem"
```

## Common Errors

### Error: Service Won't Start

#### Symptom
```
Error: Address already in use
```

**Solution**:
```bash
# Find process using port 8000
lsof -i :8000

# Kill the process
kill -9 <PID>

# Or use different port
PORT=8001 uvicorn app.main:app
```

#### Symptom
```
ModuleNotFoundError: No module named 'app'
```

**Solution**:
```bash
# Ensure you're in the correct directory
cd pdf-service

# Activate virtual environment
source venv/bin/activate

# Reinstall dependencies
pip install -r requirements.txt
```

#### Symptom
```
ImportError: cannot import name 'FastAPI'
```

**Solution**:
```bash
# Reinstall FastAPI
pip install --upgrade fastapi uvicorn

# Check installation
python -c "import fastapi; print(fastapi.__version__)"
```

### Error: TesseractNotFoundError

#### Symptom
```
TesseractNotFoundError: tesseract is not installed or it's not in your PATH
```

**Solution**:
```bash
# Install Tesseract
brew install tesseract

# Verify installation
tesseract --version

# If still not found, set path explicitly
export TESSERACT_CMD=/opt/homebrew/bin/tesseract

# Or in .env
TESSERACT_CMD=/opt/homebrew/bin/tesseract
```

#### Symptom
```
TesseractError: (1, 'Error opening data file')
```

**Solution**:
```bash
# Install language data
brew install tesseract-lang

# Or download manually
mkdir -p /usr/local/share/tessdata
cd /usr/local/share/tessdata
wget https://github.com/tesseract-ocr/tessdata/raw/main/eng.traineddata

# Set TESSDATA_PREFIX
export TESSDATA_PREFIX=/usr/local/share/tessdata
```

### Error: Out of Memory

#### Symptom
```
RuntimeError: CUDA out of memory
RuntimeError: MPS backend out of memory
Killed (process terminated)
```

**Solution 1: Reduce Batch Size**
```bash
# In .env
MAX_BATCH_SIZE=8
MAX_MEMORY_MB=4096
```

**Solution 2: Disable GPU**
```bash
# In .env
ENABLE_GPU=false
```

**Solution 3: Process Sequentially**
```python
# In code
import gc

for document in documents:
    result = process_document(document)
    gc.collect()  # Force garbage collection
    torch.cuda.empty_cache()  # Clear GPU cache
```

**Solution 4: Increase System Memory**
```bash
# Close other applications
# Or upgrade RAM
```

### Error: Model Download Failed

#### Symptom
```
OSError: Can't load model from 'sentence-transformers/all-MiniLM-L6-v2'
ConnectionError: HTTPSConnectionPool
```

**Solution 1: Use Mirror**
```bash
# Set Hugging Face mirror
export HF_ENDPOINT=https://hf-mirror.com

# Retry download
python scripts/download_models.py
```

**Solution 2: Manual Download**
```bash
# Download manually
git lfs install
git clone https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2

# Move to cache directory
mv all-MiniLM-L6-v2 ~/.cache/huggingface/hub/
```

**Solution 3: Use Proxy**
```bash
# Set proxy
export HTTP_PROXY=http://proxy.example.com:8080
export HTTPS_PROXY=http://proxy.example.com:8080

# Retry download
python scripts/download_models.py
```

### Error: PDF Processing Failed

#### Symptom
```
PDFSyntaxError: Invalid PDF file
```

**Solution**:
```bash
# Validate PDF
pdfinfo document.pdf

# Try to repair PDF
gs -o repaired.pdf -sDEVICE=pdfwrite -dPDFSETTINGS=/prepress document.pdf

# Or use online tools to repair
```

#### Symptom
```
PermissionError: [Errno 13] Permission denied
```

**Solution**:
```bash
# Check file permissions
ls -l document.pdf

# Fix permissions
chmod 644 document.pdf

# Check directory permissions
chmod 755 /path/to/directory
```

#### Symptom
```
ValueError: PDF file is encrypted
```

**Solution**:
```python
# Decrypt PDF first
from PyPDF2 import PdfReader, PdfWriter

reader = PdfReader("encrypted.pdf")
if reader.is_encrypted:
    reader.decrypt("password")
    
writer = PdfWriter()
for page in reader.pages:
    writer.add_page(page)
    
with open("decrypted.pdf", "wb") as f:
    writer.write(f)
```

### Error: Table Extraction Failed

#### Symptom
```
No tables found in document
```

**Solution**:
```python
# Adjust table detection settings
settings = {
    "vertical_strategy": "lines",
    "horizontal_strategy": "lines",
    "snap_tolerance": 3,
    "join_tolerance": 3,
    "edge_min_length": 3,
    "min_words_vertical": 3,
    "min_words_horizontal": 1
}

tables = extract_tables(pdf_path, settings=settings)
```

#### Symptom
```
Table data is malformed
```

**Solution**:
```python
# Use different extraction method
# Try pdfplumber first, fallback to camelot
try:
    tables = extract_with_pdfplumber(pdf_path)
except Exception:
    tables = extract_with_camelot(pdf_path)
```

## Performance Issues

### Issue: Slow Processing

#### Symptom
Processing takes much longer than expected

**Diagnosis**:
```bash
# Check CPU usage
top -l 1 | grep "CPU usage"

# Check if GPU is being used
python -c "import torch; print(torch.backends.mps.is_available())"

# Profile the code
python -m cProfile -o profile.stats app/main.py
```

**Solutions**:

1. Enable GPU:
```bash
ENABLE_GPU=true
USE_MPS=true
```

2. Increase batch size:
```bash
MAX_BATCH_SIZE=64
```

3. Use faster model:
```bash
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
```

4. Reduce chunk size:
```bash
CHUNK_SIZE=256
```

5. Skip unnecessary features:
```python
result = process_pdf(
    file_path,
    extract_images=False,  # Skip if not needed
    analyze_structure=False,  # Skip if not needed
    perform_ocr="never"  # Skip if digital PDF
)
```

### Issue: High Memory Usage

#### Symptom
Memory usage keeps increasing

**Diagnosis**:
```bash
# Monitor memory over time
while true; do
    curl -s http://localhost:8000/api/v1/monitoring/resources | jq '.memory_used_mb'
    sleep 5
done
```

**Solutions**:

1. Enable garbage collection:
```python
import gc
gc.collect()
```

2. Clear cache periodically:
```python
from app.extractors.embedding_cache_manager import EmbeddingCacheManager

cache = EmbeddingCacheManager()
cache.clear_old_entries(max_age_hours=24)
```

3. Limit cache size:
```bash
CACHE_MAX_SIZE_GB=2
```

4. Process in smaller batches:
```bash
MAX_BATCH_SIZE=16
```

### Issue: Queue Backing Up

#### Symptom
Processing queue size keeps growing

**Diagnosis**:
```bash
# Check queue size
curl http://localhost:8000/api/v1/monitoring/resources | jq '.queue_size'

# Check processing rate
grep "processing_time" logs/pdf-service.log | tail -20
```

**Solutions**:

1. Increase workers:
```bash
MAX_WORKERS=8
```

2. Increase batch size:
```bash
MAX_BATCH_SIZE=64
```

3. Add more service instances:
```bash
# Scale with Docker
docker-compose up --scale pdf-service=3
```

4. Prioritize important documents:
```python
# Submit with high priority
batch = submit_batch(documents, priority="high")
```

## Model Issues

### Issue: Model Not Loading

#### Symptom
```
OSError: Model not found
```

**Solution**:
```bash
# Check if model exists
ls ~/.cache/huggingface/hub/

# Download model
python scripts/download_models.py

# Verify model path
python -c "from transformers import AutoModel; model = AutoModel.from_pretrained('sentence-transformers/all-MiniLM-L6-v2')"
```

### Issue: Poor Embedding Quality

#### Symptom
Search results are not relevant

**Diagnosis**:
```python
# Test embedding similarity
from app.extractors.embedding_extractor import EmbeddingExtractor

extractor = EmbeddingExtractor()
emb1 = extractor.generate_embeddings(["machine learning"])
emb2 = extractor.generate_embeddings(["artificial intelligence"])

similarity = cosine_similarity(emb1, emb2)
print(f"Similarity: {similarity}")  # Should be > 0.7
```

**Solutions**:

1. Use better model:
```bash
EMBEDDING_MODEL=sentence-transformers/all-mpnet-base-v2
```

2. Normalize embeddings:
```python
embeddings = generate_embeddings(texts, normalize=True)
```

3. Adjust chunk size:
```bash
CHUNK_SIZE=512  # Larger chunks for better context
```

### Issue: OCR Quality Poor

#### Symptom
OCR text is inaccurate or garbled

**Solutions**:

1. Increase image DPI:
```bash
IMAGE_DPI=600  # Higher quality
```

2. Enable preprocessing:
```bash
OCR_PREPROCESSING=true
```

3. Use different language:
```bash
OCR_LANGUAGE=eng+fra  # Multiple languages
```

4. Manual preprocessing:
```python
from PIL import Image, ImageEnhance

# Enhance image before OCR
image = Image.open("page.png")
image = ImageEnhance.Contrast(image).enhance(2.0)
image = ImageEnhance.Sharpness(image).enhance(2.0)
```

## Integration Issues

### Issue: Node.js Can't Connect

#### Symptom
```
Error: connect ECONNREFUSED 127.0.0.1:8000
```

**Solution**:
```bash
# Check if service is running
curl http://localhost:8000/health

# Check firewall
sudo pfctl -s rules | grep 8000

# Check Docker network
docker network inspect pdf-service_default

# Use correct host
# In Docker: http://pdf-service:8000
# Local: http://localhost:8000
```

### Issue: Timeout Errors

#### Symptom
```
Error: timeout of 30000ms exceeded
```

**Solution**:
```javascript
// Increase timeout in Node.js client
const client = new PythonServiceClient({
  baseURL: 'http://localhost:8000',
  timeout: 300000  // 5 minutes
});

// Or in axios
axios.post(url, data, {
  timeout: 300000
});
```

### Issue: File Upload Fails

#### Symptom
```
413 Payload Too Large
```

**Solution**:
```python
# Increase max file size in FastAPI
from fastapi import FastAPI, File, UploadFile

app = FastAPI()

@app.post("/upload")
async def upload(file: UploadFile = File(..., max_size=100_000_000)):  # 100MB
    pass
```

```javascript
// In Node.js
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));
```

## System Issues

### Issue: Disk Space Full

#### Symptom
```
OSError: [Errno 28] No space left on device
```

**Solution**:
```bash
# Check disk usage
df -h

# Clean cache
rm -rf cache/*
rm -rf /tmp/pdf-service-*

# Clean old logs
find logs/ -name "*.log" -mtime +30 -delete

# Clean Docker
docker system prune -a
```

### Issue: Port Already in Use

#### Symptom
```
OSError: [Errno 48] Address already in use
```

**Solution**:
```bash
# Find process
lsof -i :8000

# Kill process
kill -9 <PID>

# Or use different port
PORT=8001 uvicorn app.main:app
```

### Issue: Permission Denied

#### Symptom
```
PermissionError: [Errno 13] Permission denied
```

**Solution**:
```bash
# Fix file permissions
chmod 644 file.pdf

# Fix directory permissions
chmod 755 /path/to/directory

# Fix ownership
chown -R $USER:$USER /path/to/directory

# Run with sudo (not recommended)
sudo uvicorn app.main:app
```

## Getting Help

### Collect Diagnostic Information

```bash
#!/bin/bash
# diagnostic-report.sh

echo "=== System Information ==="
uname -a
sw_vers

echo "=== Python Version ==="
python --version

echo "=== Service Status ==="
curl -s http://localhost:8000/health | jq .

echo "=== Resource Usage ==="
curl -s http://localhost:8000/api/v1/monitoring/resources | jq .

echo "=== Recent Errors ==="
grep ERROR logs/pdf-service.log | tail -20

echo "=== Disk Space ==="
df -h

echo "=== Memory Usage ==="
vm_stat

echo "=== Process List ==="
ps aux | grep -E "python|uvicorn"
```

### Enable Debug Logging

```bash
# In .env
LOG_LEVEL=DEBUG
VERBOSE=true

# Restart service
docker-compose restart pdf-service

# View logs
tail -f logs/pdf-service.log
```

### Contact Support

When reporting issues, include:
1. Error message and stack trace
2. Diagnostic report output
3. Steps to reproduce
4. System information (OS, RAM, Python version)
5. Configuration (.env file, sanitized)
6. Recent logs

## Next Steps

- [Setup Guide](./SETUP_GUIDE.md)
- [API Documentation](./API_DOCUMENTATION.md)
- [Operational Guide](./OPERATIONAL_GUIDE.md)
- [Deployment Guide](./DEPLOYMENT_GUIDE.md)
