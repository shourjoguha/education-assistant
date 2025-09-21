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
}

module.exports = DocumentController;