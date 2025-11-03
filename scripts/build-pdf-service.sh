#!/bin/bash

# Smart build script for PDF service
# Automatically detects platform and builds accordingly

set -e

echo "🏗️  PDF Service Smart Builder"
echo "============================"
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

# Detect platform
ARCH=$(uname -m)
OS=$(uname -s)

echo "Detected system:"
echo "  OS: $OS"
echo "  Architecture: $ARCH"

# Determine Docker platform
if [[ "$ARCH" == "arm64" ]] || [[ "$ARCH" == "aarch64" ]]; then
    DOCKER_PLATFORM="linux/arm64"
    print_info "Building for ARM64 (Apple Silicon)"
elif [[ "$ARCH" == "x86_64" ]] || [[ "$ARCH" == "amd64" ]]; then
    DOCKER_PLATFORM="linux/amd64"
    print_info "Building for AMD64 (Intel/x86_64)"
else
    print_warning "Unknown architecture: $ARCH. Defaulting to linux/amd64"
    DOCKER_PLATFORM="linux/amd64"
fi

echo ""

# Check if we're in the right directory
if [ ! -d "pdf-service" ]; then
    print_error "Please run this script from the project root directory"
    exit 1
fi

cd pdf-service

# Build options
BUILD_ARGS=""
DOCKERFILE="Dockerfile"

# Check for build arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --platform)
            DOCKER_PLATFORM="$2"
            shift 2
            ;;
        --minimal)
            print_info "Using minimal requirements"
            cp requirements-minimal.txt requirements.txt
            DOCKERFILE="Dockerfile.minimal"
            shift
            ;;
        --multiplatform)
            print_info "Using multiplatform Dockerfile"
            DOCKERFILE="Dockerfile.multiplatform"
            shift
            ;;
        --no-cache)
            BUILD_ARGS="$BUILD_ARGS --no-cache"
            shift
            ;;
        --verbose)
            BUILD_ARGS="$BUILD_ARGS --progress=plain"
            shift
            ;;
        *)
            print_error "Unknown option: $1"
            echo "Usage: $0 [--platform PLATFORM] [--minimal] [--multiplatform] [--no-cache] [--verbose]"
            exit 1
            ;;
    esac
done

echo "Build configuration:"
echo "  Platform: $DOCKER_PLATFORM"
echo "  Dockerfile: $DOCKERFILE"
echo "  Build args: $BUILD_ARGS"
echo ""

# Start build
print_info "Starting Docker build..."

if docker build \
    --platform "$DOCKER_PLATFORM" \
    --file "$DOCKERFILE" \
    --tag pdf-service:latest \
    --tag pdf-service:$(date +%Y%m%d) \
    $BUILD_ARGS \
    .; then
    
    print_status "Build completed successfully!"
    
    # Test the built image
    echo ""
    print_info "Testing the built image..."
    
    if docker run --rm --platform "$DOCKER_PLATFORM" pdf-service:latest python -c "import app.main; print('✅ App imports successfully')"; then
        print_status "Image test passed!"
    else
        print_warning "Image test failed, but build succeeded"
    fi
    
    echo ""
    echo "🎉 PDF service built successfully!"
    echo ""
    echo "Next steps:"
    echo "1. Start the service:"
    echo "   docker-compose up -d pdf-service"
    echo "2. Test the service:"
    echo "   curl http://localhost:8000/health"
    echo "3. View logs:"
    echo "   docker-compose logs pdf-service"
    
else
    print_error "Build failed!"
    echo ""
    echo "Troubleshooting options:"
    echo "1. Try minimal build:"
    echo "   $0 --minimal"
    echo "2. Try different platform:"
    echo "   $0 --platform linux/amd64"
    echo "3. Try with verbose output:"
    echo "   $0 --verbose --no-cache"
    echo "4. Use the troubleshooting script:"
    echo "   ./scripts/fix-pdf-service-build.sh"
    
    exit 1
fi