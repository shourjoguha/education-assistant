const BaseRepository = require('./base/BaseRepository');

/**
 * Content Repository
 * Handles content sources, metadata management, and topic linking
 */
class ContentRepository extends BaseRepository {
  constructor(database, cache, logger) {
    super(database, cache, logger);
  }

  /**
   * Override base methods
   */
  getTableName() {
    return 'content_sources';
  }

  getCachePrefix() {
    return 'content:';
  }

  getCacheTtl() {
    return 3600; // 1 hour for content
  }

  /**
   * Find content by type with metadata filtering
   */
  async findByType(contentType, options = {}) {
    const { 
      status = 'active',
      language = null,
      difficultyRange = null,
      limit = 20,
      offset = 0,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('findByType', { contentType, status, language, difficultyRange, limit, offset });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug(`Cache hit for content by type: ${contentType}`);
          return cached;
        }
      }

      const qb = this.createQueryBuilder()
        .select([
          'cs.*',
          'COUNT(DISTINCT ct.topic_id) as linked_topics_count',
          'AVG(ct.relevance_score) as avg_relevance_score'
        ])
        .leftJoin('content_topics ct', 'cs.id = ct.content_id')
        .where('cs.content_type', contentType)
        .where('cs.status', status);

      if (language) {
        qb.where('cs.language', language);
      }

      if (difficultyRange) {
        qb.where('cs.difficulty_level', '>=', difficultyRange[0])
          .where('cs.difficulty_level', '<=', difficultyRange[1]);
      }

      const { query, parameters } = qb
        .orderBy('cs.scraped_at', 'DESC')
        .limit(limit)
        .offset(offset)
        .build();

      // Add GROUP BY clause manually since query builder doesn't support it yet
      const finalQuery = query.replace(
        'ORDER BY cs.scraped_at DESC',
        'GROUP BY cs.id ORDER BY cs.scraped_at DESC'
      );

      const result = await this.executeQuery(finalQuery, parameters);

      if (useCache) {
        await this.setCache(cacheKey, result, this.cacheTtl);
      }

      return result;

    } catch (error) {
      this.logger.error(`Error finding content by type ${contentType}:`, error);
      throw this.wrapDatabaseError(error, 'findByType', { contentType, options });
    }
  }

  /**
   * Find content by URL with deduplication check
   */
  async findByUrl(url, options = {}) {
    const { includeMetadata = true, useCache = true } = options;

    try {
      const cacheKey = `${this.cachePrefix}url:${Buffer.from(url).toString('base64')}`;
      
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      let query = 'SELECT * FROM content_sources WHERE url = $1';
      
      if (includeMetadata) {
        query = `
          SELECT cs.*, 
                 COUNT(DISTINCT ct.topic_id) as linked_topics,
                 array_agg(DISTINCT t.name) FILTER (WHERE t.name IS NOT NULL) as topic_names
          FROM content_sources cs
          LEFT JOIN content_topics ct ON cs.id = ct.content_id
          LEFT JOIN topics t ON ct.topic_id = t.id
          WHERE cs.url = $1
          GROUP BY cs.id
        `;
      }

      const result = await this.executeQuery(query, [url]);
      const content = result.length > 0 ? result[0] : null;

      if (content && useCache) {
        await this.setCache(cacheKey, content, this.cacheTtl);
      }

      return content;

    } catch (error) {
      this.logger.error(`Error finding content by URL ${url}:`, error);
      throw this.wrapDatabaseError(error, 'findByUrl', { url, options });
    }
  }

  /**
   * Create content with automatic topic linking
   */
  async createWithTopicLinking(contentData, options = {}) {
    const { 
      autoLinkTopics = true, 
      relevanceThreshold = 0.6,
      maxTopics = 5 
    } = options;

    try {
      return await this.transaction(async (tx) => {
        // Check for existing content by URL
        const existing = await this.findByUrl(contentData.url, { useCache: false });
        if (existing) {
          this.logger.debug(`Content already exists for URL: ${contentData.url}`);
          return existing;
        }

        // Generate content hash for deduplication
        const contentHash = this.generateContentHash(contentData);
        contentData.content_hash = contentHash;

        // Create the content
        const content = await this.createWithTransaction(tx, contentData);

        // Auto-link to topics if enabled
        if (autoLinkTopics) {
          const topicLinks = await this.detectTopicRelevance(
            content, 
            relevanceThreshold, 
            maxTopics
          );

          if (topicLinks.length > 0) {
            await this.createTopicLinks(tx, content.id, topicLinks);
          }
        }

        // Invalidate related caches
        await this.invalidateCachePattern('findByType:*');

        this.logger.debug(`Created content with topic linking: ${content.title}`);
        return content;
      });

    } catch (error) {
      this.logger.error('Error creating content with topic linking:', error);
      throw this.wrapDatabaseError(error, 'createWithTopicLinking', { contentData });
    }
  }

  /**
   * Detect topic relevance using content analysis
   */
  async detectTopicRelevance(content, threshold = 0.6, maxTopics = 5) {
    try {
      // Get all active topics for comparison
      const topicsQuery = `
        SELECT id, name, category, description, 
               COALESCE(metadata->>'keywords', '') as keywords
        FROM topics 
        WHERE status = 'active'
      `;
      
      const topics = await this.executeQuery(topicsQuery);
      const contentText = `${content.title} ${content.description || ''}`.toLowerCase();
      
      const relevanceScores = [];

      for (const topic of topics) {
        const topicText = `${topic.name} ${topic.description || ''} ${topic.keywords}`.toLowerCase();
        
        // Calculate relevance score using text similarity
        const score = this.calculateTextSimilarity(contentText, topicText);
        
        if (score >= threshold) {
          relevanceScores.push({
            topic_id: topic.id,
            relevance_score: Math.round(score * 100) / 100,
            detection_method: 'text_similarity'
          });
        }
      }

      // Sort by relevance and limit results
      return relevanceScores
        .sort((a, b) => b.relevance_score - a.relevance_score)
        .slice(0, maxTopics);

    } catch (error) {
      this.logger.error('Error detecting topic relevance:', error);
      return [];
    }
  }

  /**
   * Create topic links for content
   */
  async createTopicLinks(tx, contentId, topicLinks) {
    try {
      for (const link of topicLinks) {
        const query = `
          INSERT INTO content_topics 
          (content_id, topic_id, relevance_score, detection_method, created_at)
          VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
          ON CONFLICT (content_id, topic_id) 
          DO UPDATE SET 
            relevance_score = EXCLUDED.relevance_score,
            detection_method = EXCLUDED.detection_method,
            updated_at = CURRENT_TIMESTAMP
        `;

        await tx.executeQuery(query, [
          contentId,
          link.topic_id,
          link.relevance_score,
          link.detection_method
        ]);
      }

      this.logger.debug(`Created ${topicLinks.length} topic links for content ${contentId}`);

    } catch (error) {
      this.logger.error('Error creating topic links:', error);
      throw error;
    }
  }

  /**
   * Update content metadata and re-analyze topic relevance
   */
  async updateWithReanalysis(id, updateData, options = {}) {
    const { reanalyzeTopics = true, relevanceThreshold = 0.6 } = options;

    try {
      return await this.transaction(async (tx) => {
        // Update the content
        const updated = await this.updateWithTransaction(tx, id, updateData);

        // Re-analyze topic relevance if requested
        if (reanalyzeTopics) {
          // Remove existing topic links
          await tx.executeQuery(
            'DELETE FROM content_topics WHERE content_id = $1',
            [id]
          );

          // Detect new topic relevance
          const topicLinks = await this.detectTopicRelevance(
            updated, 
            relevanceThreshold
          );

          if (topicLinks.length > 0) {
            await this.createTopicLinks(tx, id, topicLinks);
          }
        }

        // Invalidate caches
        await this.invalidateCache(id);
        await this.invalidateCachePattern('findByType:*');

        return updated;
      });

    } catch (error) {
      this.logger.error(`Error updating content with reanalysis ${id}:`, error);
      throw this.wrapDatabaseError(error, 'updateWithReanalysis', { id, updateData });
    }
  }

  /**
   * Find content linked to specific topics
   */
  async findByTopics(topicIds, options = {}) {
    const { 
      minRelevanceScore = 0.5,
      contentTypes = [],
      limit = 20,
      offset = 0,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('findByTopics', { topicIds, minRelevanceScore, contentTypes, limit, offset });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const qb = this.createQueryBuilder()
        .select([
          'cs.*',
          'ct.relevance_score',
          'ct.detection_method',
          't.name as topic_name'
        ])
        .join('content_topics ct', 'cs.id = ct.content_id')
        .join('topics t', 'ct.topic_id = t.id')
        .whereIn('ct.topic_id', topicIds)
        .where('ct.relevance_score', '>=', minRelevanceScore)
        .where('cs.status', 'active');

      if (contentTypes.length > 0) {
        qb.whereIn('cs.content_type', contentTypes);
      }

      const { query, parameters } = qb
        .orderBy('ct.relevance_score', 'DESC')
        .orderBy('cs.scraped_at', 'DESC')
        .limit(limit)
        .offset(offset)
        .build();

      const result = await this.executeQuery(query, parameters);

      if (useCache) {
        await this.setCache(cacheKey, result, this.cacheTtl);
      }

      return result;

    } catch (error) {
      this.logger.error(`Error finding content by topics:`, error);
      throw this.wrapDatabaseError(error, 'findByTopics', { topicIds, options });
    }
  }

  /**
   * Get content quality metrics and scoring
   */
  async getQualityMetrics(contentId, options = {}) {
    const { useCache = true } = options;

    const cacheKey = `${this.cachePrefix}quality:${contentId}`;

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const query = `
        SELECT 
          cs.*,
          COUNT(DISTINCT ct.topic_id) as topic_links,
          AVG(ct.relevance_score) as avg_relevance,
          COUNT(DISTINCT ca.user_id) as unique_viewers,
          AVG(ca.rating) as avg_rating,
          COUNT(ca.rating) as rating_count
        FROM content_sources cs
        LEFT JOIN content_topics ct ON cs.id = ct.content_id
        LEFT JOIN content_analytics ca ON cs.id = ca.content_id
        WHERE cs.id = $1
        GROUP BY cs.id
      `;

      const result = await this.executeQuery(query, [contentId]);
      
      if (result.length === 0) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Content', contentId);
      }

      const content = result[0];
      
      // Calculate quality score
      const qualityScore = this.calculateQualityScore(content);
      
      const metrics = {
        ...content,
        quality_score: qualityScore,
        metrics: {
          topic_links: content.topic_links || 0,
          avg_relevance: content.avg_relevance || 0,
          unique_viewers: content.unique_viewers || 0,
          avg_rating: content.avg_rating || 0,
          rating_count: content.rating_count || 0
        },
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, metrics, 1800); // 30 minutes
      }

      return metrics;

    } catch (error) {
      this.logger.error(`Error getting quality metrics for content ${contentId}:`, error);
      throw this.wrapDatabaseError(error, 'getQualityMetrics', { contentId });
    }
  }

  /**
   * Batch update content status
   */
  async batchUpdateStatus(contentIds, status, options = {}) {
    const { reason = null } = options;

    try {
      const updates = contentIds.map(id => ({
        id,
        data: { 
          status, 
          updated_at: new Date(),
          ...(reason && { metadata: { status_reason: reason } })
        }
      }));

      const results = await this.batchUpdate(updates);

      // Invalidate related caches
      await this.invalidateCachePattern('findByType:*');
      
      this.logger.info(`Batch updated ${contentIds.length} content items to status: ${status}`);
      
      return results;

    } catch (error) {
      this.logger.error('Error batch updating content status:', error);
      throw this.wrapDatabaseError(error, 'batchUpdateStatus', { contentIds, status });
    }
  }

  /**
   * Find duplicate content based on hash or similarity
   */
  async findDuplicates(options = {}) {
    const { 
      method = 'hash', // 'hash' or 'similarity'
      similarityThreshold = 0.9,
      limit = 100,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('findDuplicates', { method, similarityThreshold, limit });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      let query;
      let params = [];

      if (method === 'hash') {
        query = `
          SELECT content_hash, array_agg(id) as duplicate_ids, COUNT(*) as count
          FROM content_sources
          WHERE status = 'active'
          GROUP BY content_hash
          HAVING COUNT(*) > 1
          ORDER BY COUNT(*) DESC
          LIMIT $1
        `;
        params = [limit];
      } else {
        // Similarity-based detection (more expensive)
        query = `
          SELECT DISTINCT 
            c1.id as id1, c1.title as title1, c1.url as url1,
            c2.id as id2, c2.title as title2, c2.url as url2,
            similarity(c1.title, c2.title) as title_similarity
          FROM content_sources c1
          JOIN content_sources c2 ON c1.id < c2.id
          WHERE c1.status = 'active' AND c2.status = 'active'
            AND similarity(c1.title, c2.title) > $1
          ORDER BY title_similarity DESC
          LIMIT $2
        `;
        params = [similarityThreshold, limit];
      }

      const result = await this.executeQuery(query, params);

      if (useCache) {
        await this.setCache(cacheKey, result, 3600); // 1 hour
      }

      return result;

    } catch (error) {
      this.logger.error('Error finding duplicate content:', error);
      throw this.wrapDatabaseError(error, 'findDuplicates', { options });
    }
  }

  /**
   * Helper method to generate content hash
   */
  generateContentHash(contentData) {
    const crypto = require('crypto');
    const hashInput = `${contentData.url}${contentData.title}${contentData.description || ''}`;
    return crypto.createHash('sha256').update(hashInput).digest('hex');
  }

  /**
   * Helper method to calculate text similarity
   */
  calculateTextSimilarity(text1, text2) {
    // Simple Jaccard similarity for now
    const words1 = new Set(text1.split(/\s+/));
    const words2 = new Set(text2.split(/\s+/));
    
    const intersection = new Set([...words1].filter(x => words2.has(x)));
    const union = new Set([...words1, ...words2]);
    
    return intersection.size / union.size;
  }

  /**
   * Helper method to calculate quality score
   */
  calculateQualityScore(content) {
    let score = 0;
    
    // Base score from topic links (0-40 points)
    const topicLinks = content.topic_links || 0;
    score += Math.min(topicLinks * 8, 40);
    
    // Relevance score (0-30 points)
    const avgRelevance = content.avg_relevance || 0;
    score += avgRelevance * 30;
    
    // User engagement (0-30 points)
    const avgRating = content.avg_rating || 0;
    const ratingCount = content.rating_count || 0;
    if (ratingCount > 0) {
      score += (avgRating / 5) * 20; // Rating component
      score += Math.min(ratingCount / 10, 1) * 10; // Engagement component
    }
    
    return Math.round(score);
  }
}

module.exports = ContentRepository;