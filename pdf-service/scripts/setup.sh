#!/bin/bash
# Setup script for PDF processing service

set -e

echo "Setting up PDF Processing Service..."

# Check if running on macOS
if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "Detected macOS"
    
    # Check for Homebrew
    if ! command -v brew &> /dev/null; then
        echo "Error: Homebrew is not installed. Please install it first."
        echo "Visit: https://brew.sh"
        exit 1
    fi
    
    # Install system dependencies
    echo "Installing system dependencies..."
    brew install tesseract poppler
    
    echo "System dependencies installed successfully"
else
    echo "For non-macOS systems, please install:"
    echo "  - Tesseract OCR"
    echo "  - Poppler utils"
    echo "Refer to your distribution's package manager"
fi

# Check Python version
echo "Checking Python version..."
python_version=$(python3 --version 2>&1 | awk '{print $2}')
required_version="3.10"

if [ "$(printf '%s\n' "$required_version" "$python_version" | sort -V | head -n1)" != "$required_version" ]; then
    echo "Error: Python 3.10+ is required. Found: $python_version"
    exit 1
fi

echo "Python version OK: $python_version"

# Create virtual environment
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate virtual environment
echo "Activating virtual environment..."
source venv/bin/activate

# Upgrade pip
echo "Upgrading pip..."
pip install --upgrade pip

# Install Python dependencies
echo "Installing Python dependencies..."
pip install -r requirements.txt

# Create necessary directories
echo "Creating directories..."
mkdir -p models temp uploads logs

# Copy environment file if it doesn't exist
if [ ! -f ".env" ]; then
    echo "Creating .env file from template..."
    cp .env.example .env
    echo "Please edit .env file with your configuration"
fi

echo ""
echo "Setup complete!"
echo ""
echo "To start the service:"
echo "  1. Activate virtual environment: source venv/bin/activate"
echo "  2. Run the service: python -m app.main"
echo ""
echo "Or use uvicorn directly:"
echo "  uvicorn app.main:app --reload --host 0.0.0.0 --port 8000"
echo ""
echo "API documentation will be available at:"
echo "  http://localhost:8000/docs"
