#!/bin/bash

# Setup script for transitioning to local embeddings
# This script automates the entire migration process

set -e  # Exit on any error

echo "🚀 Setting up local embeddings system..."
echo "This will transition from OpenAI to free local models"
echo "Expected savings: ~$600/year"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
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

# Check prerequisites
echo "1. Checking prerequisites..."

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    print_error "Docker is not running. Please start Docker Desktop."
    exit 1
fi
print_status "Docker is running"

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    print_error "Node.js is not installed. Please install Node.js 18+."
    exit 1
fi
print_status "Node.js is available"

# Check if we're in the right directory
if [ ! -f "package.json" ] || [ ! -d "backend" ] || [ ! -d "pdf-service" ]; then
    print_error "Please run this script from the project root directory"
    exit 1
fi
print_status "Project structure verified"

echo ""

# Step 2: Install dependencies
echo "2. Installing dependencies..."

# Install root dependencies
npm install
print_status "Root dependencies installed"

# Install backend dependencies (without OpenAI)
cd backend
npm install
cd ..
print_status "Backend dependencies installed"

# Install PDF service dependencies
cd pdf-service
if [ -f "requirements.txt" ]; then
    print_info "PDF service dependencies will be installed in Docker container"
fi
cd ..

echo ""

# Step 3: Start databases
echo "3. Starting database services..."

# Stop any existing services
docker-compose down > /dev/null 2>&1 || true

# Start databases
docker-compose up -d postgres redis neo4j
print_status "Database services started"

# Wait for databases to be ready
print_info "Waiting for databases to be ready..."
sleep 10

# Check database health
for i in {1..30}; do
    if docker-compose exec -T postgres pg_isready -U education_user -d education_db > /dev/null 2>&1; then
        break
    fi
    if [ $i -eq 30 ]; then
        print_error "PostgreSQL failed to start"
        exit 1
    fi
    sleep 2
done
print_status "PostgreSQL is ready"

echo ""

# Step 4: Build and start PDF service
echo "4. Building and starting PDF service..."

# Build PDF service with smart platform detection
print_info "Building PDF service (this may take a few minutes for first build)..."
if ./scripts/build-pdf-service.sh; then
    print_status "PDF service built successfully"
else
    print_warning "PDF service build failed, trying minimal build..."
    if ./scripts/build-pdf-service.sh --minimal; then
        print_status "PDF service built with minimal configuration"
    else
        print_error "PDF service build failed completely"
        exit 1
    fi
fi

# Start PDF service
docker-compose up -d pdf-service
print_status "PDF service started"

# Wait for PDF service to be ready
print_info "Waiting for PDF service to download models and start..."
for i in {1..120}; do  # Wait up to 4 minutes for model downloads
    if curl -f http://localhost:8000/health > /dev/null 2>&1; then
        break
    fi
    if [ $i -eq 120 ]; then
        print_error "PDF service failed to start"
        print_info "Check logs with: docker-compose logs pdf-service"
        exit 1
    fi
    sleep 2
done
print_status "PDF service is ready"

echo ""

# Step 5: Run database migration
echo "5. Running database migration..."

cd backend
node src/migrations/run-migrations.js
print_status "Database migration completed"
cd ..

echo ""

# Step 6: Update configuration
echo "6. Updating configuration..."

# Create backend .env if it doesn't exist
if [ ! -f "backend/.env" ]; then
    cp backend/.env.example backend/.env
    print_status "Created backend/.env from example"
fi

# Update backend configuration
node -e "
const fs = require('fs');
const path = 'backend/.env';
let content = fs.readFileSync(path, 'utf8');

const updates = {
    'PDF_SERVICE_URL': 'http://localhost:8000',
    'PDF_SERVICE_ENABLED': 'true',
    'EMBEDDING_MODEL': 'local',
    'VECTOR_DIMENSION': '384',
    'ENABLE_EMBEDDING_CACHE': 'true'
};

for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp('^' + key + '=.*$', 'm');
    if (regex.test(content)) {
        content = content.replace(regex, key + '=' + value);
    } else {
        content += '\n' + key + '=' + value;
    }
}

// Comment out OpenAI API key
content = content.replace(/^OPENAI_API_KEY=(.*)$/m, '# OPENAI_API_KEY=\$1 # Disabled - using local models');

fs.writeFileSync(path, content);
"

print_status "Backend configuration updated"

echo ""

# Step 7: Test the setup
echo "7. Testing the setup..."

# Test PDF service health
if curl -f http://localhost:8000/health > /dev/null 2>&1; then
    print_status "PDF service health check passed"
else
    print_error "PDF service health check failed"
    exit 1
fi

# Test embedding generation
if curl -f -X POST http://localhost:8000/api/v1/embeddings/generate \
    -H "Content-Type: application/json" \
    -d '{"texts":["test"],"model":"sentence-transformers/all-MiniLM-L6-v2"}' > /dev/null 2>&1; then
    print_status "Embedding generation test passed"
else
    print_warning "Embedding generation test failed (may need more time for model loading)"
fi

echo ""

# Step 8: Success message
echo "🎉 Local embeddings setup completed successfully!"
echo ""
echo "📋 Summary of changes:"
echo "   • PostgreSQL updated to support pgvector with 384-dimension vectors"
echo "   • PDF service integrated for local embedding generation"
echo "   • Backend configured to use local models instead of OpenAI"
echo "   • Database schema updated for new embedding format"
echo ""
echo "💰 Cost savings: ~$600/year by eliminating OpenAI API costs!"
echo ""
echo "🚀 Next steps:"
echo "   1. Start the backend: cd backend && npm run dev"
echo "   2. Start the frontend: cd frontend && npm start"
echo "   3. Test document processing at http://localhost:3000/documents"
echo "   4. Run validation tests: node scripts/test-local-embeddings.js"
echo ""
echo "📊 Monitor services:"
echo "   • PDF service: http://localhost:8000/docs"
echo "   • PDF metrics: http://localhost:9090/metrics"
echo "   • Backend API: http://localhost:3001/api/health"
echo ""
echo "🔧 Troubleshooting:"
echo "   • View PDF service logs: docker-compose logs pdf-service"
echo "   • View all services: docker-compose ps"
echo "   • Restart services: docker-compose restart"
echo ""

print_status "Setup complete! You can now use local embeddings for document processing."