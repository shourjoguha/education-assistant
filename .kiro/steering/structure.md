# Project Structure

## Root Level Organization
```
education-assistant/
├── backend/              # Node.js API server
├── frontend/             # React application  
├── docker/               # Database initialization scripts
├── document repo/        # Educational documents and resources
├── docker-compose.yml    # Development database services
└── package.json          # Root package with dev scripts
```

## Backend Architecture (`/backend`)
```
backend/
├── src/
│   ├── config/           # Database connections and configuration
│   ├── controllers/      # Request handlers (empty - using services directly)
│   ├── middleware/       # Custom middleware functions
│   ├── models/           # Data models and schemas
│   ├── routes/           # API route definitions
│   ├── services/         # Business logic and core functionality
│   ├── utils/            # Helper functions and utilities
│   └── server.js         # Main application entry point
├── .env                  # Environment variables
└── package.json          # Backend dependencies
```

## Frontend Architecture (`/frontend`)
```
frontend/
├── src/
│   ├── components/       # Reusable React components
│   │   ├── common/       # Shared UI components
│   │   ├── graph/        # Knowledge graph visualization
│   │   └── layout/       # Layout components
│   ├── pages/            # Page-level components
│   │   ├── admin/        # Admin interface
│   │   ├── home/         # Landing page
│   │   ├── search/       # Search functionality
│   │   └── topic/        # Topic detail pages
│   ├── services/         # API communication layer
│   ├── hooks/            # Custom React hooks
│   ├── utils/            # Frontend utilities
│   └── App.js            # Main React application
├── public/               # Static assets
└── package.json          # Frontend dependencies
```

## Key Service Layer (`/backend/src/services`)
### Core Services (`/core`)
- `KnowledgeGraphService.js` - Core graph operations, learning paths, recommendations
- `ContentService.js` - Content management and processing
- `DocumentService.js` - Document processing and management
- `SearchService.js` - Search functionality and indexing

### Admin Services (`/admin`)
- `TopicSyncService.js` - Topic synchronization between databases
- `TopicMappingService.js` - Intelligent topic relationship mapping

### Crawling Services (`/crawling`)
- `GoogleDocsCrawler.js` - Google Docs integration and content extraction

### Infrastructure Services (`/infrastructure`)
- `CacheService.js` - Caching layer management
- `DatabasePerformanceService.js` - Database optimization
- `ResourceManagerService.js` - Resource monitoring and management

### Base Services (`/base`)
- `BaseService.js` - Base class for all services

## API Route Structure (`/backend/src/routes`)
- `/api/health` - System health checks
- `/api/topics` - Topic CRUD operations
- `/api/content` - Content scraping and management
- `/api/graph` - Knowledge graph queries
- `/api/search` - Search functionality
- `/api/admin` - Administrative functions
- `/api/knowledge` - Knowledge graph analytics
- `/api/crawler` - Web crawling operations

## Naming Conventions
- **Files**: camelCase for JavaScript files (`knowledgeGraphService.js`)
- **Components**: PascalCase for React components (`KnowledgeGraph.js`)
- **Directories**: lowercase with hyphens for multi-word (`document repo`)
- **API Routes**: kebab-case for URLs (`/api/knowledge-graph`)
- **Database**: snake_case for database entities

## Configuration Files
- `docker-compose.yml` - Database services (Neo4j, PostgreSQL, Redis)
- `backend/.env` - Backend environment variables
- Root `package.json` - Development scripts and concurrency management