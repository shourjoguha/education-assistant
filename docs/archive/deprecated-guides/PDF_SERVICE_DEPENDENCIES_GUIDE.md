# Dependencies Guide

## Overview

The PDF service has two sets of dependencies:
1. **Full dependencies** - For running the actual service
2. **Test dependencies** - For running tests only

## PyTorch (torch) - Do You Need It?

### For Production/Development: YES ✅

PyTorch is **required** for the PDF service to function:
- Powers embedding generation (sentence-transformers)
- Runs document understanding models (LayoutLM, Detectron2)
- Enables GPU acceleration on M3 MacBook Pro
- Size: ~2GB

**Install with:**
```bash
pip3 install -r requirements.txt
```

### For Testing Only: NO ❌

PyTorch is **NOT required** for running tests:
- Tests mock all ML model interactions
- Tests don't actually load models
- Tests run much faster without heavy dependencies
- Size savings: ~2GB

**Install with:**
```bash
pip3 install -r requirements-test.txt
```

## Installation Options

### Option 1: Full Installation (Recommended for Development)

Install everything including PyTorch and ML models:

```bash
cd pdf-service
pip3 install -r requirements.txt
```

**Pros:**
- Can run actual service
- Can test with real models
- Full functionality

**Cons:**
- Large download (~2-3GB)
- Slower installation
- Requires more disk space

### Option 2: Test-Only Installation (Recommended for CI/CD)

Install only what's needed for tests:

```bash
cd pdf-service
pip3 install -r requirements-test.txt
```

**Pros:**
- Fast installation (~50MB)
- Minimal disk space
- Perfect for CI/CD pipelines
- Tests run faster

**Cons:**
- Cannot run actual service
- Cannot test with real models
- Only for testing

### Option 3: Virtual Environment (Best Practice)

Use a virtual environment for isolation:

```bash
cd pdf-service

# Create virtual environment
python3 -m venv venv

# Activate it
source venv/bin/activate  # macOS/Linux

# Install dependencies
pip install -r requirements.txt  # Full
# OR
pip install -r requirements-test.txt  # Test-only

# Run tests
pytest tests/

# Deactivate when done
deactivate
```

## Dependency Breakdown

### Core Service Dependencies (requirements.txt)

**Web Framework:**
- fastapi==0.109.0
- uvicorn[standard]==0.27.0
- python-multipart==0.0.6

**PDF Processing:**
- PyMuPDF==1.23.21
- pdfplumber==0.10.3
- pdf2image==1.17.0
- pytesseract==0.3.10

**ML and Embeddings (HEAVY):**
- torch==2.2.0 (~2GB)
- transformers==4.37.2 (~500MB)
- sentence-transformers==2.3.1 (~200MB)

**Document Understanding (HEAVY):**
- layoutparser==0.3.4
- detectron2 (from git)

**Image Processing:**
- Pillow==10.2.0
- opencv-python==4.9.0.80
- numpy==1.26.3

**Utilities:**
- pydantic==2.5.3
- pydantic-settings==2.1.0
- python-dotenv==1.0.1
- aiofiles==23.2.1
- httpx==0.26.0

**Monitoring:**
- prometheus-client==0.19.0
- psutil==5.9.8

**Testing:**
- pytest==7.4.4
- pytest-asyncio==0.23.3

### Test-Only Dependencies (requirements-test.txt)

**Testing Framework:**
- pytest==7.4.4
- pytest-asyncio==0.23.3
- pytest-cov==0.4.1

**API Testing:**
- fastapi==0.109.0
- httpx==0.26.0
- python-multipart==0.0.6

**Basic Utilities:**
- numpy==1.26.3
- psutil==5.9.8
- pydantic==2.5.3
- pydantic-settings==2.1.0
- python-dotenv==1.0.1
- aiofiles==23.2.1

**NOT Included (Mocked in Tests):**
- ❌ torch
- ❌ transformers
- ❌ sentence-transformers
- ❌ layoutparser
- ❌ detectron2
- ❌ PyMuPDF
- ❌ pdfplumber
- ❌ pdf2image
- ❌ pytesseract
- ❌ opencv-python

## How Tests Work Without PyTorch

### Mocking Strategy

The test suite uses `conftest.py` to mock heavy dependencies:

```python
# In conftest.py
import sys
from unittest.mock import MagicMock

# Mock heavy ML dependencies
sys.modules['torch'] = MagicMock()
sys.modules['transformers'] = MagicMock()
sys.modules['sentence_transformers'] = MagicMock()
```

This means:
1. Tests import modules normally
2. Heavy dependencies are replaced with mocks
3. Tests verify logic, not actual ML operations
4. Tests run fast without loading models

### What Gets Tested

**With Mocks (Test-Only Install):**
- ✅ Function logic and flow
- ✅ Error handling
- ✅ API endpoints
- ✅ Data transformations
- ✅ Integration patterns
- ✅ Performance characteristics

**Without Mocks (Full Install):**
- ✅ Everything above, plus:
- ✅ Actual model loading
- ✅ Real embedding generation
- ✅ Actual PDF processing
- ✅ Real OCR operations

## CI/CD Recommendations

### GitHub Actions Example

```yaml
name: Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    
    steps:
    - uses: actions/checkout@v2
    
    - name: Set up Python
      uses: actions/setup-python@v2
      with:
        python-version: '3.9'
    
    - name: Install test dependencies (fast)
      run: |
        cd pdf-service
        pip install -r requirements-test.txt
    
    - name: Run tests
      run: |
        cd pdf-service
        pytest tests/ -v
    
    - name: Upload coverage
      uses: codecov/codecov-action@v2
```

**Benefits:**
- Fast CI/CD runs (~2 minutes vs ~10 minutes)
- Lower resource usage
- Cheaper CI/CD costs
- Same test coverage

## Troubleshooting

### Issue: Import errors even with mocking

**Error:**
```
ModuleNotFoundError: No module named 'torch'
```

**Solution:**
Ensure conftest.py is being loaded:
```bash
# Check pytest discovers conftest.py
pytest --collect-only

# Run from pdf-service directory
cd pdf-service
pytest tests/
```

### Issue: Tests fail with real dependencies

**Error:**
```
RuntimeError: CUDA not available
```

**Solution:**
Tests should mock GPU operations. If not:
```python
# In test file
@patch('torch.cuda.is_available', return_value=False)
def test_something(mock_cuda):
    ...
```

### Issue: Want to test with real models

**Solution:**
Install full dependencies and use integration tests:
```bash
pip install -r requirements.txt
pytest tests/integration/ --real-models
```

## Recommendations

### For Local Development
```bash
# Use full installation
pip3 install -r requirements.txt
```

### For CI/CD
```bash
# Use test-only installation
pip3 install -r requirements-test.txt
```

### For Docker
```dockerfile
# Multi-stage build
FROM python:3.9 as test
WORKDIR /app
COPY requirements-test.txt .
RUN pip install -r requirements-test.txt
COPY . .
RUN pytest tests/

FROM python:3.9 as production
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0"]
```

## Summary

| Scenario | Use | Install Command | Size | Time |
|----------|-----|----------------|------|------|
| **Production** | Run service | `pip install -r requirements.txt` | ~3GB | ~10min |
| **Development** | Full features | `pip install -r requirements.txt` | ~3GB | ~10min |
| **Testing** | Run tests | `pip install -r requirements-test.txt` | ~50MB | ~2min |
| **CI/CD** | Automated tests | `pip install -r requirements-test.txt` | ~50MB | ~2min |

**Bottom Line:** You need PyTorch for the service to work, but NOT for tests to run. Use `requirements-test.txt` for faster test setup!
