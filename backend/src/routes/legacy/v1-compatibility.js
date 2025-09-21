/**
 * Legacy API v1 Compatibility Routes
 * Provides backward compatibility for existing frontend integrations
 */

const express = require('express');
const { deprecationNotice, versionedRoute } = require('../../middleware/apiVersioning');
const { featureGate } = require('../../middleware/featureFlags');

const router = express.Router();

/**
 * Legacy Topics API (v1 compatibility)
 */

// GET /api/topics - Legacy format
router.get('/topics', 
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy topics endpoint is deprecated', {
    versions: ['v1'],
    alternativeEndpoint: '/api/v2/topics'
  }),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        // Use new service but transform response to legacy format
        const topicService = req.container.resolve('topicService');
        const topics = await topicService.findAll({
          page: parseInt(req.query.page) || 1,
          limit: parseInt(req.query.limit) || 20,
          category: req.query.category,
          difficulty: req.query.difficulty
        });

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          results: topics.data.map(topic => ({
            id: topic.id,
            name: topic.name,
            category: topic.category,
            difficulty: topic.difficulty_level, // Map new field to legacy
            description: topic.description,
            createdAt: topic.created_at, // Map new field to legacy
            updatedAt: topic.updated_at, // Map new field to legacy
            // Flatten metadata for v1 compatibility
            ...topic.metadata
          })),
          total: topics.pagination.total,
          page: topics.pagination.page,
          per_page: topics.pagination.limit
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    },
    'v2': (req, res, next) => {
      // Redirect to v2 endpoint
      req.url = '/api/v2/topics';
      next('route');
    }
  })
);

// POST /api/topics - Legacy format
router.post('/topics',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy topic creation endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const topicService = req.container.resolve('topicService');
        
        // Transform legacy request format to new format
        const topicData = {
          name: req.body.name,
          category: req.body.category,
          difficulty_level: req.body.difficulty, // Map legacy field
          description: req.body.description,
          metadata: {
            // Move legacy fields to metadata
            source: req.body.source,
            tags: req.body.tags
          }
        };

        const topic = await topicService.create(topicData);

        // Transform response to legacy format
        res.status(201).json({
          success: true,
          result: {
            id: topic.id,
            name: topic.name,
            category: topic.category,
            difficulty: topic.difficulty_level,
            description: topic.description,
            createdAt: topic.created_at,
            ...topic.metadata
          }
        });
      } catch (error) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy Content API (v1 compatibility)
 */

// GET /api/content - Legacy format
router.get('/content',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy content endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const contentService = req.container.resolve('contentService');
        const content = await contentService.findAll({
          page: parseInt(req.query.page) || 1,
          limit: parseInt(req.query.limit) || 20,
          type: req.query.type,
          difficulty: req.query.difficulty
        });

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          results: content.data.map(item => ({
            id: item.id,
            url: item.url,
            title: item.title,
            description: item.description,
            type: item.content_type, // Map new field to legacy
            difficulty: item.difficulty_level, // Map new field to legacy
            quality: item.quality_score, // Map new field to legacy
            relevance: item.relevance_score, // Map new field to legacy
            scrapedAt: item.scraped_at, // Map new field to legacy
            // Flatten metadata
            ...item.metadata
          })),
          total: content.pagination.total,
          page: content.pagination.page,
          per_page: content.pagination.limit
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy Search API (v1 compatibility)
 */

// GET /api/search - Legacy search format
router.get('/search',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy search endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const searchService = req.container.resolve('searchService');
        
        // Map legacy search parameters
        const searchOptions = {
          query: req.query.q || req.query.query,
          type: req.query.type,
          difficulty: req.query.difficulty,
          category: req.query.category,
          page: parseInt(req.query.page) || 1,
          limit: parseInt(req.query.limit) || 20
        };

        const results = await searchService.search(searchOptions);

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          query: searchOptions.query,
          results: results.data.map(item => ({
            id: item.id,
            title: item.title,
            description: item.description,
            type: item.type || item.content_type,
            url: item.url,
            relevance: item.score || item.relevance_score,
            // Legacy search result format
            snippet: item.excerpt || item.description?.substring(0, 200)
          })),
          total: results.pagination.total,
          page: results.pagination.page,
          per_page: results.pagination.limit,
          search_time: results.metadata?.search_time || 0
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy Graph API (v1 compatibility)
 */

// GET /api/graph/recommendations - Legacy recommendations
router.get('/graph/recommendations',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy recommendations endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const graphService = req.container.resolve('knowledgeGraphService');
        
        const recommendations = await graphService.getRecommendations(
          parseInt(req.query.topicId),
          {
            limit: parseInt(req.query.limit) || 10,
            algorithm: 'similarity' // Use legacy algorithm
          }
        );

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          topicId: parseInt(req.query.topicId),
          recommendations: recommendations.map(rec => ({
            id: rec.topic_id,
            name: rec.topic_name,
            score: rec.recommendation_score,
            reason: rec.relationship_type,
            difficulty: rec.difficulty_level
          }))
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

// GET /api/graph/path - Legacy learning path
router.get('/graph/path',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy learning path endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const graphService = req.container.resolve('knowledgeGraphService');
        
        const path = await graphService.generateLearningPath(
          parseInt(req.query.from),
          parseInt(req.query.to),
          {
            algorithm: 'shortest_path', // Legacy algorithm
            maxDepth: parseInt(req.query.maxDepth) || 10
          }
        );

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          from: parseInt(req.query.from),
          to: parseInt(req.query.to),
          path: path.topics.map(topic => ({
            id: topic.id,
            name: topic.name,
            difficulty: topic.difficulty_level,
            order: topic.order
          })),
          totalSteps: path.topics.length,
          estimatedTime: path.estimated_duration_hours
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy Document API (v1 compatibility)
 */

// POST /api/documents/upload - Legacy document upload
router.post('/documents/upload',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy document upload endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const documentService = req.container.resolve('documentService');
        
        // Transform legacy upload format
        const documentData = {
          title: req.body.title,
          content: req.body.content,
          content_type: req.body.type || 'text/plain',
          metadata: {
            source: req.body.source,
            author: req.body.author,
            tags: req.body.tags
          }
        };

        const document = await documentService.create(documentData);

        // Transform response to legacy format
        res.status(201).json({
          success: true,
          result: {
            id: document.id,
            title: document.title,
            type: document.content_type,
            status: document.processing_status,
            uploadedAt: document.created_at,
            ...document.metadata
          }
        });
      } catch (error) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy User API (v1 compatibility)
 */

// GET /api/user/profile - Legacy user profile
router.get('/user/profile',
  featureGate('legacy_api_support'),
  deprecationNotice('Legacy user profile endpoint is deprecated'),
  versionedRoute({
    'v1': async (req, res) => {
      try {
        const userService = req.container.resolve('userService');
        const user = await userService.findById(req.user.id);

        // Transform to legacy format
        const legacyResponse = {
          success: true,
          result: {
            id: user.id,
            username: user.username,
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            joinedAt: user.created_at,
            lastLogin: user.last_login_at,
            // Flatten preferences for v1
            language: user.preferences?.language || 'en',
            timezone: user.preferences?.timezone || 'UTC',
            difficulty: user.preferences?.difficulty_preference || 3
          }
        };

        res.json(legacyResponse);
      } catch (error) {
        res.status(500).json({
          success: false,
          error: error.message
        });
      }
    }
  })
);

/**
 * Legacy Error Handling
 */
router.use((error, req, res, next) => {
  // Transform errors to legacy format
  if (req.apiVersion === 'v1') {
    res.status(error.statusCode || 500).json({
      success: false,
      error: error.message,
      code: error.code
    });
  } else {
    next(error);
  }
});

/**
 * Catch-all for unsupported legacy endpoints
 */
router.use('*', (req, res) => {
  res.status(410).json({
    success: false,
    error: 'Endpoint Retired',
    message: 'This legacy endpoint has been retired. Please upgrade to API v2.',
    migration_guide: '/docs/api/migration-guide'
  });
});

module.exports = router;