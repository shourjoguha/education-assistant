# Design Document

## Overview

This design document outlines the architectural refactoring of the Education Assistant codebase to address current organizational and structural issues. The refactoring will implement a layered architecture with proper separation of concerns, dependency injection, and standardized patterns while maintaining backward compatibility and existing functionality.

## Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Presentation Layer                        │
├─────────────────────────────────────────────────────────────┤
│  Controllers  │  Middleware  │  Route Handlers  │  Validators │
├─────────────────────────────────────────────────────────────┤
│                    Business Logic Layer                      │
├─────────────────────────────────────────────────────────────┤
│   Services    │   Domain     │   Use Cases     │   Events    │
├─────────────────────────────────────────────────────────────┤
│                    Data Access Layer                         │
├─────────────────────────────────────────────────────────────┤
│ Repositories  │   Models     │   Migrations    │   Queries   │
├─────────────────────────────────────────────────────────────┤
│                    Infrastructure Layer                      │
├─────────────────────────────────────────────────────────────┤
│  Database     │   Cache      │   File System   │   External  │
│  Connections  │   Redis      │   Storage       │   APIs      │
└─────────────────────────────────────────────────────────────┘
```

### Directory Structure Redesign

```
backend/src/
├── config/                     # Configuration management
│   ├── database.js            # Database configuration
│   ├── cache.js               # Cache configuration  
│   ├── environment.js         # Environment validation
│   └── index.js               # Configuration aggregator
├── controllers/               # HTTP request handlers
│   ├── base/                  # Base controller classes
│   ├── admin/                 # Admin-specific controllers
│   ├── content/               # Content management controllers
│   ├── graph/                 # Knowledge graph controllers
│   └── documents/             # Document processing controllers
├── services/                  # Business logic services
│   ├── core/                  # Core business services
│   │   ├── KnowledgeGraphService.js
│   │   ├── ContentService.js
│   │   ├── DocumentService.js
│   │   └── SearchService.js
│   ├── external/              # External API integrations
│   │   ├── OpenAIService.js
│   │   └── GoogleDocsService.js
│   └── infrastructure/        # Infrastructure services
│       ├── CacheService.js
│       ├── FileService.js
│       └── NotificationService.js
├── repositories/              # Data access layer
│   ├── base/                  # Base repository classes
│   ├── TopicRepository.js
│   ├── ContentRepository.js
│   ├── DocumentRepository.js
│   └── UserRepository.js
├── models/                    # Domain models and entities
│   ├── base/                  # Base model classes
│   ├── Topic.js
│   ├── Content.js
│   ├── Document.js
│   └── User.js
├── middleware/                # Express middleware
│   ├── authentication.js
│   ├── validation.js
│   ├── errorHandler.js
│   └── logging.js
├── utils/                     # Utility functions
│   ├── validation/            # Validation schemas
│   ├── helpers/               # Helper functions
│   ├── constants/             # Application constants
│   └── errors/                # Custom error classes
├── migrations/                # Database migrations
├── seeds/                     # Database seed data
└── tests/                     # Test files
    ├── unit/                  # Unit tests
    ├── integration/           # Integration tests
    └── fixtures/              # Test fixtures
```

## Components and Interfaces

### 1. Configuration Management System

**ConfigurationService**
```javascript
class ConfigurationService {
  constructor() {
    this.config = this.loadConfiguration();
    this.validateConfiguration();
  }
  
  get(key, defaultValue = null) { /* ... */ }
  getDatabase() { /* ... */ }
  getCache() { /* ... */ }
  getOpenAI() { /* ... */ }
}
```

**Environment Validation**
- Validates all required environment variables at startup
- Provides type-safe configuration objects
- Supports environment-specific overrides
- Implements configuration hot-reloading for development

### 2. Dependency Injection Container

**DIContainer**
```javascript
class DIContainer {
  constructor() {
    this.services = new Map();
    this.singletons = new Map();
  }
  
  register(name, factory, options = {}) { /* ... */ }
  resolve(name) { /* ... */ }
  createScope() { /* ... */ }
}
```

**Service Registration**
- Automatic service discovery and registration
- Lifecycle management (singleton, transient, scoped)
- Circular dependency detection and resolution
- Interface-based dependency injection

### 3. Base Controller Architecture

**BaseController**
```javascript
class BaseController {
  constructor(logger, validator) {
    this.logger = logger;
    this.validator = validator;
  }
  
  async handleRequest(req, res, next, handler) { /* ... */ }
  validateInput(schema, data) { /* ... */ }
  formatResponse(data, meta = {}) { /* ... */ }
  handleError(error, req, res) { /* ... */ }
}
```

**Controller Features**
- Standardized request/response handling
- Automatic input validation using Joi schemas
- Consistent error response formatting
- Request logging and performance monitoring
- Authentication and authorization middleware integration

### 4. Service Layer Redesign

**Core Services Architecture**
```javascript
// Base Service Class
class BaseService {
  constructor(logger, config, eventEmitter) {
    this.logger = logger;
    this.config = config;
    this.events = eventEmitter;
  }
  
  async execute(operation, ...args) { /* ... */ }
  emitEvent(eventName, data) { /* ... */ }
  handleError(error, context) { /* ... */ }
}

// Knowledge Graph Service (Consolidated)
class KnowledgeGraphService extends BaseService {
  constructor(topicRepo, contentRepo, cacheService, logger, config) {
    super(logger, config);
    this.topicRepo = topicRepo;
    this.contentRepo = contentRepo;
    this.cache = cacheService;
  }
  
  async generateLearningPath(from, to, options) { /* ... */ }
  async getRecommendations(topic, options) { /* ... */ }
  async analyzeGraph() { /* ... */ }
  async findSimilarTopics(topic, algorithm) { /* ... */ }
}
```

**Service Consolidation Strategy**
- Merge `knowledgeGraphService.js` and `graphService.js` into single `KnowledgeGraphService`
- Consolidate document processing logic from multiple files
- Create unified `ContentService` for all content-related operations
- Implement `SearchService` for all search functionality

### 5. Repository Pattern Implementation

**Base Repository**
```javascript
class BaseRepository {
  constructor(db, logger, cache) {
    this.db = db;
    this.logger = logger;
    this.cache = cache;
  }
  
  async findById(id) { /* ... */ }
  async findBy(criteria) { /* ... */ }
  async create(entity) { /* ... */ }
  async update(id, data) { /* ... */ }
  async delete(id) { /* ... */ }
  async transaction(callback) { /* ... */ }
}

// Specific Repository Implementation
class TopicRepository extends BaseRepository {
  async findByCategory(category) { /* ... */ }
  async findRelated(topicId, depth) { /* ... */ }
  async createWithRelationships(topic, relationships) { /* ... */ }
}
```

**Repository Features**
- Consistent CRUD operations across all entities
- Transaction management and rollback support
- Caching integration with automatic invalidation
- Query optimization and performance monitoring
- Database-agnostic interface design

### 6. Model Layer Design

**Domain Models**
```javascript
class Topic {
  constructor(data) {
    this.id = data.id;
    this.name = data.name;
    this.category = data.category;
    this.difficulty = data.difficulty;
    this.description = data.description;
    this.relationships = data.relationships || [];
  }
  
  validate() { /* ... */ }
  toJSON() { /* ... */ }
  addRelationship(topic, type, strength) { /* ... */ }
  calculateDifficulty() { /* ... */ }
}
```

**Model Features**
- Rich domain models with business logic
- Validation rules and constraints
- Relationship management
- Serialization and deserialization
- Event emission for state changes

## Data Models

### Database Schema Improvements

**Topics Table Enhancement**
```sql
CREATE TABLE topics (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  slug VARCHAR(255) NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL,
  difficulty_level INTEGER CHECK (difficulty_level BETWEEN 1 AND 5),
  description TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by INTEGER REFERENCES users(id),
  status VARCHAR(20) DEFAULT 'active'
);

CREATE INDEX idx_topics_category ON topics(category);
CREATE INDEX idx_topics_difficulty ON topics(difficulty_level);
CREATE INDEX idx_topics_status ON topics(status);
CREATE INDEX idx_topics_metadata ON topics USING GIN(metadata);
```

**Content Sources Normalization**
```sql
CREATE TABLE content_sources (
  id SERIAL PRIMARY KEY,
  url VARCHAR(2048) NOT NULL UNIQUE,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  content_type VARCHAR(50) NOT NULL,
  difficulty_level INTEGER CHECK (difficulty_level BETWEEN 1 AND 5),
  language VARCHAR(10) DEFAULT 'en',
  metadata JSONB DEFAULT '{}',
  content_hash VARCHAR(64) NOT NULL,
  scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  status VARCHAR(20) DEFAULT 'active'
);
```

**Relationship Management**
```sql
CREATE TABLE topic_relationships (
  id SERIAL PRIMARY KEY,
  source_topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  target_topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  relationship_type VARCHAR(50) NOT NULL,
  strength DECIMAL(3,2) DEFAULT 0.5 CHECK (strength BETWEEN 0 AND 1),
  confidence DECIMAL(3,2) DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by INTEGER REFERENCES users(id),
  UNIQUE(source_topic_id, target_topic_id, relationship_type)
);
```

## Error Handling

### Error Classification System

**Custom Error Classes**
```javascript
class AppError extends Error {
  constructor(message, statusCode, code, details = {}) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, details) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

class NotFoundError extends AppError {
  constructor(resource, id) {
    super(`${resource} with id ${id} not found`, 404, 'NOT_FOUND');
  }
}

class DatabaseError extends AppError {
  constructor(message, originalError) {
    super(message, 500, 'DATABASE_ERROR', { originalError: originalError.message });
  }
}
```

**Error Handling Middleware**
```javascript
class ErrorHandler {
  static handle(error, req, res, next) {
    const logger = req.container.resolve('logger');
    
    // Log error with context
    logger.error('Request error', {
      error: error.message,
      stack: error.stack,
      url: req.url,
      method: req.method,
      userId: req.user?.id,
      requestId: req.id
    });
    
    // Handle different error types
    if (error instanceof ValidationError) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        message: error.message,
        details: error.details
      });
    }
    
    // ... other error type handlers
  }
}
```

## Testing Strategy

### Testing Architecture

**Unit Testing Framework**
- Jest for test runner and assertions
- Sinon for mocking and stubbing
- Factory pattern for test data generation
- Isolated testing with dependency injection

**Integration Testing**
- Supertest for API endpoint testing
- Test database with Docker containers
- Database transaction rollback for test isolation
- Real external service mocking

**Test Organization**
```
tests/
├── unit/
│   ├── services/
│   ├── repositories/
│   ├── models/
│   └── utils/
├── integration/
│   ├── api/
│   ├── database/
│   └── external/
├── fixtures/
│   ├── data/
│   └── mocks/
└── helpers/
    ├── testSetup.js
    ├── factories.js
    └── assertions.js
```

### Performance Considerations

**Memory Management**
- Connection pooling with proper limits
- Streaming for large file operations
- Garbage collection monitoring
- Memory leak detection in tests

**Caching Strategy**
- Multi-level caching (Redis + in-memory)
- Cache invalidation patterns
- Cache warming strategies
- Performance monitoring and metrics

**Database Optimization**
- Query optimization and indexing
- Connection pool management
- Transaction scope minimization
- Prepared statement usage

## Migration Strategy

### Phase 1: Infrastructure Setup
1. Implement configuration management system
2. Set up dependency injection container
3. Create base classes and interfaces
4. Establish testing framework

### Phase 2: Service Layer Refactoring
1. Consolidate duplicate services
2. Implement repository pattern
3. Create standardized error handling
4. Add comprehensive logging

### Phase 3: Controller Implementation
1. Create controller base classes
2. Implement input validation
3. Standardize response formatting
4. Add middleware integration

### Phase 4: Data Layer Improvements
1. Implement domain models
2. Add database migrations
3. Optimize queries and indexes
4. Enhance caching layer

### Phase 5: Testing and Documentation
1. Add comprehensive test coverage
2. Performance testing and optimization
3. API documentation updates
4. Deployment and monitoring setup

Each phase will maintain backward compatibility and can be deployed independently to minimize risk and enable continuous delivery.