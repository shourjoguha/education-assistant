# Implementation Plan

- [x] 1. Set up infrastructure foundation
  - Create configuration management system with environment validation
  - Implement dependency injection container with service registration
  - Establish base classes for controllers, services, and repositories
  - Set up comprehensive logging and error handling framework
  - _Requirements: 4.1, 4.2, 4.3, 5.1, 6.1_

- [x] 1.1 Create configuration management system
  - Write ConfigurationService class with environment validation
  - Implement type-safe configuration objects for database, cache, and external APIs
  - Add configuration hot-reloading support for development environment
  - Create configuration schema validation using Joi
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 1.2 Implement dependency injection container
  - Create DIContainer class with service registration and resolution
  - Add lifecycle management for singleton, transient, and scoped services
  - Implement circular dependency detection and resolution
  - Create service discovery and automatic registration system
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 1.3 Create base classes and interfaces
  - Implement BaseController with standardized request/response handling
  - Create BaseService with common service functionality and event emission
  - Build BaseRepository with consistent CRUD operations and caching
  - Add BaseModel with validation and serialization capabilities
  - _Requirements: 2.1, 2.2, 3.1, 7.1_

- [x] 1.4 Establish error handling and logging framework
  - Create custom error classes (AppError, ValidationError, NotFoundError, DatabaseError)
  - Implement centralized error handling middleware with proper logging
  - Add request logging with correlation IDs and performance metrics
  - Create error response standardization with user-friendly messages
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [x] 2. Refactor and consolidate service layer
  - Merge duplicate services (knowledgeGraphService.js and graphService.js)
  - Consolidate document processing logic from multiple scattered files
  - Create unified ContentService for all content-related operations
  - Implement SearchService with vector similarity and text search capabilities
  - _Requirements: 1.1, 1.2, 8.1, 8.2, 8.3_

- [x] 2.1 Consolidate knowledge graph services
  - Merge knowledgeGraphService.js and graphService.js into single KnowledgeGraphService
  - Remove duplicate functionality and standardize method signatures
  - Implement dependency injection for database and cache services
  - Add comprehensive error handling and logging to all graph operations
  - _Requirements: 1.1, 1.2, 8.1, 8.2_

- [x] 2.2 Refactor document processing services
  - Consolidate documentService.js and documentService-broken.js into single DocumentService
  - Fix memory leaks and performance issues in document processing
  - Implement proper streaming for large file operations
  - Add batch processing with configurable limits and error recovery
  - _Requirements: 1.1, 10.1, 10.2, 10.4_

- [x] 2.3 Create unified content service
  - Build ContentService that handles scraping, processing, and storage
  - Integrate with knowledge graph for automatic topic linking
  - Add content deduplication and update detection
  - Implement content quality scoring and validation
  - _Requirements: 1.1, 8.1, 8.3_

- [x] 2.4 Implement comprehensive search service
  - Create SearchService with vector similarity and full-text search
  - Integrate with document chunks and topic relationships
  - Add search result ranking and relevance scoring
  - Implement search analytics and query optimization
  - _Requirements: 1.1, 8.1_

- [x] 3. Implement repository pattern for data access
  - Create base repository with transaction management and caching
  - Implement specific repositories for Topics, Content, Documents, and Users
  - Add query optimization and prepared statement usage
  - Integrate with dependency injection container for service resolution
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 6.1_

- [x] 3.1 Create base repository infrastructure
  - Implement BaseRepository with CRUD operations and transaction support
  - Add automatic caching with invalidation patterns
  - Create query builder for complex database operations
  - Add performance monitoring and query logging
  - _Requirements: 3.1, 3.2, 3.4_

- [x] 3.2 Implement topic repository
  - Create TopicRepository with category and relationship queries
  - Add methods for finding related topics and learning paths
  - Implement topic creation with automatic relationship detection
  - Add topic analytics and usage tracking
  - _Requirements: 3.1, 3.2_

- [x] 3.3 Build content and document repositories
  - Create ContentRepository for content sources and metadata management
  - Implement DocumentRepository with chunk and embedding operations
  - Add vector similarity search methods with pgvector integration
  - Create content-topic linking and relevance scoring methods
  - _Requirements: 3.1, 3.2_

- [x] 3.4 Add user and analytics repositories
  - Create UserRepository for user management and preferences
  - Implement AnalyticsRepository for usage tracking and metrics
  - Add user learning path and progress tracking
  - Create recommendation history and feedback storage
  - _Requirements: 3.1, 3.2_

- [x] 4. Create controller layer with proper HTTP handling
  - Implement controllers for all existing API endpoints
  - Add input validation using Joi schemas for all endpoints
  - Create standardized response formatting and error handling
  - Integrate authentication and authorization middleware
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [x] 4.1 Create base controller and middleware
  - Implement BaseController with request validation and response formatting
  - Create authentication middleware with JWT token validation
  - Add rate limiting and request logging middleware
  - Implement CORS and security headers middleware
  - _Requirements: 2.1, 2.3, 2.4_

- [x] 4.2 Implement knowledge graph controllers
  - Create GraphController for learning paths and recommendations
  - Add TopicController for topic CRUD operations and relationships
  - Implement search endpoints with pagination and filtering
  - Add graph analytics and visualization endpoints
  - _Requirements: 2.1, 2.2, 2.5_

- [x] 4.3 Build content and document controllers
  - Create ContentController for scraping and content management
  - Implement DocumentController for document upload and processing
  - Add search endpoints with vector similarity and filtering
  - Create content analytics and quality metrics endpoints
  - _Requirements: 2.1, 2.2, 2.5_

- [x] 4.4 Add admin and user management controllers
  - Create AdminController for system management and monitoring
  - Implement UserController for user preferences and learning history
  - Add system health and metrics endpoints
  - Create user analytics and recommendation feedback endpoints
  - _Requirements: 2.1, 2.2, 2.5_

- [x] 5. Implement domain models with business logic
  - Create rich domain models for Topic, Content, Document, and User entities
  - Add validation rules and business constraints to models
  - Implement relationship management and state transitions
  - Add model serialization and event emission capabilities
  - _Requirements: 7.1, 7.2, 7.3_

- [x] 5.1 Create topic and relationship models
  - Implement Topic model with category and difficulty validation
  - Create TopicRelationship model with strength and confidence scoring
  - Add relationship type validation and constraint checking
  - Implement topic hierarchy and prerequisite chain validation
  - _Requirements: 7.1, 7.2_

- [x] 5.2 Build content and document models
  - Create Content model with URL validation and metadata management
  - Implement Document model with processing status and chunk management
  - Add content quality scoring and duplicate detection
  - Create document embedding and vector similarity methods
  - _Requirements: 7.1, 7.2_

- [x] 5.3 Implement user and analytics models
  - Create User model with preferences and learning history
  - Implement LearningPath model with progress tracking
  - Add recommendation feedback and rating models
  - Create analytics aggregation and reporting models
  - _Requirements: 7.1, 7.2_

- [x] 6. Add comprehensive testing infrastructure
  - Set up Jest testing framework with proper configuration
  - Create test factories and fixtures for all domain models
  - Implement unit tests for all services and repositories
  - Add integration tests for API endpoints and database operations
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

- [x] 6.1 Set up testing framework and utilities
  - Configure Jest with proper test environment and database setup
  - Create test factories for generating realistic test data
  - Implement database transaction rollback for test isolation
  - Add test utilities for mocking external services and APIs
  - _Requirements: 9.1, 9.5_

- [x] 6.2 Create unit tests for services
  - Write comprehensive unit tests for KnowledgeGraphService
  - Add unit tests for DocumentService and ContentService
  - Create tests for SearchService and all utility functions
  - Implement mocking for all external dependencies and databases
  - _Requirements: 9.1_

- [x] 6.3 Implement integration tests
  - Create integration tests for all API endpoints with Supertest
  - Add database integration tests with real database operations
  - Implement end-to-end tests for complete user workflows
  - Create performance tests for critical operations and endpoints
  - _Requirements: 9.2, 9.3, 9.4_

- [x] 6.4 Add test coverage and quality metrics
  - Configure test coverage reporting with Istanbul/NYC
  - Add code quality checks with ESLint and Prettier
  - Implement continuous integration with automated test runs
  - Create test documentation and best practices guide
  - _Requirements: 9.5_

- [x] 7. Optimize performance and resource management
  - Implement connection pooling with proper limits and monitoring
  - Add caching strategies with Redis integration and invalidation
  - Optimize database queries with indexing and query analysis
  - Implement memory management and garbage collection monitoring
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

- [x] 7.1 Implement caching and connection management
  - Create CacheService with Redis integration and fallback strategies
  - Implement database connection pooling with health monitoring
  - Add cache warming and invalidation patterns
  - Create connection leak detection and automatic cleanup
  - _Requirements: 10.1, 10.3_

- [x] 7.2 Optimize database operations
  - Add database indexes for all frequently queried columns
  - Implement query optimization and execution plan analysis
  - Create database migration scripts for schema improvements
  - Add database performance monitoring and slow query logging
  - _Requirements: 10.1, 10.2_

- [x] 7.3 Implement memory and resource optimization
  - Add streaming for large file operations and document processing
  - Implement batch processing with configurable memory limits
  - Create garbage collection monitoring and memory leak detection
  - Add resource cleanup for background processes and file operations
  - _Requirements: 10.2, 10.4, 10.5_

- [x] 8. Create migration scripts and deployment preparation
  - Write database migration scripts for schema changes
  - Create data migration scripts for existing data transformation
  - Implement backward compatibility layers for API changes
  - Add deployment scripts and environment configuration
  - _Requirements: 3.5, 4.3, 7.4_

- [x] 8.1 Create database migrations
  - Write migration scripts for new table structures and indexes
  - Create data transformation scripts for existing content
  - Add rollback scripts for safe deployment reversals
  - Implement migration testing and validation procedures
  - _Requirements: 3.5_

- [x] 8.2 Implement backward compatibility
  - Create API versioning strategy for gradual migration
  - Add compatibility layers for existing frontend integrations
  - Implement feature flags for gradual rollout of new functionality
  - Create deprecation notices and migration guides
  - _Requirements: 7.4_

- [x] 8.3 Prepare deployment and monitoring
  - Create Docker configurations for consistent deployment
  - Add health check endpoints and monitoring integration
  - Implement logging aggregation and error tracking
  - Create performance monitoring and alerting systems
  - _Requirements: 4.3, 7.4_

---

## Phase 2: Advanced PDF Processing & Embedding System

### Overview
Implement a high-quality Python-based PDF processing microservice with document understanding capabilities, optimized for M3 MacBook Pro with batch processing support for resource management.

### Architecture Decision
**Hybrid Architecture**: Python microservice for ML-heavy operations (PDF extraction, embeddings, document understanding) + Node.js for orchestration, API, and graph operations.

**Rationale**:
- Python: Superior ML/AI libraries, better PDF processing, free embedding models
- Node.js: Existing business logic, real-time operations, API management
- M3 Optimization: Batch processing, memory management, overnight processing support
- Resource Management: Configurable batch sizes, memory limits, progress tracking

---

- [x] 9. Set up Python microservice infrastructure
  - Create Python service structure with FastAPI framework
  - Configure Docker container with ML dependencies and Apple Silicon optimization
  - Implement service communication layer between Node.js and Python
  - Set up resource monitoring and batch processing framework
  - _New Requirements: PDF.1, PDF.2, PDF.3, PDF.4_

- [x] 9.1 Create Python service foundation
  - Initialize Python project structure with virtual environment
  - Set up FastAPI application with health checks and monitoring endpoints
  - Configure logging, error handling, and request validation
  - Implement service registry pattern for model management
  - Create configuration management for model selection and resource limits
  - _Requirements: PDF.1.1, PDF.1.2, PDF.4.1_

- [x] 9.2 Configure Docker and dependencies
  - Create Dockerfile optimized for Apple Silicon (ARM64)
  - Install system dependencies (Tesseract OCR, Poppler, image libraries)
  - Set up Python dependencies (PyMuPDF, pdfplumber, transformers, torch)
  - Configure model caching to avoid repeated downloads
  - Add health check and graceful shutdown handling
  - _Requirements: PDF.1.3, PDF.1.4, PDF.4.2_

- [x] 9.3 Implement service communication layer
  - Create REST API endpoints for PDF processing operations
  - Implement file upload handling with streaming support
  - Add request queuing system with priority management
  - Create response formatting and error standardization
  - Implement timeout handling and retry logic
  - _Requirements: PDF.1.5, PDF.1.6, PDF.4.3_

- [x] 9.4 Build resource management framework
  - Implement batch processing queue with configurable batch sizes
  - Add memory monitoring and automatic batch size adjustment
  - Create progress tracking and status reporting system
  - Implement graceful degradation for resource constraints
  - Add support for overnight/background processing mode
  - _Requirements: PDF.4.1, PDF.4.2, PDF.4.3, PDF.4.4_

---

- [x] 10. Implement high-quality PDF extraction
  - Integrate PyMuPDF for text and metadata extraction
  - Add pdfplumber for table detection and extraction
  - Implement OCR with Tesseract for scanned documents
  - Create image extraction and processing pipeline
  - Build document structure analysis and layout understanding
  - _New Requirements: PDF.2.1, PDF.2.2, PDF.2.3, PDF.2.4_

- [x] 10.1 Integrate PyMuPDF for text extraction
  - Implement text extraction with position and formatting preservation
  - Extract document metadata (title, author, creation date, page count)
  - Detect and extract embedded fonts and text encoding
  - Implement page-by-page processing with memory management
  - Add text quality assessment to determine if OCR is needed
  - _Requirements: PDF.2.1.1, PDF.2.1.2, PDF.2.1.3_

- [x] 10.2 Add pdfplumber for table extraction
  - Implement table detection across all pages
  - Extract table data with row/column structure preservation
  - Convert tables to structured JSON format
  - Handle merged cells and complex table layouts
  - Add table quality scoring and validation
  - _Requirements: PDF.2.2.1, PDF.2.2.2, PDF.2.2.3_

- [x] 10.3 Implement OCR with Tesseract
  - Detect low-quality or scanned PDFs requiring OCR
  - Convert PDF pages to images using pdf2image
  - Apply image preprocessing (deskew, denoise, contrast enhancement)
  - Run Tesseract OCR with language detection
  - Merge OCR results with existing text extraction
  - Add confidence scoring for OCR quality assessment
  - _Requirements: PDF.2.3.1, PDF.2.3.2, PDF.2.3.3, PDF.2.3.4_

- [x] 10.4 Build image extraction pipeline
  - Extract embedded images from PDF with metadata
  - Implement image quality assessment and filtering
  - Add image format conversion and optimization
  - Extract image captions and surrounding context
  - Store images with proper naming and organization
  - _Requirements: PDF.2.4.1, PDF.2.4.2, PDF.2.4.3_

- [x] 10.5 Implement document structure analysis
  - Detect document sections (headings, paragraphs, lists)
  - Identify document type (academic paper, textbook, presentation)
  - Extract document hierarchy and table of contents
  - Detect and preserve formatting (bold, italic, code blocks)
  - Create structured document representation
  - _Requirements: PDF.2.5.1, PDF.2.5.2, PDF.2.5.3_

---

- [x] 11. Integrate document understanding models
  - Evaluate and select document understanding model (LayoutLMv3/Donut)
  - Implement model loading with caching and optimization
  - Create document layout analysis pipeline
  - Build structured information extraction system
  - Implement form and table understanding capabilities
  - _New Requirements: PDF.3.1, PDF.3.2, PDF.3.3, PDF.3.4_

- [x] 11.1 Select and configure document understanding model
  - Evaluate LayoutLMv3 vs Donut for document understanding
  - Test models on sample educational PDFs (textbooks, papers, slides)
  - Benchmark performance and accuracy on M3 MacBook Pro
  - Select optimal model based on quality vs speed tradeoff
  - Configure model quantization for memory efficiency
  - _Requirements: PDF.3.1.1, PDF.3.1.2, PDF.3.1.3_

- [x] 11.2 Implement model loading and optimization
  - Create model loader with automatic download and caching
  - Implement model quantization (FP16/INT8) for M3 optimization
  - Add model warmup and preloading for faster inference
  - Configure batch inference for multiple pages
  - Implement model fallback for resource constraints
  - _Requirements: PDF.3.2.1, PDF.3.2.2, PDF.3.2.3_

- [x] 11.3 Build document layout analysis
  - Implement page layout detection (columns, sections, headers)
  - Detect reading order and logical document flow
  - Identify visual elements (figures, charts, diagrams)
  - Extract bounding boxes and spatial relationships
  - Create visual-semantic document representation
  - _Requirements: PDF.3.3.1, PDF.3.3.2, PDF.3.3.3_

- [x] 11.4 Create structured information extraction
  - Extract key-value pairs from forms and structured documents
  - Identify and extract citations and references
  - Detect and extract mathematical equations and formulas
  - Extract code blocks and technical content
  - Build entity recognition for educational content (concepts, definitions)
  - _Requirements: PDF.3.4.1, PDF.3.4.2, PDF.3.4.3, PDF.3.4.4_

---

- [x] 12. Implement embedding generation system
  - Select and integrate sentence transformer model
  - Implement text chunking strategy for optimal embeddings
  - Create batch embedding generation with memory management
  - Add embedding quality validation and testing
  - Implement embedding caching and reuse strategies
  - _New Requirements: PDF.5.1, PDF.5.2, PDF.5.3, PDF.5.4_

- [x] 12.1 Select and configure embedding model
  - Evaluate sentence transformer models (all-MiniLM-L6-v2, all-mpnet-base-v2, multi-qa-mpnet)
  - Test embedding quality on educational content samples
  - Benchmark inference speed and memory usage on M3
  - Select model balancing quality, speed, and dimension size
  - Configure model for optimal M3 performance (MPS acceleration)
  - _Requirements: PDF.5.1.1, PDF.5.1.2, PDF.5.1.3_

- [x] 12.2 Implement intelligent text chunking
  - Create semantic chunking based on document structure
  - Implement sliding window with configurable overlap
  - Add sentence boundary detection for clean chunks
  - Handle special content (tables, code, equations) separately
  - Optimize chunk size for embedding model (384/768 dimensions)
  - _Requirements: PDF.5.2.1, PDF.5.2.2, PDF.5.2.3_

- [x] 12.3 Build batch embedding generation
  - Implement batch processing with configurable batch sizes
  - Add memory monitoring and dynamic batch size adjustment
  - Create embedding generation queue with priority handling
  - Implement progress tracking and ETA calculation
  - Add support for resumable processing after interruption
  - _Requirements: PDF.5.3.1, PDF.5.3.2, PDF.5.3.3, PDF.4.1_

- [x] 12.4 Add embedding validation and caching
  - Implement embedding quality checks (dimension, normalization)
  - Create embedding similarity testing for validation
  - Add embedding caching to avoid recomputation
  - Implement incremental embedding updates for changed content
  - Create embedding versioning for model upgrades
  - _Requirements: PDF.5.4.1, PDF.5.4.2, PDF.5.4.3_

---

- [x] 13. Enhance database schema for advanced features
  - Update PostgreSQL schema for new document features
  - Add tables for document structure and layout information
  - Implement image storage strategy (blob vs file system)
  - Create indexes for new query patterns
  - Add migration scripts for schema updates
  - _New Requirements: PDF.6.1, PDF.6.2, PDF.6.3, PDF.6.4_

- [x] 13.1 Update document and chunk tables
  - Modify document_chunks table for new embedding dimensions
  - Add columns for document structure metadata
  - Create table for document sections and hierarchy
  - Add OCR quality and extraction method tracking
  - Implement document processing status tracking
  - _Requirements: PDF.6.1.1, PDF.6.1.2, PDF.6.1.3_

- [x] 13.2 Implement table storage schema
  - Create document_tables table for extracted tables
  - Store table data in structured JSONB format
  - Add table metadata (page, position, quality score)
  - Implement table-to-text conversion for searchability
  - Create indexes for table search and retrieval
  - _Requirements: PDF.6.2.1, PDF.6.2.2, PDF.6.2.3_

- [x] 13.3 Design image storage strategy
  - Evaluate blob storage vs file system for images
  - Implement hybrid approach: metadata in DB, files on disk
  - Create document_images table with image metadata
  - Add image processing status and quality metrics
  - Implement image-to-document relationship tracking
  - Store image embeddings for visual search (future)
  - _Requirements: PDF.6.3.1, PDF.6.3.2, PDF.6.3.3, PDF.6.3.4_

- [x] 13.4 Add entity and structure tables
  - Create document_entities table for extracted concepts
  - Add document_citations table for references
  - Implement document_equations table for math content
  - Create document_layout table for visual structure
  - Add appropriate indexes and foreign key constraints
  - _Requirements: PDF.6.4.1, PDF.6.4.2, PDF.6.4.3_

---

- [x] 14. Update Node.js integration layer
  - Modify DocumentService to use Python microservice
  - Implement fallback to basic PDF parsing
  - Add batch processing orchestration from Node.js
  - Create progress tracking and status reporting
  - Update API endpoints for new features
  - _New Requirements: PDF.7.1, PDF.7.2, PDF.7.3, PDF.7.4_

- [x] 14.1 Refactor DocumentService for hybrid architecture
  - Add Python service client with connection pooling
  - Implement service health checking and failover
  - Create request routing logic (Python vs Node.js processing)
  - Add timeout handling and retry mechanisms
  - Implement graceful degradation when Python service unavailable
  - _Requirements: PDF.7.1.1, PDF.7.1.2, PDF.7.1.3_

- [x] 14.2 Implement batch processing orchestration
  - Create batch job queue in Node.js
  - Add job scheduling for overnight processing
  - Implement progress tracking across multiple documents
  - Create batch status reporting and notifications
  - Add batch cancellation and pause/resume capabilities
  - _Requirements: PDF.7.2.1, PDF.7.2.2, PDF.7.2.3, PDF.4.4_

- [x] 14.3 Update document repositories
  - Extend DocumentRepository for new data structures
  - Add methods for table, image, and entity storage
  - Implement vector search with new embedding dimensions
  - Create complex queries for structured document search
  - Add repository methods for document analytics
  - _Requirements: PDF.7.3.1, PDF.7.3.2, PDF.7.3.3_

- [x] 14.4 Enhance API endpoints
  - Add endpoints for document structure retrieval
  - Create API for table and image access
  - Implement advanced search with filters (tables, images, entities)
  - Add batch processing status and control endpoints
  - Create document analytics and quality metrics endpoints
  - _Requirements: PDF.7.4.1, PDF.7.4.2, PDF.7.4.3_

---

- [x] 15. Implement resource management and optimization
  - Create resource monitoring dashboard
  - Implement adaptive batch sizing based on system load
  - Add memory pressure detection and handling
  - Create processing queue with priority management
  - Implement overnight processing scheduler
  - _New Requirements: PDF.4.1, PDF.4.2, PDF.4.3, PDF.4.4_

- [x] 15.1 Build resource monitoring system
  - Monitor CPU, memory, and GPU (M3) utilization
  - Track processing speed and throughput metrics
  - Implement real-time resource usage dashboard
  - Add alerting for resource constraints
  - Create performance profiling and bottleneck detection
  - _Requirements: PDF.4.1.1, PDF.4.1.2, PDF.4.1.3_

- [x] 15.2 Implement adaptive processing
  - Create dynamic batch size adjustment algorithm
  - Implement memory-based processing throttling
  - Add automatic quality vs speed tradeoff adjustment
  - Create processing mode selection (fast/balanced/quality)
  - Implement model switching based on resource availability
  - _Requirements: PDF.4.2.1, PDF.4.2.2, PDF.4.2.3_

- [x] 15.3 Build processing queue system
  - Implement priority queue for document processing
  - Add job scheduling with time-based execution
  - Create queue persistence for crash recovery
  - Implement concurrent processing with resource limits
  - Add queue analytics and optimization
  - _Requirements: PDF.4.3.1, PDF.4.3.2, PDF.4.3.3_

- [x] 15.4 Create overnight processing scheduler
  - Implement scheduled batch processing for off-hours
  - Add automatic processing of pending documents
  - Create processing reports and summaries
  - Implement email/notification system for completion
  - Add error handling and retry for failed documents
  - _Requirements: PDF.4.4.1, PDF.4.4.2, PDF.4.4.3_

---

- [x] 16. Add comprehensive testing for PDF system
  - Create test suite for Python microservice
  - Add integration tests for Node.js-Python communication
  - Implement end-to-end tests with sample PDFs
  - Create performance benchmarks for M3 optimization
  - Add quality validation tests for extraction accuracy
  - _New Requirements: PDF.8.1, PDF.8.2, PDF.8.3, PDF.8.4_

- [x] 16.1 Build Python service test suite
  - Create unit tests for PDF extraction functions
  - Add tests for embedding generation and validation
  - Implement tests for document understanding models
  - Create mock tests for external dependencies
  - Add test fixtures with diverse PDF samples
  - _Requirements: PDF.8.1.1, PDF.8.1.2, PDF.8.1.3_

- [x] 16.2 Implement integration tests
  - Test Node.js to Python service communication
  - Validate end-to-end document processing pipeline
  - Test batch processing and queue management
  - Validate database storage and retrieval
  - Test error handling and fallback mechanisms
  - _Requirements: PDF.8.2.1, PDF.8.2.2, PDF.8.2.3_

- [x] 16.3 Create quality validation tests
  - Test extraction accuracy on known documents
  - Validate embedding quality and similarity
  - Test table extraction accuracy
  - Validate OCR quality on scanned documents
  - Create regression tests for quality metrics
  - _Requirements: PDF.8.3.1, PDF.8.3.2, PDF.8.3.3_

- [x] 16.4 Build performance benchmarks
  - Benchmark processing speed on M3 MacBook Pro
  - Test memory usage under various loads
  - Measure embedding generation throughput
  - Test batch processing scalability
  - Create performance regression tests
  - _Requirements: PDF.8.4.1, PDF.8.4.2, PDF.8.4.3_

---

- [x] 17. Create documentation and deployment guides
  - Write Python service setup and configuration guide
  - Create API documentation for new endpoints
  - Document batch processing and resource management
  - Add troubleshooting guide for common issues
  - Create deployment guide for production
  - _New Requirements: PDF.9.1, PDF.9.2, PDF.9.3, PDF.9.4_

- [x] 17.1 Write setup and configuration documentation
  - Document Python environment setup for M3 Mac
  - Create model download and caching guide
  - Document configuration options and tuning
  - Add Docker setup and deployment instructions
  - Create quick start guide for developers
  - _Requirements: PDF.9.1.1, PDF.9.1.2, PDF.9.1.3_

- [x] 17.2 Create API and integration documentation
  - Document all Python service API endpoints
  - Create Node.js integration examples
  - Document batch processing API
  - Add code examples for common use cases
  - Create API versioning and migration guide
  - _Requirements: PDF.9.2.1, PDF.9.2.2, PDF.9.2.3_

- [x] 17.3 Write operational guides
  - Document resource monitoring and optimization
  - Create troubleshooting guide for common errors
  - Add performance tuning recommendations
  - Document backup and recovery procedures
  - Create maintenance and upgrade guide
  - _Requirements: PDF.9.3.1, PDF.9.3.2, PDF.9.3.3_

- [x] 17.4 Create deployment documentation
  - Document production deployment steps
  - Create scaling and load balancing guide
  - Add monitoring and alerting setup
  - Document security best practices
  - Create disaster recovery procedures
  - _Requirements: PDF.9.4.1, PDF.9.4.2, PDF.9.4.3_

---

## Phase 3: Critical Infrastructure Fixes and Local Model Integration

### Overview
Implement critical fixes to achieve cost savings by transitioning from OpenAI to local models, fix production database configuration, and complete PDF service integration.

**Goals:**
- Eliminate OpenAI costs ($600+/year savings)
- Fix production PostgreSQL pgvector configuration
- Complete Node.js ↔ Python PDF service integration
- Implement local embedding generation
- Ensure all services work together seamlessly

---

- [ ] 18. Fix Critical Infrastructure Issues
  - Fix production PostgreSQL to support pgvector operations
  - Integrate PDF service into main docker-compose orchestration
  - Update environment configurations for service integration
  - Implement proper service discovery and health checks
  - _Requirements: Infrastructure.1, Infrastructure.2, Infrastructure.3_

- [ ] 18.1 Fix Production Database Configuration
  - Update docker-compose.production.yml to use ankane/pgvector image
  - Ensure vector operations work in production environment
  - Add proper database initialization for pgvector extension
  - Update database connection configurations
  - Test vector operations in production setup
  - _Requirements: Infrastructure.1.1, Infrastructure.1.2, Infrastructure.1.3_

- [ ] 18.2 Integrate PDF Service into Main Orchestration
  - Add PDF service to main docker-compose.yml
  - Configure service networking and dependencies
  - Set up proper volume mounts for model caching
  - Implement service health checks and readiness probes
  - Configure resource limits and scaling parameters
  - _Requirements: Infrastructure.2.1, Infrastructure.2.2, Infrastructure.2.3_

- [ ] 18.3 Update Backend Configuration for PDF Service
  - Add PDF service URL and configuration to backend environment
  - Update PythonServiceClient configuration
  - Implement service discovery and failover logic
  - Add proper error handling and retry mechanisms
  - Configure timeout and connection pooling settings
  - _Requirements: Infrastructure.3.1, Infrastructure.3.2, Infrastructure.3.3_

- [ ] 19. Transition from OpenAI to Local Models
  - Remove OpenAI dependency and implement local embedding generation
  - Update DocumentService to use local models via PDF service
  - Modify database schema for new embedding dimensions
  - Implement embedding migration for existing data
  - _Requirements: LocalModels.1, LocalModels.2, LocalModels.3_

- [ ] 19.1 Remove OpenAI Dependencies
  - Remove openai package from backend dependencies
  - Update DocumentService to remove OpenAI embedding calls
  - Remove OPENAI_API_KEY from environment configurations
  - Update error handling to remove OpenAI-specific errors
  - Clean up OpenAI-related configuration and documentation
  - _Requirements: LocalModels.1.1, LocalModels.1.2, LocalModels.1.3_

- [ ] 19.2 Implement Local Embedding Generation
  - Update DocumentService to use PDF service for embeddings
  - Configure embedding model selection (all-MiniLM-L6-v2)
  - Implement batch embedding generation through PDF service
  - Add embedding caching and validation
  - Update chunk processing for new embedding dimensions
  - _Requirements: LocalModels.2.1, LocalModels.2.2, LocalModels.2.3_

- [ ] 19.3 Update Database Schema for New Embeddings
  - Modify document_chunks table for 384-dimension vectors
  - Create migration script for embedding dimension change
  - Update vector indexes for new dimensions
  - Implement data migration for existing embeddings
  - Test vector similarity search with new dimensions
  - _Requirements: LocalModels.3.1, LocalModels.3.2, LocalModels.3.3_

- [ ] 20. Complete Service Integration and Testing
  - Implement end-to-end document processing workflow
  - Add comprehensive integration testing
  - Verify cost savings and performance improvements
  - Update documentation to reflect new architecture
  - _Requirements: Integration.1, Integration.2, Integration.3_

- [ ] 20.1 Implement End-to-End Document Processing
  - Update DocumentService to orchestrate PDF service calls
  - Implement document processing workflow with local models
  - Add progress tracking and status reporting
  - Implement error handling and recovery mechanisms
  - Test complete workflow from upload to searchable embeddings
  - _Requirements: Integration.1.1, Integration.1.2, Integration.1.3_

- [ ] 20.2 Add Integration Testing and Validation
  - Create integration tests for Node.js ↔ Python communication
  - Test document processing with various PDF types
  - Validate embedding quality and search accuracy
  - Performance test batch processing capabilities
  - Test service failover and recovery scenarios
  - _Requirements: Integration.2.1, Integration.2.2, Integration.2.3_

- [ ] 20.3 Verify Cost Savings and Performance
  - Measure processing costs (should be $0 for embeddings)
  - Benchmark processing speed vs previous OpenAI approach
  - Test memory usage and resource efficiency
  - Validate search quality with new embeddings
  - Document performance improvements and cost savings
  - _Requirements: Integration.3.1, Integration.3.2, Integration.3.3_