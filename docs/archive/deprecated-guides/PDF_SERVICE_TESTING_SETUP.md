# Testing Setup Guide

## Current Status

The test suite has been created but requires dependencies to be installed before running.

## Diagnosis

✅ **Test files created:** All test files are present and verified
✅ **Test structure:** Proper directory structure in place
✅ **Configuration:** pytest.ini and conftest.py configured
❌ **Dependencies:** pytest and testing dependencies not installed yet

## Setup Instructions

### 1. Install Python Dependencies

The PDF service has two installation options:

```bash
cd pdf-service

# Option A: Test-only dependencies (RECOMMENDED for testing)
# Fast install (~2 min, ~50MB), excludes PyTorch
pip3 install -r requirements-test.txt

# Option B: Full dependencies (for running the service)
# Slow install (~10 min, ~3GB), includes PyTorch
pip3 install -r requirements.txt
```

**💡 Tip:** Use Option A for testing! Tests mock heavy dependencies like PyTorch.  
See [DEPENDENCIES_GUIDE.md](DEPENDENCIES_GUIDE.md) for details.

### 2. Verify Installation

Check that pytest is installed:

```bash
# Check pytest version
python3 -m pytest --version

# Should output: pytest 7.4.4
```

### 3. Run Verification

Once dependencies are installed, verify the test suite:

```bash
# Run verification script
python3 verify_tests.py

# Should show all test files present
```

### 4. Run Tests

After installation, you can run tests:

```bash
# Collect tests (don't run them, just verify they're discoverable)
python3 -m pytest --collect-only

# Run fast tests (will fail if dependencies missing)
./run_tests.sh fast

# Or use pytest directly
python3 -m pytest tests/ -v
```

## Common Issues and Solutions

### Issue 1: pytest not found

**Error:**
```
zsh: command not found: pytest
```

**Solution:**
```bash
# Install pytest
pip3 install pytest pytest-asyncio

# Use python3 -m pytest instead
python3 -m pytest --version
```

### Issue 2: Import errors in tests

**Error:**
```
ModuleNotFoundError: No module named 'app'
```

**Solution:**
```bash
# Set PYTHONPATH to include the pdf-service directory
export PYTHONPATH="${PYTHONPATH}:$(pwd)"

# Or run from pdf-service directory
cd pdf-service
python3 -m pytest tests/
```

### Issue 3: Missing test dependencies

**Error:**
```
ModuleNotFoundError: No module named 'fastapi'
```

**Solution:**
```bash
# Install all dependencies
pip3 install -r requirements.txt
```

### Issue 4: Model loading errors in tests

**Error:**
```
OSError: Can't load model
```

**Solution:**
The tests use mocks for models, so this shouldn't happen. If it does:
```bash
# Ensure you're running the comprehensive tests which have proper mocking
python3 -m pytest tests/test_pdf_extraction_comprehensive.py -v
```

## Test Execution Options

### Quick Test (No Installation Required)

Just verify test files are present:
```bash
python3 verify_tests.py
```

### Minimal Test Run

Install minimal dependencies and run syntax checks:
```bash
pip3 install pytest
python3 -m pytest --collect-only
```

### Full Test Run

Install all dependencies and run complete test suite:
```bash
# Install dependencies
pip3 install -r requirements.txt

# Run all tests
./run_tests.sh all

# Or specific categories
./run_tests.sh unit
./run_tests.sh integration
./run_tests.sh quality
./run_tests.sh performance
```

## Virtual Environment (Recommended)

For isolated testing, use a virtual environment:

```bash
# Create virtual environment
cd pdf-service
python3 -m venv venv

# Activate it
source venv/bin/activate  # On macOS/Linux
# or
venv\Scripts\activate  # On Windows

# Install dependencies
pip install -r requirements.txt

# Run tests
pytest tests/

# Deactivate when done
deactivate
```

## Docker-based Testing (Alternative)

If you prefer not to install dependencies locally:

```bash
# Build test container
docker build -t pdf-service-test -f Dockerfile.test .

# Run tests in container
docker run --rm pdf-service-test pytest tests/

# Or use docker-compose
docker-compose -f docker-compose.test.yml up --abort-on-container-exit
```

## Current Test Status

### What Works Now
- ✅ Test file verification (`python3 verify_tests.py`)
- ✅ Test structure validation
- ✅ Configuration file checks

### What Requires Installation
- ❌ Running actual tests (needs pytest)
- ❌ Coverage reports (needs pytest-cov)
- ❌ Integration tests (needs FastAPI, httpx)
- ❌ Performance benchmarks (needs psutil)

## Next Steps

1. **Install dependencies:**
   ```bash
   cd pdf-service
   pip3 install -r requirements.txt
   ```

2. **Verify installation:**
   ```bash
   python3 -m pytest --version
   ```

3. **Run test collection:**
   ```bash
   python3 -m pytest --collect-only
   ```

4. **Run fast tests:**
   ```bash
   ./run_tests.sh fast
   ```

5. **Generate coverage report:**
   ```bash
   ./run_tests.sh coverage
   ```

## Test Suite Overview

Once dependencies are installed, you'll have access to:

- **150+ tests** across 4 categories
- **Unit tests** for all extraction functions
- **Integration tests** for API endpoints
- **Quality tests** for accuracy validation
- **Performance benchmarks** for M3 optimization

## Support

If you encounter issues:

1. Check this guide for common solutions
2. Verify Python version: `python3 --version` (should be 3.9+)
3. Check installed packages: `pip3 list | grep pytest`
4. Review test documentation: `pdf-service/tests/README.md`
5. Check troubleshooting guide: `pdf-service/docs/TROUBLESHOOTING_GUIDE.md`
