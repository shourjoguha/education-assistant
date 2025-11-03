#!/usr/bin/env python3
"""
Verification script for PDF service test suite.
Checks that all test files are present and properly configured.
"""

import os
import sys
from pathlib import Path

def check_file_exists(filepath, description):
    """Check if a file exists."""
    if Path(filepath).exists():
        print(f"✓ {description}: {filepath}")
        return True
    else:
        print(f"✗ {description} MISSING: {filepath}")
        return False

def check_directory_exists(dirpath, description):
    """Check if a directory exists."""
    if Path(dirpath).is_dir():
        print(f"✓ {description}: {dirpath}")
        return True
    else:
        print(f"✗ {description} MISSING: {dirpath}")
        return False

def main():
    """Main verification function."""
    print("="*60)
    print("PDF Service Test Suite Verification")
    print("="*60)
    print()
    
    all_checks_passed = True
    
    # Check test directories
    print("Checking test directories...")
    all_checks_passed &= check_directory_exists("tests", "Tests directory")
    all_checks_passed &= check_directory_exists("tests/integration", "Integration tests directory")
    all_checks_passed &= check_directory_exists("tests/quality", "Quality tests directory")
    all_checks_passed &= check_directory_exists("tests/performance", "Performance tests directory")
    all_checks_passed &= check_directory_exists("tests/fixtures", "Fixtures directory")
    print()
    
    # Check unit test files
    print("Checking unit test files...")
    all_checks_passed &= check_file_exists(
        "tests/test_pdf_extraction_comprehensive.py",
        "PDF extraction tests"
    )
    all_checks_passed &= check_file_exists(
        "tests/test_embedding_comprehensive.py",
        "Embedding tests"
    )
    all_checks_passed &= check_file_exists(
        "tests/test_document_understanding_comprehensive.py",
        "Document understanding tests"
    )
    print()
    
    # Check integration test files
    print("Checking integration test files...")
    all_checks_passed &= check_file_exists(
        "tests/integration/test_nodejs_python_communication.py",
        "Node.js-Python communication tests"
    )
    all_checks_passed &= check_file_exists(
        "tests/integration/test_end_to_end_pipeline.py",
        "End-to-end pipeline tests"
    )
    print()
    
    # Check quality test files
    print("Checking quality test files...")
    all_checks_passed &= check_file_exists(
        "tests/quality/test_extraction_quality.py",
        "Extraction quality tests"
    )
    print()
    
    # Check performance test files
    print("Checking performance test files...")
    all_checks_passed &= check_file_exists(
        "tests/performance/test_performance_benchmarks.py",
        "Performance benchmark tests"
    )
    print()
    
    # Check configuration files
    print("Checking configuration files...")
    all_checks_passed &= check_file_exists("tests/conftest.py", "Pytest configuration")
    all_checks_passed &= check_file_exists("pytest.ini", "Pytest settings")
    all_checks_passed &= check_file_exists("tests/fixtures/sample_pdfs.py", "Sample PDF fixtures")
    print()
    
    # Check infrastructure files
    print("Checking infrastructure files...")
    all_checks_passed &= check_file_exists("run_tests.sh", "Test runner script")
    all_checks_passed &= check_file_exists("tests/README.md", "Test documentation")
    print()
    
    # Check existing test files
    print("Checking existing test files...")
    existing_tests = [
        "tests/test_batch_embedding_generator.py",
        "tests/test_document_understanding.py",
        "tests/test_embedding_cache_manager.py",
        "tests/test_embedding_extractor.py",
        "tests/test_information_extractor.py",
        "tests/test_layout_analyzer.py",
        "tests/test_model_loader.py",
        "tests/test_pdfplumber_extractor.py",
        "tests/test_pymupdf_extractor.py",
        "tests/test_resource_management.py",
        "tests/test_text_chunker.py",
    ]
    
    for test_file in existing_tests:
        if Path(test_file).exists():
            print(f"✓ Existing test: {test_file}")
        else:
            print(f"  Note: {test_file} not found (may be optional)")
    print()
    
    # Summary
    print("="*60)
    if all_checks_passed:
        print("✓ All required test files are present!")
        print("="*60)
        print()
        print("Next steps:")
        print("1. Run: ./run_tests.sh fast")
        print("2. Run: ./run_tests.sh coverage")
        print("3. Add sample PDFs to tests/fixtures/pdfs/")
        print("4. Run: ./run_tests.sh all")
        return 0
    else:
        print("✗ Some required files are missing!")
        print("="*60)
        print()
        print("Please ensure all test files are created.")
        return 1

if __name__ == "__main__":
    sys.exit(main())
