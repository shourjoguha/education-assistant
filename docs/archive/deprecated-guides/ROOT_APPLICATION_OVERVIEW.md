# Education Assistant - Application Overview

## High-Level Architecture

The Education Assistant is a full-stack application that creates personalized learning experiences through interactive knowledge graphs. It combines content scraping, graph visualization, and AI-powered recommendations to help users navigate educational content.

## [READ before remainder] - Future Development Required 

- Better model selection for both embedding and crawiling, current model does not perform well on PDF example provided. 
- Authentication service is created but nor fully deployed, would need integration with google login or the likes 
- Learning path generation is only conceptual at the moment. this would need multiple sources to be ingested through the 'document repo' folder. currently limited to 100MB per run - what the database layer can digest in content 
- will need some integration with websearch, though plan to limit this to only certain websites for specific topics
- some orgnisation is chunky at the moment. i.e  backend>src>services .. the files here could be well nested. 
I've left them as is for fear of breakdown. but cleaned up a large part 
- TESTS are stored directly under the 'backend' folder. not under the src folder (this is just remnant)
- There are some one time use / debugging files in the main directory that I've kept as is for fear of breakdown. 

## System Components

### 1. Frontend (React Application)
```
frontend/
├── components/
│   ├── common/          # Shared UI components
│   ├── graph/           # D3.js knowledge graph visualization
│   └── layout/          # Application layout
├── pages/
│   ├── admin/           # Administrative interface
│   ├── documents/       # Document management
│   ├── search/          # Search functionalityInt
│   └── topic/           # Topic detail views
└── services/            # API communication layer
```

**Key Responsibilities:**
- Interactive knowledge graph visualization using D3.js
- User interface for content discovery and navigation
- Real-time search and filtering
- Progress tracking and learning path visualization

### 2. Backend (Node.js/Express API)
```
backend/src/
├── controllers/         # Request handlers
├── services/           # Business logic layer
│   ├── core/           # Core services (Search, Content)
│   └── infrastructure/ # System services (Caching, Monitoring)
├── repositories/       # Data access layer
├── models/             # Data models and schemas
├── routes/             # API endpoints
├── middleware/         # Authentication, validation, monitoring
└── config/             # Database and service configuration
```

**Key Responsibilities:**
- RESTful API for frontend communication
- Content scraping and processing
- Knowledge graph operations
- User authentication and authorization
- Performance monitoring and caching

### 3. Database Layer (Multi-Database Architecture)

#### Neo4j (Graph Database)
- Stores topic relationships and knowledge graph structure
- Enables complex graph queries for learning path generation
- Handles prerequisite mapping and topic dependencies

#### PostgreSQL (Relational Database)
- User data, authentication, and session management
- Document metadata and content storage
- Analytics and progress tracking

#### Redis (Caching Layer)
- Session management and user state
- Query result caching
- Rate limiting and performance optimization

## Application Flow

### 1. Content Ingestion Flow
```
External Content Sources
    ↓
Google Docs Crawler / Web Scraper
    ↓
Content Processing Service
    ↓
Topic Extraction & NLP Analysis
    ↓
Knowledge Graph Construction (Neo4j)
    ↓
Metadata Storage (PostgreSQL)
```

### 2. User Learning Flow
```
User Query/Search
    ↓
Search Service (with caching)
    ↓
Knowledge Graph Query (Neo4j)
    ↓
Learning Path Generation
    ↓
Content Recommendation
    ↓
Interactive Graph Visualization (D3.js)
    ↓
Progress Tracking (PostgreSQL)
```

### 3. API Request Flow
```
Frontend Request
    ↓
Express Router
    ↓
Authentication Middleware
    ↓
Rate Limiting Middleware
    ↓
Controller Layer
    ↓
Service Layer (Business Logic)
    ↓
Repository Layer (Data Access)
    ↓
Database Operations
    ↓
Response with Caching
```

## Core Services

### Knowledge Graph Service
- **Purpose**: Manages topic relationships and learning paths
- **Key Functions**:
  - Graph traversal for prerequisite discovery
  - Learning path optimization
  - Topic similarity calculations
  - Recommendation algorithms

### Content Service
- **Purpose**: Handles content ingestion and processing
- **Key Functions**:
  - Web scraping and document parsing
  - Content categorization and tagging
  - Duplicate detection and merging
  - Content quality assessment

### Search Service
- **Purpose**: Provides intelligent search capabilities
- **Key Functions**:
  - Full-text search across content
  - Graph-based topic discovery
  - Personalized search results
  - Search analytics and optimization

### Google Docs Crawler
- **Purpose**: Integrates external educational content
- **Key Functions**:
  - Automated content discovery
  - Document parsing and extraction
  - Metadata enrichment
  - Scheduled content updates

## Data Models

### Core Entities
- **Topic**: Represents learning concepts with relationships
- **Content**: Educational materials linked to topics
- **User**: Learner profiles with progress tracking
- **Document**: Source materials and resources
- **LearningPath**: Personalized learning sequences
- **Analytics**: Usage patterns and performance metrics

### Relationship Types
- **Prerequisites**: Topic dependencies
- **Similarities**: Related concepts
- **Progressions**: Learning sequences
- **Associations**: Contextual connections

## Infrastructure Components

### Monitoring & Performance
- **DatabasePerformanceService**: Query optimization and monitoring
- **ConnectionMonitorService**: Database connection health
- **GarbageCollectionMonitor**: Memory management
- **ResourceManagerService**: System resource tracking

### Caching Strategy
- **Redis**: Session and query result caching
- **CacheService**: Intelligent cache management
- **Performance Optimization**: Reduced database load

### Migration & Deployment
- **MigrationService**: Database schema evolution
- **Docker Compose**: Development environment
- **Health Checks**: System monitoring
- **Feature Flags**: Gradual feature rollout

## Key Features

1. **Interactive Knowledge Graphs**: Visual representation of topic relationships
2. **Personalized Learning Paths**: AI-generated learning sequences
3. **Content Integration**: Multi-source content aggregation
4. **Progress Tracking**: Learning analytics and insights
5. **Intelligent Search**: Graph-enhanced search capabilities
6. **Real-time Updates**: Dynamic content and relationship updates

## Technology Integration

- **Frontend**: React + Material-UI + D3.js for rich user experience
- **Backend**: Node.js + Express for scalable API services
- **Databases**: Neo4j for graphs, PostgreSQL for relational data, Redis for caching
- **Processing**: Natural language processing for content analysis
- **Infrastructure**: Docker for development, monitoring for production

This architecture enables the Education Assistant to provide personalized, graph-based learning experiences while maintaining performance and scalability.


