# Document Processing System - Setup Guide

## 🚀 Quick Start

### Prerequisites
- Node.js (v18+)
- Docker and Docker Compose
- OpenAI API Key

### 1. Install Dependencies

```bash
# Install root dependencies
npm install

# Install backend and frontend dependencies
npm run install:all
```

### 2. Configure Environment

Edit `backend/.env` and set your OpenAI API key:

```env
OPENAI_API_KEY=sk-your-actual-openai-api-key-here
```

### 3. Start Database Services

```bash
# Start PostgreSQL (with pgvector), Neo4j, and Redis
npm run docker:up
```

Wait for databases to be ready (about 30 seconds).

### 4. Start the Application

```bash
# Start both backend and frontend
npm run dev
```

The system will automatically:
- Connect to databases
- Initialize document processing
- Start watching the `document repo/` folder
- Begin processing any existing documents

### 5. Access the Application

- **Frontend**: http://localhost:3000
- **Document Management**: http://localhost:3000/documents
- **API**: http://localhost:3001/api
- **Neo4j Browser**: http://localhost:7474 (neo4j/education123)

## 📁 Adding Documents

1. Place any supported files in the `document repo/` folder:
   - PDF files (.pdf)
   - Word documents (.doc, .docx)
   - Markdown files (.md)
   - Text files (.txt)

2. The system will automatically:
   - Detect new/changed files
   - Extract text content
   - Generate vector embeddings
   - Store in the database
   - Link to relevant topics

## 🔍 Using the System

### Document Management Interface

Visit http://localhost:3000/documents to:

- **View Documents**: See all processed documents with status
- **Search**: Perform semantic search across all content
- **Monitor**: Check processing status and statistics
- **Control**: Start/stop file watching, reprocess documents

### API Usage

```bash
# Search documents
curl -X POST http://localhost:3001/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{"query": "machine learning algorithms", "limit": 5}'

# Get all documents
curl http://localhost:3001/api/documents

# Get document details
curl http://localhost:3001/api/documents/1
```

## 🧪 Testing the System

### 1. Run Tests

```bash
cd backend
npm test
```

### 2. Test with Sample Document

The system comes with a sample PDF (`design-patterns-en.pdf`) in the document repo. After starting the system, you should see it being processed in the logs and document management interface.

### 3. Test Search

Try searching for terms like:
- "design patterns"
- "software architecture"
- "object oriented"

## 🔧 Configuration Options

### Environment Variables (backend/.env)

```env
# Document Processing
DOCUMENT_REPO_PATH=../document repo    # Path to document folder
BLOB_STORAGE_PATH=./storage/blobs      # Path for storing images
CHUNK_SIZE=1000                        # Text chunk size for embeddings
CHUNK_OVERLAP=200                      # Overlap between chunks

# OpenAI Configuration
OPENAI_API_KEY=your_key_here          # Required for embeddings

# Vector Database
VECTOR_DIMENSION=1536                  # OpenAI embedding dimension
```

### Supported File Types

| Format | Extensions | Features |
|--------|------------|----------|
| PDF | .pdf | Text extraction, metadata |
| Word | .doc, .docx | Text extraction |
| Markdown | .md | Text + HTML rendering |
| Text | .txt | Plain text processing |

## 📊 Monitoring and Troubleshooting

### Check System Status

1. **Backend Logs**: Watch the terminal running `npm run dev`
2. **Document Status**: Visit `/documents` page
3. **API Health**: GET `/api/health`
4. **Database**: Check Neo4j browser at http://localhost:7474

### Common Issues

#### "Document processing disabled - OpenAI API key not configured"
- **Solution**: Set `OPENAI_API_KEY` in `backend/.env`

#### "Cannot connect to database"
- **Solution**: Ensure Docker is running and databases are started with `npm run docker:up`

#### "File permission denied"
- **Solution**: Check permissions on `document repo/` folder

#### Processing stuck or slow
- **Solution**: Check OpenAI API rate limits and network connectivity

### Performance Monitoring

The system provides processing statistics:
- Documents processed per status (pending, processing, completed, failed)
- Average processing time
- Chunk and embedding counts

## 🔒 Security Considerations

- **API Keys**: Keep OpenAI API key secure, never commit to version control
- **Data Privacy**: Document content is sent to OpenAI for embedding generation
- **Network**: Consider firewall rules for database ports in production
- **Access Control**: Add authentication for production deployments

## 🚀 Production Deployment

### Environment Setup

1. **Database**: Use managed PostgreSQL with pgvector extension
2. **Storage**: Use cloud blob storage (AWS S3, Google Cloud Storage)
3. **API Keys**: Use secure secret management
4. **Monitoring**: Add application monitoring and logging
5. **Scaling**: Consider horizontal scaling for document processing

### Docker Production

```bash
# Build production images
docker build -t education-assistant-backend ./backend
docker build -t education-assistant-frontend ./frontend

# Use production docker-compose
docker-compose -f docker-compose.prod.yml up -d
```

## 📈 Next Steps

Once the system is running, you can:

1. **Add More Documents**: Drop files into `document repo/`
2. **Explore Search**: Try semantic search queries
3. **View Knowledge Graph**: See how documents link to topics
4. **Customize Processing**: Adjust chunk sizes and processing parameters
5. **Integrate**: Use the API to build custom applications

## 🆘 Getting Help

- **Logs**: Check backend console for detailed processing information
- **API Docs**: Visit http://localhost:3001/api for endpoint information
- **Database**: Use Neo4j browser to explore the knowledge graph
- **Issues**: Check the troubleshooting section above

The system is designed to be robust and self-healing. Most issues resolve automatically, but monitoring the logs will help identify any persistent problems.