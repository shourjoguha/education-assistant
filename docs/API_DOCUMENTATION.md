# Education Assistant - API Documentation

## Overview

The Education Assistant provides a comprehensive RESTful API for document processing, knowledge graph operations, search functionality, and system management. The API is built with Node.js/Express and integrates with a Python PDF processing microservice.

## Base URLs

- **Backend API**: `http://localhost:3001/api` (development)
- **PDF Service**: `http://localhost:8000` (development)
- **Production**: `https://your-domain.com/api`

## Authentication

### JWT Token Authentication
```bash
# Login to get token
POST /api/auth/login
{
  "email": "user@example.com",
  "password": "password"
}

# Response
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": { "id": 1, "email": "user@example.com" }
}

# Use token in subsequent requests
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Document Processing API

### Upload and Process Document

**Endpoint**: `POST /api/documents/upload`

**Description**: Upload a document for processing with the hybrid PDF service.

**Request**:
```bash
curl -X POST http://localhost:3001/api/documents/upload \
  -H "Authorization: Bearer <token>" \
  -F "file=@document.pdf" \
  -F "options={\"extract_tables\":true,\"extract_images\":true,\"extract_structure\":true,\"generate_embeddings\":true}"
```

**Parameters**:
- `file` (required): Document file (PDF, DOC, DOCX, TXT, MD)
- `options` (optional): Processing options object

**Processing Options**:
```json
{
  "extract_tables": true,        // Extract tables from document
  "extract_images": true,        // Extract embedded images
  "extract_structure": true,     // Analyze document structure
  "generate_embeddings": true,   // Generate vector embeddings
  "ocr_enabled": true,          // Enable OCR for scanned documents
  "processing_mode": "quality",  // "speed" or "quality"
  "chunk_size": 512,            // Text chunk size for embeddings
  "chunk_overlap": 50           // Overlap between chunks
}
```

**Response**:
```json
{
  "success": true,
  "documentId": 123,
  "status": "processing",
  "message": "Document uploaded and processing started",
  "estimatedTime": "2-5 minutes"
}
```

### Get Document Details

**Endpoint**: `GET /api/documents/:id`

**Description**: Get comprehensive document information including processing status.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/documents/123
```

**Response**:
```json
{
  "id": 123,
  "fileName": "research_paper.pdf",
  "fileType": "pdf",
  "fileSize": 2048576,
  "processingStatus": "completed",
  "createdAt": "2025-11-03T10:00:00Z",
  "processedAt": "2025-11-03T10:02:30Z",
  "metadata": {
    "title": "Machine Learning in Education",
    "author": "Dr. Smith",
    "pages": 25,
    "extractionMethod": "python-service",
    "quality": {
      "textQuality": 0.95,
      "ocrNeeded": false,
      "tablesDetected": 3,
      "imagesExtracted": 5
    }
  },
  "statistics": {
    "totalChunks": 48,
    "chunksWithEmbeddings": 48,
    "embeddingCoverage": "100%",
    "processingTime": "2m 30s"
  }
}
```

### Get Document Structure

**Endpoint**: `GET /api/documents/:id/structure`

**Description**: Get the analyzed document structure including headings, sections, and hierarchy.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/documents/123/structure
```

**Response**:
```json
{
  "documentId": 123,
  "documentType": "research_paper",
  "structure": {
    "tableOfContents": [
      {
        "level": 1,
        "title": "Introduction",
        "pageNumber": 1,
        "position": { "x": 72, "y": 720 }
      },
      {
        "level": 2,
        "title": "Background",
        "pageNumber": 2,
        "position": { "x": 72, "y": 680 }
      }
    ],
    "sections": [
      {
        "type": "heading",
        "level": 1,
        "text": "Introduction",
        "pageNumber": 1,
        "confidence": 0.95
      },
      {
        "type": "paragraph",
        "text": "This paper explores...",
        "pageNumber": 1,
        "confidence": 0.88
      }
    ],
    "hierarchy": {
      "maxDepth": 3,
      "sectionCount": 12,
      "hasNumberedSections": true
    }
  }
}
```

### Get Document Tables

**Endpoint**: `GET /api/documents/:id/tables`

**Description**: Get all tables extracted from the document.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/documents/123/tables
```

**Response**:
```json
{
  "documentId": 123,
  "tables": [
    {
      "id": 1,
      "pageNumber": 5,
      "position": { "x": 72, "y": 400, "width": 450, "height": 200 },
      "data": [
        ["Method", "Accuracy", "Speed"],
        ["CNN", "94.2%", "Fast"],
        ["RNN", "91.8%", "Medium"],
        ["Transformer", "96.1%", "Slow"]
      ],
      "text": "Method | Accuracy | Speed\nCNN | 94.2% | Fast\n...",
      "qualityScore": 0.92,
      "hasHeaders": true,
      "rowCount": 4,
      "columnCount": 3,
      "formats": {
        "json": "/api/documents/123/tables/1.json",
        "csv": "/api/documents/123/tables/1.csv",
        "markdown": "/api/documents/123/tables/1.md"
      }
    }
  ],
  "totalTables": 1,
  "averageQuality": 0.92
}
```

### Get Document Images

**Endpoint**: `GET /api/documents/:id/images`

**Description**: Get all images extracted from the document.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/documents/123/images
```

**Response**:
```json
{
  "documentId": 123,
  "images": [
    {
      "id": 1,
      "pageNumber": 3,
      "fileName": "research_paper_page3_img1.png",
      "filePath": "/storage/images/research_paper_page3_img1.png",
      "url": "/api/documents/123/images/1/download",
      "mimeType": "image/png",
      "fileSize": 245760,
      "dimensions": { "width": 800, "height": 600 },
      "position": { "x": 100, "y": 200 },
      "caption": "Figure 1: Neural network architecture",
      "context": "The figure shows the proposed architecture...",
      "qualityScore": 0.89,
      "metadata": {
        "extractedAt": "2025-11-03T10:01:45Z",
        "originalFormat": "jpeg",
        "dpi": 300
      }
    }
  ],
  "totalImages": 1,
  "averageQuality": 0.89
}
```

### Get Document Entities

**Endpoint**: `GET /api/documents/:id/entities`

**Description**: Get entities extracted from the document (concepts, definitions, citations).

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/documents/123/entities?type=concept&confidence=0.8"
```

**Query Parameters**:
- `type`: Filter by entity type (concept, definition, citation, person, organization)
- `confidence`: Minimum confidence score (0.0-1.0)
- `page`: Page number for pagination
- `limit`: Results per page (default: 20)

**Response**:
```json
{
  "documentId": 123,
  "entities": [
    {
      "id": 1,
      "type": "concept",
      "text": "machine learning",
      "definition": "A subset of artificial intelligence that enables computers to learn without being explicitly programmed",
      "pageNumber": 2,
      "position": { "x": 150, "y": 400 },
      "confidence": 0.92,
      "context": "Machine learning algorithms can automatically improve through experience",
      "relatedEntities": ["artificial intelligence", "neural networks"]
    },
    {
      "id": 2,
      "type": "citation",
      "text": "Smith et al. (2023)",
      "fullCitation": "Smith, J., Doe, A., & Johnson, B. (2023). Advanced ML Techniques. Journal of AI, 15(3), 123-145.",
      "pageNumber": 8,
      "confidence": 0.95,
      "citationType": "academic_paper"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 25,
    "pages": 2
  },
  "summary": {
    "totalEntities": 25,
    "byType": {
      "concept": 12,
      "definition": 8,
      "citation": 5
    },
    "averageConfidence": 0.87
  }
}
```

## Batch Processing API

### Create Batch Job

**Endpoint**: `POST /api/documents/batch`

**Description**: Create a batch processing job for multiple documents.

**Request**:
```bash
curl -X POST http://localhost:3001/api/documents/batch \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "filePaths": [
      "/path/to/doc1.pdf",
      "/path/to/doc2.pdf",
      "/path/to/doc3.pdf"
    ],
    "options": {
      "priority": "high",
      "notifyOnComplete": true,
      "notificationEmail": "user@example.com",
      "processingMode": "quality",
      "extract_tables": true,
      "extract_images": true
    }
  }'
```

**Parameters**:
- `filePaths` (required): Array of file paths to process
- `options` (optional): Batch processing options

**Batch Options**:
```json
{
  "priority": "high",              // "low", "normal", "high"
  "notifyOnComplete": true,        // Send notification when complete
  "notificationEmail": "user@example.com",
  "processingMode": "quality",     // "speed" or "quality"
  "maxConcurrent": 3,             // Max concurrent documents
  "retryFailures": true,          // Retry failed documents
  "extract_tables": true,         // Extract tables
  "extract_images": true,         // Extract images
  "extract_structure": true,      // Analyze structure
  "generate_embeddings": true     // Generate embeddings
}
```

**Response**:
```json
{
  "success": true,
  "batchId": "batch_20251103_001",
  "status": "queued",
  "documentsCount": 3,
  "estimatedTime": "15-30 minutes",
  "priority": "high",
  "createdAt": "2025-11-03T10:00:00Z"
}
```

### Schedule Batch Job

**Endpoint**: `POST /api/documents/batch/schedule`

**Description**: Schedule a batch job for future execution.

**Request**:
```bash
curl -X POST http://localhost:3001/api/documents/batch/schedule \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "filePaths": ["/path/to/doc1.pdf"],
    "scheduledTime": "2025-11-04T02:00:00Z",
    "options": {
      "priority": "normal",
      "notifyOnComplete": true
    }
  }'
```

**Response**:
```json
{
  "success": true,
  "batchId": "batch_20251103_002",
  "status": "scheduled",
  "scheduledTime": "2025-11-04T02:00:00Z",
  "documentsCount": 1
}
```

### Get Batch Status

**Endpoint**: `GET /api/documents/batch/:batchId`

**Description**: Get detailed status of a batch processing job.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/documents/batch/batch_20251103_001
```

**Response**:
```json
{
  "batchId": "batch_20251103_001",
  "status": "processing",
  "priority": "high",
  "createdAt": "2025-11-03T10:00:00Z",
  "startedAt": "2025-11-03T10:01:00Z",
  "progress": {
    "total": 3,
    "completed": 1,
    "failed": 0,
    "remaining": 2,
    "percentage": 33.33
  },
  "documents": [
    {
      "filePath": "/path/to/doc1.pdf",
      "status": "completed",
      "documentId": 124,
      "processingTime": "2m 15s"
    },
    {
      "filePath": "/path/to/doc2.pdf",
      "status": "processing",
      "startedAt": "2025-11-03T10:03:00Z",
      "estimatedCompletion": "2025-11-03T10:05:30Z"
    },
    {
      "filePath": "/path/to/doc3.pdf",
      "status": "queued"
    }
  ],
  "estimatedCompletion": "2025-11-03T10:08:00Z",
  "options": {
    "priority": "high",
    "processingMode": "quality"
  }
}
```

### List All Batches

**Endpoint**: `GET /api/documents/batch`

**Description**: Get list of all batch jobs with filtering options.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/documents/batch?status=processing&limit=10&page=1"
```

**Query Parameters**:
- `status`: Filter by status (queued, processing, completed, failed, cancelled)
- `priority`: Filter by priority (low, normal, high)
- `page`: Page number (default: 1)
- `limit`: Results per page (default: 20)
- `sort`: Sort field (createdAt, priority, status)
- `order`: Sort order (asc, desc)

**Response**:
```json
{
  "batches": [
    {
      "batchId": "batch_20251103_001",
      "status": "processing",
      "priority": "high",
      "documentsCount": 3,
      "progress": 33.33,
      "createdAt": "2025-11-03T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 15,
    "pages": 2
  }
}
```

### Cancel Batch Job

**Endpoint**: `POST /api/documents/batch/:batchId/cancel`

**Description**: Cancel a running or queued batch job.

**Request**:
```bash
curl -X POST http://localhost:3001/api/documents/batch/batch_20251103_001/cancel \
  -H "Authorization: Bearer <token>"
```

**Response**:
```json
{
  "success": true,
  "batchId": "batch_20251103_001",
  "status": "cancelled",
  "message": "Batch job cancelled successfully",
  "documentsAffected": {
    "completed": 1,
    "cancelled": 2
  }
}
```

## Search API

### Basic Search

**Endpoint**: `POST /api/search`

**Description**: Perform full-text and vector similarity search across documents.

**Request**:
```bash
curl -X POST http://localhost:3001/api/search \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "machine learning algorithms",
    "options": {
      "limit": 10,
      "minSimilarity": 0.7,
      "includeChunks": true,
      "searchType": "hybrid"
    }
  }'
```

**Search Options**:
```json
{
  "limit": 10,                    // Max results to return
  "minSimilarity": 0.7,          // Min similarity score (0.0-1.0)
  "includeChunks": true,         // Include matching text chunks
  "searchType": "hybrid",        // "vector", "fulltext", "hybrid"
  "documentTypes": ["pdf"],      // Filter by document types
  "dateRange": {                 // Filter by date range
    "from": "2025-01-01",
    "to": "2025-12-31"
  }
}
```

**Response**:
```json
{
  "query": "machine learning algorithms",
  "results": [
    {
      "documentId": 123,
      "fileName": "ml_research.pdf",
      "title": "Machine Learning in Education",
      "similarity": 0.89,
      "relevanceScore": 0.92,
      "matchingChunks": [
        {
          "chunkId": 456,
          "content": "Machine learning algorithms have revolutionized...",
          "similarity": 0.89,
          "pageNumber": 3,
          "position": { "start": 150, "end": 650 }
        }
      ],
      "highlights": [
        "Machine learning <mark>algorithms</mark> have revolutionized..."
      ]
    }
  ],
  "totalResults": 25,
  "searchTime": "0.045s",
  "searchType": "hybrid"
}
```

### Advanced Search

**Endpoint**: `POST /api/documents/search/advanced`

**Description**: Advanced search across multiple content types (text, tables, images, entities).

**Request**:
```bash
curl -X POST http://localhost:3001/api/documents/search/advanced \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "neural network architecture",
    "options": {
      "includeText": true,
      "includeTables": true,
      "includeImages": true,
      "includeEntities": true,
      "entityTypes": ["concept", "definition"],
      "tableColumns": ["method", "accuracy"],
      "imageContext": true,
      "limit": 20,
      "minSimilarity": 0.75
    }
  }'
```

**Response**:
```json
{
  "query": "neural network architecture",
  "results": {
    "documents": [
      {
        "documentId": 123,
        "fileName": "deep_learning.pdf",
        "overallScore": 0.91,
        "matches": {
          "text": [
            {
              "content": "The neural network architecture consists of...",
              "similarity": 0.88,
              "pageNumber": 5
            }
          ],
          "tables": [
            {
              "tableId": 2,
              "data": [["Architecture", "Accuracy"], ["CNN", "94.2%"]],
              "relevance": 0.85,
              "pageNumber": 7
            }
          ],
          "images": [
            {
              "imageId": 3,
              "caption": "Figure 2: Network architecture diagram",
              "context": "Shows the proposed neural network structure",
              "relevance": 0.92,
              "pageNumber": 6
            }
          ],
          "entities": [
            {
              "entityId": 15,
              "type": "concept",
              "text": "convolutional neural network",
              "definition": "A type of neural network architecture...",
              "confidence": 0.94
            }
          ]
        }
      }
    ],
    "aggregatedResults": {
      "totalDocuments": 8,
      "totalMatches": 45,
      "byType": {
        "text": 20,
        "tables": 8,
        "images": 12,
        "entities": 5
      }
    }
  },
  "searchTime": "0.125s"
}
```

## Knowledge Graph API

### Get Topic Graph

**Endpoint**: `GET /api/graph/topics`

**Description**: Get topic graph data for visualization.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/graph/topics?depth=2&minConnections=3"
```

**Query Parameters**:
- `depth`: Maximum relationship depth (default: 2)
- `minConnections`: Minimum connections per topic (default: 1)
- `topicIds`: Specific topic IDs to include
- `includeMetrics`: Include graph metrics

**Response**:
```json
{
  "nodes": [
    {
      "id": 1,
      "name": "Machine Learning",
      "type": "concept",
      "properties": {
        "description": "A subset of artificial intelligence",
        "difficulty": "intermediate",
        "documentCount": 25,
        "connectionCount": 12
      },
      "metrics": {
        "centrality": 0.85,
        "pageRank": 0.12,
        "clustering": 0.67
      }
    },
    {
      "id": 2,
      "name": "Neural Networks",
      "type": "concept",
      "properties": {
        "description": "Computing systems inspired by biological neural networks",
        "difficulty": "advanced",
        "documentCount": 18,
        "connectionCount": 8
      }
    }
  ],
  "edges": [
    {
      "source": 1,
      "target": 2,
      "type": "prerequisite",
      "properties": {
        "strength": 0.89,
        "confidence": 0.92,
        "documentSupport": 15
      }
    }
  ],
  "metadata": {
    "totalNodes": 45,
    "totalEdges": 78,
    "graphDensity": 0.078,
    "averageDegree": 3.47
  }
}
```

### Generate Learning Path

**Endpoint**: `GET /api/graph/learning-path`

**Description**: Generate a personalized learning path between topics.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/graph/learning-path?from=1&to=15&difficulty=intermediate&maxSteps=8"
```

**Query Parameters**:
- `from`: Starting topic ID
- `to`: Target topic ID
- `difficulty`: Difficulty level (beginner, intermediate, advanced)
- `maxSteps`: Maximum steps in path
- `userLevel`: User's current level
- `preferences`: Learning preferences

**Response**:
```json
{
  "path": [
    {
      "topicId": 1,
      "name": "Machine Learning",
      "order": 1,
      "estimatedTime": "2 weeks",
      "difficulty": "intermediate",
      "prerequisites": [],
      "resources": [
        {
          "documentId": 123,
          "title": "Introduction to ML",
          "type": "pdf",
          "relevance": 0.95
        }
      ]
    },
    {
      "topicId": 5,
      "name": "Supervised Learning",
      "order": 2,
      "estimatedTime": "1 week",
      "difficulty": "intermediate",
      "prerequisites": [1],
      "resources": [
        {
          "documentId": 124,
          "title": "Supervised Learning Algorithms",
          "type": "pdf",
          "relevance": 0.88
        }
      ]
    }
  ],
  "pathMetrics": {
    "totalSteps": 6,
    "estimatedDuration": "8 weeks",
    "difficultyProgression": "smooth",
    "confidence": 0.87,
    "alternativePaths": 3
  },
  "recommendations": [
    "Consider reviewing linear algebra before starting",
    "Practice with coding exercises for each topic"
  ]
}
```

### Create Topic Relationship

**Endpoint**: `POST /api/graph/relationships`

**Description**: Create or update relationships between topics.

**Request**:
```bash
curl -X POST http://localhost:3001/api/graph/relationships \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "sourceTopicId": 1,
    "targetTopicId": 2,
    "relationshipType": "prerequisite",
    "strength": 0.85,
    "confidence": 0.90,
    "evidence": [
      {
        "documentId": 123,
        "pageNumber": 5,
        "context": "Understanding ML is essential before neural networks"
      }
    ]
  }'
```

**Response**:
```json
{
  "success": true,
  "relationshipId": 456,
  "sourceTopicId": 1,
  "targetTopicId": 2,
  "relationshipType": "prerequisite",
  "strength": 0.85,
  "confidence": 0.90,
  "createdAt": "2025-11-03T10:00:00Z"
}
```

## System Health API

### System Health Check

**Endpoint**: `GET /api/health`

**Description**: Comprehensive system health check including all services.

**Request**:
```bash
curl http://localhost:3001/api/health
```

**Response**:
```json
{
  "status": "healthy",
  "timestamp": "2025-11-03T10:00:00Z",
  "services": {
    "backend": {
      "status": "healthy",
      "uptime": "2h 15m",
      "memory": "245 MB",
      "cpu": "12%"
    },
    "pdfService": {
      "status": "healthy",
      "url": "http://localhost:8000",
      "responseTime": "45ms",
      "modelsLoaded": ["embedding", "document"]
    },
    "databases": {
      "postgresql": {
        "status": "healthy",
        "connections": "5/20",
        "responseTime": "2ms"
      },
      "neo4j": {
        "status": "healthy",
        "nodes": 1250,
        "relationships": 3400
      },
      "redis": {
        "status": "healthy",
        "memory": "15 MB",
        "keys": 450
      }
    }
  },
  "metrics": {
    "documentsProcessed": 1250,
    "searchQueries": 5600,
    "batchJobs": 45,
    "averageResponseTime": "125ms"
  }
}
```

### Service-Specific Health

**Endpoint**: `GET /api/health/services`

**Description**: Get health status of individual services.

**Request**:
```bash
curl http://localhost:3001/api/health/services
```

**Response**:
```json
{
  "services": [
    {
      "name": "DocumentService",
      "status": "healthy",
      "lastCheck": "2025-11-03T10:00:00Z",
      "metrics": {
        "activeProcesses": 2,
        "queuedDocuments": 5,
        "processingRate": "15 docs/hour"
      }
    },
    {
      "name": "PythonServiceClient",
      "status": "healthy",
      "connectionPool": {
        "active": 3,
        "idle": 7,
        "total": 10
      }
    },
    {
      "name": "BatchProcessingService",
      "status": "healthy",
      "activeBatches": 2,
      "queuedBatches": 1
    }
  ]
}
```

### System Metrics

**Endpoint**: `GET /api/metrics`

**Description**: Get detailed system metrics and performance data.

**Request**:
```bash
curl -H "Authorization: Bearer <token>" \
  http://localhost:3001/api/metrics
```

**Response**:
```json
{
  "timestamp": "2025-11-03T10:00:00Z",
  "system": {
    "uptime": "2h 15m 30s",
    "memory": {
      "used": "2.1 GB",
      "total": "16 GB",
      "percentage": 13.1
    },
    "cpu": {
      "usage": "15%",
      "cores": 8
    },
    "disk": {
      "used": "45 GB",
      "total": "500 GB",
      "percentage": 9.0
    }
  },
  "application": {
    "requests": {
      "total": 15600,
      "perMinute": 45,
      "averageResponseTime": "125ms"
    },
    "documents": {
      "total": 1250,
      "processed": 1200,
      "failed": 15,
      "processing": 35
    },
    "search": {
      "queries": 5600,
      "averageTime": "85ms",
      "cacheHitRate": "78%"
    },
    "batch": {
      "totalJobs": 45,
      "completed": 40,
      "active": 3,
      "failed": 2
    }
  },
  "performance": {
    "responseTime": {
      "p50": "95ms",
      "p95": "250ms",
      "p99": "500ms"
    },
    "throughput": {
      "documentsPerHour": 150,
      "searchesPerMinute": 85,
      "batchesPerDay": 12
    }
  }
}
```

## Error Handling

### Error Response Format

All API endpoints return errors in a consistent format:

```json
{
  "success": false,
  "error": {
    "code": "DOCUMENT_NOT_FOUND",
    "message": "Document with ID 123 not found",
    "details": {
      "documentId": 123,
      "timestamp": "2025-11-03T10:00:00Z"
    }
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `INVALID_REQUEST` | 400 | Invalid request parameters |
| `UNAUTHORIZED` | 401 | Authentication required |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `DOCUMENT_NOT_FOUND` | 404 | Document not found |
| `FILE_TOO_LARGE` | 413 | File exceeds size limit |
| `UNSUPPORTED_FORMAT` | 415 | Unsupported file format |
| `PROCESSING_FAILED` | 422 | Document processing failed |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `SERVICE_UNAVAILABLE` | 503 | PDF service unavailable |
| `INTERNAL_ERROR` | 500 | Internal server error |

### Rate Limiting

API requests are rate limited to prevent abuse:

- **Authenticated users**: 1000 requests/hour
- **Document uploads**: 50 uploads/hour
- **Batch processing**: 10 batches/hour
- **Search queries**: 500 queries/hour

Rate limit headers are included in responses:
```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 995
X-RateLimit-Reset: 1699027200
```

## SDK and Integration Examples

### Node.js Integration

```javascript
const axios = require('axios');

class EducationAssistantClient {
  constructor(baseURL, token) {
    this.client = axios.create({
      baseURL,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
  }

  async uploadDocument(filePath, options = {}) {
    const FormData = require('form-data');
    const fs = require('fs');
    
    const form = new FormData();
    form.append('file', fs.createReadStream(filePath));
    form.append('options', JSON.stringify(options));
    
    const response = await this.client.post('/documents/upload', form, {
      headers: form.getHeaders()
    });
    
    return response.data;
  }

  async searchDocuments(query, options = {}) {
    const response = await this.client.post('/search', {
      query,
      options
    });
    
    return response.data;
  }

  async createBatch(filePaths, options = {}) {
    const response = await this.client.post('/documents/batch', {
      filePaths,
      options
    });
    
    return response.data;
  }
}

// Usage
const client = new EducationAssistantClient('http://localhost:3001/api', 'your-token');

// Upload document
const result = await client.uploadDocument('./document.pdf', {
  extract_tables: true,
  extract_images: true
});

// Search documents
const searchResults = await client.searchDocuments('machine learning', {
  limit: 10,
  minSimilarity: 0.8
});

// Create batch job
const batch = await client.createBatch([
  './doc1.pdf',
  './doc2.pdf'
], {
  priority: 'high',
  notifyOnComplete: true
});
```

### Python Integration

```python
import requests
import json
from pathlib import Path

class EducationAssistantClient:
    def __init__(self, base_url, token):
        self.base_url = base_url
        self.headers = {
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json'
        }
    
    def upload_document(self, file_path, options=None):
        url = f"{self.base_url}/documents/upload"
        
        with open(file_path, 'rb') as f:
            files = {'file': f}
            data = {'options': json.dumps(options or {})}
            
            # Remove Content-Type for multipart
            headers = {k: v for k, v in self.headers.items() 
                      if k != 'Content-Type'}
            
            response = requests.post(url, files=files, data=data, headers=headers)
            response.raise_for_status()
            return response.json()
    
    def search_documents(self, query, options=None):
        url = f"{self.base_url}/search"
        data = {
            'query': query,
            'options': options or {}
        }
        
        response = requests.post(url, json=data, headers=self.headers)
        response.raise_for_status()
        return response.json()
    
    def get_document(self, document_id):
        url = f"{self.base_url}/documents/{document_id}"
        
        response = requests.get(url, headers=self.headers)
        response.raise_for_status()
        return response.json()

# Usage
client = EducationAssistantClient('http://localhost:3001/api', 'your-token')

# Upload document
result = client.upload_document('./document.pdf', {
    'extract_tables': True,
    'extract_images': True,
    'generate_embeddings': True
})

print(f"Document uploaded: {result['documentId']}")

# Search documents
search_results = client.search_documents('neural networks', {
    'limit': 5,
    'minSimilarity': 0.8
})

print(f"Found {len(search_results['results'])} documents")
```

## WebSocket API (Real-time Updates)

### Connect to WebSocket

```javascript
const WebSocket = require('ws');

const ws = new WebSocket('ws://localhost:3001/ws', {
  headers: {
    'Authorization': 'Bearer your-token'
  }
});

ws.on('open', () => {
  console.log('Connected to WebSocket');
  
  // Subscribe to document processing updates
  ws.send(JSON.stringify({
    type: 'subscribe',
    channel: 'document-processing',
    documentId: 123
  }));
});

ws.on('message', (data) => {
  const message = JSON.parse(data);
  
  switch (message.type) {
    case 'document-processing-update':
      console.log(`Document ${message.documentId}: ${message.status}`);
      break;
    case 'batch-progress':
      console.log(`Batch ${message.batchId}: ${message.progress}%`);
      break;
  }
});
```

### WebSocket Events

- `document-processing-update`: Document processing status changes
- `batch-progress`: Batch processing progress updates
- `search-results`: Real-time search result updates
- `system-alert`: System health alerts

---

**Last Updated**: November 3, 2025  
**API Version**: 2.0.0  
**Documentation Version**: 2.0.0