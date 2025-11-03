#!/bin/bash

# Script to fix PDF service Docker build issues
# This script provides multiple solutions for common build problems

set -e

echo "🔧 PDF Service Build Troubleshooter"
echo "=================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

# Check if we're in the right directory
if [ ! -d "pdf-service" ]; then
    print_error "Please run this script from the project root directory"
    exit 1
fi

cd pdf-service

echo "1. Diagnosing the build issue..."
echo ""

# Try to identify the specific error
echo "Attempting to build with verbose output..."
if docker build --no-cache --progress=plain . -t pdf-service-test 2>&1 | tee build.log; then
    print_status "Build succeeded!"
    exit 0
else
    print_warning "Build failed. Analyzing error..."
fi

# Check for common error patterns
if grep -q "detectron2" build.log; then
    print_error "Detectron2 installation failed (common on ARM64)"
    echo "Solution: Use minimal requirements without detectron2"
    SOLUTION="minimal"
elif grep -q "torch" build.log; then
    print_error "PyTorch installation failed"
    echo "Solution: Use CPU-only PyTorch version"
    SOLUTION="torch-cpu"
elif grep -q "gcc\|g++" build.log; then
    print_error "Compilation failed - missing build tools"
    echo "Solution: Add more build dependencies"
    SOLUTION="build-deps"
else
    print_warning "Unknown build error. Trying minimal approach."
    SOLUTION="minimal"
fi

echo ""
echo "2. Applying fix: $SOLUTION"
echo ""

case $SOLUTION in
    "minimal")
        print_info "Using minimal requirements (basic PDF processing only)"
        
        # Backup original files
        cp requirements.txt requirements.txt.backup
        cp Dockerfile Dockerfile.backup
        
        # Use minimal versions
        cp requirements-minimal.txt requirements.txt
        cp Dockerfile.minimal Dockerfile
        
        print_status "Switched to minimal configuration"
        ;;
        
    "torch-cpu")
        print_info "Switching to CPU-only PyTorch"
        
        # Create CPU-only requirements
        sed 's/torch==2.2.0/torch==2.2.0+cpu -f https:\/\/download.pytorch.org\/whl\/torch_stable.html/' requirements.txt > requirements-cpu.txt
        cp requirements.txt requirements.txt.backup
        cp requirements-cpu.txt requirements.txt
        
        print_status "Switched to CPU-only PyTorch"
        ;;
        
    "build-deps")
        print_info "Adding more build dependencies"
        
        # Create enhanced Dockerfile
        sed '/gcc \\/a\\    g++ \\' Dockerfile > Dockerfile.enhanced
        sed -i '/g++ \\/a\\    make \\' Dockerfile.enhanced
        sed -i '/make \\/a\\    git \\' Dockerfile.enhanced
        
        cp Dockerfile Dockerfile.backup
        cp Dockerfile.enhanced Dockerfile
        
        print_status "Added additional build dependencies"
        ;;
esac

echo ""
echo "3. Attempting build with fix..."

if docker build --no-cache . -t pdf-service-fixed; then
    print_status "Build succeeded with fix!"
    
    echo ""
    echo "4. Testing the fixed container..."
    
    # Test the container
    if docker run --rm -d --name pdf-test -p 8001:8000 pdf-service-fixed; then
        sleep 10
        
        if curl -f http://localhost:8001/health > /dev/null 2>&1; then
            print_status "Container is working correctly!"
            docker stop pdf-test
        else
            print_warning "Container started but health check failed"
            docker stop pdf-test
        fi
    else
        print_error "Container failed to start"
    fi
    
    echo ""
    echo "🎉 Fix applied successfully!"
    echo ""
    echo "Next steps:"
    echo "1. Update docker-compose.yml to use the fixed image:"
    echo "   docker-compose build pdf-service"
    echo "2. Start the service:"
    echo "   docker-compose up -d pdf-service"
    echo "3. Test the service:"
    echo "   curl http://localhost:8000/health"
    
else
    print_error "Build still failing. Manual intervention required."
    echo ""
    echo "Manual troubleshooting steps:"
    echo "1. Check build.log for specific errors"
    echo "2. Try building on x86_64 platform:"
    echo "   docker build --platform linux/amd64 ."
    echo "3. Use pre-built image (if available):"
    echo "   docker pull your-registry/pdf-service:latest"
    echo "4. Build without problematic dependencies:"
    echo "   Remove detectron2, layoutparser from requirements.txt"
fi

# Cleanup
rm -f build.log requirements-cpu.txt Dockerfile.enhanced

echo ""
print_info "Build log saved as build.log for further analysis"