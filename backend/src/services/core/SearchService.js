const BaseService = require('../base/BaseService');
const Joi = require('joi');
const natural = require('natural');

/**
 * Comprehensive Search Service
 * Provides vector similarity search, full-text search, and intelligent ranking
 */
class SearchService extends BaseService {
  constructor(databaseManager, cacheService, logger, config) {
    super(logger, config);
    
    this.db = databaseManager;
    this.cache = cacheService;
    
    // Configuration
    this.defaultLimit = config.get('search.defaultLimit', 10);
    this.maxLimit = config.get('search.maxLimit', 100);
    this.cacheTimeout = config.get('search.cacheTimeout', 1800); // 30 minutes
    this.minQueryLength = config.get('search.minQueryLength', 2);
    this.vectorSimilarityThreshold = config.get('search.vectorSimilarityThreshold', 0.7);
    this.textSearchThreshold = config.get('search.textSearchThreshold', 0.1);
    
    // Search analytics
    this.searchAnalytics = {
      totalSearches: 0,
      popularQueries: new Map(),
      avgResponseTime: 0,
      searchTypes: {
        vector: 0,
        text: 0,
        hybrid: 0
      }
    };
    
    // OpenAI client for embeddings (initialized lazily)
    this.openai = null;
  }

  /**
   * Initialize the service
   */
  async onInitialize() {
    // Initialize OpenAI if configured
    await this.initializeOpenAI();
    
    // Verify database connections
    await this.verifyDatabaseConnections();
    
    this.logger.info('SearchService initialized successfully');
  }

  /**
   * Initialize OpenAI client for embeddings
   */
  async initializeOpenAI() {
    const apiKey = this.config.get('openai.apiKey');
    
    if (apiKey && apiKey !== 'your_openai_api_key_here' && apiKey.startsWith('sk-')) {
      try {
        const { default: OpenAI } = await import('openai');
        this.openai = new OpenAI({ apiKey });
        this.logger.info('OpenAI client initialized for search embeddings');
      } catch (error) {
        this.logger.warn('Failed to initialize OpenAI client for search:', error.message);
      }
    } else {
      this.logger.info('OpenAI not configured - vector search disabled');
    }
  }

  /**
   * Perform comprehensive search across topics, content, and documents
   */
  async search(query, options = {}) {
    const schema = Joi.object({
      query: Joi.string().min(this.minQueryLength).required(),
      options: Joi.object({
        type: Joi.string().valid('vector', 'text', 'hybrid', 'auto').default('auto'),
        limit: Joi.number().integer().min(1).max(this.maxLimit).default(this.defaultLimit),
        offset: Joi.number().integer().min(0).default(0),
        filters: Joi.object({
          contentType: Joi.array().items(Joi.string()),
          difficulty: Joi.array().items(Joi.number().integer().min(1).max(5)),
          category: Joi.array().items(Joi.string()),
          dateRange: Joi.object({
            from: Joi.date(),
            to: Joi.date()
          })
        }).default({}),
        includeAnalytics: Joi.boolean().default(false),
        boostFactors: Joi.object({
          recency: Joi.number().min(0).max(2).default(1),
          quality: Joi.number().min(0).max(2).default(1),
          popularity: Joi.number().min(0).max(2).default(1)
        }).default({})
      }).default({})
    });

    const { query: validQuery, options: validOptions } = 
      this.validateInput({ query, options }, schema);

    // Determine search strategy first
    const searchType = this.determineSearchType(validQuery, validOptions.type);
    
    return this.execute('search', async () => {
      const startTime = Date.now();
      
      // Update analytics
      this.updateSearchAnalytics(validQuery);
      
      // Check cache first
      const cacheKey = this.generateCacheKey(validQuery, validOptions, searchType);
      const cached = await this.getCachedResult(cacheKey);
      if (cached) {
        this.logger.debug('Returning cached search results');
        return this.enhanceSearchResults(cached, validOptions, startTime);
      }

      // Perform search based on type
      let results;
      switch (searchType) {
        case 'vector':
          results = await this.performVectorSearch(validQuery, validOptions);
          break;
        case 'text':
          results = await this.performTextSearch(validQuery, validOptions);
          break;
        case 'hybrid':
          results = await this.performHybridSearch(validQuery, validOptions);
          break;
        default:
          throw new Error(`Unknown search type: ${searchType}`);
      }

      // Rank and enhance results
      const rankedResults = await this.rankSearchResults(results, validQuery, validOptions);
      
      // Cache results
      await this.setCachedResult(cacheKey, rankedResults, this.cacheTimeout);
      
      // Update analytics
      this.searchAnalytics.searchTypes[searchType]++;
      
      this.emitEvent('search.completed', {
        query: validQuery,
        type: searchType,
        resultCount: rankedResults.length,
        responseTime: Date.now() - startTime
      });

      return this.enhanceSearchResults(rankedResults, validOptions, startTime);
    }, { query: validQuery, type: searchType });
  }

  /**
   * Determine the best search strategy
   */
  determineSearchType(query, requestedType) {
    if (requestedType !== 'auto') {
      return requestedType;
    }
    
    // Auto-determine based on query characteristics
    if (!this.openai) {
      return 'text'; // No vector search without OpenAI
    }
    
    // Use vector search for longer, conceptual queries
    if (query.length > 50 && /\b(how|what|why|explain|understand|learn)\b/i.test(query)) {
      return 'vector';
    }
    
    // Use text search for short, specific queries
    if (query.length < 20 && !/\s/.test(query.trim())) {
      return 'text';
    }
    
    // Use hybrid for medium-length queries
    return 'hybrid';
  }

  /**
   * Perform vector similarity search
   */
  async performVectorSearch(query, options) {
    if (!this.openai) {
      throw new Error('Vector search requires OpenAI embeddings');
    }

    // Generate query embedding
    const queryEmbedding = await this.generateQueryEmbedding(query);
    
    // Search document chunks
    const documentResults = await this.searchDocumentChunks(queryEmbedding, options);
    
    // Search topics (if they have embeddings)
    const topicResults = await this.searchTopics(queryEmbedding, options);
    
    // Search content
    const contentResults = await this.searchContent(queryEmbedding, options);
    
    return this.combineVectorResults(documentResults, topicResults, contentResults);
  }

  /**
   * Perform full-text search
   */
  async performTextSearch(query, options) {
    const searchTerms = this.preprocessQuery(query);
    
    // Search topics by name and description
    const topicResults = await this.searchTopicsText(searchTerms, options);
    
    // Search content by title and description
    const contentResults = await this.searchContentText(searchTerms, options);
    
    // Search document metadata
    const documentResults = await this.searchDocumentsText(searchTerms, options);
    
    return this.combineTextResults(topicResults, contentResults, documentResults);
  }

  /**
   * Perform hybrid search combining vector and text search
   */
  async performHybridSearch(query, options) {
    const [vectorResults, textResults] = await Promise.all([
      this.performVectorSearch(query, { ...options, limit: options.limit * 2 }),
      this.performTextSearch(query, { ...options, limit: options.limit * 2 })
    ]);
    
    return this.mergeHybridResults(vectorResults, textResults, query);
  }

  /**
   * Search document chunks using vector similarity
   */
  async searchDocumentChunks(queryEmbedding, options) {
    const embeddingVector = `[${queryEmbedding.join(',')}]`;
    
    const query = `
      SELECT 
        dc.content,
        dc.content_type,
        dc.metadata,
        d.file_name,
        d.file_path,
        d.title,
        1 - (dc.embedding <=> $1) as similarity
      FROM document_chunks dc
      JOIN documents d ON dc.document_id = d.id
      WHERE d.processing_status = 'completed'
        AND dc.embedding IS NOT NULL
        AND (1 - (dc.embedding <=> $1)) >= $2
        ${this.buildFilters(options.filters, 'd')}
      ORDER BY dc.embedding <=> $1
      LIMIT $3 OFFSET $4
    `;
    
    const params = [
      embeddingVector,
      this.vectorSimilarityThreshold,
      options.limit,
      options.offset
    ];
    
    const results = await this.db.executeQuery(query, params);
    
    return results.map(row => ({
      type: 'document_chunk',
      id: `chunk_${row.file_name}_${Date.now()}`,
      title: row.title || row.file_name,
      content: row.content,
      similarity: row.similarity,
      metadata: {
        fileName: row.file_name,
        filePath: row.file_path,
        contentType: row.content_type,
        ...row.metadata
      }
    }));
  }

  /**
   * Search topics using vector similarity
   */
  async searchTopics(queryEmbedding, options) {
    // For now, use text-based topic search since topics might not have embeddings
    // This could be enhanced to include topic embeddings in the future
    return [];
  }

  /**
   * Search content using vector similarity
   */
  async searchContent(queryEmbedding, options) {
    // Search content that has been processed and has embeddings
    // This would require content to have embeddings stored
    return [];
  }

  /**
   * Search topics using text search
   */
  async searchTopicsText(searchTerms, options) {
    const { executeNeo4jQuery } = require('../../config/database');
    
    const cypher = `
      MATCH (t:Topic)
      WHERE toLower(t.name) CONTAINS toLower($searchTerm)
         OR toLower(coalesce(t.description, '')) CONTAINS toLower($searchTerm)
      
      OPTIONAL MATCH (t)-[:RELATES_TO]-(c:Content)
      WITH t, count(c) as contentCount
      
      RETURN t, contentCount,
             CASE 
               WHEN toLower(t.name) = toLower($searchTerm) THEN 1.0
               WHEN toLower(t.name) CONTAINS toLower($searchTerm) THEN 0.8
               ELSE 0.6
             END as relevance
      ORDER BY relevance DESC, contentCount DESC
      LIMIT $limit
    `;
    
    const results = await executeNeo4jQuery(cypher, {
      searchTerm: searchTerms.join(' '),
      limit: options.limit
    });
    
    return results.map(row => ({
      type: 'topic',
      id: `topic_${row.t.name}`,
      title: row.t.name,
      content: row.t.description || '',
      similarity: row.relevance,
      metadata: {
        category: row.t.category,
        difficulty: row.t.difficulty,
        contentCount: row.contentCount
      }
    }));
  }

  /**
   * Search content using text search
   */
  async searchContentText(searchTerms, options) {
    const query = `
      SELECT 
        id, url, title, description, content_type, difficulty, quality_score,
        ts_rank(to_tsvector('english', title || ' ' || coalesce(description, '')), 
                plainto_tsquery('english', $1)) as relevance
      FROM content_sources
      WHERE to_tsvector('english', title || ' ' || coalesce(description, '')) 
            @@ plainto_tsquery('english', $1)
        AND status = 'processed'
        ${this.buildFilters(options.filters, 'content_sources')}
      ORDER BY relevance DESC, quality_score DESC
      LIMIT $2 OFFSET $3
    `;
    
    const params = [
      searchTerms.join(' '),
      options.limit,
      options.offset
    ];
    
    const results = await this.db.executeQuery(query, params);
    
    return results.map(row => ({
      type: 'content',
      id: `content_${row.id}`,
      title: row.title,
      content: row.description || '',
      similarity: row.relevance,
      metadata: {
        url: row.url,
        contentType: row.content_type,
        difficulty: row.difficulty,
        qualityScore: row.quality_score
      }
    }));
  }

  /**
   * Search documents using text search
   */
  async searchDocumentsText(searchTerms, options) {
    const query = `
      SELECT 
        id, file_name, title, file_path, file_type, processing_status,
        ts_rank(to_tsvector('english', coalesce(title, '') || ' ' || file_name), 
                plainto_tsquery('english', $1)) as relevance
      FROM documents
      WHERE to_tsvector('english', coalesce(title, '') || ' ' || file_name) 
            @@ plainto_tsquery('english', $1)
        AND processing_status = 'completed'
        ${this.buildFilters(options.filters, 'documents')}
      ORDER BY relevance DESC
      LIMIT $2 OFFSET $3
    `;
    
    const params = [
      searchTerms.join(' '),
      options.limit,
      options.offset
    ];
    
    const results = await this.db.executeQuery(query, params);
    
    return results.map(row => ({
      type: 'document',
      id: `document_${row.id}`,
      title: row.title || row.file_name,
      content: '',
      similarity: row.relevance,
      metadata: {
        fileName: row.file_name,
        filePath: row.file_path,
        fileType: row.file_type,
        processingStatus: row.processing_status
      }
    }));
  }

  /**
   * Rank search results using multiple factors
   */
  async rankSearchResults(results, query, options) {
    const rankedResults = results.map(result => {
      let score = result.similarity || 0;
      
      // Apply boost factors
      if (options.boostFactors.quality && result.metadata.qualityScore) {
        score *= (1 + (result.metadata.qualityScore - 0.5) * options.boostFactors.quality);
      }
      
      if (options.boostFactors.recency && result.metadata.createdAt) {
        const ageInDays = (Date.now() - new Date(result.metadata.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        const recencyBoost = Math.max(0, 1 - (ageInDays / 365)) * options.boostFactors.recency;
        score *= (1 + recencyBoost);
      }
      
      // Query-specific relevance boost
      const queryRelevance = this.calculateQueryRelevance(result, query);
      score *= (1 + queryRelevance * 0.2);
      
      return {
        ...result,
        finalScore: score,
        queryRelevance
      };
    });
    
    // Sort by final score
    rankedResults.sort((a, b) => b.finalScore - a.finalScore);
    
    return rankedResults.slice(0, options.limit);
  }

  /**
   * Calculate query-specific relevance
   */
  calculateQueryRelevance(result, query) {
    const queryTerms = this.preprocessQuery(query);
    const titleTerms = this.preprocessQuery(result.title);
    const contentTerms = this.preprocessQuery(result.content);
    
    let relevance = 0;
    
    // Title matches are more important
    queryTerms.forEach(term => {
      if (titleTerms.includes(term)) {
        relevance += 0.3;
      }
      if (contentTerms.includes(term)) {
        relevance += 0.1;
      }
    });
    
    return Math.min(relevance, 1);
  }

  /**
   * Generate query embedding
   */
  async generateQueryEmbedding(query) {
    if (!this.openai) {
      throw new Error('OpenAI client not initialized');
    }

    try {
      const response = await this.openai.embeddings.create({
        model: 'text-embedding-ada-002',
        input: query.substring(0, 8000),
      });
      
      return response.data[0].embedding;
    } catch (error) {
      this.logger.error('Error generating query embedding:', error);
      throw error;
    }
  }

  /**
   * Preprocess query for text search
   */
  preprocessQuery(query) {
    // Common English stopwords
    const stopwords = ['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should'];
    
    // Use the tokenizer correctly
    const tokenizer = new natural.WordTokenizer();
    return tokenizer.tokenize(query.toLowerCase())
      .filter(token => 
        token.length > 2 && 
        !stopwords.includes(token) &&
        /^[a-zA-Z]+$/.test(token)
      );
  }

  /**
   * Build SQL filters from options
   */
  buildFilters(filters = {}, tableAlias) {
    const conditions = [];
    
    if (filters.contentType && filters.contentType.length > 0) {
      const placeholders = filters.contentType.map((_, i) => `$${i + 10}`).join(',');
      conditions.push(`${tableAlias}.content_type IN (${placeholders})`);
    }
    
    if (filters.difficulty && filters.difficulty.length > 0) {
      const placeholders = filters.difficulty.map((_, i) => `$${i + 20}`).join(',');
      conditions.push(`${tableAlias}.difficulty IN (${placeholders})`);
    }
    
    if (filters.dateRange) {
      if (filters.dateRange.from) {
        conditions.push(`${tableAlias}.created_at >= $30`);
      }
      if (filters.dateRange.to) {
        conditions.push(`${tableAlias}.created_at <= $31`);
      }
    }
    
    return conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  }

  /**
   * Combine vector search results
   */
  combineVectorResults(documentResults, topicResults, contentResults) {
    return [...documentResults, ...topicResults, ...contentResults]
      .sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Combine text search results
   */
  combineTextResults(topicResults, contentResults, documentResults) {
    return [...topicResults, ...contentResults, ...documentResults]
      .sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Merge hybrid search results
   */
  mergeHybridResults(vectorResults, textResults, query) {
    const merged = new Map();
    
    // Add vector results with higher weight
    vectorResults.forEach(result => {
      const key = `${result.type}_${result.id}`;
      merged.set(key, {
        ...result,
        hybridScore: result.similarity * 0.7,
        sources: ['vector']
      });
    });
    
    // Add text results, combining with existing if present
    textResults.forEach(result => {
      const key = `${result.type}_${result.id}`;
      if (merged.has(key)) {
        const existing = merged.get(key);
        existing.hybridScore += result.similarity * 0.3;
        existing.sources.push('text');
      } else {
        merged.set(key, {
          ...result,
          hybridScore: result.similarity * 0.3,
          sources: ['text']
        });
      }
    });
    
    return Array.from(merged.values())
      .sort((a, b) => b.hybridScore - a.hybridScore);
  }

  /**
   * Enhance search results with additional metadata
   */
  enhanceSearchResults(results, options, startTime) {
    const responseTime = Date.now() - startTime;
    
    // Update analytics
    this.updateResponseTimeAnalytics(responseTime);
    
    return {
      results: results.map((result, index) => ({
        ...result,
        rank: index + 1,
        score: result.finalScore || result.hybridScore || result.similarity
      })),
      metadata: {
        totalResults: results.length,
        responseTime,
        searchType: this.determineSearchType(options.query, options.type),
        timestamp: new Date().toISOString(),
        ...(options.includeAnalytics && {
          analytics: this.getSearchAnalytics()
        })
      }
    };
  }

  /**
   * Update search analytics
   */
  updateSearchAnalytics(query) {
    this.searchAnalytics.totalSearches++;
    
    const normalizedQuery = query.toLowerCase().trim();
    const currentCount = this.searchAnalytics.popularQueries.get(normalizedQuery) || 0;
    this.searchAnalytics.popularQueries.set(normalizedQuery, currentCount + 1);
    
    // Keep only top 100 popular queries
    if (this.searchAnalytics.popularQueries.size > 100) {
      const sorted = Array.from(this.searchAnalytics.popularQueries.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 100);
      
      this.searchAnalytics.popularQueries = new Map(sorted);
    }
  }

  /**
   * Update response time analytics
   */
  updateResponseTimeAnalytics(responseTime) {
    const currentAvg = this.searchAnalytics.avgResponseTime;
    const totalSearches = this.searchAnalytics.totalSearches;
    
    this.searchAnalytics.avgResponseTime = 
      ((currentAvg * (totalSearches - 1)) + responseTime) / totalSearches;
  }

  /**
   * Get search analytics
   */
  getSearchAnalytics() {
    return {
      totalSearches: this.searchAnalytics.totalSearches,
      avgResponseTime: Math.round(this.searchAnalytics.avgResponseTime),
      popularQueries: Array.from(this.searchAnalytics.popularQueries.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
      searchTypeDistribution: this.searchAnalytics.searchTypes
    };
  }

  /**
   * Generate cache key for search results
   */
  generateCacheKey(query, options, searchType) {
    const keyData = {
      query: query.toLowerCase().trim(),
      type: searchType,
      limit: options.limit,
      offset: options.offset,
      filters: options.filters
    };
    
    return `search:${Buffer.from(JSON.stringify(keyData)).toString('base64')}`;
  }

  // Cache helper methods
  async getCachedResult(key) {
    if (!this.cache) return null;
    try {
      const cached = await this.cache.get(key);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      this.logger.warn('Cache get error:', error);
      return null;
    }
  }

  async setCachedResult(key, data, ttl) {
    if (!this.cache) return;
    try {
      await this.cache.set(key, JSON.stringify(data), ttl);
    } catch (error) {
      this.logger.warn('Cache set error:', error);
    }
  }

  async verifyDatabaseConnections() {
    try {
      await this.db.executeQuery('SELECT 1 as test');
      this.logger.debug('Database connection verified for search');
    } catch (error) {
      throw new Error(`Database connection failed: ${error.message}`);
    }
  }

  /**
   * Health check
   */
  async checkHealth() {
    try {
      await this.verifyDatabaseConnections();
      
      return {
        status: 'healthy',
        vectorSearchAvailable: !!this.openai,
        totalSearches: this.searchAnalytics.totalSearches,
        avgResponseTime: Math.round(this.searchAnalytics.avgResponseTime)
      };
    } catch (error) {
      throw new Error(`Health check failed: ${error.message}`);
    }
  }

  /**
   * Cleanup resources
   */
  async onDispose() {
    // Clear analytics
    this.searchAnalytics.popularQueries.clear();
    
    this.logger.info('SearchService disposed');
  }
}

module.exports = SearchService;