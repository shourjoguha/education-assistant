const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Search Controller
 * Handles search functionality with pagination and filtering
 */
class SearchController extends BaseController {
  constructor(logger, config, searchService, cacheService) {
    super(logger, config);
    this.searchService = searchService;
    this.cacheService = cacheService;
  }

  /**
   * Universal search across all content types
   * GET /api/search
   */
  async universalSearch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getUniversalSearchSchema());
      
      const {
        q,
        page,
        limit,
        sortBy,
        sortOrder,
        types,
        categories,
        difficulty,
        language
      } = query;

      const { offset } = this.getPaginationParams(query);

      // Check cache first
      const cacheKey = this.generateSearchCacheKey('universal', query);
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        this.logger.debug('Returning cached search results', { query: q, cacheKey });
        return this.formatResponse(cached.results, {
          ...cached.meta,
          cached: true
        });
      }

      // Perform search
      const searchOptions = {
        types: types ? types.split(',') : undefined,
        categories: categories ? categories.split(',') : undefined,
        difficulty,
        language,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      };

      const results = await this.searchService.universalSearch(q, searchOptions);

      const paginationMeta = this.createPaginationMeta(
        results.totalCount,
        page,
        limit
      );

      const responseData = {
        results: results.items,
        facets: results.facets,
        suggestions: results.suggestions
      };

      const meta = {
        ...paginationMeta,
        query: q,
        searchTime: results.searchTime,
        cached: false
      };

      // Cache results for 5 minutes
      await this.cacheService.set(cacheKey, { results: responseData, meta }, 300);

      return this.formatResponse(responseData, meta);
    });
  }

  /**
   * Search topics specifically
   * GET /api/search/topics
   */
  async searchTopics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getTopicSearchSchema());
      
      const {
        q,
        page,
        limit,
        category,
        difficulty,
        includeRelated
      } = query;

      const { offset } = this.getPaginationParams(query);

      const results = await this.searchService.searchTopics(q, {
        category,
        difficulty,
        includeRelated,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        results.totalCount,
        page,
        limit
      );

      return this.formatResponse(results.topics, {
        ...paginationMeta,
        query: q,
        includeRelated,
        relatedCount: results.relatedTopics?.length || 0
      });
    });
  }

  /**
   * Search content (documents, articles, etc.)
   * GET /api/search/content
   */
  async searchContent(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getContentSearchSchema());
      
      const {
        q,
        page,
        limit,
        contentType,
        difficulty,
        language,
        topicId
      } = query;

      const { offset } = this.getPaginationParams(query);

      const results = await this.searchService.searchContent(q, {
        contentType,
        difficulty,
        language,
        topicId,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        results.totalCount,
        page,
        limit
      );

      return this.formatResponse(results.content, {
        ...paginationMeta,
        query: q,
        contentType,
        topicMatches: results.topicMatches || []
      });
    });
  }

  /**
   * Vector similarity search
   * POST /api/search/similarity
   */
  async vectorSimilaritySearch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getSimilaritySearchSchema());
      
      const {
        text,
        vector,
        limit,
        threshold,
        types,
        excludeIds
      } = body;

      let searchVector = vector;
      
      // Generate vector from text if not provided
      if (!searchVector && text) {
        searchVector = await this.searchService.generateEmbedding(text);
      }

      if (!searchVector) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Either text or vector must be provided');
      }

      const results = await this.searchService.vectorSimilaritySearch(searchVector, {
        limit,
        threshold,
        types,
        excludeIds
      });

      return this.formatResponse(results.matches, {
        searchType: 'vector_similarity',
        threshold,
        resultCount: results.matches.length,
        averageSimilarity: results.averageSimilarity
      });
    });
  }

  /**
   * Get search suggestions/autocomplete
   * GET /api/search/suggestions
   */
  async getSearchSuggestions(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getSuggestionsSchema());
      
      const { q, limit, types } = query;

      // Check cache first
      const cacheKey = `suggestions:${q}:${types}:${limit}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        return this.formatResponse(cached, { cached: true });
      }

      const suggestions = await this.searchService.getSearchSuggestions(q, {
        limit,
        types: types ? types.split(',') : undefined
      });

      // Cache suggestions for 1 hour
      await this.cacheService.set(cacheKey, suggestions, 3600);

      return this.formatResponse(suggestions, {
        query: q,
        cached: false
      });
    });
  }

  /**
   * Advanced search with complex filters
   * POST /api/search/advanced
   */
  async advancedSearch(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getAdvancedSearchSchema());
      
      const {
        query: searchQuery,
        filters,
        sorting,
        pagination,
        facets,
        boost
      } = body;

      const results = await this.searchService.advancedSearch(searchQuery, {
        filters,
        sorting,
        pagination,
        facets,
        boost
      });

      const paginationMeta = this.createPaginationMeta(
        results.totalCount,
        pagination?.page || 1,
        pagination?.limit || 20
      );

      return this.formatResponse({
        results: results.items,
        facets: results.facets,
        aggregations: results.aggregations
      }, {
        ...paginationMeta,
        searchType: 'advanced',
        filtersApplied: Object.keys(filters || {}).length,
        searchTime: results.searchTime
      });
    });
  }

  /**
   * Get search analytics and popular queries
   * GET /api/search/analytics
   */
  async getSearchAnalytics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getAnalyticsSchema());
      
      const { period, limit } = query;

      const analytics = await this.searchService.getSearchAnalytics({
        period,
        limit
      });

      return this.formatResponse(analytics, {
        period,
        generatedAt: new Date().toISOString()
      });
    });
  }

  // Helper Methods

  generateSearchCacheKey(type, query) {
    const keyParts = [
      'search',
      type,
      query.q,
      query.page || 1,
      query.limit || 20,
      query.sortBy || 'relevance',
      query.sortOrder || 'desc'
    ];

    // Add filters to cache key
    if (query.types) keyParts.push(`types:${query.types}`);
    if (query.categories) keyParts.push(`categories:${query.categories}`);
    if (query.difficulty) keyParts.push(`difficulty:${query.difficulty}`);
    if (query.language) keyParts.push(`language:${query.language}`);

    return keyParts.join(':');
  }

  // Validation Schemas

  getUniversalSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      ...BaseController.createPaginationSchema().describe().keys,
      types: Joi.string().optional(), // comma-separated: topics,content,documents
      categories: Joi.string().optional(), // comma-separated categories
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      language: Joi.string().length(2).optional()
    });
  }

  getTopicSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      ...BaseController.createPaginationSchema().describe().keys,
      category: Joi.string().max(100).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      includeRelated: Joi.boolean().default(false)
    });
  }

  getContentSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      ...BaseController.createPaginationSchema().describe().keys,
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      language: Joi.string().length(2).optional(),
      topicId: Joi.number().integer().positive().optional()
    });
  }

  getSimilaritySearchSchema() {
    return Joi.object({
      text: Joi.string().max(5000).optional(),
      vector: Joi.array().items(Joi.number()).optional(),
      limit: Joi.number().integer().min(1).max(100).default(10),
      threshold: Joi.number().min(0).max(1).default(0.7),
      types: Joi.array().items(Joi.string()).optional(),
      excludeIds: Joi.array().items(Joi.number().integer().positive()).optional()
    }).or('text', 'vector');
  }

  getSuggestionsSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(100).required(),
      limit: Joi.number().integer().min(1).max(20).default(10),
      types: Joi.string().optional() // comma-separated types
    });
  }

  getAdvancedSearchSchema() {
    return Joi.object({
      query: Joi.object({
        text: Joi.string().max(1000).required(),
        fields: Joi.array().items(Joi.string()).optional(),
        operator: Joi.string().valid('and', 'or').default('and')
      }).required(),
      filters: Joi.object({
        types: Joi.array().items(Joi.string()).optional(),
        categories: Joi.array().items(Joi.string()).optional(),
        difficulty: Joi.object({
          min: Joi.number().integer().min(1).max(5).optional(),
          max: Joi.number().integer().min(1).max(5).optional()
        }).optional(),
        dateRange: Joi.object({
          from: Joi.date().iso().optional(),
          to: Joi.date().iso().optional()
        }).optional(),
        tags: Joi.array().items(Joi.string()).optional()
      }).optional(),
      sorting: Joi.object({
        field: Joi.string().required(),
        order: Joi.string().valid('asc', 'desc').default('desc')
      }).optional(),
      pagination: Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(20)
      }).optional(),
      facets: Joi.array().items(Joi.string()).optional(),
      boost: Joi.object().pattern(Joi.string(), Joi.number()).optional()
    });
  }

  getAnalyticsSchema() {
    return Joi.object({
      period: Joi.string().valid('day', 'week', 'month', 'year').default('week'),
      limit: Joi.number().integer().min(1).max(100).default(20)
    });
  }
}

module.exports = SearchController;