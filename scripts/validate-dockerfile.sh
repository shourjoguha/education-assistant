#!/bin/bash

# Validate Dockerfile for common issues and best practices

echo "🔍 Dockerfile Validation"
echo "======================="
echo ""

cd pdf-service

# Check if Dockerfile exists
if [ ! -f "Dockerfile" ]; then
    echo "❌ Dockerfile not found"
    exit 1
fi

echo "✅ Dockerfile found"

# Check for the specific warnings that were flagged
echo ""
echo "Checking for Docker warnings..."

# Check FromAsCasing (look for lowercase 'as' specifically)
if grep -q "FROM.*[[:space:]]as[[:space:]]" Dockerfile; then
    echo "❌ Found lowercase 'as' keyword (should be uppercase 'AS')"
    grep -n "FROM.*[[:space:]]as[[:space:]]" Dockerfile
else
    echo "✅ FROM/AS casing is correct"
fi

# Check for hardcoded platform
if grep -q "FROM --platform=linux/arm64" Dockerfile; then
    echo "❌ Found hardcoded platform flag"
    grep -n "FROM --platform=linux/arm64" Dockerfile
else
    echo "✅ Platform flag uses variable or is not hardcoded"
fi

# Additional best practice checks
echo ""
echo "Additional best practice checks..."

# Check for COPY before RUN (for better caching)
if grep -A5 -B5 "COPY requirements.txt" Dockerfile | grep -q "RUN.*pip install"; then
    echo "✅ Requirements copied before pip install (good caching)"
else
    echo "⚠️  Consider copying requirements.txt before pip install for better caching"
fi

# Check for non-root user
if grep -q "USER.*pdfuser" Dockerfile; then
    echo "✅ Non-root user configured"
else
    echo "⚠️  Consider adding a non-root user for security"
fi

# Check for health check
if grep -q "HEALTHCHECK" Dockerfile; then
    echo "✅ Health check configured"
else
    echo "⚠️  Consider adding a health check"
fi

# Check for .dockerignore
if [ -f ".dockerignore" ]; then
    echo "✅ .dockerignore file exists"
else
    echo "⚠️  Consider adding a .dockerignore file"
fi

echo ""
echo "Validation complete!"

# Test build syntax (check for warnings)
echo ""
echo "Testing Dockerfile for warnings..."
BUILD_OUTPUT=$(docker build . -t dockerfile-test 2>&1 | grep -i "warn" || true)
if [ -z "$BUILD_OUTPUT" ]; then
    echo "✅ No Docker warnings detected"
else
    echo "⚠️  Docker warnings found:"
    echo "$BUILD_OUTPUT"
fi