const request = require('supertest');
const express = require('express');
const TestHelpers = require('../../helpers/testHelpers');
const { DatabaseMocks } = require('../../mocks');

describe('Topics API Integration Tests', () => {
  let app;
  let mockContainer;
  let mockTopicRepo;
  let mockLogger;

  beforeAll(async () => {
    // Create test app
    app = express();
    app.use(express.json());

    // Create mock container and services
    mockContainer = TestHelpers.createTestContainer();
    mockTopicRepo = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findByCategory: jest.fn(),
      search: jest.fn(),
      findWithFilters: jest.fn(),
      findWithPagination: jest.fn(),
      count: jest.fn(),
      findRelated: jest.fn(),
      findByDifficulty: jest.fn(),
      getRelationships: jest.fn()
    };
    mockLogger = TestHelpers.createMockLogger();

    // Register mocks in container
    mockContainer.register('topicRepository', () => mockTopicRepo);
    mockContainer.register('logger', () => mockLogger);

    // Create mock knowledge graph service
    const mockKnowledgeGraphService = {
      findRelatedTopics: jest.fn(),
      generateLearningPath: jest.fn(),
      getTopicRecommendations: jest.fn()
    };

    // Create and register TopicController with correct parameter order
    const TopicController = require('../../../src/controllers/TopicController');
    const topicController = new TopicController(
      mockLogger,
      { pagination: { defaultLimit: 20, maxLimit: 100 } },
      mockTopicRepo,
      mockKnowledgeGraphService
    );

    // Set up routes
    app.get('/api/topics', (req, res, next) => topicController.getTopics(req, res, next));
    app.get('/api/topics/search', (req, res, next) => topicController.searchTopics(req, res, next));
    app.get('/api/topics/:id', (req, res, next) => topicController.getTopicById(req, res, next));
    app.post('/api/topics', (req, res, next) => topicController.createTopic(req, res, next));
    app.put('/api/topics/:id', (req, res, next) => topicController.updateTopic(req, res, next));
    app.delete('/api/topics/:id', (req, res, next) => topicController.deleteTopic(req, res, next));
    
    // For category filtering, we'll use the search endpoint with category parameter
    app.get('/api/topics/category/:category', (req, res, next) => {
      req.query.category = req.params.category;
      topicController.getTopics(req, res, next);
    });

    // Error handling middleware
    app.use((error, req, res, next) => {
      res.status(error.statusCode || 500).json({
        success: false,
        error: error.message
      });
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Reset all mocks to default behavior
    mockTopicRepo.findWithFilters.mockReset();
    mockTopicRepo.findById.mockReset();
    mockTopicRepo.create.mockReset();
    mockTopicRepo.update.mockReset();
    mockTopicRepo.delete.mockReset();
    mockTopicRepo.findByCategory.mockReset();
    mockTopicRepo.search.mockReset();
    mockTopicRepo.getRelationships.mockReset();
  });

  describe('GET /api/topics', () => {
    test('should return all topics successfully', async () => {
      const mockTopics = [
        {
          id: 1,
          name: 'JavaScript',
          category: 'Programming',
          difficulty: 2,
          description: 'JavaScript programming language'
        },
        {
          id: 2,
          name: 'React',
          category: 'Frontend',
          difficulty: 3,
          description: 'React framework'
        }
      ];

      const mockResponse = {
        topics: mockTopics,
        totalCount: mockTopics.length
      };

      mockTopicRepo.findWithFilters.mockResolvedValue(mockResponse);

      const response = await request(app)
        .get('/api/topics')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockTopics);
      expect(response.body.meta).toBeDefined();
      expect(response.body.meta.pagination).toBeDefined();
      expect(mockTopicRepo.findWithFilters).toHaveBeenCalled();
    });

    test('should handle repository errors', async () => {
      mockTopicRepo.findWithFilters.mockRejectedValue(new Error('Database connection failed'));

      const response = await request(app)
        .get('/api/topics')
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('Database connection failed');
    });

    test('should return empty array when no topics exist', async () => {
      const emptyResponse = {
        topics: [],
        totalCount: 0
      };
      
      mockTopicRepo.findWithFilters.mockResolvedValue(emptyResponse);

      const response = await request(app)
        .get('/api/topics')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual([]);
    });
  });

  describe('GET /api/topics/:id', () => {
    test('should return topic by id successfully', async () => {
      const mockTopic = {
        id: 1,
        name: 'JavaScript',
        category: 'Programming',
        difficulty: 2,
        description: 'JavaScript programming language'
      };

      mockTopicRepo.findById.mockResolvedValue(mockTopic);

      const response = await request(app)
        .get('/api/topics/1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockTopic);
      expect(mockTopicRepo.findById).toHaveBeenCalledWith(1);
    });

    test('should return 404 when topic not found', async () => {
      mockTopicRepo.findById.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/topics/999')
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('not found');
    });

    test('should handle invalid id format', async () => {
      const response = await request(app)
        .get('/api/topics/invalid-id')
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/topics', () => {
    test('should create topic successfully', async () => {
      const newTopic = {
        name: 'Vue.js',
        category: 'Frontend',
        difficulty: 3,
        description: 'Vue.js framework'
      };

      const createdTopic = {
        id: 3,
        ...newTopic,
        createdAt: new Date().toISOString()
      };

      mockTopicRepo.create.mockResolvedValue(createdTopic);

      const response = await request(app)
        .post('/api/topics')
        .send(newTopic)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(createdTopic);
      expect(mockTopicRepo.create).toHaveBeenCalledWith(newTopic);
    });

    test('should validate required fields', async () => {
      const invalidTopic = {
        category: 'Frontend',
        difficulty: 3
        // Missing required 'name' field
      };

      const response = await request(app)
        .post('/api/topics')
        .send(invalidTopic)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('validation');
    });

    test('should validate difficulty range', async () => {
      const invalidTopic = {
        name: 'Test Topic',
        category: 'Programming',
        difficulty: 10, // Invalid difficulty (should be 1-5)
        description: 'Test description'
      };

      const response = await request(app)
        .post('/api/topics')
        .send(invalidTopic)
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    test('should handle duplicate topic names', async () => {
      const duplicateTopic = {
        name: 'JavaScript',
        category: 'Programming',
        difficulty: 2,
        description: 'Duplicate topic'
      };

      mockTopicRepo.create.mockRejectedValue(new Error('Topic name already exists'));

      const response = await request(app)
        .post('/api/topics')
        .send(duplicateTopic)
        .expect(409);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('already exists');
    });
  });

  describe('PUT /api/topics/:id', () => {
    test('should update topic successfully', async () => {
      const updateData = {
        name: 'JavaScript ES6+',
        description: 'Modern JavaScript with ES6+ features'
      };

      const updatedTopic = {
        id: 1,
        name: 'JavaScript ES6+',
        category: 'Programming',
        difficulty: 2,
        description: 'Modern JavaScript with ES6+ features',
        updatedAt: new Date().toISOString()
      };

      mockTopicRepo.findById.mockResolvedValue({ id: 1, name: 'JavaScript' });
      mockTopicRepo.update.mockResolvedValue(updatedTopic);

      const response = await request(app)
        .put('/api/topics/1')
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(updatedTopic);
      expect(mockTopicRepo.update).toHaveBeenCalledWith('1', updateData);
    });

    test('should return 404 when updating non-existent topic', async () => {
      mockTopicRepo.findById.mockResolvedValue(null);

      const response = await request(app)
        .put('/api/topics/999')
        .send({ name: 'Updated Name' })
        .expect(404);

      expect(response.body.success).toBe(false);
    });

    test('should validate update data', async () => {
      const invalidUpdate = {
        difficulty: 'invalid' // Should be a number
      };

      const response = await request(app)
        .put('/api/topics/1')
        .send(invalidUpdate)
        .expect(400);

      expect(response.body.success).toBe(false);
    });
  });

  describe('DELETE /api/topics/:id', () => {
    test('should delete topic successfully', async () => {
      mockTopicRepo.findById.mockResolvedValue({ id: 1, name: 'JavaScript' });
      mockTopicRepo.delete.mockResolvedValue(true);

      const response = await request(app)
        .delete('/api/topics/1')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('deleted successfully');
      expect(mockTopicRepo.delete).toHaveBeenCalledWith('1');
    });

    test('should return 404 when deleting non-existent topic', async () => {
      mockTopicRepo.findById.mockResolvedValue(null);

      const response = await request(app)
        .delete('/api/topics/999')
        .expect(404);

      expect(response.body.success).toBe(false);
    });

    test('should handle deletion constraints', async () => {
      mockTopicRepo.findById.mockResolvedValue({ id: 1, name: 'JavaScript' });
      mockTopicRepo.delete.mockRejectedValue(new Error('Cannot delete topic with existing relationships'));

      const response = await request(app)
        .delete('/api/topics/1')
        .expect(409);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('existing relationships');
    });
  });

  describe('GET /api/topics/category/:category', () => {
    test('should return topics by category successfully', async () => {
      const mockTopics = [
        {
          id: 1,
          name: 'JavaScript',
          category: 'Programming',
          difficulty: 2
        },
        {
          id: 2,
          name: 'Python',
          category: 'Programming',
          difficulty: 2
        }
      ];

      const mockResponse = {
        topics: mockTopics,
        totalCount: mockTopics.length
      };

      mockTopicRepo.findWithFilters.mockResolvedValue(mockResponse);

      const response = await request(app)
        .get('/api/topics/category/Programming')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(mockTopics);
      expect(mockTopicRepo.findWithFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          filters: expect.objectContaining({
            category: 'Programming'
          })
        })
      );
    });

    test('should return empty array for category with no topics', async () => {
      const emptyResponse = {
        topics: [],
        totalCount: 0
      };

      mockTopicRepo.findWithFilters.mockResolvedValue(emptyResponse);

      const response = await request(app)
        .get('/api/topics/category/NonExistentCategory')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual([]);
    });

    test('should handle URL encoded category names', async () => {
      const emptyResponse = {
        topics: [],
        totalCount: 0
      };

      mockTopicRepo.findWithFilters.mockResolvedValue(emptyResponse);

      const response = await request(app)
        .get('/api/topics/category/Machine%20Learning')
        .expect(200);

      expect(mockTopicRepo.findWithFilters).toHaveBeenCalledWith(
        expect.objectContaining({
          filters: expect.objectContaining({
            category: 'Machine Learning'
          })
        })
      );
    });
  });

  describe('Error handling and edge cases', () => {
    test('should handle malformed JSON in request body', async () => {
      const response = await request(app)
        .post('/api/topics')
        .set('Content-Type', 'application/json')
        .send('{ invalid json }')
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    test('should handle missing Content-Type header', async () => {
      const response = await request(app)
        .post('/api/topics')
        .send('name=JavaScript')
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    test('should handle very large request bodies', async () => {
      const largeTopic = {
        name: 'JavaScript',
        category: 'Programming',
        difficulty: 2,
        description: 'A'.repeat(10000) // Very long description
      };

      const response = await request(app)
        .post('/api/topics')
        .send(largeTopic)
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    test('should handle concurrent requests', async () => {
      const mockTopic = {
        id: 1,
        name: 'JavaScript',
        category: 'Programming'
      };

      mockTopicRepo.findById.mockResolvedValue(mockTopic);

      // Make multiple concurrent requests
      const requests = Array.from({ length: 5 }, () =>
        request(app).get('/api/topics/1')
      );

      const responses = await Promise.all(requests);

      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
      });

      expect(mockTopicRepo.findById).toHaveBeenCalledTimes(5);
    });
  });

  describe('Performance and load testing', () => {
    test('should handle multiple topics efficiently', async () => {
      const manyTopics = Array.from({ length: 100 }, (_, i) => ({
        id: i + 1,
        name: `Topic ${i + 1}`,
        category: 'Programming',
        difficulty: (i % 5) + 1
      }));

      mockTopicRepo.findAll.mockResolvedValue(manyTopics);

      const startTime = Date.now();
      const response = await request(app)
        .get('/api/topics')
        .expect(200);

      const responseTime = Date.now() - startTime;

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(100);
      expect(responseTime).toBeLessThan(1000); // Should respond within 1 second
    });

    test('should handle rapid sequential requests', async () => {
      mockTopicRepo.findAll.mockResolvedValue([]);

      const startTime = Date.now();
      
      // Make 10 rapid sequential requests
      for (let i = 0; i < 10; i++) {
        await request(app)
          .get('/api/topics')
          .expect(200);
      }

      const totalTime = Date.now() - startTime;
      expect(totalTime).toBeLessThan(2000); // Should complete within 2 seconds
    });
  });
});