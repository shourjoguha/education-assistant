# Document Processing System

## Overview

The Education Assistant now includes a comprehensive document processing system that automatically scans, processes, and embeds documents from the `document repo/` folder into a vector database for intelligent search and knowledge graph integration.

## Features

- 🔍 **Automatic Document Scanning** - Watches the document repository for new/changed files
- 📄 **Multi-Format Support** - PDF, DOC, DOCX, MD, TXT files
- 🧠 **AI-Powered Embeddings** - Uses OpenAI embeddings for semantic search
- 🗄️ **Vector Database** - pgvector extension for PostgreSQL
- 🖼️ **Image Extraction** - Extracts and stores images from documents
- 📊 **Metadata Tracking** - Prevents duplicate processing and tracks changes
- 🔗 **Knowledge Graph Integration** - Automatically links documents to topics
- 🔍 **Semantic Search** - Vector similarity search across all documents

## Architecture

```
document repo/ → File Watcher → Document Processor → Vector DB (pgvector)
                                        ↓
                                 Metadata Store (PostgreSQL)
                                        ↓
                                 Knowledge Graph (Neo4j)
```

## Setup Instructions

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Configure OpenAI API Key

Edit `backend/.env` and add your OpenAI API key:

```env
OPENAI_API_KEY=sk-your-actual-openai-api-key-here
```

### 3. Start the Database Services

```bash
npm run docker:up
```

This starts:
- PostgreSQL with pgvector extension
- Neo4j for knowledge graphs
- Redis for caching

### 4. Start the Application

```bash
npm run dev
```

The document processing system will automatically start watching the `document repo/` folder.

## Usage

### Adding Documents

1. Place any PDF, DOC, DOCX, MD, or TXT files in the `document repo/` folder
2. The system will automatically detect and process them
3. Processing includes:
   - Text extraction
   - Content chunking
   - Vector embedding generation
   - Topic extraction and linking
   - Image extraction (where applicable)

### Managing Documents

Visit `http://localhost:3000/documents` to:

- View all processed documents
- Check processing status
- Search documents using semantic search
- View document details and chunks
- Reprocess documents
- Start/stop the file watcher

### API Endpoints

- `GET /api/documents` - List all documents
- `GET /api/documents/:id` - Get document details
- `POST /api/documents/search` - Semantic search
- `POST /api/documents/start-watching` - Start file watcher
- `POST /api/documents/stop-watching` - Stop file watcher
- `POST /api/documents/scan` - Manual repository scan
- `POST /api/documents/:id/reprocess` - Reprocess document
- `DELETE /api/documents/:id` - Delete document

## Database Schema

### Documents Table
- Stores document metadata, file info, and processing status
- Tracks file hashes for change detection

### Document Chunks Table
- Stores text chunks with vector embeddings
- Optimized for similarity search with pgvector indexes

### Document Assets Table
- Stores extracted images and other assets
- Links to blob storage locations

### Document Topics Table
- Links documents to knowledge graph topics
- Includes relevance and confidence scores

## File Processing Details

### Supported Formats

| Format | Extension | Features |
|--------|-----------|----------|
| PDF | .pdf | Text extraction, metadata |
| Word | .doc, .docx | Text extraction |
| Markdown | .md | Text + HTML rendering |
| Text | .txt | Plain text processing |

### Content Chunking

- Documents are split into chunks of ~1000 characters
- 200-character overlap between chunks for context
- Each chunk gets its own vector embedding
- Preserves document structure and metadata

### Vector Embeddings

- Uses OpenAI's `text-embedding-ada-002` model
- 1536-dimensional vectors
- Stored in PostgreSQL with pgvector extension
- Optimized with IVFFlat indexes for fast similarity search

## Troubleshooting

### Common Issues

1. **OpenAI API Key Not Set**
   - Error: "Document processing disabled - OpenAI API key not configured"
   - Solution: Set `OPENAI_API_KEY` in `backend/.env`

2. **pgvector Extension Missing**
   - Error: "extension 'vector' does not exist"
   - Solution: Ensure using `ankane/pgvector` Docker image

3. **File Permission Issues**
   - Error: "EACCES: permission denied"
   - Solution: Check file permissions in `document repo/` folder

4. **Large File Processing**
   - Error: "File too large" or timeout errors
   - Solution: Adjust `CHUNK_SIZE` and processing timeouts in `.env`

### Monitoring

Check processing status:
- Visit `/documents` page in the frontend
- Check server logs for processing messages
- Use `GET /api/documents/status/processing` endpoint

## Performance Considerations

- **Embedding Generation**: ~1-2 seconds per chunk (OpenAI API)
- **Vector Search**: Sub-second for most queries with proper indexing
- **File Watching**: Minimal CPU overhead, processes files on-demand
- **Storage**: ~2KB per chunk for embeddings

## Future Enhancements

- [ ] OCR for image-based PDFs
- [ ] Support for more file formats (EPUB, RTF)
- [ ] Batch processing optimization
- [ ] Custom embedding models
- [ ] Advanced topic extraction with NLP
- [ ] Document similarity clustering
- [ ] Multi-language support

## Security Notes

- OpenAI API key should be kept secure
- Document content is sent to OpenAI for embedding generation
- Consider data privacy implications for sensitive documents
- Use environment variables for all sensitive configuration