const Joi = require('joi');
const crypto = require('crypto');
const BaseModel = require('./base/BaseModel');

/**
 * Content Model
 * Represents content sources with URL validation and metadata management
 */
class Content extends BaseModel {
  constructor(data = {}) {
    super(data);
  }

  /**
   * Define validation schema for Content
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      url: Joi.string()
        .uri({ scheme: ['http', 'https'] })
        .max(2048)
        .required()
        .messages({
          'string.uri': 'URL must be a valid HTTP or HTTPS URL',
          'string.max': 'URL cannot exceed 2048 characters',
          'any.required': 'URL is required'
        }),
      
      title: Joi.string()
        .trim()
        .min(1)
        .max(500)
        .required()
        .messages({
          'string.empty': 'Title is required',
          'string.min': 'Title must be at least 1 character',
          'string.max': 'Title cannot exceed 500 characters'
        }),
      
      description: Joi.string()
        .trim()
        .max(2000)
        .allow('')
        .optional()
        .messages({
          'string.max': 'Description cannot exceed 2000 characters'
        }),
      
      content_type: Joi.string()
        .valid(
          'article',
          'video',
          'tutorial',
          'documentation',
          'book',
          'course',
          'podcast',
          'presentation',
          'research_paper',
          'blog_post',
          'forum_post',
          'wiki',
          'other'
        )
        .required()
        .messages({
          'any.only': 'Content type must be one of the predefined types'
        }),
      
      difficulty_level: Joi.number()
        .integer()
        .min(1)
        .max(5)
        .optional()
        .messages({
          'number.min': 'Difficulty level must be between 1 and 5',
          'number.max': 'Difficulty level must be between 1 and 5'
        }),
      
      language: Joi.string()
        .length(2)
        .lowercase()
        .default('en')
        .optional()
        .messages({
          'string.length': 'Language must be a 2-character ISO code'
        }),
      
      metadata: Joi.object({
        author: Joi.string().max(255).optional(),
        publisher: Joi.string().max(255).optional(),
        publication_date: Joi.date().optional(),
        word_count: Joi.number().integer().min(0).optional(),
        reading_time_minutes: Joi.number().integer().min(0).optional(),
        tags: Joi.array().items(Joi.string().max(50)).optional(),
        category: Joi.string().max(100).optional(),
        source_domain: Joi.string().max(255).optional(),
        last_modified: Joi.date().optional(),
        content_length: Joi.number().integer().min(0).optional(),
        media_duration_seconds: Joi.number().integer().min(0).optional(),
        thumbnail_url: Joi.string().uri().optional(),
        external_id: Joi.string().max(255).optional()
      })
        .default({})
        .optional(),
      
      content_hash: Joi.string()
        .length(64)
        .pattern(/^[a-f0-9]{64}$/)
        .required()
        .messages({
          'string.length': 'Content hash must be 64 characters',
          'string.pattern.base': 'Content hash must be a valid SHA-256 hash'
        }),
      
      scraped_at: Joi.date()
        .default(() => new Date())
        .optional(),
      
      status: Joi.string()
        .valid('active', 'inactive', 'pending', 'failed', 'archived', 'duplicate')
        .default('pending')
        .optional(),
      
      quality_score: Joi.number()
        .precision(2)
        .min(0)
        .max(1)
        .allow(null)
        .optional()
        .messages({
          'number.min': 'Quality score must be between 0 and 1',
          'number.max': 'Quality score must be between 0 and 1'
        }),
      
      relevance_score: Joi.number()
        .precision(2)
        .min(0)
        .max(1)
        .allow(null)
        .optional()
        .messages({
          'number.min': 'Relevance score must be between 0 and 1',
          'number.max': 'Relevance score must be between 0 and 1'
        }),
      
      topic_ids: Joi.array()
        .items(Joi.number().integer().positive())
        .default([])
        .optional(),
      
      crawl_frequency: Joi.string()
        .valid('never', 'daily', 'weekly', 'monthly', 'quarterly')
        .default('never')
        .optional(),
      
      last_crawled_at: Joi.date()
        .allow(null)
        .optional(),
      
      crawl_error: Joi.string()
        .max(1000)
        .allow(null)
        .optional(),
      
      created_by: Joi.number()
        .integer()
        .positive()
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'url', 'title', 'description', 'content_type', 'difficulty_level',
      'language', 'metadata', 'status', 'quality_score', 'relevance_score',
      'topic_ids', 'crawl_frequency'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'url', 'title', 'description', 'content_type', 'difficulty_level',
      'language', 'metadata', 'content_hash', 'scraped_at', 'status',
      'quality_score', 'relevance_score', 'topic_ids', 'crawl_frequency',
      'last_crawled_at', 'crawl_error', 'created_by', 'created_at', 'updated_at'
    ];
  }

  /**
   * Validate URL format and accessibility
   */
  validateUrl() {
    const url = this.get('url');
    
    if (!url) {
      throw new Error('URL is required for validation');
    }

    // Check for common invalid patterns
    const invalidPatterns = [
      /localhost/i,
      /127\.0\.0\.1/,
      /192\.168\./,
      /10\./,
      /172\.(1[6-9]|2[0-9]|3[0-1])\./
    ];

    for (const pattern of invalidPatterns) {
      if (pattern.test(url)) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('URL cannot point to local or private network addresses');
      }
    }

    // Extract and validate domain
    try {
      const urlObj = new URL(url);
      const domain = urlObj.hostname;
      
      // Update metadata with source domain
      const metadata = this.get('metadata') || {};
      metadata.source_domain = domain;
      this.set('metadata', metadata);
      
      return true;
    } catch (error) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError(`Invalid URL format: ${error.message}`);
    }
  }

  /**
   * Generate content hash from URL and title
   */
  generateContentHash(content = null) {
    const url = this.get('url');
    const title = this.get('title');
    
    if (!url || !title) {
      throw new Error('URL and title are required to generate content hash');
    }

    // Use content if provided, otherwise use URL + title
    const hashInput = content || `${url}:${title}`;
    const hash = crypto.createHash('sha256').update(hashInput, 'utf8').digest('hex');
    
    this.set('content_hash', hash);
    return hash;
  }

  /**
   * Check for duplicate content based on hash
   */
  static async checkForDuplicate(contentHash, existingContent = []) {
    return existingContent.find(content => content.content_hash === contentHash);
  }

  /**
   * Calculate quality score based on various factors
   */
  calculateQualityScore() {
    let score = 0.5; // Base score
    const metadata = this.get('metadata') || {};
    
    // Factor 1: Content length (if available)
    const wordCount = metadata.word_count;
    if (wordCount) {
      if (wordCount >= 1000) score += 0.2;
      else if (wordCount >= 500) score += 0.1;
      else if (wordCount < 100) score -= 0.1;
    }
    
    // Factor 2: Metadata completeness
    const metadataFields = ['author', 'publication_date', 'category'];
    const completedFields = metadataFields.filter(field => metadata[field]).length;
    score += (completedFields / metadataFields.length) * 0.15;
    
    // Factor 3: Content type reliability
    const reliableTypes = ['documentation', 'research_paper', 'course', 'tutorial'];
    if (reliableTypes.includes(this.get('content_type'))) {
      score += 0.1;
    }
    
    // Factor 4: Domain reputation (simplified)
    const domain = metadata.source_domain;
    if (domain) {
      const trustedDomains = [
        'wikipedia.org', 'github.com', 'stackoverflow.com', 'medium.com',
        'coursera.org', 'edx.org', 'khanacademy.org', 'mit.edu', 'stanford.edu'
      ];
      
      if (trustedDomains.some(trusted => domain.includes(trusted))) {
        score += 0.15;
      }
    }
    
    // Ensure score is within bounds
    score = Math.max(0, Math.min(1, score));
    score = Math.round(score * 100) / 100; // Round to 2 decimal places
    
    this.set('quality_score', score);
    this.emit('quality_score.calculated', { score });
    
    return score;
  }

  /**
   * Update relevance score for specific topics
   */
  updateRelevanceScore(topicRelevanceMap = {}) {
    const topicIds = this.get('topic_ids') || [];
    
    if (topicIds.length === 0) {
      this.set('relevance_score', 0);
      return 0;
    }
    
    // Calculate average relevance across all associated topics
    let totalRelevance = 0;
    let validTopics = 0;
    
    for (const topicId of topicIds) {
      if (topicRelevanceMap[topicId] !== undefined) {
        totalRelevance += topicRelevanceMap[topicId];
        validTopics++;
      }
    }
    
    const relevanceScore = validTopics > 0 ? totalRelevance / validTopics : 0.5;
    const roundedScore = Math.round(relevanceScore * 100) / 100;
    
    this.set('relevance_score', roundedScore);
    this.emit('relevance_score.updated', { score: roundedScore, topicIds });
    
    return roundedScore;
  }

  /**
   * Add topic association
   */
  addTopic(topicId) {
    if (!topicId || !Number.isInteger(topicId) || topicId <= 0) {
      throw new Error('Topic ID must be a positive integer');
    }

    const topicIds = this.get('topic_ids') || [];
    if (!topicIds.includes(topicId)) {
      topicIds.push(topicId);
      this.set('topic_ids', topicIds);
      this.emit('topic.added', { topicId });
    }
    
    return this;
  }

  /**
   * Remove topic association
   */
  removeTopic(topicId) {
    const topicIds = this.get('topic_ids') || [];
    const index = topicIds.indexOf(topicId);
    
    if (index > -1) {
      topicIds.splice(index, 1);
      this.set('topic_ids', topicIds);
      this.emit('topic.removed', { topicId });
    }
    
    return this;
  }

  /**
   * Update metadata field
   */
  updateMetadata(key, value) {
    const metadata = this.get('metadata') || {};
    metadata[key] = value;
    this.set('metadata', metadata);
    this.emit('metadata.updated', { key, value });
    return this;
  }

  /**
   * Mark content as crawled
   */
  markCrawled(success = true, error = null) {
    this.set('last_crawled_at', new Date());
    
    if (success) {
      this.set('status', 'active');
      this.set('crawl_error', null);
    } else {
      this.set('status', 'failed');
      this.set('crawl_error', error);
    }
    
    this.emit('crawl.completed', { success, error });
    return this;
  }

  /**
   * Check if content needs recrawling
   */
  needsRecrawl() {
    const frequency = this.get('crawl_frequency');
    const lastCrawled = this.get('last_crawled_at');
    
    if (frequency === 'never' || !lastCrawled) {
      return false;
    }
    
    const now = new Date();
    const timeDiff = now - lastCrawled;
    
    const intervals = {
      'daily': 24 * 60 * 60 * 1000,
      'weekly': 7 * 24 * 60 * 60 * 1000,
      'monthly': 30 * 24 * 60 * 60 * 1000,
      'quarterly': 90 * 24 * 60 * 60 * 1000
    };
    
    return timeDiff >= (intervals[frequency] || Infinity);
  }

  /**
   * Get content age in days
   */
  getContentAge() {
    const scrapedAt = this.get('scraped_at');
    if (!scrapedAt) return null;
    
    const now = new Date();
    const ageMs = now - scrapedAt;
    return Math.floor(ageMs / (24 * 60 * 60 * 1000));
  }

  /**
   * Get reading time estimate
   */
  getReadingTimeEstimate() {
    const metadata = this.get('metadata') || {};
    
    // Return stored reading time if available
    if (metadata.reading_time_minutes) {
      return metadata.reading_time_minutes;
    }
    
    // Calculate from word count (average 200 words per minute)
    if (metadata.word_count) {
      return Math.ceil(metadata.word_count / 200);
    }
    
    return null;
  }

  /**
   * Override validate to include custom validations
   */
  validate(options = {}) {
    // Run base validation first
    super.validate(options);
    
    // Run custom validations
    this.validateUrl();
    
    return this;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.content_age_days = this.getContentAge();
    json.reading_time_estimate = this.getReadingTimeEstimate();
    json.needs_recrawl = this.needsRecrawl();
    
    return json;
  }

  /**
   * Create content with automatic hash generation
   */
  static create(data, content = null) {
    const contentModel = new Content(data);
    
    // Generate content hash if not provided
    if (!contentModel.get('content_hash')) {
      contentModel.generateContentHash(content);
    }
    
    // Calculate initial quality score
    contentModel.calculateQualityScore();
    
    return contentModel;
  }

  /**
   * Get available content types
   */
  static getAvailableContentTypes() {
    return [
      { type: 'article', description: 'Written article or blog post' },
      { type: 'video', description: 'Video content' },
      { type: 'tutorial', description: 'Step-by-step tutorial' },
      { type: 'documentation', description: 'Technical documentation' },
      { type: 'book', description: 'Book or e-book' },
      { type: 'course', description: 'Online course' },
      { type: 'podcast', description: 'Audio podcast' },
      { type: 'presentation', description: 'Presentation or slides' },
      { type: 'research_paper', description: 'Academic research paper' },
      { type: 'blog_post', description: 'Blog post' },
      { type: 'forum_post', description: 'Forum discussion post' },
      { type: 'wiki', description: 'Wiki page' },
      { type: 'other', description: 'Other content type' }
    ];
  }

  /**
   * Get crawl frequencies
   */
  static getCrawlFrequencies() {
    return [
      { frequency: 'never', description: 'Never recrawl' },
      { frequency: 'daily', description: 'Recrawl daily' },
      { frequency: 'weekly', description: 'Recrawl weekly' },
      { frequency: 'monthly', description: 'Recrawl monthly' },
      { frequency: 'quarterly', description: 'Recrawl quarterly' }
    ];
  }
}

module.exports = Content;