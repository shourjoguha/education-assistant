const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Content Controller
 * Handles content scraping, management, and analytics
 */
class ContentController extends BaseController {
  constructor(logger, config, contentService, contentRepository, cacheService) {
    super(logger, config);
    this.contentService = contentService;
    this.contentRepository = contentRepository;
    this.cacheService = cacheService;
  }

  /**
   * Get all content with filtering and pagination
   * GET /api/content
   */
  async getContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getContentListSchema());
      
      const {
        page,
        limit,
        sortBy,
        sortOrder,
        contentType,
        difficulty,
        language,
        status,
        topicId
      } = query;

      const { offset } = this.getPaginationParams(query);
      const filters = this.getFilterParams(query, [
        'contentType', 'difficulty', 'language', 'status', 'topicId'
      ]);

      // Get content with filters
      const result = await this.contentRepository.findWithFilters({
        filters,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.content, paginationMeta);
    });
  }

  /**
   * Get content by ID
   * GET /api/content/:id
   */
  async getContentById(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const content = await this.contentRepository.findById(id);
      
      if (!content) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Content', id);
      }

      // Get related topics and analytics
      const [topics, analytics] = await Promise.all([
        this.contentRepository.getContentTopics(id),
        this.contentRepository.getContentAnalytics(id)
      ]);

      return this.formatResponse({
        ...content,
        topics,
        analytics
      });
    });
  }

  /**
   * Create new content
   * POST /api/content
   */
  async createContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getCreateContentSchema());
      
      // Check if content with same URL already exists
      const existingContent = await this.contentRepository.findByUrl(body.url);
      if (existingContent) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError(`Content with URL '${body.url}' already exists`);
      }

      // Create content
      const content = await this.contentRepository.create({
        ...body,
        createdBy: req.user?.id,
        status: 'pending'
      });

      // Link to topics if provided
      if (body.topicIds && body.topicIds.length > 0) {
        await this.contentRepository.linkToTopics(content.id, body.topicIds);
      }

      // Queue for processing if it's a URL
      if (body.url) {
        await this.contentService.queueForProcessing(content.id);
      }

      return this.formatResponse(content, { created: true });
    });
  }

  /**
   * Update content
   * PUT /api/content/:id
   */
  async updateContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getUpdateContentSchema());
      const { id } = params;

      // Check if content exists
      const existingContent = await this.contentRepository.findById(id);
      if (!existingContent) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Content', id);
      }

      // Check for URL conflicts if URL is being updated
      if (body.url && body.url !== existingContent.url) {
        const conflictContent = await this.contentRepository.findByUrl(body.url);
        if (conflictContent) {
          const ConflictError = require('../utils/errors/ConflictError');
          throw new ConflictError(`Content with URL '${body.url}' already exists`);
        }
      }

      // Update content
      const updatedContent = await this.contentRepository.update(id, {
        ...body,
        updatedBy: req.user?.id
      });

      // Update topic links if provided
      if (body.topicIds !== undefined) {
        await this.contentRepository.updateTopicLinks(id, body.topicIds);
      }

      return this.formatResponse(updatedContent, { updated: true });
    });
  }

  /**
   * Delete content
   * DELETE /api/content/:id
   */
  async deleteContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      // Check if content exists
      const content = await this.contentRepository.findById(id);
      if (!content) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Content', id);
      }

      // Delete content and its relationships
      await this.contentRepository.delete(id);

      return this.formatResponse({ deleted: true, id });
    });
  }

  /**
   * Scrape content from URLs
   * POST /api/content/scrape
   */
  async scrapeContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getScrapeContentSchema());
      const { urls, options } = body;

      // Start scraping process
      const scrapeJob = await this.contentService.scrapeUrls(urls, {
        ...options,
        userId: req.user?.id
      });

      return this.formatResponse({
        jobId: scrapeJob.id,
        status: 'started',
        urls: urls.length,
        estimatedTime: scrapeJob.estimatedTime
      }, {
        scraping: true,
        jobId: scrapeJob.id
      });
    });
  }

  /**
   * Get scraping job status
   * GET /api/content/scrape/:jobId
   */
  async getScrapeJobStatus(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getJobStatusSchema());
      const { jobId } = params;

      const jobStatus = await this.contentService.getScrapeJobStatus(jobId);
      
      if (!jobStatus) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Scrape job', jobId);
      }

      return this.formatResponse(jobStatus);
    });
  }

  /**
   * Bulk import content
   * POST /api/content/bulk-import
   */
  async bulkImportContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getBulkImportSchema());
      const { content, options } = body;

      const importJob = await this.contentService.bulkImport(content, {
        ...options,
        userId: req.user?.id
      });

      return this.formatResponse({
        jobId: importJob.id,
        status: 'started',
        itemCount: content.length,
        estimatedTime: importJob.estimatedTime
      }, {
        importing: true,
        jobId: importJob.id
      });
    });
  }

  /**
   * Get content analytics
   * GET /api/content/analytics
   */
  async getContentAnalytics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getAnalyticsSchema());
      const { period, contentType, topicId } = query;

      // Check cache first
      const cacheKey = `content-analytics:${period}:${contentType || 'all'}:${topicId || 'all'}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        return this.formatResponse(cached, { cached: true });
      }

      const analytics = await this.contentService.getAnalytics({
        period,
        contentType,
        topicId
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
   * Get content quality metrics
   * GET /api/content/quality-metrics
   */
  async getQualityMetrics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getQualityMetricsSchema());
      const { contentType, minScore, limit } = query;

      const metrics = await this.contentService.getQualityMetrics({
        contentType,
        minScore,
        limit
      });

      return this.formatResponse(metrics, {
        contentType: contentType || 'all',
        minScore,
        resultCount: metrics.content?.length || 0
      });
    });
  }

  /**
   * Reprocess content
   * POST /api/content/:id/reprocess
   */
  async reprocessContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getReprocessSchema());
      const { id } = params;
      const { options } = body;

      // Check if content exists
      const content = await this.contentRepository.findById(id);
      if (!content) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Content', id);
      }

      // Start reprocessing
      const job = await this.contentService.reprocessContent(id, {
        ...options,
        userId: req.user?.id
      });

      return this.formatResponse({
        jobId: job.id,
        status: 'started',
        contentId: id,
        estimatedTime: job.estimatedTime
      }, {
        reprocessing: true,
        jobId: job.id
      });
    });
  }

  /**
   * Get content by topic
   * GET /api/content/by-topic/:topicId
   */
  async getContentByTopic(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getByTopicSchema().params);
      const query = this.validateQuery(req, this.getByTopicSchema().query);
      
      const { topicId } = params;
      const { page, limit, sortBy, sortOrder, contentType } = query;
      const { offset } = this.getPaginationParams(query);

      const result = await this.contentRepository.findByTopic(topicId, {
        contentType,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.content, {
        ...paginationMeta,
        topicId,
        contentType: contentType || 'all'
      });
    });
  }

  // Validation Schemas

  getContentListSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      language: Joi.string().length(2).optional(),
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional(),
      topicId: Joi.number().integer().positive().optional()
    });
  }

  getCreateContentSchema() {
    return Joi.object({
      url: Joi.string().uri().required(),
      title: Joi.string().min(1).max(500).required(),
      description: Joi.string().max(2000).optional(),
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).required(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      language: Joi.string().length(2).default('en'),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      topicIds: Joi.array().items(Joi.number().integer().positive()).optional(),
      metadata: Joi.object().optional()
    });
  }

  getUpdateContentSchema() {
    return Joi.object({
      title: Joi.string().min(1).max(500).optional(),
      description: Joi.string().max(2000).optional(),
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      language: Joi.string().length(2).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      topicIds: Joi.array().items(Joi.number().integer().positive()).optional(),
      metadata: Joi.object().optional(),
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional()
    });
  }

  getScrapeContentSchema() {
    return Joi.object({
      urls: Joi.array().items(Joi.string().uri()).min(1).max(10).required(),
      options: Joi.object({
        depth: Joi.number().integer().min(1).max(3).default(1),
        followLinks: Joi.boolean().default(false),
        extractImages: Joi.boolean().default(false),
        timeout: Joi.number().integer().min(1000).max(30000).default(10000),
        autoLinkTopics: Joi.boolean().default(true),
        qualityThreshold: Joi.number().min(0).max(1).default(0.5)
      }).optional()
    });
  }

  getJobStatusSchema() {
    return Joi.object({
      jobId: Joi.string().uuid().required()
    });
  }

  getBulkImportSchema() {
    return Joi.object({
      content: Joi.array().items(
        Joi.object({
          url: Joi.string().uri().required(),
          title: Joi.string().min(1).max(500).required(),
          description: Joi.string().max(2000).optional(),
          contentType: Joi.string().valid(
            'article', 'video', 'document', 'course', 'tutorial', 'book'
          ).required(),
          difficulty: Joi.number().integer().min(1).max(5).optional(),
          language: Joi.string().length(2).default('en'),
          tags: Joi.array().items(Joi.string().max(50)).optional(),
          topicIds: Joi.array().items(Joi.number().integer().positive()).optional()
        })
      ).min(1).max(100).required(),
      options: Joi.object({
        skipDuplicates: Joi.boolean().default(true),
        autoProcess: Joi.boolean().default(true),
        batchSize: Joi.number().integer().min(1).max(20).default(5)
      }).optional()
    });
  }

  getAnalyticsSchema() {
    return Joi.object({
      period: Joi.string().valid('day', 'week', 'month', 'year').default('week'),
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      topicId: Joi.number().integer().positive().optional()
    });
  }

  getQualityMetricsSchema() {
    return Joi.object({
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      minScore: Joi.number().min(0).max(1).default(0.5),
      limit: Joi.number().integer().min(1).max(100).default(20)
    });
  }

  getReprocessSchema() {
    return Joi.object({
      options: Joi.object({
        forceRefresh: Joi.boolean().default(false),
        updateTopics: Joi.boolean().default(true),
        regenerateEmbeddings: Joi.boolean().default(false)
      }).optional()
    });
  }

  getByTopicSchema() {
    return {
      params: Joi.object({
        topicId: Joi.number().integer().positive().required()
      }),
      query: Joi.object({
        ...BaseController.createPaginationSchema().describe().keys,
        contentType: Joi.string().valid(
          'article', 'video', 'document', 'course', 'tutorial', 'book'
        ).optional()
      })
    };
  }
}

module.exports = ContentController;