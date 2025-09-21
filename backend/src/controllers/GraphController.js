const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Graph Controller
 * Handles knowledge graph visualization and analysis endpoints
 */
class GraphController extends BaseController {
  constructor(logger, config, knowledgeGraphService, cacheService) {
    super(logger, config);
    this.knowledgeGraphService = knowledgeGraphService;
    this.cacheService = cacheService;
  }

  /**
   * Get knowledge graph for a topic
   * GET /api/graph/:topicName
   */
  async getTopicGraph(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getTopicGraphSchema().params);
      const query = this.validateQuery(req, this.getTopicGraphSchema().query);

      const { topicName } = params;
      const { depth, includeContent, algorithm } = query;

      // Check cache first
      const cacheKey = `graph:${topicName}:${depth}:${includeContent}:${algorithm}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        this.logger.debug('Returning cached graph data', { topicName, cacheKey });
        return this.formatResponse(cached, { cached: true });
      }

      // Generate graph data
      const graphData = await this.knowledgeGraphService.buildTopicGraph(
        topicName,
        {
          depth,
          includeContent,
          algorithm
        }
      );

      // Cache the result
      await this.cacheService.set(cacheKey, graphData, 3600); // 1 hour

      return this.formatResponse(graphData, {
        cached: false,
        stats: graphData.stats
      });
    });
  }

  /**
   * Generate learning path between topics
   * GET /api/graph/learning-path/:fromTopic/:toTopic
   */
  async generateLearningPath(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getLearningPathSchema().params);
      const query = this.validateQuery(req, this.getLearningPathSchema().query);

      const { fromTopic, toTopic } = params;
      const { maxDepth, algorithm, includeAlternatives } = query;

      const pathData = await this.knowledgeGraphService.generateLearningPath(
        decodeURIComponent(fromTopic),
        decodeURIComponent(toTopic),
        {
          maxDepth,
          algorithm,
          includeAlternatives
        }
      );

      return this.formatResponse(pathData, {
        pathLength: pathData.path?.length || 0,
        difficulty: pathData.difficulty,
        estimatedTime: pathData.estimatedTime
      });
    });
  }

  /**
   * Get personalized recommendations
   * GET /api/graph/recommendations/:topicName
   */
  async getRecommendations(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getRecommendationsSchema().params);
      const query = this.validateQuery(req, this.getRecommendationsSchema().query);

      const { topicName } = params;
      const { limit, userId, difficulty, categories } = query;

      const recommendations = await this.knowledgeGraphService.getPersonalizedRecommendations(
        userId,
        decodeURIComponent(topicName),
        {
          limit,
          difficulty,
          categories: categories ? categories.split(',') : undefined
        }
      );

      return this.formatResponse(recommendations, {
        count: recommendations.length,
        personalized: !!userId
      });
    });
  }

  /**
   * Discover topics by category
   * GET /api/graph/discover/category/:categoryName
   */
  async discoverByCategory(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getDiscoveryCategorySchema().params);
      const query = this.validateQuery(req, this.getDiscoveryCategorySchema().query);

      const { categoryName } = params;
      const { includeRelated, difficulty, limit } = query;

      const discovery = await this.knowledgeGraphService.discoverTopicsByCategory(
        decodeURIComponent(categoryName),
        {
          includeRelated,
          difficulty,
          limit
        }
      );

      return this.formatResponse(discovery, {
        category: categoryName,
        topicCount: discovery.topics?.length || 0,
        relatedCount: discovery.related?.length || 0
      });
    });
  }

  /**
   * Get graph analysis and insights
   * GET /api/graph/analysis
   */
  async getGraphAnalysis(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getAnalysisSchema().query);
      const { includeMetrics, includeCategories, includeConnectivity } = query;

      const analysis = await this.knowledgeGraphService.analyzeGraphStructure({
        includeMetrics,
        includeCategories,
        includeConnectivity
      });

      return this.formatResponse(analysis, {
        analysisType: 'full',
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Find similar topics
   * GET /api/graph/similarity/:topicName
   */
  async findSimilarTopics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getSimilaritySchema().params);
      const query = this.validateQuery(req, this.getSimilaritySchema().query);

      const { topicName } = params;
      const { limit, algorithm, threshold } = query;

      const similarityResult = await this.knowledgeGraphService.findSimilarTopics(
        decodeURIComponent(topicName),
        {
          limit,
          algorithm,
          threshold
        }
      );

      return this.formatResponse(similarityResult, {
        algorithm,
        threshold,
        resultCount: similarityResult.similar?.length || 0
      });
    });
  }

  /**
   * Batch learning path generation
   * POST /api/graph/learning-paths/batch
   */
  async batchLearningPaths(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getBatchPathsSchema().body);
      const { paths, maxDepth, algorithm } = body;

      const results = await this.knowledgeGraphService.generateBatchLearningPaths(
        paths,
        {
          maxDepth,
          algorithm
        }
      );

      const successful = results.filter(r => r.success);
      const failed = results.filter(r => !r.success);

      return this.formatResponse({
        results: successful.map(r => r.data),
        summary: {
          total: results.length,
          successful: successful.length,
          failed: failed.length,
          failures: failed.map(f => ({
            from: f.fromTopic,
            to: f.toTopic,
            error: f.error
          }))
        }
      }, {
        batchSize: paths.length,
        successRate: (successful.length / results.length * 100).toFixed(1) + '%'
      });
    });
  }

  /**
   * Get graph health status
   * GET /api/graph/health
   */
  async getHealthStatus(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      try {
        const analysis = await this.knowledgeGraphService.analyzeGraphStructure({
          includeMetrics: true,
          includeCategories: false,
          includeConnectivity: false
        });

        return this.formatResponse({
          status: 'healthy',
          timestamp: new Date().toISOString(),
          services: {
            learningPaths: 'operational',
            recommendations: 'operational',
            graphAnalysis: 'operational',
            topicDiscovery: 'operational'
          },
          graphStats: {
            nodes: analysis.overview?.totalNodes || 0,
            relationships: analysis.overview?.totalRelationships || 0,
            categories: analysis.categories?.length || 0
          },
          capabilities: [
            'learning-path-generation',
            'personalized-recommendations',
            'category-discovery',
            'graph-analysis',
            'similarity-analysis'
          ]
        });
      } catch (error) {
        // Return degraded status instead of throwing
        return this.formatResponse({
          status: 'degraded',
          timestamp: new Date().toISOString(),
          error: error.message,
          services: {
            learningPaths: 'unknown',
            recommendations: 'unknown',
            graphAnalysis: 'failed'
          }
        });
      }
    });
  }

  // Validation Schemas

  getTopicGraphSchema() {
    return {
      params: Joi.object({
        topicName: Joi.string().min(1).max(255).required()
      }),
      query: Joi.object({
        depth: Joi.number().integer().min(1).max(5).default(2),
        includeContent: Joi.boolean().default(false),
        algorithm: Joi.string().valid('bfs', 'dfs', 'weighted').default('bfs')
      })
    };
  }

  getLearningPathSchema() {
    return {
      params: Joi.object({
        fromTopic: Joi.string().min(1).max(255).required(),
        toTopic: Joi.string().min(1).max(255).required()
      }),
      query: Joi.object({
        maxDepth: Joi.number().integer().min(1).max(10).default(5),
        algorithm: Joi.string().valid('shortest', 'easiest', 'comprehensive').default('shortest'),
        includeAlternatives: Joi.boolean().default(false)
      })
    };
  }

  getRecommendationsSchema() {
    return {
      params: Joi.object({
        topicName: Joi.string().min(1).max(255).required()
      }),
      query: Joi.object({
        limit: Joi.number().integer().min(1).max(50).default(10),
        userId: Joi.string().optional(),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        categories: Joi.string().optional() // comma-separated list
      })
    };
  }

  getDiscoveryCategorySchema() {
    return {
      params: Joi.object({
        categoryName: Joi.string().min(1).max(100).required()
      }),
      query: Joi.object({
        includeRelated: Joi.boolean().default(true),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        limit: Joi.number().integer().min(1).max(100).default(20)
      })
    };
  }

  getAnalysisSchema() {
    return {
      query: Joi.object({
        includeMetrics: Joi.boolean().default(true),
        includeCategories: Joi.boolean().default(true),
        includeConnectivity: Joi.boolean().default(true)
      })
    };
  }

  getSimilaritySchema() {
    return {
      params: Joi.object({
        topicName: Joi.string().min(1).max(255).required()
      }),
      query: Joi.object({
        limit: Joi.number().integer().min(1).max(50).default(10),
        algorithm: Joi.string().valid('jaccard', 'cosine', 'euclidean').default('jaccard'),
        threshold: Joi.number().min(0).max(1).default(0.1)
      })
    };
  }

  getBatchPathsSchema() {
    return {
      body: Joi.object({
        paths: Joi.array().items(
          Joi.object({
            fromTopic: Joi.string().min(1).max(255).required(),
            toTopic: Joi.string().min(1).max(255).required()
          })
        ).min(1).max(20).required(),
        maxDepth: Joi.number().integer().min(1).max(10).default(5),
        algorithm: Joi.string().valid('shortest', 'easiest', 'comprehensive').default('shortest')
      })
    };
  }
}

module.exports = GraphController;