"""
Pytest configuration and shared fixtures for PDF service tests.
"""
import pytest
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock
import numpy as np

# Mock heavy ML dependencies before any imports
# This allows tests to run without installing torch, transformers, etc.
def mock_ml_dependencies():
    """Mock heavy ML dependencies for testing."""
    mock_modules = [
        'torch',
        'torch.cuda',
        'torch.nn',
        'transformers',
        'sentence_transformers',
        'layoutparser',
        'detectron2',
    ]
    
    for module in mock_modules:
        if module not in sys.modules:
            sys.modules[module] = MagicMock()

# Apply mocks before any other imports
mock_ml_dependencies()


@pytest.fixture(scope="session")
def test_data_dir():
    """Provide path to test data directory."""
    return Path(__file__).parent / "fixtures" / "pdfs"


@pytest.fixture(scope="session")
def temp_dir():
    """Provide temporary directory for test outputs."""
    with tempfile.TemporaryDirectory() as tmpdir:
        yield Path(tmpdir)


@pytest.fixture
def mock_pdf_bytes():
    """Provide mock PDF bytes for testing."""
    return b"%PDF-1.4\n%fake pdf content\n%%EOF"


@pytest.fixture
def mock_embedding():
    """Provide mock embedding vector."""
    return np.random.rand(384).astype(np.float32)


@pytest.fixture
def mock_embeddings_batch():
    """Provide batch of mock embeddings."""
    return np.random.rand(10, 384).astype(np.float32)


@pytest.fixture
def sample_text():
    """Provide sample text for testing."""
    return "This is a sample text for testing purposes. It contains multiple sentences."


@pytest.fixture
def sample_texts():
    """Provide multiple sample texts."""
    return [
        "First sample text for testing.",
        "Second sample text with different content.",
        "Third sample text for batch processing.",
    ]


@pytest.fixture
def mock_pdf_document():
    """Provide mock PDF document object."""
    mock_doc = MagicMock()
    mock_doc.page_count = 3
    mock_doc.metadata = {
        "title": "Test Document",
        "author": "Test Author",
        "subject": "Testing",
    }
    return mock_doc


@pytest.fixture
def mock_pdf_page():
    """Provide mock PDF page object."""
    mock_page = MagicMock()
    mock_page.get_text.return_value = "Sample page text"
    mock_page.get_images.return_value = []
    mock_page.get_text_blocks.return_value = []
    return mock_page


@pytest.fixture
def mock_table_data():
    """Provide mock table data."""
    return [
        ["Header 1", "Header 2", "Header 3"],
        ["Row 1 Col 1", "Row 1 Col 2", "Row 1 Col 3"],
        ["Row 2 Col 1", "Row 2 Col 2", "Row 2 Col 3"],
    ]


@pytest.fixture
def mock_image_data():
    """Provide mock image data."""
    return {
        "image": b"fake_image_bytes",
        "ext": "png",
        "width": 800,
        "height": 600,
    }


@pytest.fixture(autouse=True)
def reset_environment():
    """Reset environment variables before each test."""
    original_env = os.environ.copy()
    yield
    os.environ.clear()
    os.environ.update(original_env)


@pytest.fixture
def mock_model():
    """Provide mock ML model."""
    mock = MagicMock()
    mock.encode.return_value = np.random.rand(384)
    return mock


@pytest.fixture
def mock_document_understanding_model():
    """Provide mock document understanding model."""
    mock = MagicMock()
    mock_output = MagicMock()
    mock_output.logits = [[0.1, 0.8, 0.1]]
    mock_output.boxes = [[10, 10, 100, 50]]
    mock_output.labels = [0]
    mock_output.scores = [0.95]
    mock.forward.return_value = mock_output
    return mock


# Pytest configuration
def pytest_configure(config):
    """Configure pytest with custom markers."""
    config.addinivalue_line(
        "markers", "slow: marks tests as slow (deselect with '-m \"not slow\"')"
    )
    config.addinivalue_line(
        "markers", "integration: marks tests as integration tests"
    )
    config.addinivalue_line(
        "markers", "unit: marks tests as unit tests"
    )
    config.addinivalue_line(
        "markers", "performance: marks tests as performance benchmarks"
    )


def pytest_collection_modifyitems(config, items):
    """Modify test collection to add markers automatically."""
    for item in items:
        # Add unit marker to all tests by default
        if "integration" not in item.keywords and "performance" not in item.keywords:
            item.add_marker(pytest.mark.unit)
        
        # Mark async tests
        if "asyncio" in item.keywords:
            item.add_marker(pytest.mark.asyncio)
