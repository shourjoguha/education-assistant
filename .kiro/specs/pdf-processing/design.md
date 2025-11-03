# PDF Processing System Design Document

## Executive Summary

This document outlines the design for a high-quality PDF processing and embedding system that extends the Education Assistant platform. The system uses a hybrid architecture combining Python microservices for ML-intensive operations with the existing Node.js backend, optimized for M3 MacBook Pro with intelligent resource management.

### Key Design Decisions

1. **Hybrid Architecture:** Python for ML/PDF processing + Node.js for orchestration
2. **Quality First:** Prioritize extraction accuracy over speed
3. **Resource Aware:** Adaptive processing based on M3 system resources
4. **Batch Oriented:** Support overnight processing for large document collections
5. **Graceful Degradation:** Fallback mechanisms when advanced features unavailable

---

## System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Client Layer                             │
│                    (Frontend / API Clients)                      │
└────────────────────────────┬────────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────┐
│                      Node.js Backend                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │   Express    │  │  Document    │  │    Batch     │          │
│  │     API      │──│   Service    │──│  Orchestrator│          │
│  └──────────────┘  └──────┬───────┘  └──────────────┘          │
└────────────────────────────┼────────────────────────────────────┘
                             │ REST API
┌────────────────────────────▼────────────────────────────────────┐
│                   Python Microservice                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │   FastAPI    │  │     PDF      │  │  Embedding   │          │
│  │   Server     │──│  Processor   │──│  Generator   │          │
│  └──────────────┘  └──────┬───────┘  └──────────────┘          │
│                            │                                     │
│  ┌──────────────┐  ┌──────▼───────┐  ┌──────────────┐          │
│  │   Document   │  │    Model     │  │   Resource   │          │
│  │ Understanding│  │   Manager    │  │   Monitor    │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
└────────────────────────────┬────────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────┐
│                      Storage Layer                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │  PostgreSQL  │  │    Neo4j     │  │    Redis     │          │
│  │  (pgvector)  │  │   (Graph)    │  │   (Cache)    │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
│                                                                  │
│  ┌──────────────────────────────────────────────────┐          │
│  │          File System (Images, Models)            │          │
│  └──────────────────────────────────────────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```


### Component Interaction Flow

```
Document Upload → Node.js API → Queue Management → Python Service
                                       ↓
                              Priority Assessment
                                       ↓
                    ┌──────────────────┴──────────────────┐
                    │                                     │
              Simple PDF                            Complex PDF
                    │                                     │
              Basic Extract                    Advanced Processing
                    │                                     │
                    ├─ PyMuPDF Text                      ├─ PyMuPDF
                    ├─ Metadata                          ├─ pdfplumber (Tables)
                    └─ Quick Embed                       ├─ Tesseract (OCR)
                                                         ├─ Document Understanding
                                                         └─ High-Quality Embeddings
                                       ↓
                              Store in PostgreSQL
                                       ↓
                              Link in Neo4j Graph
                                       ↓
                              Update Cache (Redis)
                                       ↓
                              Return Status to Node.js
```

---

## Component Design

### 1. Python Microservice Architecture

#### 1.1 FastAPI Application Structure

```python
pdf_processor/
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI application entry
│   ├── config.py               # Configuration management
│   ├── models/                 # Pydantic models
│   │   ├── __init__.py
│   │   ├── request.py          # Request models
│   │   └── response.py         # Response models
│   ├── services/               # Business logic
│   │   ├── __init__.py
│   │   ├── pdf_extractor.py   # PDF extraction service
│   │   ├── table_extractor.py # Table extraction
│   │   ├── ocr_service.py     # OCR processing
│   │   ├── embedding_service.py # Embedding generation
│   │   ├── document_understanding.py # Layout analysis
│   │   └── resource_manager.py # Resource monitoring
│   ├── utils/                  # Utilities
│   │   ├── __init__.py
│   │   ├── chunking.py         # Text chunking strategies
│   │   ├── image_processing.py # Image utilities
│   │   └── validation.py       # Input validation
│   └── api/                    # API routes
│       ├── __init__.py
│       ├── health.py           # Health check endpoints
│       ├── extract.py          # Extraction endpoints
│       └── embed.py            # Embedding endpoints
├── models/                     # ML model storage
│   ├── sentence-transformers/
│   └── document-understanding/
├── tests/                      # Test suite
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── requirements.txt
├── Dockerfile
└── docker-compose.yml
```


#### 1.2 Core Service Classes

**PDFExtractorService**
```python
class PDFExtractorService:
    """
    High-quality PDF extraction using free, open-source libraries
    - PyMuPDF (fitz): Apache 2.0 License
    - pdfplumber: MIT License
    """
    def __init__(self, config):
        self.config = config
        self.quality_threshold = config.get('quality_threshold', 50)
    
    async def extract(self, pdf_bytes: bytes) -> ExtractionResult:
        # Text extraction with PyMuPDF
        text_data = self._extract_text_pymupdf(pdf_bytes)
        
        # Table extraction with pdfplumber
        tables = self._extract_tables_pdfplumber(pdf_bytes)
        
        # Determine if OCR needed
        if self._needs_ocr(text_data):
            ocr_text = await self._perform_ocr(pdf_bytes)
            text_data.text += ocr_text
        
        return ExtractionResult(
            text=text_data.text,
            metadata=text_data.metadata,
            tables=tables,
            needs_ocr=text_data.needs_ocr
        )
```

**EmbeddingService**
```python
class EmbeddingService:
    """
    Generate embeddings using free, open-source models from Hugging Face
    - sentence-transformers: Apache 2.0 License
    - Models: all-MiniLM-L6-v2, all-mpnet-base-v2 (Apache 2.0)
    """
    def __init__(self, model_name: str = 'all-MiniLM-L6-v2'):
        self.model = SentenceTransformer(model_name)
        self.dimension = self.model.get_sentence_embedding_dimension()
    
    async def generate_embeddings(self, texts: List[str]) -> List[List[float]]:
        # Batch processing with memory management
        embeddings = self.model.encode(
            texts,
            batch_size=32,
            show_progress_bar=True,
            normalize_embeddings=True
        )
        return embeddings.tolist()
```


**DocumentUnderstandingService**
```python
class DocumentUnderstandingService:
    """
    Document layout analysis using free, open-source models
    - LayoutLMv3: MIT License (Microsoft)
    - Donut: MIT License (NAVER)
    All models available via Hugging Face Transformers
    """
    def __init__(self, model_name: str = 'microsoft/layoutlmv3-base'):
        self.model_name = model_name
        self.model = None  # Lazy loading
        self.processor = None
    
    async def analyze_layout(self, pdf_page_image) -> LayoutAnalysis:
        if not self.model:
            self._load_model()
        
        # Detect document structure
        layout = self._detect_layout(pdf_page_image)
        
        # Extract structured information
        entities = self._extract_entities(pdf_page_image, layout)
        
        return LayoutAnalysis(
            layout=layout,
            entities=entities,
            reading_order=self._determine_reading_order(layout)
        )
```

**ResourceManager**
```python
class ResourceManager:
    """
    Monitor and manage system resources for M3 optimization
    """
    def __init__(self):
        self.cpu_threshold = 80  # percent
        self.memory_threshold = 85  # percent
        self.batch_size = 32
    
    def get_optimal_batch_size(self) -> int:
        memory_usage = psutil.virtual_memory().percent
        
        if memory_usage > self.memory_threshold:
            return max(8, self.batch_size // 2)
        elif memory_usage < 50:
            return min(64, self.batch_size * 2)
        
        return self.batch_size
    
    def should_throttle(self) -> bool:
        return (psutil.cpu_percent() > self.cpu_threshold or
                psutil.virtual_memory().percent > self.memory_threshold)
```


---

## Free and Open-Source Model Selection

### Embedding Models (All Apache 2.0 License)

**Primary Choice: all-MiniLM-L6-v2**
- Dimensions: 384
- Speed: Very Fast (~14,000 sentences/sec on CPU)
- Quality: Good for general semantic search
- Memory: ~80MB
- Best for: High-throughput, resource-constrained environments

**Alternative: all-mpnet-base-v2**
- Dimensions: 768
- Speed: Fast (~2,800 sentences/sec on CPU)
- Quality: Better semantic understanding
- Memory: ~420MB
- Best for: Higher quality requirements, sufficient resources

**Specialized: multi-qa-mpnet-base-dot-v1**
- Dimensions: 768
- Speed: Fast
- Quality: Optimized for question-answering
- Memory: ~420MB
- Best for: Educational Q&A, semantic search

### Document Understanding Models (All MIT License)

**Primary Choice: LayoutLMv3-base**
- Provider: Microsoft Research
- License: MIT
- Capabilities: Layout analysis, form understanding, document classification
- Memory: ~500MB
- Best for: Structured document extraction

**Alternative: Donut (Document Understanding Transformer)**
- Provider: NAVER/Clova AI
- License: MIT
- Capabilities: OCR-free document understanding, visual document QA
- Memory: ~1.3GB
- Best for: Complex layouts, multilingual documents


### PDF Processing Libraries (All Open Source)

**PyMuPDF (fitz)**
- License: AGPL-3.0 / Commercial
- Use Case: Text extraction, metadata, image extraction
- Performance: Fastest Python PDF library
- Memory Efficient: Streaming support

**pdfplumber**
- License: MIT
- Use Case: Table extraction, precise text positioning
- Performance: Good for structured data
- Features: Visual debugging, table detection

**Tesseract OCR**
- License: Apache 2.0
- Use Case: Scanned document OCR
- Performance: Industry standard, highly accurate
- Languages: 100+ languages supported

**pdf2image**
- License: MIT
- Use Case: Convert PDF pages to images for OCR
- Dependencies: Poppler (GPL/MIT)

---

## Node.js Integration Layer

### Updated DocumentService Architecture

```javascript
class DocumentService extends BaseService {
  constructor(documentRepo, cacheService, pythonClient, logger, config) {
    super(logger, config, eventEmitter);
    this.documentRepo = documentRepo;
    this.cache = cacheService;
    this.pythonClient = pythonClient;  // New: Python service client
    this.batchQueue = new BatchQueue();
  }
  
  async processDocument(filePath) {
    // Check Python service availability
    if (await this.pythonClient.isHealthy()) {
      return await this.processWithPython(filePath);
    } else {
      this.logger.warn('Python service unavailable, using fallback');
      return await this.processWithFallback(filePath);
    }
  }
  
  async processWithPython(filePath) {
    const fileBuffer = await fs.readFile(filePath);
    
    // Send to Python service
    const result = await this.pythonClient.extractPDF({
      file: fileBuffer,
      options: {
        extract_tables: true,
        perform_ocr: true,
        generate_embeddings: true,
        quality_mode: 'high'
      }
    });
    
    return this.storeExtractionResult(result);
  }
}
```


### Python Service Client

```javascript
class PythonServiceClient {
  constructor(baseURL, config) {
    this.baseURL = baseURL || 'http://localhost:8000';
    this.timeout = config.timeout || 60000;
    this.retries = config.retries || 3;
    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: this.timeout,
      maxContentLength: 100 * 1024 * 1024  // 100MB
    });
  }
  
  async isHealthy() {
    try {
      const response = await this.client.get('/health', { timeout: 2000 });
      return response.data.status === 'healthy';
    } catch {
      return false;
    }
  }
  
  async extractPDF(options) {
    const formData = new FormData();
    formData.append('file', options.file, 'document.pdf');
    formData.append('options', JSON.stringify(options.options));
    
    const response = await this.client.post('/api/extract', formData, {
      headers: formData.getHeaders()
    });
    
    return response.data;
  }
  
  async generateEmbeddings(texts) {
    const response = await this.client.post('/api/embed', { texts });
    return response.data.embeddings;
  }
}
```

### Batch Processing Orchestrator

```javascript
class BatchOrchestrator {
  constructor(documentService, config) {
    this.documentService = documentService;
    this.queue = [];
    this.processing = false;
    this.batchSize = config.batchSize || 5;
    this.concurrency = config.concurrency || 2;
  }
  
  async addDocuments(documentPaths, priority = 'normal') {
    const jobs = documentPaths.map(path => ({
      id: uuidv4(),
      path,
      priority,
      status: 'queued',
      addedAt: new Date()
    }));
    
    this.queue.push(...jobs);
    this.queue.sort((a, b) => this.priorityValue(b) - this.priorityValue(a));
    
    if (!this.processing) {
      await this.startProcessing();
    }
    
    return jobs.map(j => j.id);
  }
  
  async startProcessing() {
    this.processing = true;
    
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, this.batchSize);
      
      await Promise.allSettled(
        batch.map(job => this.processJob(job))
      );
      
      // Small delay between batches for resource management
      await this.sleep(1000);
    }
    
    this.processing = false;
  }
}
```


---

## Database Schema Design

### Enhanced Document Tables

```sql
-- Update document_chunks for flexible embedding dimensions
ALTER TABLE document_chunks 
  ALTER COLUMN embedding TYPE vector(384);  -- For all-MiniLM-L6-v2

-- Add document structure table
CREATE TABLE document_sections (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    section_type VARCHAR(50) NOT NULL,  -- heading, paragraph, list, code
    level INTEGER,  -- Hierarchy level (1-6 for headings)
    content TEXT NOT NULL,
    page_number INTEGER,
    position_data JSONB,  -- {x, y, width, height}
    parent_section_id INTEGER REFERENCES document_sections(id),
    sequence_order INTEGER NOT NULL,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_sections_document ON document_sections(document_id);
CREATE INDEX idx_sections_type ON document_sections(section_type);
CREATE INDEX idx_sections_parent ON document_sections(parent_section_id);

-- Enhanced tables storage
CREATE TABLE document_tables (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    table_index INTEGER NOT NULL,
    table_data JSONB NOT NULL,  -- Structured table content
    rows INTEGER NOT NULL,
    cols INTEGER NOT NULL,
    extracted_text TEXT,  -- Searchable text version
    position_data JSONB,
    quality_score FLOAT,
    extraction_method VARCHAR(50) DEFAULT 'pdfplumber',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, page_number, table_index)
);

CREATE INDEX idx_tables_document ON document_tables(document_id);
CREATE INDEX idx_tables_page ON document_tables(page_number);
CREATE INDEX idx_tables_text ON document_tables USING gin(to_tsvector('english', extracted_text));
```


### Image Storage Schema

```sql
-- Enhanced document_images table
CREATE TABLE document_images (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    image_type VARCHAR(50) NOT NULL,  -- figure, diagram, chart, photo
    file_path VARCHAR(1024) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size BIGINT,
    mime_type VARCHAR(100),
    page_number INTEGER,
    position_data JSONB,
    caption TEXT,
    alt_text TEXT,
    surrounding_context TEXT,  -- Text around the image
    quality_score FLOAT,
    extraction_method VARCHAR(50) DEFAULT 'pymupdf',
    -- Future: image_embedding vector(512) for visual search
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_images_document ON document_images(document_id);
CREATE INDEX idx_images_type ON document_images(image_type);
CREATE INDEX idx_images_page ON document_images(page_number);

-- Entity extraction table
CREATE TABLE document_entities (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    entity_type VARCHAR(50) NOT NULL,  -- concept, definition, term, person, org
    entity_text TEXT NOT NULL,
    context TEXT,  -- Surrounding text
    page_number INTEGER,
    confidence_score FLOAT,
    extraction_method VARCHAR(50) DEFAULT 'layoutlm',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_entities_document ON document_entities(document_id);
CREATE INDEX idx_entities_type ON document_entities(entity_type);
CREATE INDEX idx_entities_text ON document_entities USING gin(to_tsvector('english', entity_text));

-- Citations and references
CREATE TABLE document_citations (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    citation_text TEXT NOT NULL,
    citation_type VARCHAR(50),  -- bibliography, inline, footnote
    authors TEXT[],
    title TEXT,
    year INTEGER,
    page_number INTEGER,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_citations_document ON document_citations(document_id);
CREATE INDEX idx_citations_year ON document_citations(year);
```


---

## Resource Management for M3 MacBook Pro

### Adaptive Processing Strategy

```python
class AdaptiveProcessor:
    """
    Dynamically adjust processing based on M3 system resources
    """
    def __init__(self):
        self.modes = {
            'fast': {
                'batch_size': 64,
                'use_document_understanding': False,
                'ocr_quality': 'fast',
                'embedding_model': 'all-MiniLM-L6-v2'
            },
            'balanced': {
                'batch_size': 32,
                'use_document_understanding': True,
                'ocr_quality': 'balanced',
                'embedding_model': 'all-MiniLM-L6-v2'
            },
            'quality': {
                'batch_size': 16,
                'use_document_understanding': True,
                'ocr_quality': 'best',
                'embedding_model': 'all-mpnet-base-v2'
            }
        }
        self.current_mode = 'balanced'
    
    def select_mode(self, resource_status):
        memory_percent = resource_status['memory_percent']
        cpu_percent = resource_status['cpu_percent']
        
        if memory_percent > 85 or cpu_percent > 90:
            return 'fast'
        elif memory_percent < 50 and cpu_percent < 60:
            return 'quality'
        else:
            return 'balanced'
    
    def get_config(self):
        return self.modes[self.current_mode]
```

### Overnight Processing Scheduler

```javascript
class OvernightScheduler {
  constructor(batchOrchestrator, config) {
    this.orchestrator = batchOrchestrator;
    this.schedule = config.schedule || '02:00';  // 2 AM default
    this.enabled = config.enabled || false;
  }
  
  start() {
    // Schedule using node-cron
    cron.schedule(`0 ${this.schedule.split(':')[1]} ${this.schedule.split(':')[0]} * * *`, 
      async () => {
        await this.runOvernightBatch();
      }
    );
  }
  
  async runOvernightBatch() {
    this.logger.info('Starting overnight batch processing');
    
    // Get all pending documents
    const pendingDocs = await this.documentRepo.findPending();
    
    // Process with quality mode
    await this.orchestrator.addDocuments(
      pendingDocs.map(d => d.file_path),
      'low'  // Low priority, can be interrupted
    );
    
    // Send completion report
    await this.sendCompletionReport();
  }
}
```


---

## API Design

### Python Service Endpoints

```python
# Health Check
GET /health
Response: {
    "status": "healthy",
    "models_loaded": ["all-MiniLM-L6-v2", "layoutlmv3-base"],
    "memory_usage": "45%",
    "uptime": 3600
}

# PDF Extraction
POST /api/extract
Request: multipart/form-data
  - file: PDF file
  - options: {
      "extract_tables": true,
      "perform_ocr": true,
      "use_document_understanding": true,
      "quality_mode": "balanced"
    }
Response: {
    "success": true,
    "text": "...",
    "metadata": {...},
    "tables": [...],
    "images": [...],
    "entities": [...],
    "processing_time": 12.5
}

# Batch Embedding Generation
POST /api/embed
Request: {
    "texts": ["text1", "text2", ...],
    "model": "all-MiniLM-L6-v2"
}
Response: {
    "success": true,
    "embeddings": [[...], [...]],
    "dimension": 384,
    "processing_time": 0.5
}

# Document Understanding
POST /api/analyze-layout
Request: multipart/form-data
  - file: PDF file or image
  - page_number: int
Response: {
    "success": true,
    "layout": {...},
    "entities": [...],
    "reading_order": [...]
}

# Resource Status
GET /api/status
Response: {
    "cpu_percent": 45.2,
    "memory_percent": 62.1,
    "active_jobs": 3,
    "queue_length": 12,
    "recommended_mode": "balanced"
}
```


### Node.js API Enhancements

```javascript
// Enhanced document processing endpoint
POST /api/documents/process
Request: {
    "document_ids": [1, 2, 3],
    "priority": "high",
    "quality_mode": "balanced"
}
Response: {
    "success": true,
    "job_ids": ["uuid1", "uuid2", "uuid3"],
    "estimated_time": 180  // seconds
}

// Batch status endpoint
GET /api/documents/batch/:batchId/status
Response: {
    "batch_id": "uuid",
    "total": 10,
    "completed": 7,
    "failed": 1,
    "pending": 2,
    "progress": 70,
    "estimated_completion": "2024-01-15T03:30:00Z"
}

// Advanced search with filters
POST /api/documents/search
Request: {
    "query": "machine learning",
    "filters": {
        "has_tables": true,
        "has_images": true,
        "entity_types": ["concept", "definition"],
        "min_quality_score": 0.8
    },
    "limit": 20
}
Response: {
    "results": [...],
    "total": 45,
    "facets": {
        "document_types": {...},
        "entity_types": {...}
    }
}

// Document structure retrieval
GET /api/documents/:id/structure
Response: {
    "document_id": 1,
    "sections": [...],
    "tables": [...],
    "images": [...],
    "entities": [...],
    "citations": [...]
}
```


---

## Deployment Architecture

### Docker Compose Configuration

```yaml
version: '3.8'

services:
  # Existing services (postgres, neo4j, redis)...
  
  pdf-processor:
    build:
      context: ./backend/python-services/pdf-processor
      dockerfile: Dockerfile
      args:
        - PLATFORM=linux/arm64  # For M3 Mac
    container_name: education-pdf-processor
    ports:
      - "8000:8000"
    volumes:
      - ./document repo:/documents:ro
      - ./backend/python-services/pdf-processor/models:/app/models
      - pdf_cache:/root/.cache
    environment:
      - MODEL_CACHE_DIR=/app/models
      - EMBEDDING_MODEL=all-MiniLM-L6-v2
      - DOCUMENT_UNDERSTANDING_MODEL=microsoft/layoutlmv3-base
      - MAX_WORKERS=4
      - BATCH_SIZE=32
      - LOG_LEVEL=INFO
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 120s  # Allow time for model downloads
    deploy:
      resources:
        limits:
          memory: 8G
          cpus: '4'
        reservations:
          memory: 4G
          cpus: '2'

volumes:
  pdf_cache:
    driver: local
```

### Dockerfile for Python Service (M3 Optimized)

```dockerfile
FROM --platform=linux/arm64 python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    tesseract-ocr-eng \
    poppler-utils \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY requirements.txt .

# Install Python packages
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ ./app/

# Create model cache directory
RUN mkdir -p /app/models

# Pre-download models (optional, speeds up first run)
RUN python -c "from sentence_transformers import SentenceTransformer; \
    SentenceTransformer('all-MiniLM-L6-v2', cache_folder='/app/models')"

EXPOSE 8000

# Health check script
COPY healthcheck.py .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
```


---

## Performance Optimization for M3

### M3-Specific Optimizations

1. **MPS (Metal Performance Shaders) Acceleration**
```python
import torch

# Check for MPS availability (M3 GPU)
if torch.backends.mps.is_available():
    device = torch.device("mps")
    model = model.to(device)
else:
    device = torch.device("cpu")
```

2. **Memory-Mapped File Processing**
```python
# Use memory mapping for large PDFs
import mmap

with open(pdf_path, 'rb') as f:
    with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as mmapped_file:
        doc = fitz.open(stream=mmapped_file, filetype="pdf")
```

3. **Batch Size Optimization**
```python
# Dynamic batch sizing based on M3 memory
def get_optimal_batch_size():
    available_memory = psutil.virtual_memory().available
    
    if available_memory > 16 * 1024**3:  # > 16GB
        return 64
    elif available_memory > 8 * 1024**3:  # > 8GB
        return 32
    else:
        return 16
```

### Processing Benchmarks (M3 MacBook Pro)

**Expected Performance:**
- Simple PDF (text only): 2-3 seconds/page
- Complex PDF (tables, images): 5-8 seconds/page
- Scanned PDF (OCR required): 10-15 seconds/page
- Embedding generation: 100-200 chunks/second
- Document understanding: 3-5 seconds/page

**Memory Usage:**
- Base service: ~500MB
- With models loaded: ~2-3GB
- Peak during processing: ~4-6GB
- Batch processing (10 docs): ~6-8GB


---

## Testing Strategy

### Unit Tests (Python)

```python
# tests/unit/test_pdf_extractor.py
import pytest
from app.services.pdf_extractor import PDFExtractorService

def test_text_extraction():
    service = PDFExtractorService()
    with open('tests/fixtures/sample.pdf', 'rb') as f:
        result = service.extract(f.read())
    
    assert result.text is not None
    assert len(result.text) > 0
    assert result.metadata['pages'] > 0

def test_table_extraction():
    service = PDFExtractorService()
    with open('tests/fixtures/tables.pdf', 'rb') as f:
        result = service.extract(f.read())
    
    assert len(result.tables) > 0
    assert result.tables[0]['rows'] > 0
    assert result.tables[0]['cols'] > 0

def test_ocr_detection():
    service = PDFExtractorService()
    with open('tests/fixtures/scanned.pdf', 'rb') as f:
        result = service.extract(f.read())
    
    assert result.needs_ocr is True
```

### Integration Tests (Node.js)

```javascript
// tests/integration/pdf-processing.test.js
describe('PDF Processing Integration', () => {
  it('should process PDF through Python service', async () => {
    const documentService = container.resolve('documentService');
    const result = await documentService.processDocument('./test.pdf');
    
    expect(result.success).toBe(true);
    expect(result.chunks).toHaveLength(greaterThan(0));
    expect(result.embeddings).toHaveLength(result.chunks.length);
  });
  
  it('should fallback to basic processing when Python unavailable', async () => {
    // Stop Python service
    await pythonService.stop();
    
    const result = await documentService.processDocument('./test.pdf');
    
    expect(result.success).toBe(true);
    expect(result.extractionMethod).toBe('fallback');
  });
});
```

### Performance Tests

```python
# tests/performance/test_benchmarks.py
import time
import pytest

@pytest.mark.benchmark
def test_embedding_throughput():
    service = EmbeddingService()
    texts = ["sample text"] * 1000
    
    start = time.time()
    embeddings = service.generate_embeddings(texts)
    duration = time.time() - start
    
    throughput = len(texts) / duration
    assert throughput > 100  # > 100 texts/second
```


---

## Migration and Rollout Plan

### Phase 1: Infrastructure Setup (Week 1)
1. Create Python service structure
2. Set up Docker configuration
3. Install and test all dependencies
4. Download and cache models
5. Implement basic health checks

### Phase 2: Core PDF Processing (Week 2)
1. Implement PyMuPDF text extraction
2. Add pdfplumber table extraction
3. Integrate Tesseract OCR
4. Test on sample educational PDFs
5. Benchmark performance on M3

### Phase 3: Embedding System (Week 3)
1. Integrate sentence-transformers
2. Implement intelligent chunking
3. Add batch processing
4. Test embedding quality
5. Optimize for M3 performance

### Phase 4: Document Understanding (Week 4)
1. Integrate LayoutLMv3 or Donut
2. Implement layout analysis
3. Add entity extraction
4. Test on complex documents
5. Fine-tune resource usage

### Phase 5: Node.js Integration (Week 5)
1. Create Python service client
2. Update DocumentService
3. Implement batch orchestrator
4. Add fallback mechanisms
5. Update API endpoints

### Phase 6: Database & Storage (Week 6)
1. Run database migrations
2. Update repositories
3. Implement image storage
4. Add new query methods
5. Test data integrity

### Phase 7: Testing & Optimization (Week 7)
1. Comprehensive unit tests
2. Integration tests
3. Performance benchmarks
4. Resource optimization
5. Documentation

### Phase 8: Deployment & Monitoring (Week 8)
1. Production deployment
2. Monitoring setup
3. Performance tuning
4. User acceptance testing
5. Documentation finalization


---

## Monitoring and Observability

### Metrics to Track

**Processing Metrics:**
- Documents processed per hour
- Average processing time per page
- Success/failure rates
- OCR usage percentage
- Table extraction success rate

**Resource Metrics:**
- CPU utilization
- Memory usage
- GPU (MPS) utilization
- Disk I/O
- Network latency (Node.js ↔ Python)

**Quality Metrics:**
- Extraction accuracy scores
- Embedding quality (similarity tests)
- OCR confidence scores
- User feedback on results

### Logging Strategy

```python
# Python service logging
import logging
from pythonjsonlogger import jsonlogger

logger = logging.getLogger()
logHandler = logging.StreamHandler()
formatter = jsonlogger.JsonFormatter()
logHandler.setFormatter(formatter)
logger.addHandler(logHandler)

logger.info('PDF processed', extra={
    'document_id': doc_id,
    'pages': num_pages,
    'processing_time': duration,
    'tables_found': len(tables),
    'ocr_used': needs_ocr
})
```

### Alerting Rules

1. **High Memory Usage:** Alert if > 90% for 5 minutes
2. **Processing Failures:** Alert if failure rate > 5%
3. **Service Unavailable:** Alert if Python service down
4. **Slow Processing:** Alert if avg time > 15 sec/page
5. **Queue Buildup:** Alert if queue > 100 documents

---

## Security Considerations

### Input Validation
- File type verification (magic bytes, not just extension)
- File size limits (max 100MB per document)
- Malicious PDF detection
- Content sanitization before storage

### Service Communication
- Internal network only (no external exposure)
- Request authentication between services
- Rate limiting on API endpoints
- Timeout enforcement

### Data Protection
- Secure file storage with proper permissions
- Encrypted sensitive metadata
- Audit logging for document access
- GDPR compliance for user data

---

## Cost Analysis

### Infrastructure Costs
- **Development:** $0 (local M3 MacBook Pro)
- **Models:** $0 (all free, open-source)
- **Libraries:** $0 (all open-source)
- **Cloud Deployment (optional):** ~$50-100/month for VPS

### Time Investment
- **Initial Setup:** 40-60 hours
- **Testing & Optimization:** 20-30 hours
- **Documentation:** 10-15 hours
- **Total:** ~70-105 hours (2-3 months part-time)

### Ongoing Costs
- **Maintenance:** ~5 hours/month
- **Model Updates:** ~2 hours/quarter
- **Infrastructure:** $0 (local) or $50-100/month (cloud)

---

## Success Criteria

### Technical Success
✅ 95%+ extraction accuracy on digital PDFs
✅ 85%+ extraction accuracy on scanned PDFs
✅ < 10 seconds average processing time per page
✅ < 8GB memory usage during batch processing
✅ 99%+ service uptime

### Business Success
✅ Process 1000+ educational documents
✅ Enable semantic search across all content
✅ Support overnight batch processing
✅ Maintain system responsiveness
✅ Zero cost for ML models and embeddings

### User Success
✅ Fast, accurate document search
✅ Table and image extraction working
✅ High-quality semantic search results
✅ Reliable batch processing
✅ Clear processing status and progress

---

## Future Enhancements

1. **Visual Search:** Image embeddings using CLIP (OpenAI, MIT License)
2. **Multi-modal RAG:** Combined text + image understanding
3. **Real-time Processing:** WebSocket-based streaming
4. **Collaborative Features:** User annotations and corrections
5. **Advanced Analytics:** Topic modeling, knowledge graphs from content
6. **Mobile Support:** Lightweight models for mobile processing
7. **Multilingual:** Support for non-English educational content

---

## Conclusion

This design provides a comprehensive, production-ready PDF processing system that:
- Uses **100% free, open-source models and libraries**
- Optimizes for **M3 MacBook Pro** hardware
- Provides **high-quality extraction** with document understanding
- Supports **batch processing** with intelligent resource management
- Maintains **backward compatibility** with existing system
- Enables **semantic search** with free embeddings
- Scales **gracefully** from development to production

The hybrid architecture leverages the strengths of both Python (ML/AI) and Node.js (orchestration), creating a robust, maintainable, and cost-effective solution for educational document processing.
