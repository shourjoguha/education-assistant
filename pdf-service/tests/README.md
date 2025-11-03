# PDF Service Test Suite

Comprehensive test suite for the PDF processing microservice, including unit tests, integration tests, quality validation, and performance benchmarks.

## Test Structure

```
tests/
├── unit/                           # Unit tests
│   ├── test_pdf_extraction_comprehensive.py
│   ├── test_embedding_comprehensive.py
│   └── test_document_understanding_comprehensive.py
├── integration/                    # Integration tests
│   ├── test_nodejs_python_communication.py
│   └── test_end_to_end_pipeline.py
├── quality/                        # Quality validation tests
│   └── test_extraction_quality.py
├── performance/                    # Performance benchmarks
│   └── test_performance_benchmarks.py
├── fixtures/                       # Test fixtures and sample data
│   ├── sample_pdfs.py
│   └── pdfs/                      # Sample PDF files
├── conftest.py                    # Pytest configuration and fixtures
└── README.md                      # This file
```

## Setup

### Installing Dependencies

The PDF service has two installation options:

```bash
# Option A: Test-only dependencies (RECOMMENDED for testing)
# Fast install (~2 min, ~50MB), excludes PyTorch
pip install -r requirements-test.txt

# Option B: Full dependencies (for running the service)
# Slow install (~10 min, ~3GB), includes PyTorch
pip install -r requirements.txt
```

**💡 Tip:** Use Option A for testing! Tests mock heavy dependencies like PyTorch.

### Verify Installation

Check that pytest is installed:

```bash
# Check pytest version
python -m pytest --version

# Should output: pytest 7.4.4 or later
```

## Running Tests

### Quick Start

```bash
# Run all tests (except performance)
./run_tests.sh

# Or using pytest directly
pytest tests/
```

### Test Categories

#### Unit Tests
Test individual components in isolation with mocked dependencies.

```bash
# Run all unit tests
./run_tests.sh unit

# Or with pytest
pytest tests/ -m unit
```

#### Integration Tests
Test interaction between components and external services.

```bash
# Run integration tests
./run_tests.sh integration

# Or with pytest
pytest tests/integration/ -m integration
```

#### Quality Validation Tests
Test extraction accuracy and quality against known ground truth.

```bash
# Run quality tests
./run_tests.sh quality

# Or with pytest
pytest tests/quality/ -m quality
```

#### Performance Benchmarks
Benchmark processing speed, memory usage, and throughput on M3 MacBook Pro.

```bash
# Run performance benchmarks
./run_tests.sh performance

# Or with pytest
pytest tests/performance/ -m performance
```

### Coverage Reports

Generate test coverage reports:

```bash
# Run tests with coverage
./run_tests.sh coverage

# View HTML report
open htmlcov/index.html
```

### Fast Tests

Run only fast tests (exclude slow and performance tests):

```bash
./run_tests.sh fast
```

## Test Markers

Tests are marked with pytest markers for easy filtering:

- `@pytest.mark.unit` - Unit tests
- `@pytest.mark.integration` - Integration tests
- `@pytest.mark.quality` - Quality validation tests
- `@pytest.mark.performance` - Performance benchmarks
- `@pytest.mark.slow` - Slow-running tests
- `@pytest.mark.asyncio` - Asynchronous tests

### Using Markers

```bash
# Run only unit tests
pytest -m unit

# Run everything except slow tests
pytest -m "not slow"

# Run integration and quality tests
pytest -m "integration or quality"

# Run fast unit tests only
pytest -m "unit and not slow"
```

## Test Fixtures

### Common Fixtures (conftest.py)

- `test_data_dir` - Path to test data directory
- `temp_dir` - Temporary directory for test outputs
- `mock_pdf_bytes` - Mock PDF bytes
- `mock_embedding` - Mock embedding vector
- `sample_text` - Sample text for testing
- `mock_pdf_document` - Mock PDF document object
- `mock_table_data` - Mock table data

### Sample PDFs (fixtures/sample_pdfs.py)

Test fixtures for different PDF types:

- `simple_text` - Simple text-only PDF
- `with_tables` - PDF containing tables
- `with_images` - PDF with embedded images
- `scanned` - Scanned PDF requiring OCR
- `complex` - Complex PDF with mixed content

## Writing Tests

### Unit Test Example

```python
import pytest
from unittest.mock import patch
from app.extractors.pymupdf_extractor import PyMuPDFExtractor

class TestPyMuPDFExtractor:
    @pytest.fixture
    def extractor(self):
        return PyMuPDFExtractor()
    
    def test_extract_text(self, extractor, mock_pdf_bytes):
        with patch('fitz.open') as mock_open:
            mock_doc = MagicMock()
            mock_doc.page_count = 1
            mock_open.return_value = mock_doc
            
            result = extractor.extract_text(mock_pdf_bytes)
            
            assert result is not None
            assert "text" in result
```

### Integration Test Example

```python
import pytest
from fastapi.testclient import TestClient
from app.main import app

@pytest.mark.integration
def test_extract_text_endpoint():
    client = TestClient(app)
    
    files = {"file": ("test.pdf", pdf_bytes, "application/pdf")}
    response = client.post("/api/v1/extract/text", files=files)
    
    assert response.status_code == 200
    assert "text" in response.json()
```

### Quality Test Example

```python
import pytest

@pytest.mark.quality
def test_extraction_accuracy():
    extractor = PyMuPDFExtractor()
    
    expected_text = "Known ground truth text"
    result = extractor.extract_text(pdf_bytes)
    
    accuracy = calculate_accuracy(result["text"], expected_text)
    assert accuracy > 0.95  # 95% accuracy threshold
```

### Performance Test Example

```python
import pytest
import time

@pytest.mark.performance
def test_processing_speed():
    extractor = PyMuPDFExtractor()
    
    start_time = time.time()
    for _ in range(100):
        extractor.extract_text(pdf_bytes)
    end_time = time.time()
    
    avg_time = (end_time - start_time) / 100
    assert avg_time < 0.1  # Should process in < 100ms
```

## Continuous Integration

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
    
    - name: Install dependencies
      run: |
        pip install -r requirements.txt
        pip install pytest pytest-cov pytest-asyncio
    
    - name: Run tests
      run: ./run_tests.sh coverage
    
    - name: Upload coverage
      uses: codecov/codecov-action@v2
```

## Test Configuration

### pytest.ini

Configuration file for pytest with coverage settings, markers, and output options.

Key settings:
- Minimum coverage: 70%
- Test discovery patterns
- Marker definitions
- Coverage exclusions

### Coverage Configuration

Coverage settings in pytest.ini:
- Source: `app/` directory
- Omit: tests, cache, virtual environments
- Exclude: abstract methods, debug code, type checking

## Best Practices

1. **Isolation**: Each test should be independent and not rely on other tests
2. **Mocking**: Use mocks for external dependencies (models, databases, APIs)
3. **Fixtures**: Use fixtures for common test data and setup
4. **Markers**: Mark tests appropriately for easy filtering
5. **Assertions**: Use clear, specific assertions with helpful messages
6. **Performance**: Keep unit tests fast (< 1s each)
7. **Coverage**: Aim for > 80% code coverage
8. **Documentation**: Document complex test scenarios

## Troubleshooting

### Common Issues

#### Import Errors
```bash
# Ensure PYTHONPATH includes app directory
export PYTHONPATH="${PYTHONPATH}:$(pwd)"
```

#### Model Loading Errors
```bash
# Mock model loading in tests
with patch('transformers.AutoModel.from_pretrained'):
    # Your test code
```

#### Async Test Errors
```bash
# Ensure pytest-asyncio is installed
pip install pytest-asyncio

# Mark async tests
@pytest.mark.asyncio
async def test_async_function():
    ...
```

#### Memory Issues
```bash
# Run tests with memory profiling
pytest --memray tests/

# Limit concurrent tests
pytest -n 2  # Run 2 tests in parallel
```

## Performance Baselines

Target performance metrics on M3 MacBook Pro:

- Text extraction: < 100ms per document
- Table extraction: < 200ms per document
- Embedding generation: < 50ms per text
- Batch embeddings: > 100 texts/second
- OCR processing: < 1s per page
- Memory usage: < 500MB for batch processing

## Quality Thresholds

Minimum quality requirements:

- Text extraction accuracy: > 95%
- Table extraction accuracy: > 85%
- OCR accuracy (clean scans): > 90%
- Embedding similarity (similar texts): > 0.80
- Special character preservation: > 95%

## Contributing

When adding new features:

1. Write unit tests for new functions
2. Add integration tests for new endpoints
3. Include quality tests for accuracy-critical features
4. Add performance benchmarks for resource-intensive operations
5. Update this README with new test categories or fixtures
6. Ensure all tests pass before submitting PR

## Resources

- [Pytest Documentation](https://docs.pytest.org/)
- [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/)
- [Python Mock Documentation](https://docs.python.org/3/library/unittest.mock.html)
- [Coverage.py Documentation](https://coverage.readthedocs.io/)
