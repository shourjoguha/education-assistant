#!/bin/bash
# Test runner script for PDF service

set -e

echo "================================"
echo "PDF Service Test Suite"
echo "================================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Function to run tests
run_tests() {
    local test_type=$1
    local test_path=$2
    local markers=$3
    
    echo -e "${YELLOW}Running ${test_type} tests...${NC}"
    
    if [ -n "$markers" ]; then
        pytest "$test_path" -m "$markers" -v
    else
        pytest "$test_path" -v
    fi
    
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓ ${test_type} tests passed${NC}"
    else
        echo -e "${RED}✗ ${test_type} tests failed${NC}"
        exit 1
    fi
    echo ""
}

# Parse command line arguments
TEST_TYPE=${1:-all}

case $TEST_TYPE in
    unit)
        echo "Running unit tests only..."
        run_tests "Unit" "tests/" "unit"
        ;;
    
    integration)
        echo "Running integration tests only..."
        run_tests "Integration" "tests/integration/" "integration"
        ;;
    
    quality)
        echo "Running quality validation tests..."
        run_tests "Quality" "tests/quality/" "quality"
        ;;
    
    performance)
        echo "Running performance benchmarks..."
        run_tests "Performance" "tests/performance/" "performance"
        ;;
    
    fast)
        echo "Running fast tests (excluding slow tests)..."
        pytest tests/ -m "not slow and not performance" -v
        ;;
    
    coverage)
        echo "Running tests with coverage report..."
        pytest tests/ --cov=app --cov-report=html --cov-report=term-missing
        echo ""
        echo -e "${GREEN}Coverage report generated in htmlcov/index.html${NC}"
        ;;
    
    all)
        echo "Running all tests..."
        run_tests "Unit" "tests/" "unit"
        run_tests "Integration" "tests/integration/" "integration"
        run_tests "Quality" "tests/quality/" "quality"
        echo -e "${YELLOW}Skipping performance tests (run with 'performance' flag)${NC}"
        ;;
    
    *)
        echo "Usage: $0 {unit|integration|quality|performance|fast|coverage|all}"
        echo ""
        echo "Options:"
        echo "  unit         - Run unit tests only"
        echo "  integration  - Run integration tests only"
        echo "  quality      - Run quality validation tests"
        echo "  performance  - Run performance benchmarks"
        echo "  fast         - Run fast tests (exclude slow and performance)"
        echo "  coverage     - Run tests with coverage report"
        echo "  all          - Run all tests except performance (default)"
        exit 1
        ;;
esac

echo ""
echo -e "${GREEN}================================${NC}"
echo -e "${GREEN}All tests completed successfully!${NC}"
echo -e "${GREEN}================================${NC}"
