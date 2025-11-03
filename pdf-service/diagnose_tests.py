#!/usr/bin/env python3
"""
Diagnostic script for PDF service test environment.
Checks dependencies and provides setup guidance.
"""

import sys
import subprocess
from pathlib import Path


def run_command(cmd):
    """Run a command and return output."""
    try:
        result = subprocess.run(
            cmd,
            shell=True,
            capture_output=True,
            text=True,
            timeout=5
        )
        return result.returncode, result.stdout, result.stderr
    except Exception as e:
        return -1, "", str(e)


def check_python_version():
    """Check Python version."""
    print("Checking Python version...")
    version = sys.version_info
    version_str = f"{version.major}.{version.minor}.{version.micro}"
    
    if version.major >= 3 and version.minor >= 9:
        print(f"  ✓ Python {version_str} (OK)")
        return True
    else:
        print(f"  ✗ Python {version_str} (Need 3.9+)")
        return False


def check_pytest():
    """Check if pytest is installed."""
    print("\nChecking pytest installation...")
    
    # Try importing pytest
    try:
        import pytest
        print(f"  ✓ pytest {pytest.__version__} installed")
        return True
    except ImportError:
        print("  ✗ pytest not installed")
        return False


def check_pytest_plugins():
    """Check pytest plugins."""
    print("\nChecking pytest plugins...")
    
    plugins = {
        "pytest-asyncio": "pytest_asyncio",
        "pytest-cov": "pytest_cov",
    }
    
    all_installed = True
    for name, module in plugins.items():
        try:
            __import__(module)
            print(f"  ✓ {name} installed")
        except ImportError:
            print(f"  ✗ {name} not installed")
            all_installed = False
    
    return all_installed


def check_test_dependencies():
    """Check test dependencies."""
    print("\nChecking test dependencies...")
    
    dependencies = {
        "fastapi": "FastAPI",
        "httpx": "HTTPX",
        "psutil": "psutil",
        "numpy": "NumPy",
    }
    
    all_installed = True
    for module, name in dependencies.items():
        try:
            __import__(module)
            print(f"  ✓ {name} installed")
        except ImportError:
            print(f"  ✗ {name} not installed")
            all_installed = False
    
    return all_installed


def check_test_files():
    """Check if test files exist."""
    print("\nChecking test files...")
    
    test_files = [
        "tests/test_pdf_extraction_comprehensive.py",
        "tests/test_embedding_comprehensive.py",
        "tests/test_document_understanding_comprehensive.py",
        "tests/integration/test_nodejs_python_communication.py",
        "tests/integration/test_end_to_end_pipeline.py",
        "tests/quality/test_extraction_quality.py",
        "tests/performance/test_performance_benchmarks.py",
    ]
    
    all_exist = True
    for test_file in test_files:
        if Path(test_file).exists():
            print(f"  ✓ {test_file}")
        else:
            print(f"  ✗ {test_file} MISSING")
            all_exist = False
    
    return all_exist


def check_pytest_config():
    """Check pytest configuration."""
    print("\nChecking pytest configuration...")
    
    config_files = [
        "pytest.ini",
        "tests/conftest.py",
    ]
    
    all_exist = True
    for config_file in config_files:
        if Path(config_file).exists():
            print(f"  ✓ {config_file}")
        else:
            print(f"  ✗ {config_file} MISSING")
            all_exist = False
    
    return all_exist


def test_pytest_collection():
    """Test if pytest can collect tests."""
    print("\nTesting pytest test collection...")
    
    try:
        import pytest
        
        # Try to collect tests
        code, stdout, stderr = run_command("python3 -m pytest --collect-only -q")
        
        if code == 0:
            lines = stdout.strip().split('\n')
            test_count = 0
            for line in lines:
                if 'test' in line.lower():
                    test_count += 1
            
            print(f"  ✓ pytest can collect tests")
            if test_count > 0:
                print(f"  ✓ Found {test_count} test items")
            return True
        else:
            print(f"  ✗ pytest collection failed")
            if stderr:
                print(f"    Error: {stderr[:200]}")
            return False
    except ImportError:
        print("  ⊘ pytest not installed, skipping collection test")
        return False


def provide_recommendations(results):
    """Provide recommendations based on results."""
    print("\n" + "="*60)
    print("RECOMMENDATIONS")
    print("="*60)
    
    if not results['pytest']:
        print("\n1. Install pytest:")
        print("   pip3 install pytest pytest-asyncio pytest-cov")
    
    if not results['test_dependencies']:
        print("\n2. Install test dependencies:")
        print("\n   Option A - Test-only (FAST, ~50MB, 2 min):")
        print("   pip3 install -r requirements-test.txt")
        print("\n   Option B - Full install (SLOW, ~3GB, 10 min):")
        print("   pip3 install -r requirements.txt")
        print("\n   💡 Tip: Use Option A for testing only!")
        print("   Tests mock heavy dependencies (torch, transformers)")
    
    if results['pytest'] and results['test_files'] and results['config']:
        print("\n✓ Test environment is ready!")
        print("\nNext steps:")
        print("  1. Run: python3 -m pytest --collect-only")
        print("  2. Run: ./run_tests.sh fast")
        print("  3. Run: ./run_tests.sh coverage")
    else:
        print("\n⚠ Test environment needs setup")
        print("\nQuick setup (RECOMMENDED):")
        print("  cd pdf-service")
        print("  pip3 install -r requirements-test.txt  # Fast, test-only")
        print("  python3 -m pytest --version")
        print("\nFull setup (if you need to run the service):")
        print("  cd pdf-service")
        print("  pip3 install -r requirements.txt  # Includes PyTorch")
        print("  python3 -m pytest --version")


def main():
    """Main diagnostic function."""
    print("="*60)
    print("PDF Service Test Environment Diagnostic")
    print("="*60)
    print()
    
    results = {
        'python': check_python_version(),
        'pytest': check_pytest(),
        'plugins': check_pytest_plugins(),
        'test_dependencies': check_test_dependencies(),
        'test_files': check_test_files(),
        'config': check_pytest_config(),
    }
    
    # Only test collection if pytest is installed
    if results['pytest']:
        results['collection'] = test_pytest_collection()
    
    provide_recommendations(results)
    
    print("\n" + "="*60)
    
    # Return exit code based on readiness
    if results['pytest'] and results['test_files'] and results['config']:
        print("Status: READY ✓")
        return 0
    else:
        print("Status: SETUP REQUIRED ⚠")
        return 1


if __name__ == "__main__":
    sys.exit(main())
