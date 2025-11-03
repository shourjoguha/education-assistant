const BaseController = require('./base/BaseController');
const Joi = require('joi');
const multer = require('multer');
const path = require('path');

/**
 * Document Controller
 * Handles document upload, processing, and management
 */
class DocumentController extends BaseController {
  constructor(logger, config, documentService, documentRepository, cacheService) {
    super(logger, config);
    this.documentService = documentService;
    this.documentRepository = documentRepository;
    this.cacheService = cacheService;
    this.setupMulter();
  }

  /**
   * Setup multer for file uploads
   */
  setupMulter() {
    const storage = multer.diskStorage({
      destination: (req, file, cb) => {
        const uploadPath = this.config.get('UPLOAD_PATH', './uploads');
        cb(null, uploadPath);
      },
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
      }
    });

    const fileFilter = (req, file, cb) => {
      const allowedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain',
        'text/markdown'
      ];

      if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Invalid file type. Only PDF, DOC, DOCX, TXT, and MD files are allowed.'), false);
      }
    };

    this.upload = multer({
      storage,
      fileFilter,
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB
        files: 5 // Maximum 5 files per request
      }
    });
  }

  /**
   * Get all documents with filtering and pagination
   * GET /api/documents
   */
  async getDocuments(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getDocumentsListSchema());
      
      const {
        page,
        limit,
        sortBy,
        sortOrder,
        status,
        fileType,
        topicId,
        search
      } = query;

      const { offset } = this.getPaginationParams(query);
      const filters = this.getFilterParams(query, [
        'status', 'fileType', 'topicId'
      ]);

      // Get documents with filters
      const result = await this.documentRepository.findWithFilters({
        search,
        filters,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.documents, paginationMeta);
    });
  }

  /**
   * Get document by ID
   * GET /api/documents/:id
   */
  async getDocumentById(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const document = await this.documentRepository.findById(id);
      
      if (!document) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      // Get document chunks and topics
      const [chunks, topics, analytics] = await Promise.all([
        this.documentRepository.getDocumentChunks(id),
        this.documentRepository.getDocumentTopics(id),
        this.documentRepository.getDocumentAnalytics(id)
      ]);

      return this.formatResponse({
        ...document,
        chunks,
        topics,
        analytics
      });
    });
  }

  /**
   * Upload and process documents
   * POST /api/documents/upload
   */
  async uploadDocuments(req, res, next) {
    // Use multer middleware
    this.upload.array('documents', 5)(req, res, async (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          const ValidationError = require('../utils/errors/ValidationError');
          return next(new ValidationError(`Upload error: ${err.message}`));
        }
        return next(err);
      }

      return this.handleRequest(req, res, next, async (req, res) => {
        if (!req.files || req.files.length === 0) {
          const ValidationError = require('../utils/errors/ValidationError');
          throw new ValidationError('No files uploaded');
        }

        // Validate upload options
        const body = this.validateBody(req, this.getUploadOptionsSchema());
        const { options } = body;

        // Process uploaded files
        const uploadResults = await Promise.all(
          req.files.map(async (file) => {
            try {
              const document = await this.documentService.processUploadedFile(file, {
                ...options,
                userId: req.user?.id
              });

              return {
                success: true,
                filename: file.originalname,
                documentId: document.id,
                document
              };
            } catch (error) {
              this.logger.error('File processing failed', {
                filename: file.originalname,
                error: error.message
              });

              return {
                success: false,
                filename: file.originalname,
                error: error.message
              };
            }
          })
        );

        const successful = uploadResults.filter(r => r.success);
        const failed = uploadResults.filter(r => !r.success);

        return this.formatResponse({
          results: successful.map(r => r.document),
          summary: {
            total: uploadResults.length,
            successful: successful.length,
            failed: failed.length,
            failures: failed.map(f => ({
              filename: f.filename,
              error: f.error
            }))
          }
        }, {
          uploaded: true,
          successRate: (successful.length / uploadResults.length * 100).toFixed(1) + '%'
        });
      });
    });
  }

  /**
   * Update document
   * PUT /api/documents/:id
   */
  async updateDocument(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getUpdateDocumentSchema());
      const { id } = params;

      // Check if document exists
      const existingDocument = await this.documentRepository.findById(id);
      if (!existingDocument) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      // Update document
      const updatedDocument = await this.documentRepository.update(id, {
        ...body,
        updatedBy: req.user?.id
      });

      // Update topic links if provided
      if (body.topicIds !== undefined) {
        await this.documentRepository.updateTopicLinks(id, body.topicIds);
      }

      return this.formatResponse(updatedDocument, { updated: true });
    });
  }

  /**
   * Delete document
   * DELETE /api/documents/:id
   */
  async deleteDocument(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      // Check if document exists
      const document = await this.documentRepository.findById(id);
      if (!document) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      // Delete document and its chunks
      await this.documentService.deleteDocument(id);

      return this.formatResponse({ deleted: true, id });
    });
  }

  /**
   * Reprocess document
   * POST /api/documents/:id/reprocess
   */
  async reprocessDocument(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getReprocessSchema());
      const { id } = params;
      const { options } = body;

      // Check if document exists
      const document = await this.documentRepository.findById(id);
      if (!document) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      // Start reprocessing
      const job = await this.documentService.reprocessDocument(id, {
        ...options,
        userId: req.user?.id
      });

      return this.formatResponse({
        jobId: job.id,
        status: 'started',
        documentId: id,
        estimatedTime: job.estimatedTime
      }, {
        reprocessing: true,
        jobId: job.id
      });
    });
  }

  /**
   * Get document chunks
   * GET /api/documents/:id/chunks
   */
  async getDocumentChunks(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const query = this.validateQuery(req, this.getChunksSchema());
      
      const { id } = params;
      const { page, limit, search } = query;
      const { offset } = this.getPaginationParams(query);

      // Check if document exists
      const document = await this.documentRepository.findById(id);
      if (!document) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      const result = await this.documentRepository.getDocumentChunks(id, {
        search,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.chunks, {
        ...paginationMeta,
        documentId: id,
        documentTitle: document.title
      });
    });
  }

  /**
   * Search within document
   * GET /api/documents/:id/search
   */
  async searchInDocument(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const query = this.validateQuery(req, this.getDocumentSearchSchema());
      
      const { id } = params;
      const { q, limit, threshold } = query;

      // Check if document exists
      const document = await this.documentRepository.findById(id);
      if (!document) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document', id);
      }

      const results = await this.documentService.searchInDocument(id, q, {
        limit,
        threshold
      });

      return this.formatResponse(results, {
        documentId: id,
        query: q,
        resultCount: results.length
      });
    });
  }

  /**
   * Get document processing status
   * GET /api/documents/:id/status
   */
  async getProcessingStatus(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const status = await this.documentService.getProcessingStatus(id);
      
      if (!status) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document processing status', id);
      }

      return this.formatResponse(status);
    });
  }

  /**
   * Bulk document operations
   * POST /api/documents/bulk
   */
  async bulkOperations(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getBulkOperationsSchema());
      const { operation, documentIds, options } = body;

      const results = await this.documentService.bulkOperation(operation, documentIds, {
        ...options,
        userId: req.user?.id
      });

      const successful = results.filter(r => r.success);
      const failed = results.filter(r => !r.success);

      return this.formatResponse({
        results: successful,
        summary: {
          total: results.length,
          successful: successful.length,
          failed: failed.length,
          operation,
          failures: failed.map(f => ({
            documentId: f.documentId,
            error: f.error
          }))
        }
      }, {
        bulkOperation: true,
        operation,
        successRate: (successful.length / results.length * 100).toFixed(1) + '%'
      });
    });
  }

  /**
   * Get document analytics
   * GET /api/documents/analytics
   */
  async getDocumentAnalytics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getAnalyticsSchema());
      const { period, fileType, status } = query;

      // Check cache first
      const cacheKey = `document-analytics:${period}:${fileType || 'all'}:${status || 'all'}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        return this.formatResponse(cached, { cached: true });
      }

      const analytics = await this.documentService.getAnalytics({
        period,
        fileType,
        status
      });

      // Cache for 1 hour
      await this.cacheService.set(cacheKey, analytics, 3600);

      return this.formatResponse(analytics, {
        period,
        cached: false,
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Get document structure
   * GET /api/documents/:id/structure
   */
  async getDocumentStructure(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const structure = await this.documentRepository.getDocumentStructure(id);
      
      if (!structure) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Document structure', id);
      }

      return this.formatResponse(structure, { documentId: id });
    });
  }

  /**
   * Get document tables
   * GET /api/documents/:id/tables
   */
  async getDocumentTables(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const tables = await this.documentRepository.getDocumentTables(id);

      return this.formatResponse(tables, {
        documentId: id,
        count: tables.length
      });
    });
  }

  /**
   * Get specific table
   * GET /api/documents/:id/tables/:tableId
   */
  async getTable(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getTableParamsSchema());
      const { id, tableId } = params;

      const tables = await this.documentRepository.getDocumentTables(id);
      const table = tables.find(t => t.id === parseInt(tableId));

      if (!table) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Table', tableId);
      }

      return this.formatResponse(table);
    });
  }

  /**
   * Get document images
   * GET /api/documents/:id/images
   */
  async getDocumentImages(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const images = await this.documentRepository.getDocumentImages(id);

      return this.formatResponse(images, {
        documentId: id,
        count: images.length
      });
    });
  }

  /**
   * Get specific image
   * GET /api/documents/:id/images/:imageId
   */
  async getImage(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getImageParamsSchema());
      const { id, imageId } = params;

      const images = await this.documentRepository.getDocumentImages(id);
      const image = images.find(img => img.id === parseInt(imageId));

      if (!image) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Image', imageId);
      }

      return this.formatResponse(image);
    });
  }

  /**
   * Get document entities
   * GET /api/documents/:id/entities
   */
  async getDocumentEntities(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, BaseController.createIdSchema());
      const query = this.validateQuery(req, this.getEntitiesSchema());
      const { id } = params;
      const { entityType } = query;

      const entities = await this.documentRepository.getDocumentEntities(id, { entityType });

      return this.formatResponse(entities, {
        documentId: id,
        count: entities.length,
        entityType: entityType || 'all'
      });
    });
  }

  /**
   * Advanced search with filters
   * POST /api/documents/search/advanced
   */
  async advancedSearch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const body = this.validateBody(req, this.getAdvancedSearchSchema());
      const { query, options } = body;

      const results = await this.documentRepository.advancedSearch(query, options);

      return this.formatResponse(results, {
        query,
        totalResults: {
          text: results.text.length,
          tables: results.tables.length,
          images: results.images.length,
          entities: results.entities.length
        }
      });
    });
  }

  /**
   * Create batch processing job
   * POST /api/documents/batch
   */
  async createBatch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const body = this.validateBody(req, this.getCreateBatchSchema());
      const { filePaths, options } = body;

      const batch = await this.documentService.batchProcessingService.createBatch(filePaths, {
        ...options,
        userId: req.user?.id
      });

      return this.formatResponse(batch, { created: true });
    });
  }

  /**
   * Schedule batch processing
   * POST /api/documents/batch/schedule
   */
  async scheduleBatch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const body = this.validateBody(req, this.getScheduleBatchSchema());
      const { filePaths, scheduledTime, options } = body;

      const batch = await this.documentService.batchProcessingService.scheduleBatch(
        filePaths,
        scheduledTime,
        {
          ...options,
          userId: req.user?.id
        }
      );

      return this.formatResponse(batch, { scheduled: true });
    });
  }

  /**
   * Get batch status
   * GET /api/documents/batch/:batchId
   */
  async getBatchStatus(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getBatchIdSchema());
      const { batchId } = params;

      const status = await this.documentService.batchProcessingService.getBatchStatus(batchId);

      return this.formatResponse(status);
    });
  }

  /**
   * Cancel batch
   * POST /api/documents/batch/:batchId/cancel
   */
  async cancelBatch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getBatchIdSchema());
      const { batchId } = params;

      const result = await this.documentService.batchProcessingService.cancelBatch(batchId);

      return this.formatResponse(result, { cancelled: true });
    });
  }

  /**
   * Pause batch
   * POST /api/documents/batch/:batchId/pause
   */
  async pauseBatch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getBatchIdSchema());
      const { batchId } = params;

      const result = await this.documentService.batchProcessingService.pauseBatch(batchId);

      return this.formatResponse(result, { paused: true });
    });
  }

  /**
   * Resume batch
   * POST /api/documents/batch/:batchId/resume
   */
  async resumeBatch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, this.getBatchIdSchema());
      const { batchId } = params;

      const result = await this.documentService.batchProcessingService.resumeBatch(batchId);

      return this.formatResponse(result, { resumed: true });
    });
  }

  /**
   * Get all batches
   * GET /api/documents/batch
   */
  async getAllBatches(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const query = this.validateQuery(req, this.getBatchListSchema());

      const result = await this.documentService.batchProcessingService.getAllBatches(query);

      return this.formatResponse(result.batches, {
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total
        }
      });
    });
  }

  /**
   * Get batch statistics
   * GET /api/documents/batch/stats
   */
  async getBatchStatistics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const stats = this.documentService.batchProcessingService.getStatistics();

      return this.formatResponse(stats);
    });
  }

  /**
   * Get document quality metrics
   * GET /api/documents/:id/quality
   */
  async getDocumentQuality(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const analytics = await this.documentRepository.getDocumentAnalytics(id);

      const quality = {
        documentId: id,
        chunkQuality: {
          total: analytics.chunks.total,
          withEmbeddings: analytics.chunks.withEmbeddings,
          embeddingCoverage: analytics.chunks.total > 0
            ? (analytics.chunks.withEmbeddings / analytics.chunks.total * 100).toFixed(2)
            : 0
        },
        tableQuality: {
          total: analytics.tables.total,
          avgQuality: analytics.tables.avgQuality.toFixed(2)
        },
        imageQuality: {
          total: analytics.images.total,
          avgQuality: analytics.images.avgQuality.toFixed(2)
        },
        entityExtraction: {
          total: analytics.entities.total,
          byType: analytics.entities.byType
        }
      };

      return this.formatResponse(quality);
    });
  }

  // Validation Schemas

  getDocumentsListSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional(),
      fileType: Joi.string().valid('pdf', 'doc', 'docx', 'txt', 'md').optional(),
      topicId: Joi.number().integer().positive().optional(),
      search: Joi.string().min(1).max(255).optional()
    });
  }

  getUploadOptionsSchema() {
    return Joi.object({
      options: Joi.object({
        autoProcess: Joi.boolean().default(true),
        extractImages: Joi.boolean().default(false),
        generateSummary: Joi.boolean().default(true),
        autoLinkTopics: Joi.boolean().default(true),
        chunkSize: Joi.number().integer().min(100).max(2000).default(500),
        overlapSize: Joi.number().integer().min(0).max(500).default(50),
        topicIds: Joi.array().items(Joi.number().integer().positive()).optional()
      }).optional()
    });
  }

  getUpdateDocumentSchema() {
    return Joi.object({
      title: Joi.string().min(1).max(500).optional(),
      description: Joi.string().max(2000).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      topicIds: Joi.array().items(Joi.number().integer().positive()).optional(),
      metadata: Joi.object().optional(),
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional()
    });
  }

  getReprocessSchema() {
    return Joi.object({
      options: Joi.object({
        forceRefresh: Joi.boolean().default(false),
        updateTopics: Joi.boolean().default(true),
        regenerateEmbeddings: Joi.boolean().default(false),
        rechunkDocument: Joi.boolean().default(false),
        chunkSize: Joi.number().integer().min(100).max(2000).optional(),
        overlapSize: Joi.number().integer().min(0).max(500).optional()
      }).optional()
    });
  }

  getChunksSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      search: Joi.string().min(1).max(255).optional()
    });
  }

  getDocumentSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      limit: Joi.number().integer().min(1).max(50).default(10),
      threshold: Joi.number().min(0).max(1).default(0.7)
    });
  }

  getBulkOperationsSchema() {
    return Joi.object({
      operation: Joi.string().valid(
        'delete', 'reprocess', 'update_topics', 'change_status'
      ).required(),
      documentIds: Joi.array().items(Joi.number().integer().positive()).min(1).max(50).required(),
      options: Joi.object({
        status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional(),
        topicIds: Joi.array().items(Joi.number().integer().positive()).optional(),
        forceRefresh: Joi.boolean().default(false)
      }).optional()
    });
  }

  getAnalyticsSchema() {
    return Joi.object({
      period: Joi.string().valid('day', 'week', 'month', 'year').default('week'),
      fileType: Joi.string().valid('pdf', 'doc', 'docx', 'txt', 'md').optional(),
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional()
    });
  }

  getTableParamsSchema() {
    return Joi.object({
      id: Joi.number().integer().positive().required(),
      tableId: Joi.number().integer().positive().required()
    });
  }

  getImageParamsSchema() {
    return Joi.object({
      id: Joi.number().integer().positive().required(),
      imageId: Joi.number().integer().positive().required()
    });
  }

  getEntitiesSchema() {
    return Joi.object({
      entityType: Joi.string().valid(
        'concept', 'definition', 'citation', 'equation', 'code', 'person', 'organization'
      ).optional()
    });
  }

  getAdvancedSearchSchema() {
    return Joi.object({
      query: Joi.string().min(1).max(500).required(),
      options: Joi.object({
        includeText: Joi.boolean().default(true),
        includeTables: Joi.boolean().default(false),
        includeImages: Joi.boolean().default(false),
        includeEntities: Joi.boolean().default(false),
        entityTypes: Joi.array().items(Joi.string()).optional(),
        limit: Joi.number().integer().min(1).max(100).default(20)
      }).optional()
    });
  }

  getCreateBatchSchema() {
    return Joi.object({
      filePaths: Joi.array().items(Joi.string()).min(1).max(100).required(),
      options: Joi.object({
        priority: Joi.string().valid('low', 'normal', 'high').default('normal'),
        notifyOnComplete: Joi.boolean().default(false),
        notificationEmail: Joi.string().email().optional(),
        processingMode: Joi.string().valid('fast', 'balanced', 'quality').default('balanced'),
        retryFailed: Joi.boolean().default(true),
        maxRetries: Joi.number().integer().min(0).max(5).default(3)
      }).optional()
    });
  }

  getScheduleBatchSchema() {
    return Joi.object({
      filePaths: Joi.array().items(Joi.string()).min(1).max(100).required(),
      scheduledTime: Joi.date().iso().greater('now').required(),
      options: Joi.object({
        priority: Joi.string().valid('low', 'normal', 'high').default('normal'),
        notifyOnComplete: Joi.boolean().default(true),
        notificationEmail: Joi.string().email().optional(),
        processingMode: Joi.string().valid('fast', 'balanced', 'quality').default('balanced')
      }).optional()
    });
  }

  getBatchIdSchema() {
    return Joi.object({
      batchId: Joi.string().required()
    });
  }

  getBatchListSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed', 'cancelled', 'paused').optional(),
      priority: Joi.string().valid('low', 'normal', 'high').optional()
    });
  }
}

module.exports = DocumentController;