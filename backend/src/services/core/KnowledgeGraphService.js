const BaseService = require('../base/BaseService');
const Joi = require('joi');

/**
 * Consolidated Knowledge Graph Service
 * Provides intelligent graph operations, learning paths, and recommendations
 * Merges functionality from knowledgeGraphService.js and graphService.js
 */
class KnowledgeGraphService extends BaseService {
  constructor(topicRepository, contentRepository, cacheService, logger, config, eventEmitter) {
    super(logger, config, eventEmitter);
    
    this.topicRepo = topicRepository;
    this.contentRepo = contentRepository;
    this.cache = cacheService;
    
    // Configuration
    this.defaultMaxDepth = config.get('graph.maxDepth', 6);
    this.cacheTimeout = config.get('graph.cacheTimeout', 3600);
    this.maxRecommendations = config.get('graph.maxRecommendations', 10);
    
    // Semantic relationship types for educational content
    this.relationshipTypes = {
      PREREQUISITE: 'REQUIRES_KNOWLEDGE_OF',
      BUILDS_ON: 'BUILDS_UPON',
      RELATED: 'RELATED_TO',
      APPLIES: 'APPLIES_TO',
      CONTAINS: 'CONTAINS_CONCEPT',
      SIMILAR: 'SIMILAR_TO',
      PART_OF: 'PART_OF',
      EXEMPLIFIES: 'EXEMPLIFIES'
    };
  }

  /**
   * Initialize the service
   */
  async onInitialize() {
    // Verify database connections
    await this.checkDatabaseConnections();
    
    // Initialize cache if needed
    if (this.cache && typeof this.cache.initialize === 'function') {
      await this.cache.initialize();
    }
    
    this.logger.info('KnowledgeGraphService initialized successfully');
  }

  /**
   * Generate learning path between two topics
   */
  async generateLearningPath(fromTopic, toTopic, options = {}) {
    const schema = Joi.object({
      fromTopic: Joi.string().required(),
      toTopic: Joi.string().required(),
      options: Joi.object({
        maxDepth: Joi.number().integer().min(1).max(10).default(this.defaultMaxDepth),
        includePrerequisites: Joi.boolean().default(true),
        difficultyProgression: Joi.boolean().default(true),
        userId: Joi.string().allow(null).default(null)
      }).default({})
    });

    const { fromTopic: validFromTopic, toTopic: validToTopic, options: validOptions } = 
      this.validateInput({ fromTopic, toTopic, options }, schema);

    return this.execute('generateLearningPath', async () => {
      const cacheKey = `learning_path:${validFromTopic}:${validToTopic}:${validOptions.maxDepth}`;
      
      // Check cache first
      const cached = await this.getCachedResult(cacheKey);
      if (cached) {
        this.logger.debug('Returning cached learning path');
        return cached;
      }

      const pathData = await this.findLearningPaths(validFromTopic, validToTopic, validOptions);
      
      // Cache the result
      await this.setCachedResult(cacheKey, pathData, this.cacheTimeout);
      
      this.emitEvent('learning_path.generated', {
        fromTopic: validFromTopic,
        toTopic: validToTopic,
        pathCount: pathData.paths.length
      });

      return pathData;
    }, { fromTopic: validFromTopic, toTopic: validToTopic });
  }

  /**
   * Find learning paths using advanced algorithms
   */
  async findLearningPaths(fromTopic, toTopic, options) {
    try {
      // First try with APOC if available
      const paths = await this.findPathsWithAPOC(fromTopic, toTopic, options);
      
      if (paths.length > 0) {
        return this.processLearningPaths(fromTopic, toTopic, paths);
      }
      
      // Fallback to basic shortest path
      const basicPaths = await this.findBasicPaths(fromTopic, toTopic, options);
      
      if (basicPaths.length > 0) {
        return this.processLearningPaths(fromTopic, toTopic, basicPaths);
      }
      
      // Try alternative path finding
      const alternativePath = await this.findAlternativePath(fromTopic, toTopic);
      return alternativePath;
      
    } catch (error) {
      this.logger.error('Error finding learning paths:', error);
      throw this.handleError(error, 'findLearningPaths');
    }
  }

  /**
   * Find paths using APOC algorithms
   */
  async findPathsWithAPOC(fromTopic, toTopic, options) {
    try {
      // Test if APOC is available
      await this.executeNeo4jQuery('RETURN apoc.version() as version');
      
      const cypher = `
        MATCH (start:Topic), (end:Topic)
        WHERE toLower(start.name) = toLower($fromTopic) 
          AND toLower(end.name) = toLower($toTopic)
        
        CALL apoc.algo.dijkstra(start, end, 
          'PREREQUISITE_FOR|RELATED_TO|USES|REQUIRES', 
          'strength', $maxDepth) 
        YIELD path, weight
        
        WITH path, weight, 
             [node IN nodes(path) | {
               name: node.name,
               difficulty: node.difficulty,
               category: node.category,
               description: node.description
             }] as pathNodes,
             [rel IN relationships(path) | {
               type: rel.type,
               strength: rel.strength
             }] as pathRels
        
        RETURN pathNodes, pathRels, weight
        ORDER BY weight ASC
        LIMIT 3
      `;
      
      return await this.executeNeo4jQuery(cypher, { 
        fromTopic, 
        toTopic, 
        maxDepth: options.maxDepth 
      });
      
    } catch (apocError) {
      this.logger.warn('APOC not available, falling back to basic algorithms');
      return [];
    }
  }

  /**
   * Find paths using basic Neo4j algorithms
   */
  async findBasicPaths(fromTopic, toTopic, options) {
    const cypher = `
      MATCH (start:Topic), (end:Topic)
      WHERE toLower(start.name) = toLower($fromTopic) 
        AND toLower(end.name) = toLower($toTopic)
      
      MATCH path = shortestPath((start)-[r*1..$maxDepth]-(end))
      WHERE ALL(rel in r WHERE type(rel) IN ['PREREQUISITE_FOR', 'RELATED_TO', 'USES', 'REQUIRES'])
      
      WITH path,
           [node IN nodes(path) | {
             name: node.name,
             difficulty: node.difficulty,
             category: node.category,
             description: node.description
           }] as pathNodes,
           [rel IN relationships(path) | {
             type: rel.type,
             strength: rel.strength
           }] as pathRels,
           reduce(weight = 0.0, rel in relationships(path) | weight + (rel.strength * 1.0)) as weight
      
      RETURN pathNodes, pathRels, weight
      ORDER BY weight DESC, length(path) ASC
      LIMIT 3
    `;
    
    return await this.executeNeo4jQuery(cypher, { 
      fromTopic, 
      toTopic, 
      maxDepth: options.maxDepth 
    });
  }

  /**
   * Find alternative learning path when direct path doesn't exist
   */
  async findAlternativePath(fromTopic, toTopic) {
    const cypher = `
      MATCH (start:Topic), (end:Topic)
      WHERE toLower(start.name) = toLower($fromTopic) 
        AND toLower(end.name) = toLower($toTopic)
      
      // Find topics in the same category as the target
      MATCH (intermediate:Topic)
      WHERE intermediate.category = end.category 
        AND intermediate.name <> start.name 
        AND intermediate.name <> end.name
      
      // Check if there's a path from start to intermediate
      MATCH path1 = shortestPath((start)-[*1..3]-(intermediate))
      MATCH path2 = shortestPath((intermediate)-[*1..2]-(end))
      
      RETURN 
        [node IN nodes(path1) | {
          name: node.name,
          difficulty: node.difficulty,
          category: node.category
        }] + 
        [node IN nodes(path2)[1..] | {
          name: node.name,
          difficulty: node.difficulty,
          category: node.category
        }] as combinedPath
      LIMIT 1
    `;

    const results = await this.executeNeo4jQuery(cypher, { fromTopic, toTopic });

    if (results.length > 0) {
      return {
        fromTopic,
        toTopic,
        paths: [{
          id: 1,
          path: results[0].combinedPath,
          weight: 1.0,
          difficulty: 'mixed',
          estimatedTime: 'varies',
          confidence: 0.6,
          type: 'alternative'
        }],
        recommendedPath: {
          path: results[0].combinedPath,
          type: 'alternative'
        }
      };
    }

    // Return basic fallback
    const relatedTopics = await this.getRelatedTopics(fromTopic, 3);
    return {
      fromTopic,
      toTopic,
      paths: [],
      message: 'No learning path found. These topics may be in unrelated domains.',
      suggestions: relatedTopics
    };
  }

  /**
   * Process and enhance learning paths
   */
  processLearningPaths(fromTopic, toTopic, rawPaths) {
    const learningPaths = rawPaths.map((result, index) => ({
      id: index + 1,
      path: result.pathNodes || [],
      relationships: result.pathRels || [],
      weight: result.weight || 0,
      difficulty: this.calculatePathDifficulty(result.pathNodes || []),
      estimatedTime: this.estimatePathTime(result.pathNodes || []),
      confidence: this.calculatePathConfidence(result.pathRels || [])
    }));

    return {
      fromTopic,
      toTopic,
      paths: learningPaths,
      recommendedPath: learningPaths[0], // Best path by weight
      alternativePaths: learningPaths.slice(1),
      generated: new Date().toISOString()
    };
  }

  /**
   * Generate personalized topic recommendations
   */
  async generateTopicRecommendations(topicName, options = {}) {
    const schema = Joi.object({
      topicName: Joi.string().required(),
      options: Joi.object({
        limit: Joi.number().integer().min(1).max(20).default(this.maxRecommendations),
        includeContent: Joi.boolean().default(true),
        userPreferences: Joi.object().allow(null).default(null),
        minRelevanceScore: Joi.number().min(0).max(1).default(0.3)
      }).default({})
    });

    const { topicName: validTopicName, options: validOptions } = 
      this.validateInput({ topicName, options }, schema);

    return this.execute('generateTopicRecommendations', async () => {
      const cacheKey = `recommendations:${validTopicName}:${validOptions.limit}`;
      
      // Check cache first
      const cached = await this.getCachedResult(cacheKey);
      if (cached) {
        this.logger.debug('Returning cached recommendations');
        return cached;
      }

      const recommendations = await this.findTopicRecommendations(validTopicName, validOptions);
      
      // Cache the result
      await this.setCachedResult(cacheKey, recommendations, this.cacheTimeout);
      
      this.emitEvent('recommendations.generated', {
        topic: validTopicName,
        count: recommendations.recommendations.length
      });

      return recommendations;
    }, { topicName: validTopicName });
  }

  /**
   * Find topic recommendations using multi-faceted algorithm
   */
  async findTopicRecommendations(topicName, options) {
    const cypher = `
      MATCH (center:Topic)
      WHERE toLower(center.name) = toLower($topicName)
      
      // Find related topics through various relationship types
      OPTIONAL MATCH (center)-[r1:REQUIRES_KNOWLEDGE_OF|BUILDS_UPON]-(prereq:Topic)
      OPTIONAL MATCH (center)-[r2:RELATED_TO|SIMILAR_TO]-(related:Topic)
      OPTIONAL MATCH (center)-[r3:PART_OF|CONTAINS_CONCEPT]-(hierarchical:Topic)
      
      // Find topics with shared content
      OPTIONAL MATCH (center)-[:RELATES_TO]-(sharedContent:Content)-[:RELATES_TO]-(contentRelated:Topic)
      WHERE contentRelated <> center
      
      // Combine all recommendations with scoring
      WITH center, 
           collect(DISTINCT {topic: prereq, type: 'prerequisite', score: 0.9, relationship: type(r1)}) +
           collect(DISTINCT {topic: related, type: 'related', score: 0.8, relationship: type(r2)}) +
           collect(DISTINCT {topic: hierarchical, type: 'hierarchical', score: 0.7, relationship: type(r3)}) +
           collect(DISTINCT {topic: contentRelated, type: 'content_based', score: 0.6, relationship: 'shared_content'}) 
           as recommendations
           
      UNWIND recommendations as rec
      WITH rec, center
      WHERE rec.topic IS NOT NULL AND rec.topic <> center AND rec.score >= $minScore
      
      // Calculate final recommendation score
      WITH rec.topic as topic, 
           rec.type as recType, 
           rec.relationship as relationship,
           rec.score as baseScore,
           abs(coalesce(topic.difficulty, 3) - coalesce(center.difficulty, 3)) as difficultyDiff
      
      WITH topic, recType, relationship, baseScore,
           baseScore * (1 - (difficultyDiff * 0.1)) as adjustedScore
           
      // Get supplementary content count
      OPTIONAL MATCH (topic)-[:RELATES_TO]-(content:Content)
      WITH topic, recType, relationship, adjustedScore, count(content) as contentCount
           
      RETURN topic, recType, relationship, adjustedScore, contentCount,
             rank() OVER (ORDER BY adjustedScore DESC) as rank
      ORDER BY adjustedScore DESC
      LIMIT $limit
    `;

    const results = await this.executeNeo4jQuery(cypher, { 
      topicName, 
      limit: options.limit * 2, // Get more to filter later
      minScore: options.minRelevanceScore 
    });

    // Enhance recommendations with reasoning and content
    const enhancedRecommendations = await Promise.all(
      results.slice(0, options.limit).map(async (rec, index) => {
        const topic = rec.topic;
        const reasoning = this.generateRecommendationReason(rec.recType, rec.relationship);
        
        let supplementaryContent = [];
        if (options.includeContent) {
          supplementaryContent = await this.getTopicContent(topic.name, 2);
        }

        return {
          rank: index + 1,
          name: topic.name,
          category: topic.category,
          difficulty: topic.difficulty || 3,
          description: topic.description,
          score: Math.round(rec.adjustedScore * 100) / 100,
          reason: reasoning,
          relationshipType: rec.relationship,
          supplementaryContent
        };
      })
    );

    return {
      success: true,
      topic: topicName,
      recommendations: enhancedRecommendations,
      metadata: {
        generatedAt: new Date().toISOString(),
        totalFound: results.length,
        algorithmVersion: '3.0'
      }
    };
  }

  /**
   * Find similar topics using graph algorithms
   */
  async findSimilarTopics(topicName, options = {}) {
    const schema = Joi.object({
      topicName: Joi.string().required(),
      options: Joi.object({
        limit: Joi.number().integer().min(1).max(20).default(10),
        algorithm: Joi.string().valid('jaccard', 'cosine').default('jaccard')
      }).default({})
    });

    const { topicName: validTopicName, options: validOptions } = 
      this.validateInput({ topicName, options }, schema);

    return this.execute('findSimilarTopics', async () => {
      const cacheKey = `similarity:${validTopicName}:${validOptions.algorithm}:${validOptions.limit}`;
      
      // Check cache first
      const cached = await this.getCachedResult(cacheKey);
      if (cached) {
        return cached;
      }

      const similarities = await this.calculateTopicSimilarity(validTopicName, validOptions);
      
      // Cache the result
      await this.setCachedResult(cacheKey, similarities, this.cacheTimeout);

      return similarities;
    }, { topicName: validTopicName });
  }

  /**
   * Calculate topic similarity using different algorithms
   */
  async calculateTopicSimilarity(topicName, options) {
    let similarityQuery;
    
    if (options.algorithm === 'jaccard') {
      similarityQuery = `
        MATCH (target:Topic)
        WHERE toLower(target.name) = toLower($topicName)
        
        MATCH (target)-[:RELATES_TO|REQUIRES_KNOWLEDGE_OF|BUILDS_UPON]-(shared)-[:RELATES_TO|REQUIRES_KNOWLEDGE_OF|BUILDS_UPON]-(similar:Topic)
        WHERE similar <> target
        
        WITH target, similar, count(shared) as sharedConnections
        MATCH (target)-[:RELATES_TO|REQUIRES_KNOWLEDGE_OF|BUILDS_UPON]-(targetConnections)
        MATCH (similar)-[:RELATES_TO|REQUIRES_KNOWLEDGE_OF|BUILDS_UPON]-(similarConnections)
        
        WITH target, similar, sharedConnections,
             count(DISTINCT targetConnections) as targetTotal,
             count(DISTINCT similarConnections) as similarTotal
             
        WITH target, similar, sharedConnections, targetTotal, similarTotal,
             toFloat(sharedConnections) / (targetTotal + similarTotal - sharedConnections) as jaccardSimilarity
             
        WHERE jaccardSimilarity > 0.1
        
        RETURN similar, jaccardSimilarity as similarity,
               'shared_relationships' as relationshipType
        ORDER BY jaccardSimilarity DESC
        LIMIT $limit
      `;
    } else {
      similarityQuery = `
        MATCH (target:Topic)
        WHERE toLower(target.name) = toLower($topicName)
        
        MATCH (similar:Topic)
        WHERE similar <> target
        
        WITH target, similar,
             CASE WHEN target.category = similar.category THEN 0.3 ELSE 0.0 END as categorySim,
             CASE 
               WHEN abs(coalesce(target.difficulty, 3) - coalesce(similar.difficulty, 3)) <= 1 THEN 0.2
               WHEN abs(coalesce(target.difficulty, 3) - coalesce(similar.difficulty, 3)) <= 2 THEN 0.1
               ELSE 0.0
             END as difficultySim
             
        OPTIONAL MATCH (target)-[:RELATES_TO]-(sharedContent:Content)-[:RELATES_TO]-(similar)
        WITH target, similar, categorySim, difficultySim, count(sharedContent) as sharedContentCount
        
        WITH target, similar, 
             categorySim + difficultySim + (sharedContentCount * 0.1) as similarity,
             'content_and_features' as relationshipType
             
        WHERE similarity > 0.2
        
        RETURN similar, similarity, relationshipType
        ORDER BY similarity DESC
        LIMIT $limit
      `;
    }

    const similarities = await this.executeNeo4jQuery(similarityQuery, { 
      topicName, 
      limit: options.limit 
    });

    return {
      success: true,
      topic: topicName,
      algorithm: options.algorithm,
      similarities: similarities.map((sim, index) => ({
        topic: sim.similar.name,
        category: sim.similar.category,
        similarity: Math.round(sim.similarity * 100) / 100,
        relationshipType: sim.relationshipType,
        reason: this.generateSimilarityReason(sim.similarity, sim.relationshipType)
      })),
      metadata: {
        generatedAt: new Date().toISOString(),
        algorithm: options.algorithm,
        totalFound: similarities.length
      }
    };
  }

  /**
   * Analyze knowledge graph structure and provide insights
   */
  async analyzeGraphStructure() {
    return this.execute('analyzeGraphStructure', async () => {
      const cacheKey = 'graph_analysis';
      
      // Check cache first
      const cached = await this.getCachedResult(cacheKey);
      if (cached) {
        return cached;
      }

      const analysis = await this.performGraphAnalysis();
      
      // Cache for 30 minutes
      await this.setCachedResult(cacheKey, analysis, 1800);

      return analysis;
    });
  }

  /**
   * Perform comprehensive graph analysis
   */
  async performGraphAnalysis() {
    const analyses = await Promise.all([
      // Basic statistics
      this.executeNeo4jQuery(`
        MATCH (n) 
        RETURN labels(n) as nodeType, count(n) as count
      `),
      
      // Relationship analysis
      this.executeNeo4jQuery(`
        MATCH ()-[r]->() 
        RETURN type(r) as relationshipType, count(r) as count, 
               avg(coalesce(r.strength, r.relevance, 0.5)) as avgWeight
        ORDER BY count DESC
      `),
      
      // Centrality analysis
      this.executeNeo4jQuery(`
        MATCH (t:Topic)-[r]-()
        WITH t, count(r) as totalConnections, 
             sum(coalesce(r.strength, r.relevance, 0.5)) as weightedConnections,
             count(DISTINCT type(r)) as relationshipTypes
        RETURN t.name as topic, t.category as category, t.difficulty as difficulty,
               totalConnections, weightedConnections, relationshipTypes,
               CASE 
                 WHEN totalConnections >= 10 THEN 'hub'
                 WHEN totalConnections >= 5 THEN 'connector' 
                 WHEN totalConnections >= 2 THEN 'member'
                 ELSE 'isolated'
               END as nodeRole
        ORDER BY totalConnections DESC, weightedConnections DESC
        LIMIT 15
      `),
      
      // Category distribution
      this.executeNeo4jQuery(`
        MATCH (t:Topic)
        OPTIONAL MATCH (t)-[r]-(related)
        WITH t.category as category, count(DISTINCT t) as topicCount, 
             avg(t.difficulty) as avgDifficulty,
             count(r) as totalConnections,
             count(DISTINCT related) as connectedNodes
        RETURN category, topicCount, round(avgDifficulty * 100.0) / 100.0 as avgDifficulty,
               totalConnections, connectedNodes,
               CASE 
                 WHEN connectedNodes > topicCount * 2 THEN 'highly_connected'
                 WHEN connectedNodes > topicCount THEN 'well_connected'
                 ELSE 'sparse'
               END as connectivity
        ORDER BY topicCount DESC
      `)
    ]);

    const [nodeStats, relationshipStats, centralityAnalysis, categoryStats] = analyses;

    // Calculate graph metrics
    const totalNodes = nodeStats.reduce((sum, stat) => sum + stat.count, 0);
    const totalRelationships = relationshipStats.reduce((sum, stat) => sum + stat.count, 0);
    const maxPossibleEdges = totalNodes * (totalNodes - 1);
    const density = maxPossibleEdges > 0 ? (totalRelationships / maxPossibleEdges) * 100 : 0;
    
    // Generate insights
    const insights = this.generateGraphInsights(categoryStats, centralityAnalysis, relationshipStats, density);

    return {
      overview: {
        totalNodes,
        totalRelationships,
        density: Math.round(density * 100) / 100,
        avgConnectionsPerNode: Math.round((totalRelationships * 2 / totalNodes) * 100) / 100,
        nodeTypes: nodeStats,
        relationshipTypes: relationshipStats.map(rel => ({
          ...rel,
          avgWeight: Math.round(rel.avgWeight * 100) / 100
        }))
      },
      centrality: {
        topNodes: centralityAnalysis.slice(0, 10),
        hubs: centralityAnalysis.filter(node => node.nodeRole === 'hub'),
        connectors: centralityAnalysis.filter(node => node.nodeRole === 'connector'),
        isolated: centralityAnalysis.filter(node => node.nodeRole === 'isolated')
      },
      categories: categoryStats,
      insights,
      healthScore: this.calculateGraphHealthScore(totalNodes, totalRelationships, density, centralityAnalysis),
      generated: new Date().toISOString()
    };
  }

  // Helper methods
  calculatePathDifficulty(pathNodes) {
    if (!pathNodes.length) return 'unknown';
    const avgDifficulty = pathNodes.reduce((sum, node) => sum + (node.difficulty || 2), 0) / pathNodes.length;
    return avgDifficulty <= 2 ? 'easy' : avgDifficulty <= 3 ? 'medium' : 'hard';
  }

  estimatePathTime(pathNodes) {
    const baseTimePerTopic = 2; // hours
    const totalHours = pathNodes.length * baseTimePerTopic;
    return totalHours <= 6 ? 'short' : totalHours <= 20 ? 'medium' : 'long';
  }

  calculatePathConfidence(pathRels) {
    if (!pathRels.length) return 0.5;
    const avgStrength = pathRels.reduce((sum, rel) => sum + (rel.strength || 0.5), 0) / pathRels.length;
    return Math.round(avgStrength * 100) / 100;
  }

  generateRecommendationReason(type, relationship) {
    const reasons = {
      prerequisite: 'This topic provides foundational knowledge needed for your current study',
      related: 'This topic shares concepts and applications with your area of interest',
      hierarchical: 'This topic is part of the broader subject area you\'re exploring',
      content_based: 'This topic appears frequently alongside your current topic in educational content'
    };
    
    return reasons[type] || 'This topic is connected to your area of study';
  }

  generateSimilarityReason(similarity, relationshipType) {
    if (similarity > 0.8) return 'Very highly related with many shared concepts';
    if (similarity > 0.6) return 'Highly related with several shared concepts';
    if (similarity > 0.4) return 'Moderately related with some shared concepts';
    return 'Somewhat related with few shared concepts';
  }

  generateGraphInsights(categoryStats, centralityAnalysis, relationshipStats, density) {
    const insights = [];
    
    // Graph density insights
    if (density < 1) {
      insights.push({
        type: 'connectivity',
        priority: 'high',
        message: `Graph density is ${density.toFixed(2)}% - consider adding more relationships between topics`,
        recommendation: 'Add cross-category relationships and prerequisite connections'
      });
    }
    
    // Hub analysis
    const hubs = centralityAnalysis.filter(node => node.nodeRole === 'hub');
    if (hubs.length > 0) {
      insights.push({
        type: 'centrality',
        priority: 'medium',
        message: `${hubs.length} hub topics identified: ${hubs.map(h => h.topic).join(', ')}`,
        recommendation: 'Create learning paths that route through these central topics'
      });
    }
    
    // Isolation analysis
    const isolated = centralityAnalysis.filter(node => node.nodeRole === 'isolated');
    if (isolated.length > 5) {
      insights.push({
        type: 'isolation',
        priority: 'high', 
        message: `${isolated.length} topics are isolated - they lack connections to other topics`,
        recommendation: 'Connect isolated topics to related concepts to improve discoverability'
      });
    }
    
    return insights;
  }

  calculateGraphHealthScore(totalNodes, totalRelationships, density, centralityAnalysis) {
    let score = 50; // Base score
    
    // Connectivity score (0-30 points)
    if (density > 5) score += 30;
    else if (density > 2) score += 20;
    else if (density > 1) score += 10;
    
    // Hub distribution score (0-20 points)
    const hubs = centralityAnalysis.filter(node => node.nodeRole === 'hub').length;
    const hubRatio = hubs / totalNodes;
    if (hubRatio > 0.1) score += 20;
    else if (hubRatio > 0.05) score += 15;
    else if (hubRatio > 0.02) score += 10;
    
    return Math.min(score, 100);
  }

  async getRelatedTopics(topicName, limit = 5) {
    try {
      const results = await this.executeNeo4jQuery(`
        MATCH (t:Topic)-[r]-(related:Topic)
        WHERE toLower(t.name) = toLower($topicName)
        RETURN related.name as name, r.type as relationship, r.strength as strength
        ORDER BY r.strength DESC
        LIMIT $limit
      `, { topicName, limit });
      
      return results.map(r => ({ name: r.name, relationship: r.relationship }));
    } catch (error) {
      return [];
    }
  }

  async getTopicContent(topicName, limit = 2) {
    try {
      const results = await this.executeNeo4jQuery(`
        MATCH (t:Topic)-[:RELATES_TO]-(c:Content)
        WHERE toLower(t.name) = toLower($topicName)
        RETURN c
        ORDER BY c.difficulty ASC
        LIMIT $limit
      `, { topicName, limit });
      
      return results.map(c => ({
        title: c.c.title,
        url: c.c.url,
        type: c.c.type
      }));
    } catch (error) {
      return [];
    }
  }

  // Database and cache helper methods
  async executeNeo4jQuery(cypher, params = {}) {
    // This would use the database manager to execute Neo4j queries
    // For now, we'll use the existing database connection pattern
    const { executeNeo4jQuery } = require('../../config/database');
    return executeNeo4jQuery(cypher, params);
  }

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

  async checkDatabaseConnections() {
    // Verify Neo4j connection
    try {
      await this.executeNeo4jQuery('RETURN 1 as test');
      this.logger.debug('Neo4j connection verified');
    } catch (error) {
      throw new Error(`Neo4j connection failed: ${error.message}`);
    }
  }

  async checkHealth() {
    try {
      await this.checkDatabaseConnections();
      
      const stats = await this.executeNeo4jQuery(`
        MATCH (n) RETURN count(n) as nodeCount
      `);
      
      return {
        status: 'healthy',
        nodeCount: stats[0]?.nodeCount || 0,
        cacheAvailable: !!this.cache
      };
    } catch (error) {
      throw new Error(`Health check failed: ${error.message}`);
    }
  }
}

module.exports = KnowledgeGraphService;