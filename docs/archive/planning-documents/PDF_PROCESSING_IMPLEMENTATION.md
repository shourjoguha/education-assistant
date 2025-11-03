# PDF Processing Implementation Guide

## Quick Decision Matrix

Choose your path based on your priorities:

| Priority | Approach | Time to Implement | Quality | Cost |
|----------|----------|-------------------|---------|------|
| **Fast & Simple** | Node.js only (Transformers.js) | 2-4 hours | Good | Free |
| **Best Quality** | Python microservice | 1-2 days | Excellent | Free |
| **Keep Current** | Upgrade OpenAI usage | 1 hour | Good | $$ |

---

## Option 1: Fast & Simple (Node.js Only) ⚡

### Step 1: Install Dependencies
```bash
cd backend
npm install @xenova/transformers pdf2json
```

### Step 2: Update DocumentService.js

Add this to your existing `DocumentService.js`:

```javascript
// At the top of the file
let transformers;

// In the constructor or initialization
async initializeTransformers() {
  if (!transformers) {
    transformers = await import('@xenova/transformers');
    this.embedder = await transformers.pipeline(
      'feature-extraction',
      'Xenova/all-MiniLM-L6-v2'
    );
    this.logger.info('Transformers.js embedder initialized');
  }
}

// Replace generateEmbeddingWithRetry method
async generateEmbedding(text) {
  if (!this.embedder) {
    await this.initializeTransformers();
  }
  
  // Truncate text to reasonable length
  const truncatedText = text.substring(0, 512);
  
  const output = await this.embedder(truncatedText, {
    pooling: 'mean',
    normalize: true
  });
  
  // Convert to array
  return Array.from(output.data);
}
```

### Step 3: Update Database Schema

```sql
-- Run this in PostgreSQL
ALTER TABLE document_chunks 
  ALTER COLUMN embedding TYPE vector(384);

-- Recreate the index
DROP INDEX IF EXISTS document_chunks_embedding_idx;
CREATE INDEX ON document_chunks 
  USING ivfflat (embedding vector_cosine_ops) 
  WITH (lists = 100);
```

### Step 4: Update Environment Variables

```bash
# In backend/.env
VECTOR_DIMENSION=384
EMBEDDING_MODEL=local  # Instead of openai
```

**Pros**: 
- No Python needed
- Free forever
- Works offline
- Easy to deploy

**Cons**:
- Slower than Python (first run downloads model)
- Limited PDF extraction capabilities
- 384 dimensions (vs 1536 for OpenAI)

---

## Option 2: Best Quality (Python Microservice) 🏆

### Step 1: Create Python Service Structure

```bash
mkdir -p backend/python-services/pdf-processor
cd backend/python-services/pdf-processor
```

### Step 2: Create Python Files

**requirements.txt**:
```txt
fastapi==0.109.0
uvicorn==0.27.0
pymupdf==1.23.8
pdfplumber==0.10.3
sentence-transformers==2.3.1
pytesseract==0.3.10
pdf2image==1.17.0
pillow==10.2.0
python-multipart==0.0.6
```

**pdf_processor.py**:
```python
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse
import fitz  # PyMuPDF
import pdfplumber
from sentence_transformers import SentenceTransformer
import pytesseract
from pdf2image import convert_from_bytes
import io
import logging

app = FastAPI(title="PDF Processing Service")
logger = logging.getLogger(__name__)

# Initialize model on startup
model = None

@app.on_event("startup")
async def startup_event():
    global model
    logger.info("Loading embedding model...")
    model = SentenceTransformer('all-MiniLM-L6-v2')
    logger.info("Model loaded successfully")

@app.get("/health")
async def health_check():
    return {"status": "healthy", "model_loaded": model is not None}

@app.post("/extract")
async def extract_pdf(file: UploadFile = File(...)):
    """
    Extract text, tables, images, and generate embeddings from PDF
    """
    try:
        content = await file.read()
        
        # Extract text and metadata
        text_data = extract_text_pymupdf(content)
        
        # Extract tables
        tables = extract_tables_pdfplumber(content)
        
        # Check if OCR is needed
        if text_data['needs_ocr']:
            ocr_text = perform_ocr(content)
            text_data['text'] += "\n" + ocr_text
        
        # Generate embeddings for chunks
        chunks = chunk_text(text_data['text'])
        embeddings = [model.encode(chunk).tolist() for chunk in chunks]
        
        return JSONResponse({
            "success": True,
            "text": text_data['text'],
            "metadata": text_data['metadata'],
            "tables": tables,
            "chunks": chunks,
            "embeddings": embeddings,
            "needs_ocr": text_data['needs_ocr']
        })
        
    except Exception as e:
        logger.error(f"Error processing PDF: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

def extract_text_pymupdf(pdf_bytes):
    """Extract text using PyMuPDF"""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    
    text = ""
    metadata = {
        "pages": len(doc),
        "title": doc.metadata.get("title", ""),
        "author": doc.metadata.get("author", ""),
        "subject": doc.metadata.get("subject", ""),
    }
    
    total_chars = 0
    for page in doc:
        page_text = page.get_text()
        text += page_text + "\n"
        total_chars += len(page_text.strip())
    
    # Check if OCR is needed (very little text extracted)
    needs_ocr = total_chars < (len(doc) * 50)  # Less than 50 chars per page
    
    return {
        "text": text,
        "metadata": metadata,
        "needs_ocr": needs_ocr
    }

def extract_tables_pdfplumber(pdf_bytes):
    """Extract tables using pdfplumber"""
    tables = []
    
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages):
            page_tables = page.extract_tables()
            for table_idx, table in enumerate(page_tables):
                tables.append({
                    "page": page_num + 1,
                    "table_index": table_idx,
                    "data": table,
                    "rows": len(table),
                    "cols": len(table[0]) if table else 0
                })
    
    return tables

def perform_ocr(pdf_bytes):
    """Perform OCR on PDF pages"""
    images = convert_from_bytes(pdf_bytes)
    ocr_text = ""
    
    for i, image in enumerate(images):
        text = pytesseract.image_to_string(image)
        ocr_text += f"\n--- Page {i+1} (OCR) ---\n{text}"
    
    return ocr_text

def chunk_text(text, chunk_size=1000, overlap=200):
    """Chunk text with overlap"""
    words = text.split()
    chunks = []
    
    for i in range(0, len(words), chunk_size - overlap):
        chunk = ' '.join(words[i:i + chunk_size])
        if chunk.strip():
            chunks.append(chunk)
    
    return chunks

@app.post("/embed")
async def generate_embeddings(texts: list[str]):
    """Generate embeddings for a list of texts"""
    try:
        embeddings = model.encode(texts).tolist()
        return JSONResponse({
            "success": True,
            "embeddings": embeddings,
            "dimension": len(embeddings[0]) if embeddings else 0
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
```

**Dockerfile**:
```dockerfile
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    poppler-utils \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY pdf_processor.py .

# Download model on build (optional, for faster startup)
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"

EXPOSE 8000

CMD ["uvicorn", "pdf_processor:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Step 3: Add to Docker Compose

Add this to your `docker-compose.yml`:

```yaml
  pdf-processor:
    build: ./backend/python-services/pdf-processor
    container_name: education-pdf-processor
    ports:
      - "8000:8000"
    volumes:
      - ./document repo:/documents:ro
    environment:
      - MODEL_NAME=all-MiniLM-L6-v2
      - LOG_LEVEL=INFO
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

### Step 4: Update Node.js DocumentService

Add this method to `DocumentService.js`:

```javascript
async extractPdfContent(buffer, filePath) {
  // Check if Python service is available
  if (await this.isPythonServiceAvailable()) {
    try {
      return await this.extractViaPythonService(buffer, filePath);
    } catch (error) {
      this.logger.warn('Python service failed, falling back to pdf-parse:', error.message);
    }
  }
  
  // Fallback to existing pdf-parse
  return await this.extractPdfContentSimple(buffer);
}

async isPythonServiceAvailable() {
  try {
    const response = await axios.get('http://pdf-processor:8000/health', {
      timeout: 2000
    });
    return response.data.status === 'healthy';
  } catch {
    return false;
  }
}

async extractViaPythonService(buffer, filePath) {
  const FormData = require('form-data');
  const form = new FormData();
  form.append('file', buffer, path.basename(filePath));
  
  const response = await axios.post('http://pdf-processor:8000/extract', form, {
    headers: form.getHeaders(),
    timeout: 60000, // 60 seconds for large PDFs
    maxContentLength: 100 * 1024 * 1024 // 100MB
  });
  
  const data = response.data;
  
  return {
    text: data.text,
    metadata: {
      ...data.metadata,
      extractionMethod: 'python-service',
      tablesFound: data.tables.length,
      ocrUsed: data.needs_ocr
    },
    tables: data.tables,
    chunks: data.chunks,
    embeddings: data.embeddings,
    images: []
  };
}

async extractPdfContentSimple(buffer) {
  // Your existing pdf-parse implementation
  const pdfParse = require('pdf-parse');
  const data = await pdfParse(buffer);
  return {
    text: data.text,
    metadata: {
      pages: data.numpages,
      info: data.info,
      extractionMethod: 'pdf-parse'
    },
    images: []
  };
}
```

### Step 5: Update processContentInBatches

Modify to use pre-generated embeddings:

```javascript
async processContentInBatches(documentId, extractedContent) {
  // If embeddings were generated by Python service
  if (extractedContent.embeddings && extractedContent.chunks) {
    const chunks = extractedContent.chunks.map((content, index) => ({
      index,
      content,
      type: 'text',
      embedding: extractedContent.embeddings[index]
    }));
    
    for (const chunk of chunks) {
      await this.documentRepo.createChunk({
        documentId,
        chunkIndex: chunk.index,
        content: chunk.content,
        contentType: chunk.type,
        embedding: `[${chunk.embedding.join(',')}]`,
        metadata: { 
          length: chunk.content.length,
          hasEmbedding: true,
          source: 'python-service'
        }
      });
    }
  } else {
    // Fallback to existing chunking logic
    const chunks = this.chunkContent(extractedContent.text);
    // ... existing code
  }
  
  // Process tables if available
  if (extractedContent.tables && extractedContent.tables.length > 0) {
    await this.processTables(documentId, extractedContent.tables);
  }
}

async processTables(documentId, tables) {
  for (const table of tables) {
    await this.documentRepo.createTable({
      documentId,
      pageNumber: table.page,
      tableIndex: table.table_index,
      tableData: table.data,
      rows: table.rows,
      cols: table.cols
    });
  }
}
```

### Step 6: Start Everything

```bash
# Start databases
npm run docker:up

# Build and start Python service
docker-compose up -d pdf-processor

# Start Node.js backend
cd backend
npm run dev
```

### Step 7: Test the Service

```bash
# Test Python service directly
curl http://localhost:8000/health

# Test PDF processing
curl -X POST -F "file=@../document\ repo/design-patterns-en.pdf" \
  http://localhost:8000/extract
```

---

## Option 3: Upgrade OpenAI Usage 💰

If you want to keep using OpenAI but optimize costs:

### Use GPT-4o-mini for extraction + ada-002 for embeddings

```javascript
async extractPdfWithGPT(text) {
  const response = await this.openai.chat.completions.create({
    model: "gpt-4o-mini",  // Cheaper than GPT-4
    messages: [{
      role: "system",
      content: "Extract key concepts, topics, and structure from this document."
    }, {
      role: "user",
      content: text.substring(0, 8000)
    }],
    temperature: 0.3
  });
  
  return response.choices[0].message.content;
}
```

---

## Comparison Table

| Feature | Node.js Only | Python Service | OpenAI |
|---------|--------------|----------------|--------|
| **Setup Time** | 2-4 hours | 1-2 days | 1 hour |
| **Cost** | Free | Free | ~$10-50/month |
| **PDF Quality** | Basic | Excellent | Good |
| **Table Extraction** | No | Yes | No |
| **OCR** | No | Yes | No |
| **Embedding Quality** | Good (384d) | Good (384d) | Best (1536d) |
| **Speed** | Medium | Fast | Fast |
| **Offline** | Yes | Yes | No |
| **Maintenance** | Low | Medium | Low |

---

## My Recommendation

**Start with Option 1 (Node.js Only)** to get immediate improvements, then **upgrade to Option 2 (Python Service)** when you need better PDF handling.

This gives you:
1. Immediate cost savings (no OpenAI)
2. Better quality than current setup
3. Path to upgrade when needed
4. All infrastructure already in place

Your database setup is already perfect - you just need better extraction and free embeddings! 🚀
