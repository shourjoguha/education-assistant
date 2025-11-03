# PDF Service API Documentation

## Table of Contents
- [Overview](#overview)
- [Authentication](#authentication)
- [API Endpoints](#api-endpoints)
- [Node.js Integration](#nodejs-integration)
- [Batch Processing API](#batch-processing-api)
- [Common Use Cases](#common-use-cases)
- [Error Handling](#error-handling)
- [API Versioning](#api-versioning)

## Overview

The PDF Service provides a RESTful API for advanced PDF processing, including text extraction, table detection, OCR, document understanding, and embedding generation.

**Base URL**: `http://localhost:8000`

**API Version**: `v1`

**Content Type**: `application/json` (except file uploads: `multipart/form-data`)

## Authentication

Currently, the service uses internal authentication for Node.js backend communication. For production deployments, implement API key authentication.

```bash
# Future: API Key Authentication
curl -H "X-API-Key: your-api-key" http://localhost:8000/api/v1/process
```

## API Endpoints

### Health Check

**GET** `/health`

Check service health and availability.

**Response**:
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "timestamp": "2025-10-13T10:30:00Z",
  "models_loaded": true,
  "gpu_available": true
}
```

### Process PDF Document

**POST** `/api/v1/process`

Process a PDF document with comprehensive extraction.

**Request** (multipart/form-data):
```bash
curl -X POST http://localhost:8000/api/v1/process \
  -F "file=@document.pdf" \
  -F "extract_text=true" \
  -F "extract_tables=true" \
  -F "extract_images=true" \
  -F "perform_ocr=auto" \
  -F "generate_embeddings=true" \
  -F "analyze_structure=true"
```

**Parameters**:
- `file` (required): PDF file to process
- `extract_text` (boolean): Extract text content (default: true)
- `extract_tables` (boolean): Extract tables (default: true)
- `extract_images` (boolean): Extract images (default: false)
- `perform_ocr` (string): OCR mode - "auto", "always", "never" (default: "auto")
- `generate_embeddings` (boolean): Generate text embeddings (default: true)
- `analyze_structure` (boolean): Analyze document structure (default: true)
- `chunk_size` (integer): Text chunk size for embeddings (default: 512)
- `chunk_overlap` (integer): Overlap between chunks (default: 50)

**Response**:
```json
{
  "document_id": "doc_123456",
  "status": "completed",
  "metadata": {
    "title": "Machine Learning Fundamentals",
    "author": "John Doe",
    "pages": 45,
    "creation_date": "2024-01-15",
    "file_size": 2048576
  },
  "text": {
    "full_text": "Document content...",
    "pages": [
      {
        "page_number": 1,
        "text": "Page 1 content...",
        "word_count": 250
      }
    ]
  },
  "tables": [
    {
      "page": 3,
      "table_id": "table_1",
      "data": [
        ["Header 1", "Header 2"],
        ["Value 1", "Value 2"]
      ],
      "position": {"x": 50, "y": 100, "width": 500, "height": 200}
    }
  ],
  "images": [
    {
      "image_id": "img_1",
      "page": 5,
      "format": "png",
      "size": {"width": 800, "height": 600},
      "file_path": "/storage/images/img_1.png"
    }
  ],
  "structure": {
    "sections": [
      {
        "title": "Introduction",
        "level": 1,
        "page": 1,
        "content": "..."
      }
    ],
    "document_type": "academic_paper"
  },
  "embeddings": {
    "chunks": [
      {
        "chunk_id": "chunk_1",
        "text": "First chunk of text...",
        "embedding": [0.123, -0.456, ...],
        "page": 1,
        "position": 0
      }
    ],
    "model": "sentence-transformers/all-MiniLM-L6-v2",
    "dimensions": 384
  },
  "processing_time": 12.5,
  "quality_metrics": {
    "text_quality": 0.95,
    "ocr_confidence": 0.88,
    "table_accuracy": 0.92
  }
}
```

### Extract Text Only

**POST** `/api/v1/extract/text`

Fast text extraction without advanced features.

**Request**:
```bash
curl -X POST http://localhost:8000/api/v1/extract/text \
  -F "file=@document.pdf" \
  -F "perform_ocr=auto"
```

**Response**:
```json
{
  "document_id": "doc_123456",
  "text": "Full document text...",
  "pages": [
    {"page_number": 1, "text": "Page 1 text..."}
  ],
  "metadata": {
    "pages": 10,
    "word_count": 2500
  }
}
```

### Extract Tables

**POST** `/api/v1/extract/tables`

Extract tables from PDF.

**Request**:
```bash
curl -X POST http://localhost:8000/api/v1/extract/tables \
  -F "file=@document.pdf"
```

**Response**:
```json
{
  "document_id": "doc_123456",
  "tables": [
    {
      "table_id": "table_1",
      "page": 3,
      "data": [["Header 1", "Header 2"], ["Value 1", "Value 2"]],
      "row_count": 10,
      "column_count": 5,
      "quality_score": 0.92
    }
  ]
}
```

### Generate Embeddings

**POST** `/api/v1/embeddings/generate`

Generate embeddings for text chunks.

**Request**:
```json
{
  "texts": [
    "First chunk of text to embed",
    "Second chunk of text to embed"
  ],
  "model": "sentence-transformers/all-MiniLM-L6-v2",
  "normalize": true
}
```

**Response**:
```json
{
  "embeddings": [
    [0.123, -0.456, 0.789, ...],
    [0.234, -0.567, 0.890, ...]
  ],
  "model": "sentence-transformers/all-MiniLM-L6-v2",
  "dimensions": 384,
  "processing_time": 0.5
}
```

### Batch Processing

**POST** `/api/v1/batch/submit`

Submit multiple documents for batch processing.

**Request**:
```json
{
  "documents": [
    {
      "file_path": "/path/to/doc1.pdf",
      "options": {
        "extract_text": true,
        "extract_tables": true,
        "generate_embeddings": true
      }
    },
    {
      "file_path": "/path/to/doc2.pdf",
      "options": {
        "extract_text": true,
        "perform_ocr": "always"
      }
    }
  ],
  "priority": "normal",
  "callback_url": "http://backend:3001/api/pdf/callback"
}
```

**Response**:
```json
{
  "batch_id": "batch_789",
  "status": "queued",
  "document_count": 2,
  "estimated_time": 120
}
```

**GET** `/api/v1/batch/{batch_id}/status`

Check batch processing status.

**Response**:
```json
{
  "batch_id": "batch_789",
  "status": "processing",
  "progress": {
    "completed": 1,
    "total": 2,
    "percentage": 50
  },
  "documents": [
    {
      "document_id": "doc_123",
      "status": "completed",
      "processing_time": 15.2
    },
    {
      "document_id": "doc_124",
      "status": "processing",
      "progress": 0.6
    }
  ]
}
```

### Resource Monitoring

**GET** `/api/v1/monitoring/resources`

Get current resource usage.

**Response**:
```json
{
  "cpu_percent": 45.2,
  "memory_used_mb": 4096,
  "memory_available_mb": 12288,
  "gpu_available": true,
  "gpu_memory_used_mb": 2048,
  "queue_size": 5,
  "active_workers": 3
}
```

## Node.js Integration

### PythonServiceClient

The Node.js backend includes a client for seamless integration.

```javascript
const PythonServiceClient = require('./services/infrastructure/PythonServiceClient');

// Initialize client
const pythonClient = new PythonServiceClient({
  baseURL: 'http://localhost:8000',
  timeout: 300000, // 5 minutes
  retries: 3
});

// Process a PDF
async function processPDF(filePath) {
  try {
    const result = await pythonClient.processPDF(filePath, {
      extract_text: true,
      extract_tables: true,
      generate_embeddings: true
    });
    
    console.log('Document processed:', result.document_id);
    return result;
  } catch (error) {
    console.error('Processing failed:', error.message);
    throw error;
  }
}

// Batch processing
async function batchProcess(documents) {
  const batch = await pythonClient.submitBatch(documents, {
    priority: 'normal',
    callback_url: 'http://backend:3001/api/pdf/callback'
  });
  
  // Poll for status
  const status = await pythonClient.getBatchStatus(batch.batch_id);
  return status;
}

// Generate embeddings
async function generateEmbeddings(texts) {
  const result = await pythonClient.generateEmbeddings(texts, {
    model: 'sentence-transformers/all-MiniLM-L6-v2',
    normalize: true
  });
  
  return result.embeddings;
}
```

### Error Handling

```javascript
try {
  const result = await pythonClient.processPDF(filePath);
} catch (error) {
  if (error.code === 'ECONNREFUSED') {
    // Python service not available - use fallback
    console.log('Python service unavailable, using fallback');
    return await fallbackPDFProcessing(filePath);
  } else if (error.response?.status === 413) {
    // File too large
    console.error('File too large for processing');
  } else if (error.response?.status === 422) {
    // Invalid file format
    console.error('Invalid PDF file');
  } else {
    // Other errors
    console.error('Processing error:', error.message);
  }
}
```

## Batch Processing API

### Submit Batch Job

```javascript
const BatchProcessingService = require('./services/infrastructure/BatchProcessingService');

const batchService = new BatchProcessingService(pythonClient, documentRepo);

// Submit batch
const batch = await batchService.submitBatch([
  { filePath: '/path/to/doc1.pdf', options: {...} },
  { filePath: '/path/to/doc2.pdf', options: {...} }
], {
  priority: 'high',
  schedule: 'immediate' // or 'overnight'
});

// Monitor progress
batchService.on('progress', (data) => {
  console.log(`Progress: ${data.completed}/${data.total}`);
});

batchService.on('complete', (results) => {
  console.log('Batch complete:', results);
});

batchService.on('error', (error) => {
  console.error('Batch error:', error);
});
```

### Schedule Overnight Processing

```javascript
// Schedule for overnight processing (10 PM - 6 AM)
const batch = await batchService.scheduleBatch(documents, {
  schedule: 'overnight',
  startTime: '22:00',
  endTime: '06:00',
  priority: 'low'
});
```

## Common Use Cases

### Use Case 1: Process Single Document

```javascript
// Upload and process a PDF
const FormData = require('form-data');
const fs = require('fs');
const axios = require('axios');

const form = new FormData();
form.append('file', fs.createReadStream('document.pdf'));
form.append('extract_text', 'true');
form.append('extract_tables', 'true');
form.append('generate_embeddings', 'true');

const response = await axios.post('http://localhost:8000/api/v1/process', form, {
  headers: form.getHeaders(),
  timeout: 300000
});

console.log('Processed:', response.data);
```

### Use Case 2: Extract and Store Embeddings

```javascript
// Process PDF and store embeddings in database
const result = await pythonClient.processPDF(filePath, {
  generate_embeddings: true,
  chunk_size: 512
});

// Store in PostgreSQL
for (const chunk of result.embeddings.chunks) {
  await documentRepo.createChunk({
    document_id: result.document_id,
    chunk_id: chunk.chunk_id,
    text: chunk.text,
    embedding: chunk.embedding,
    page: chunk.page,
    position: chunk.position
  });
}
```

### Use Case 3: Batch Process Course Materials

```javascript
// Process all PDFs in a directory
const documents = fs.readdirSync('./course-materials')
  .filter(file => file.endsWith('.pdf'))
  .map(file => ({
    file_path: `./course-materials/${file}`,
    options: {
      extract_text: true,
      extract_tables: true,
      generate_embeddings: true,
      analyze_structure: true
    }
  }));

const batch = await batchService.submitBatch(documents, {
  priority: 'normal',
  schedule: 'overnight'
});

console.log(`Batch ${batch.batch_id} submitted with ${documents.length} documents`);
```

### Use Case 4: Search Similar Content

```javascript
// Generate embedding for search query
const queryEmbedding = await pythonClient.generateEmbeddings(
  ['machine learning algorithms'],
  { normalize: true }
);

// Search in database using pgvector
const results = await documentRepo.searchSimilar(
  queryEmbedding[0],
  { limit: 10, threshold: 0.7 }
);

console.log('Similar documents:', results);
```

## Error Handling

### Error Response Format

```json
{
  "error": {
    "code": "PROCESSING_ERROR",
    "message": "Failed to process PDF document",
    "details": {
      "reason": "Corrupted PDF file",
      "page": 5
    },
    "timestamp": "2025-10-13T10:30:00Z"
  }
}
```

### Common Error Codes

- `400` - Bad Request (invalid parameters)
- `413` - Payload Too Large (file size exceeds limit)
- `422` - Unprocessable Entity (invalid PDF format)
- `429` - Too Many Requests (rate limit exceeded)
- `500` - Internal Server Error (processing failure)
- `503` - Service Unavailable (overloaded or maintenance)

## API Versioning

### Current Version: v1

All endpoints are prefixed with `/api/v1/`

### Version Migration

When upgrading to v2:

```javascript
// v1 (current)
POST /api/v1/process

// v2 (future)
POST /api/v2/process

// Specify version in header
headers: {
  'X-API-Version': 'v1'
}
```

### Deprecation Policy

- New features added to latest version
- Previous version supported for 6 months
- Deprecation warnings in response headers
- Migration guide provided for breaking changes

## Rate Limiting

Default limits:
- 100 requests per minute per IP
- 1000 requests per hour per IP
- 10 concurrent batch jobs per user

Headers:
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1634123456
```

## Next Steps

- [Setup Guide](./SETUP_GUIDE.md)
- [Operational Guide](./OPERATIONAL_GUIDE.md)
- [Troubleshooting Guide](./TROUBLESHOOTING_GUIDE.md)
