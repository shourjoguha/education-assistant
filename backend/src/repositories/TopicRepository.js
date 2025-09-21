const BaseRepository = require('./base/BaseRepository');

/**
 * Topic Repository
 * Handles all database operations for topics including relationships and analytics
 */
class TopicRepository extends BaseRepository {
  constructor(database, neo4j, cache, logger) {
    super(database, cache, logger);
    this.neo4j = neo4j;
  }

  /**
   * Override base methods
   */
  getTableName() {
    return 'topics';
  }

  getCachePrefix() {
    return 'topic:';
  }

  getCacheTtl() {
    return 1800; // 30 minutes for topics
  }

  /**
   * Find topics with filters, pagination, and sorting
   */
  async findWithFilters(options = {}) {
    const {
      search,
      filters = {},
      pagination = { limit: 20, offset: 0 },
      sorting = { sortBy: 'name', sortOrder: 'ASC' },
      useCache = true
    } = options;

    const cacheKey = this.generateCacheKey('findWithFilters', { search, filters, pagination, sorting });

    try {
      // Check cache first
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug('Cache hit for findWithFilters');
          return cached;
        }
      }

      // Build base query
      let query = `
        SELECT t.*, 
               COUNT(*) OVER() as total_count
        FROM topics t
        WHERE t.status = 'active'
      `;
      
      const params = [];
      let paramIndex = 1;

      // Add search filter
      if (search) {
        query += ` AND (t.name ILIKE $${paramIndex} OR t.description ILIKE $${paramIndex})`;
        params.push(`%${search}%`);
        paramIndex++;
      }

      // Add category filter
      if (filters.category) {
        query += ` AND t.category = $${paramIndex}`;
        params.push(filters.category);
        paramIndex++;
      }

      // Add difficulty filter
      if (filters.difficulty) {
        query += ` AND t.difficulty_level = $${paramIndex}`;
        params.push(filters.difficulty);
        paramIndex++;
      }

      // Add status filter
      if (filters.status) {
        query += ` AND t.status = $${paramIndex}`;
        params.push(filters.status);
        paramIndex++;
      }

      // Add sorting
      const validSortFields = ['name', 'category', 'difficulty_level', 'created_at', 'updated_at'];
      const sortBy = validSortFields.includes(sorting.sortBy) ? sorting.sortBy : 'name';
      const sortOrder = ['ASC', 'DESC'].includes(sorting.sortOrder?.toUpperCase()) ? sorting.sortOrder.toUpperCase() : 'ASC';
      
      query += ` ORDER BY t.${sortBy} ${sortOrder}`;

      // Add pagination
      query += ` LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
      params.push(pagination.limit, pagination.offset);

      const result = await this.executeQuery(query, params);
      
      const topics = result.map(row => {
        const { total_count, ...topic } = row;
        return topic;
      });

      const totalCount = result.length > 0 ? parseInt(result[0].total_count) : 0;

      const response = {
        topics,
        totalCount,
        pagination: {
          limit: pagination.limit,
          offset: pagination.offset,
          total: totalCount,
          pages: Math.ceil(totalCount / pagination.limit)
        }
      };

      // Cache the result
      if (useCache) {
        await this.setCache(cacheKey, response, this.cacheTtl);
      }

      return response;

    } catch (error) {
      this.logger.error('Error finding topics with filters:', error);
      throw this.wrapDatabaseError(error, 'findWithFilters', { options });
    }
  }

  /**
   * Find topics by category with caching
   */
  async findByCategory(category, options = {}) {
    const { 
      limit = 20, 
      offset = 0, 
      orderBy = 'name',
      orderDirection = 'ASC',
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('findByCategory', { category, limit, offset, orderBy, orderDirection });

    try {
      // Check cache first
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug(`Cache hit for topics by category: ${category}`);
          return cached;
        }
      }

      const query = `
        SELECT t.*, 
               COUNT(tr.target_topic_id) as relationship_count,
               AVG(tr.strength) as avg_relationship_strength
        FROM topics t
        LEFT JOIN topic_relationships tr ON t.id = tr.source_topic_id
        WHERE t.category = $1 AND t.status = 'active'
        GROUP BY t.id
        ORDER BY ${orderBy} ${orderDirection}
        LIMIT $2 OFFSET $3
      `;

      const result = await this.executeQuery(query, [category, limit, offset]);

      // Cache the result
      if (useCache) {
        await this.setCache(cacheKey, result, this.cacheTtl);
      }

      return result;

    } catch (error) {
      this.logger.error(`Error finding topics by category ${category}:`, error);
      throw this.wrapDatabaseError(error, 'findByCategory', { category, options });
    }
  }

  /**
   * Find related topics using Neo4j graph relationships
   */
  async findRelated(topicId, options = {}) {
    const { 
      depth = 2, 
      relationshipTypes = ['PREREQUISITE', 'RELATED', 'BUILDS_ON'],
      minStrength = 0.3,
      limit = 10,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('findRelated', { topicId, depth, relationshipTypes, minStrength, limit });

    try {
      // Check cache first
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug(`Cache hit for related topics: ${topicId}`);
          return cached;
        }
      }

      // Use Neo4j for graph traversal
      const session = this.neo4j.session();
      
      try {
        const query = `
          MATCH (source:Topic {id: $topicId})
          MATCH (source)-[r:${relationshipTypes.join('|')}*1..${depth}]-(related:Topic)
          WHERE r.strength >= $minStrength
          WITH related, 
               collect(r) as relationships,
               avg(r.strength) as avgStrength,
               count(r) as pathCount
          RETURN related.id as id,
                 related.name as name,
                 related.category as category,
                 related.difficulty_level as difficulty_level,
                 avgStrength,
                 pathCount
          ORDER BY avgStrength DESC, pathCount DESC
          LIMIT $limit
        `;

        const result = await session.run(query, {
          topicId: parseInt(topicId),
          minStrength,
          limit
        });

        const relatedTopics = result.records.map(record => ({
          id: record.get('id'),
          name: record.get('name'),
          category: record.get('category'),
          difficulty_level: record.get('difficulty_level'),
          relationship_strength: record.get('avgStrength'),
          path_count: record.get('pathCount')
        }));

        // Cache the result
        if (useCache) {
          await this.setCache(cacheKey, relatedTopics, this.cacheTtl);
        }

        return relatedTopics;

      } finally {
        await session.close();
      }

    } catch (error) {
      this.logger.error(`Error finding related topics for ${topicId}:`, error);
      throw this.wrapDatabaseError(error, 'findRelated', { topicId, options });
    }
  }

  /**
   * Create topic with automatic relationship detection
   */
  async createWithRelationships(topicData, options = {}) {
    const { detectRelationships = true, relationshipThreshold = 0.5 } = options;

    try {
      return await this.transaction(async (tx) => {
        // Create the topic first
        const topic = await this.createWithTransaction(tx, topicData);

        // Detect and create relationships if enabled
        if (detectRelationships) {
          const relationships = await this.detectTopicRelationships(
            topic, 
            relationshipThreshold
          );

          if (relationships.length > 0) {
            await this.createRelationships(tx, topic.id, relationships);
          }
        }

        // Invalidate related caches
        await this.invalidateCachePattern('findByCategory:*');
        await this.invalidateCachePattern('findRelated:*');

        this.logger.debug(`Created topic with relationships: ${topic.name}`);
        return topic;
      });

    } catch (error) {
      this.logger.error('Error creating topic with relationships:', error);
      throw this.wrapDatabaseError(error, 'createWithRelationships', { topicData });
    }
  }

  /**
   * Detect potential relationships for a topic using NLP and existing data
   */
  async detectTopicRelationships(topic, threshold = 0.5) {
    try {
      // Find similar topics based on name and description
      const query = `
        SELECT id, name, category, description,
               similarity(name, $1) as name_similarity,
               similarity(COALESCE(description, ''), $2) as desc_similarity
        FROM topics
        WHERE id != $3 
          AND status = 'active'
          AND (similarity(name, $1) > $4 OR similarity(COALESCE(description, ''), $2) > $4)
        ORDER BY GREATEST(name_similarity, desc_similarity) DESC
        LIMIT 10
      `;

      const similarTopics = await this.executeQuery(query, [
        topic.name,
        topic.description || '',
        topic.id,
        threshold
      ]);

      const relationships = [];

      for (const similarTopic of similarTopics) {
        const strength = Math.max(similarTopic.name_similarity, similarTopic.desc_similarity);
        
        // Determine relationship type based on categories and similarity
        let relationshipType = 'RELATED';
        
        if (similarTopic.category === topic.category) {
          relationshipType = 'RELATED';
        } else if (this.isPrerequisiteCategory(similarTopic.category, topic.category)) {
          relationshipType = 'PREREQUISITE';
        } else if (this.isBuildingOnCategory(topic.category, similarTopic.category)) {
          relationshipType = 'BUILDS_ON';
        }

        relationships.push({
          target_topic_id: similarTopic.id,
          relationship_type: relationshipType,
          strength: Math.round(strength * 100) / 100,
          confidence: strength > 0.7 ? 0.8 : 0.6,
          auto_detected: true
        });
      }

      return relationships;

    } catch (error) {
      this.logger.error('Error detecting topic relationships:', error);
      return [];
    }
  }

  /**
   * Create relationships between topics
   */
  async createRelationships(tx, sourceTopicId, relationships) {
    try {
      for (const relationship of relationships) {
        const query = `
          INSERT INTO topic_relationships 
          (source_topic_id, target_topic_id, relationship_type, strength, confidence, created_at)
          VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
          ON CONFLICT (source_topic_id, target_topic_id, relationship_type) 
          DO UPDATE SET 
            strength = EXCLUDED.strength,
            confidence = EXCLUDED.confidence,
            updated_at = CURRENT_TIMESTAMP
          RETURNING id
        `;

        await tx.executeQuery(query, [
          sourceTopicId,
          relationship.target_topic_id,
          relationship.relationship_type,
          relationship.strength,
          relationship.confidence
        ]);
      }

      // Also create relationships in Neo4j for graph operations
      await this.syncRelationshipsToNeo4j(sourceTopicId, relationships);

    } catch (error) {
      this.logger.error('Error creating topic relationships:', error);
      throw error;
    }
  }

  /**
   * Sync relationships to Neo4j for graph operations
   */
  async syncRelationshipsToNeo4j(sourceTopicId, relationships) {
    const session = this.neo4j.session();
    
    try {
      for (const relationship of relationships) {
        const query = `
          MATCH (source:Topic {id: $sourceId})
          MATCH (target:Topic {id: $targetId})
          MERGE (source)-[r:${relationship.relationship_type}]->(target)
          SET r.strength = $strength,
              r.confidence = $confidence,
              r.updated_at = datetime()
        `;

        await session.run(query, {
          sourceId: sourceTopicId,
          targetId: relationship.target_topic_id,
          strength: relationship.strength,
          confidence: relationship.confidence
        });
      }

    } finally {
      await session.close();
    }
  }

  /**
   * Get topic analytics and usage tracking
   */
  async getTopicAnalytics(topicId, options = {}) {
    const { timeRange = '30 days', useCache = true } = options;

    const cacheKey = this.generateCacheKey('getTopicAnalytics', { topicId, timeRange });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Get basic topic info with relationship counts
      const topicQuery = `
        SELECT t.*,
               COUNT(DISTINCT tr_out.id) as outgoing_relationships,
               COUNT(DISTINCT tr_in.id) as incoming_relationships,
               AVG(tr_out.strength) as avg_outgoing_strength,
               AVG(tr_in.strength) as avg_incoming_strength
        FROM topics t
        LEFT JOIN topic_relationships tr_out ON t.id = tr_out.source_topic_id
        LEFT JOIN topic_relationships tr_in ON t.id = tr_in.target_topic_id
        WHERE t.id = $1
        GROUP BY t.id
      `;

      const topicResult = await this.executeQuery(topicQuery, [topicId]);
      
      if (topicResult.length === 0) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', topicId);
      }

      const topic = topicResult[0];

      // Get learning path usage (if analytics table exists)
      const usageQuery = `
        SELECT 
          COUNT(*) as total_views,
          COUNT(DISTINCT user_id) as unique_users,
          AVG(EXTRACT(EPOCH FROM (completed_at - started_at))) as avg_completion_time
        FROM topic_analytics 
        WHERE topic_id = $1 
          AND created_at >= NOW() - INTERVAL '${timeRange}'
      `;

      let usage = { total_views: 0, unique_users: 0, avg_completion_time: null };
      
      try {
        const usageResult = await this.executeQuery(usageQuery, [topicId]);
        usage = usageResult[0] || usage;
      } catch (error) {
        // Analytics table might not exist yet
        this.logger.debug('Analytics table not available:', error.message);
      }

      const analytics = {
        topic,
        relationships: {
          outgoing: topic.outgoing_relationships,
          incoming: topic.incoming_relationships,
          avg_outgoing_strength: topic.avg_outgoing_strength,
          avg_incoming_strength: topic.avg_incoming_strength
        },
        usage,
        generated_at: new Date().toISOString()
      };

      // Cache for 15 minutes
      if (useCache) {
        await this.setCache(cacheKey, analytics, 900);
      }

      return analytics;

    } catch (error) {
      this.logger.error(`Error getting topic analytics for ${topicId}:`, error);
      throw this.wrapDatabaseError(error, 'getTopicAnalytics', { topicId, options });
    }
  }

  /**
   * Find learning paths between topics
   */
  async findLearningPaths(fromTopicId, toTopicId, options = {}) {
    const { maxDepth = 5, maxPaths = 3, useCache = true } = options;

    const cacheKey = this.generateCacheKey('findLearningPaths', { fromTopicId, toTopicId, maxDepth, maxPaths });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const session = this.neo4j.session();
      
      try {
        const query = `
          MATCH path = (start:Topic {id: $fromId})-[:PREREQUISITE|BUILDS_ON*1..${maxDepth}]->(end:Topic {id: $toId})
          WITH path, 
               reduce(totalStrength = 0, r in relationships(path) | totalStrength + r.strength) as pathStrength,
               length(path) as pathLength
          RETURN [node in nodes(path) | {
            id: node.id,
            name: node.name,
            category: node.category,
            difficulty_level: node.difficulty_level
          }] as topics,
          [rel in relationships(path) | {
            type: type(rel),
            strength: rel.strength
          }] as relationships,
          pathStrength,
          pathLength
          ORDER BY pathStrength DESC, pathLength ASC
          LIMIT $maxPaths
        `;

        const result = await session.run(query, {
          fromId: parseInt(fromTopicId),
          toId: parseInt(toTopicId),
          maxPaths
        });

        const paths = result.records.map(record => ({
          topics: record.get('topics'),
          relationships: record.get('relationships'),
          total_strength: record.get('pathStrength'),
          path_length: record.get('pathLength')
        }));

        // Cache for 1 hour
        if (useCache) {
          await this.setCache(cacheKey, paths, 3600);
        }

        return paths;

      } finally {
        await session.close();
      }

    } catch (error) {
      this.logger.error(`Error finding learning paths from ${fromTopicId} to ${toTopicId}:`, error);
      throw this.wrapDatabaseError(error, 'findLearningPaths', { fromTopicId, toTopicId, options });
    }
  }

  /**
   * Get topic recommendations based on user preferences and history
   */
  async getRecommendations(userId, options = {}) {
    const { 
      limit = 10, 
      categories = [], 
      difficultyRange = [1, 5],
      excludeCompleted = true,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getRecommendations', { userId, limit, categories, difficultyRange, excludeCompleted });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Build dynamic query based on options
      const qb = this.createQueryBuilder()
        .select([
          't.*',
          'COUNT(DISTINCT tr.target_topic_id) as connection_count',
          'AVG(tr.strength) as avg_connection_strength'
        ])
        .join('topic_relationships tr', 't.id = tr.source_topic_id')
        .where('t.status', 'active')
        .where('t.difficulty_level', '>=', difficultyRange[0])
        .where('t.difficulty_level', '<=', difficultyRange[1]);

      if (categories.length > 0) {
        qb.whereIn('t.category', categories);
      }

      if (excludeCompleted && userId) {
        qb.where('t.id', 'NOT IN', `(
          SELECT topic_id FROM user_topic_progress 
          WHERE user_id = ${userId} AND status = 'completed'
        )`);
      }

      const { query, parameters } = qb
        .orderBy('avg_connection_strength', 'DESC')
        .orderBy('connection_count', 'DESC')
        .limit(limit)
        .build();

      const recommendations = await this.executeQuery(query, parameters);

      // Cache for 30 minutes
      if (useCache) {
        await this.setCache(cacheKey, recommendations, 1800);
      }

      return recommendations;

    } catch (error) {
      this.logger.error(`Error getting recommendations for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'getRecommendations', { userId, options });
    }
  }

  /**
   * Helper method to determine if one category is a prerequisite for another
   */
  isPrerequisiteCategory(category1, category2) {
    const prerequisites = {
      'basics': ['intermediate', 'advanced'],
      'intermediate': ['advanced'],
      'fundamentals': ['application', 'advanced'],
      'theory': ['practice', 'application']
    };

    return prerequisites[category1]?.includes(category2) || false;
  }

  /**
   * Helper method to determine if one category builds on another
   */
  isBuildingOnCategory(category1, category2) {
    return this.isPrerequisiteCategory(category2, category1);
  }

  /**
   * Bulk sync topics to Neo4j
   */
  async syncToNeo4j() {
    try {
      const topics = await this.findAll({ limit: 1000 });
      const session = this.neo4j.session();

      try {
        // Clear existing topics
        await session.run('MATCH (t:Topic) DETACH DELETE t');

        // Create topics in batches
        for (const topic of topics.data) {
          const query = `
            CREATE (t:Topic {
              id: $id,
              name: $name,
              category: $category,
              difficulty_level: $difficulty_level,
              description: $description,
              status: $status,
              created_at: $created_at
            })
          `;

          await session.run(query, {
            id: topic.id,
            name: topic.name,
            category: topic.category,
            difficulty_level: topic.difficulty_level,
            description: topic.description,
            status: topic.status,
            created_at: topic.created_at
          });
        }

        this.logger.info(`Synced ${topics.data.length} topics to Neo4j`);

      } finally {
        await session.close();
      }

    } catch (error) {
      this.logger.error('Error syncing topics to Neo4j:', error);
      throw this.wrapDatabaseError(error, 'syncToNeo4j');
    }
  }
}

module.exports = TopicRepository;