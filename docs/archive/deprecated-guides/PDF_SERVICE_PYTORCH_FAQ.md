# Should We Have PyTorch (torch)?

## Short Answer

**For the service:** YES ✅ - PyTorch is required  
**For testing:** NO ❌ - PyTorch is optional (tests mock it)

## Detailed Explanation

### Why PyTorch is in requirements.txt

PyTorch (torch) is **essential** for the PDF service to function:

1. **Embedding Generation**
   - `sentence-transformers` library requires PyTorch
   - Generates 384-dimensional embeddings for text chunks
   - Used for semantic search and similarity

2. **Document Understanding Models**
   - LayoutLMv3 for document layout analysis
   - Detectron2 for object detection
   - Both require PyTorch as backend

3. **GPU Acceleration**
   - M3 MacBook Pro GPU support
   - Faster processing with Metal acceleration
   - Batch processing optimization

4. **Model Loading and Inference**
   - All transformer models use PyTorch
   - Model weights are in PyTorch format
   - Inference engine is PyTorch-based

### The Problem with PyTorch

**Size:** ~2GB download  
**Installation Time:** ~10 minutes  
**Disk Space:** ~3GB total with dependencies  
**CI/CD Impact:** Slow builds, high resource usage  

### The Solution: Two Requirements Files

We created **two separate requirements files**:

#### 1. requirements.txt (Full Installation)
```bash
# Includes PyTorch and all ML dependencies
# Use for: Production, Development, Running the service
pip3 install -r requirements.txt
```

**Contains:**
- torch==2.2.0 (~2GB)
- transformers==4.37.2
- sentence-transformers==2.3.1
- layoutparser, detectron2
- All other dependencies

#### 2. requirements-test.txt (Test-Only Installation)
```bash
# Excludes PyTorch and heavy ML dependencies
# Use for: Testing only, CI/CD pipelines
pip3 install -r requirements-test.txt
```

**Contains:**
- pytest, pytest-asyncio, pytest-cov
- FastAPI, httpx (for API tests)
- numpy, psutil (lightweight utilities)
- **NOT** torch, transformers, sentence-transformers

### How Tests Work Without PyTorch

The test suite uses **mocking** to avoid needing PyTorch:

```python
# In conftest.py (loaded automatically by pytest)
import sys
from unittest.mock import MagicMock

# Mock heavy dependencies before any imports
sys.modules['torch'] = MagicMock()
sys.modules['transformers'] = MagicMock()
sys.modules['sentence_transformers'] = MagicMock()
```

**What this means:**
1. Tests import modules normally
2. PyTorch calls are intercepted by mocks
3. Tests verify logic, not actual ML operations
4. Tests run fast without loading models

**Example test:**
```python
def test_generate_embedding(self, extractor):
    """Test single embedding generation."""
    text = "This is a test sentence."
    
    # Mock the model's encode method
    with patch.object(extractor.model, 'encode') as mock_encode:
        mock_encode.return_value = np.random.rand(384)
        
        embedding = extractor.generate_embedding(text)
        
        assert embedding is not None
        assert len(embedding) == 384
```

The test verifies:
- ✅ Function is called correctly
- ✅ Return value is processed correctly
- ✅ Error handling works
- ❌ NOT testing actual PyTorch/model behavior

### When to Use Each

| Scenario | Requirements File | Reason |
|----------|------------------|---------|
| **Running the service** | requirements.txt | Need actual models |
| **Local development** | requirements.txt | Full functionality |
| **Running tests locally** | requirements-test.txt | Faster, lighter |
| **CI/CD pipelines** | requirements-test.txt | Fast builds |
| **Docker production** | requirements.txt | Need actual models |
| **Docker test stage** | requirements-test.txt | Fast test stage |

### Installation Comparison

| Aspect | requirements.txt | requirements-test.txt |
|--------|-----------------|---------------------|
| **Size** | ~3GB | ~50MB |
| **Time** | ~10 minutes | ~2 minutes |
| **Can run service** | ✅ Yes | ❌ No |
| **Can run tests** | ✅ Yes | ✅ Yes |
| **CI/CD friendly** | ❌ Slow | ✅ Fast |
| **Includes PyTorch** | ✅ Yes | ❌ No |

### Verification

Check what's installed:

```bash
# Check if PyTorch is installed
python3 -c "import torch; print(f'PyTorch {torch.__version__}')"

# If installed: PyTorch 2.2.0
# If not: ModuleNotFoundError (expected for test-only install)
```

### Recommendations

#### For You (Developer)

If you want to:
- **Run the actual PDF service:** Use `requirements.txt`
- **Just run tests:** Use `requirements-test.txt`
- **Both:** Use `requirements.txt` (includes everything)

```bash
# Recommended for development
cd pdf-service
pip3 install -r requirements.txt
```

#### For CI/CD

```yaml
# GitHub Actions example
- name: Install dependencies
  run: |
    cd pdf-service
    pip install -r requirements-test.txt  # Fast!
    
- name: Run tests
  run: |
    cd pdf-service
    pytest tests/
```

#### For Docker

```dockerfile
# Multi-stage build
FROM python:3.9 as test
WORKDIR /app
COPY requirements-test.txt .
RUN pip install -r requirements-test.txt  # Fast test stage
COPY . .
RUN pytest tests/

FROM python:3.9 as production
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt  # Full install for production
COPY . .
CMD ["uvicorn", "app.main:app"]
```

## Summary

**Question:** Should we have PyTorch (torch)?

**Answer:** 
- ✅ **YES** - In `requirements.txt` for the service to work
- ❌ **NO** - Not needed in `requirements-test.txt` for tests
- 🎯 **SOLUTION** - Two requirements files for different use cases

**Key Insight:**
Tests don't need PyTorch because they mock all ML operations. This makes testing fast and lightweight while keeping the service fully functional.

**What to do:**
```bash
# For testing only (FAST)
pip3 install -r requirements-test.txt

# For full functionality (COMPLETE)
pip3 install -r requirements.txt
```

Choose based on your needs! 🚀
