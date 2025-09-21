# Education Assistant

A personalized education assistant with interactive knowledge graphs that helps users discover and navigate learning content.

## Features

- 🔗 **Knowledge Graph Visualization** - Interactive graphs showing relationships between topics
- 🌐 **Web Content Integration** - Scrape and process educational content from the web
- 🎥 **Video Integration** - Embed and navigate video content with timestamps
- 📚 **Content Discovery** - Find relevant educational resources automatically
- 📊 **Progress Tracking** - Track learning progress across topics
- 📄 **Document Processing** - Automatic processing of PDF, DOC, MD files with AI embeddings
- 🔍 **Semantic Search** - Vector-based search across all documents and content
- 🖼️ **Asset Management** - Extract and manage images and other document assets

## Technology Stack

### Backend
- **Node.js/Express** - REST API server
- **Neo4j** - Graph database for knowledge relationships
- **PostgreSQL + pgvector** - Relational data storage with vector search
- **Redis** - Caching and session management
- **OpenAI Embeddings** - AI-powered document understanding

### Frontend
- **React** - User interface
- **D3.js** - Interactive graph visualizations
- **Material-UI** - UI component library

## Prerequisites

- Node.js (v18 or higher)
- Docker and Docker Compose
- Git

## Quick Start

1. **Clone and setup the project:**
   ```bash
   git clone <repository-url>
   cd education-assistant
   npm run install:all
   ```

2. **Configure OpenAI API Key:**
   ```bash
   # Edit backend/.env and set:
   OPENAI_API_KEY=your_openai_api_key_here
   ```

3. **Start the databases:**
   ```bash
   npm run docker:up
   ```
   
   This starts:
   - Neo4j at http://localhost:7474 (user: neo4j, password: education123)
   - PostgreSQL with pgvector at localhost:5432
   - Redis at localhost:6379

4. **Start the development servers:**
   ```bash
   npm run dev
   ```
   
   This starts:
   - Backend API at http://localhost:3001
   - Frontend at http://localhost:3000
   - Document processing system (watches `document repo/` folder)

## Development

### Project Structure
```
education-assistant/
├── backend/           # Node.js API server
├── frontend/          # React application
├── docker/           # Database initialization scripts
├── document repo/     # Place documents here for processing
├── docker-compose.yml # Development databases
└── README.md
```

### Available Scripts

- `npm run dev` - Start both frontend and backend in development mode
- `npm run backend:dev` - Start only the backend server
- `npm run frontend:dev` - Start only the frontend
- `npm run docker:up` - Start development databases
- `npm run docker:down` - Stop development databases
- `npm run build` - Build frontend for production

### Database Access

- **Neo4j Browser**: http://localhost:7474
  - Username: `neo4j`
  - Password: `education123`

- **PostgreSQL**: 
  - Host: `localhost:5432`
  - Database: `education_db`
  - Username: `education_user`
  - Password: `education_pass`

## API Documentation

The backend API will be available at `http://localhost:3001` with the following endpoints:

- `GET /api/health` - Health check
- `GET /api/topics` - List all topics
- `POST /api/content/scrape` - Scrape content from URL
- `GET /api/graph/:topic` - Get knowledge graph for topic
- `GET /api/search` - Search content and topics
- `GET /api/documents` - List all processed documents
- `POST /api/documents/search` - Semantic search across documents
- `POST /api/documents/start-watching` - Start document file watcher

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

MIT License
