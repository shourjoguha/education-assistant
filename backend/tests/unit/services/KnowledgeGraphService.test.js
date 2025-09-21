const KnowledgeGraphService = require('../../../src/services/core/KnowledgeGraphService');
const TestHelpers = require('../../helpers/testHelpers');
const { DatabaseMocks, CacheMocks } = require('../../mocks');

describe('KnowledgeGraphService', () => {
  let service;
  let mockTopicRepo;
  let mockContentRepo;
  let mockCache;
  let mockLogger;
  let mockConfig;
  let mockEventEmitter;
  let mockNeo4j;

  beforeEach(() => {
    // Create mocks
    mockTopicRepo = {
      findById: jest.fn(),
      findByName: jest.fn(),
      create: jest.fn(),
      update: jest.fn()
    };

    mockContentRepo = {
      findByTopic: jest.fn(),
      findById: jest.fn()
    };

    mockCache = CacheMocks.createMockCacheService();
    CacheMocks.setupSuccessfulCacheMocks(mockCache);

    mockLogger = TestHelpers.createMockLogger();
    
    mockConfig = {
      get: jest.fn().mockImplementation((key, defaultValue) => {
        const configs = {
          'graph.maxDepth': 6,
          'graph.cacheTimeout': 3600,
          'graph.maxRecommendations': 10
        };
        return configs[key] || defaultValue;
      })
    };

    mockEventEmitter = {
      emit: jest.fn()
    };

    // Mock Neo4j database execution
    mockNeo4j = {
      executeNeo4jQuery: jest.fn()
    };

    // Create service instance
    service = new KnowledgeGraphService(
      mockTopicRepo,
      mockContentRepo,
      mockCache,
      mockLogger,
      mockConfig,
      mockEventEmitter
    );

    // Mock the executeNeo4jQuery method
    service.executeNeo4jQuery = mockNeo4j.executeNeo4jQuery;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    test('should initialize with correct dependencies', () => {
      expect(service.topicRepo).toBe(mockTopicRepo);
      expect(service.contentRepo).toBe(mockContentRepo);
      expect(service.cache).toBe(mockCache);
      expect(service.logger).toBe(mockLogger);
      expect(service.defaultMaxDepth).toBe(6);
      expect(service.cacheTimeout).toBe(3600);
      expect(service.maxRecommendations).toBe(10);
    });

    test('should have correct relationship types defined', () => {
      expect(service.relationshipTypes).toEqual({
        PREREQUISITE: 'REQUIRES_KNOWLEDGE_OF',
        BUILDS_ON: 'BUILDS_UPON',
        RELATED: 'RELATED_TO',
        APPLIES: 'APPLIES_TO',
        CONTAINS: 'CONTAINS_CONCEPT',
        SIMILAR: 'SIMILAR_TO',
        PART_OF: 'PART_OF',
        EXEMPLIFIES: 'EXEMPLIFIES'
      });
    });
  });

  describe('onInitialize', () => {
    test('should initialize successfully with valid connections', async () => {
      mockNeo4j.executeNeo4jQuery.mockResolvedValue([{ test: 1 }]);
      mockCache.initialize = jest.fn().mockResolvedValue();

      await service.onInitialize();

      expect(mockNeo4j.executeNeo4jQuery).toHaveBeenCalledWith('RETURN 1 as test');
      expect(mockCache.initialize).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('KnowledgeGraphService initialized successfully');
    });

    test('should throw error if database connection fails', async () => {
      mockNeo4j.executeNeo4jQuery.mockRejectedValue(new Error('Connection failed'));

      await expect(service.onInitialize()).rejects.toThrow('Neo4j connection failed: Connection failed');
    });
  });

  describe('generateLearningPath', () => {
    const mockPathData = {
      fromTopic: 'JavaScript',
      toTopic: 'React',
      paths: [{
        id: 1,
        path: [
          { name: 'JavaScript', difficulty: 2, category: 'Programming' },
          { name: 'ES6', difficulty: 3, category: 'Programming' },
          { name: 'React', difficulty: 4, category: 'Frontend' }
        ],
        weight: 0.8,
        difficulty: 'medium',
        estimatedTime: 'medium',
        confidence: 0.8
      }],
      recommendedPath: {
        path: [
          { name: 'JavaScript', difficulty: 2, category: 'Programming' },
          { name: 'ES6', difficulty: 3, category: 'Programming' },
          { name: 'React', difficulty: 4, category: 'Frontend' }
        ]
      }
    };

    test('should generate learning path successfully', async () => {
      mockCache.get.mockResolvedValue(null); // No cache
      service.findLearningPaths = jest.fn().mockResolvedValue(mockPathData);

      const result = await service.generateLearningPath('JavaScript', 'React');

      expect(result).toEqual(mockPathData);
      expect(service.findLearningPaths).toHaveBeenCalledWith('JavaScript', 'React', {
        maxDepth: 6,
        includePrerequisites: true,
        difficultyProgression: true,
        userId: null
      });
      expect(mockCache.set).toHaveBeenCalled();
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('learning_path.generated', 
        expect.objectContaining({
          fromTopic: 'JavaScript',
          toTopic: 'React',
          pathCount: 1
        })
      );
    });

    test('should return cached result when available', async () => {
      const findLearningPathsSpy = jest.spyOn(service, 'findLearningPaths');
      mockCache.get.mockResolvedValue(JSON.stringify(mockPathData));

      const result = await service.generateLearningPath('JavaScript', 'React');

      expect(result).toEqual(mockPathData);
      expect(findLearningPathsSpy).not.toHaveBeenCalled();
      expect(mockLogger.debug).toHaveBeenCalledWith('Returning cached learning path');
    });

    test('should validate input parameters', async () => {
      await expect(service.generateLearningPath('', 'React')).rejects.toThrow();
      await expect(service.generateLearningPath('JavaScript', '')).rejects.toThrow();
    });

    test('should handle custom options', async () => {
      mockCache.get.mockResolvedValue(null);
      service.findLearningPaths = jest.fn().mockResolvedValue(mockPathData);

      const options = {
        maxDepth: 4,
        includePrerequisites: false,
        userId: 'user123'
      };

      await service.generateLearningPath('JavaScript', 'React', options);

      expect(service.findLearningPaths).toHaveBeenCalledWith('JavaScript', 'React', {
        maxDepth: 4,
        includePrerequisites: false,
        difficultyProgression: true,
        userId: 'user123'
      });
    });
  });

  describe('findLearningPaths', () => {
    const mockOptions = { maxDepth: 6 };

    test('should try APOC first, then fallback to basic paths', async () => {
      const mockAPOCPaths = [
        {
          pathNodes: [
            { name: 'JavaScript', difficulty: 2 },
            { name: 'React', difficulty: 4 }
          ],
          pathRels: [{ type: 'PREREQUISITE_FOR', strength: 0.8 }],
          weight: 0.8
        }
      ];

      service.findPathsWithAPOC = jest.fn().mockResolvedValue(mockAPOCPaths);
      service.processLearningPaths = jest.fn().mockReturnValue({
        fromTopic: 'JavaScript',
        toTopic: 'React',
        paths: [mockAPOCPaths[0]]
      });

      const result = await service.findLearningPaths('JavaScript', 'React', mockOptions);

      expect(service.findPathsWithAPOC).toHaveBeenCalledWith('JavaScript', 'React', mockOptions);
      expect(service.processLearningPaths).toHaveBeenCalledWith('JavaScript', 'React', mockAPOCPaths);
      expect(result.fromTopic).toBe('JavaScript');
      expect(result.toTopic).toBe('React');
    });

    test('should fallback to basic paths when APOC fails', async () => {
      const mockBasicPaths = [
        {
          pathNodes: [
            { name: 'JavaScript', difficulty: 2 },
            { name: 'React', difficulty: 4 }
          ],
          pathRels: [{ type: 'PREREQUISITE_FOR', strength: 0.7 }],
          weight: 0.7
        }
      ];

      service.findPathsWithAPOC = jest.fn().mockResolvedValue([]);
      service.findBasicPaths = jest.fn().mockResolvedValue(mockBasicPaths);
      service.processLearningPaths = jest.fn().mockReturnValue({
        fromTopic: 'JavaScript',
        toTopic: 'React',
        paths: [mockBasicPaths[0]]
      });

      const result = await service.findLearningPaths('JavaScript', 'React', mockOptions);

      expect(service.findBasicPaths).toHaveBeenCalledWith('JavaScript', 'React', mockOptions);
      expect(service.processLearningPaths).toHaveBeenCalledWith('JavaScript', 'React', mockBasicPaths);
    });

    test('should try alternative path when no direct paths found', async () => {
      const mockAlternativePath = {
        fromTopic: 'JavaScript',
        toTopic: 'React',
        paths: [{
          id: 1,
          path: [{ name: 'JavaScript' }, { name: 'HTML' }, { name: 'React' }],
          type: 'alternative'
        }]
      };

      service.findPathsWithAPOC = jest.fn().mockResolvedValue([]);
      service.findBasicPaths = jest.fn().mockResolvedValue([]);
      service.findAlternativePath = jest.fn().mockResolvedValue(mockAlternativePath);

      const result = await service.findLearningPaths('JavaScript', 'React', mockOptions);

      expect(service.findAlternativePath).toHaveBeenCalledWith('JavaScript', 'React');
      expect(result).toEqual(mockAlternativePath);
    });

    test('should handle errors gracefully', async () => {
      const error = new Error('Database error');
      service.findPathsWithAPOC = jest.fn().mockRejectedValue(error);

      await expect(service.findLearningPaths('JavaScript', 'React', mockOptions))
        .rejects.toThrow('Database error');
      
      expect(mockLogger.error).toHaveBeenCalledWith('Error finding learning paths:', error);
    });
  });

  describe('findPathsWithAPOC', () => {
    test('should execute APOC query when available', async () => {
      const mockAPOCResults = [
        {
          pathNodes: [{ name: 'JavaScript' }, { name: 'React' }],
          pathRels: [{ type: 'PREREQUISITE_FOR', strength: 0.8 }],
          weight: 0.8
        }
      ];

      // First call to check APOC availability
      mockNeo4j.executeNeo4jQuery
        .mockResolvedValueOnce([{ version: '4.4.0' }])
        .mockResolvedValueOnce(mockAPOCResults);

      const result = await service.findPathsWithAPOC('JavaScript', 'React', { maxDepth: 6 });

      expect(mockNeo4j.executeNeo4jQuery).toHaveBeenCalledTimes(2);
      expect(result).toEqual(mockAPOCResults);
    });

    test('should return empty array when APOC not available', async () => {
      mockNeo4j.executeNeo4jQuery.mockRejectedValue(new Error('APOC not found'));

      const result = await service.findPathsWithAPOC('JavaScript', 'React', { maxDepth: 6 });

      expect(result).toEqual([]);
      expect(mockLogger.warn).toHaveBeenCalledWith('APOC not available, falling back to basic algorithms');
    });
  });

  describe('generateTopicRecommendations', () => {
    const mockRecommendations = {
      success: true,
      topic: 'JavaScript',
      recommendations: [
        {
          rank: 1,
          name: 'TypeScript',
          category: 'Programming',
          difficulty: 3,
          score: 0.85,
          reason: 'This topic shares concepts and applications with your area of interest'
        }
      ]
    };

    test('should generate recommendations successfully', async () => {
      mockCache.get.mockResolvedValue(null);
      service.findTopicRecommendations = jest.fn().mockResolvedValue(mockRecommendations);

      const result = await service.generateTopicRecommendations('JavaScript');

      expect(result).toEqual(mockRecommendations);
      expect(service.findTopicRecommendations).toHaveBeenCalledWith('JavaScript', {
        limit: 10,
        includeContent: true,
        userPreferences: null,
        minRelevanceScore: 0.3
      });
      expect(mockCache.set).toHaveBeenCalled();
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('recommendations.generated', 
        expect.objectContaining({
          topic: 'JavaScript',
          count: 1
        })
      );
    });

    test('should return cached recommendations when available', async () => {
      const findTopicRecommendationsSpy = jest.spyOn(service, 'findTopicRecommendations');
      mockCache.get.mockResolvedValue(JSON.stringify(mockRecommendations));

      const result = await service.generateTopicRecommendations('JavaScript');

      expect(result).toEqual(mockRecommendations);
      expect(findTopicRecommendationsSpy).not.toHaveBeenCalled();
      expect(mockLogger.debug).toHaveBeenCalledWith('Returning cached recommendations');
    });

    test('should validate input parameters', async () => {
      await expect(service.generateTopicRecommendations('')).rejects.toThrow();
    });

    test('should handle custom options', async () => {
      mockCache.get.mockResolvedValue(null);
      service.findTopicRecommendations = jest.fn().mockResolvedValue(mockRecommendations);

      const options = {
        limit: 5,
        includeContent: false,
        minRelevanceScore: 0.5
      };

      await service.generateTopicRecommendations('JavaScript', options);

      expect(service.findTopicRecommendations).toHaveBeenCalledWith('JavaScript', {
        limit: 5,
        includeContent: false,
        userPreferences: null,
        minRelevanceScore: 0.5
      });
    });
  });

  describe('findSimilarTopics', () => {
    const mockSimilarities = {
      success: true,
      topic: 'JavaScript',
      algorithm: 'jaccard',
      similarities: [
        {
          topic: 'TypeScript',
          category: 'Programming',
          similarity: 0.75,
          relationshipType: 'shared_relationships'
        }
      ]
    };

    test('should find similar topics successfully', async () => {
      mockCache.get.mockResolvedValue(null);
      service.calculateTopicSimilarity = jest.fn().mockResolvedValue(mockSimilarities);

      const result = await service.findSimilarTopics('JavaScript');

      expect(result).toEqual(mockSimilarities);
      expect(service.calculateTopicSimilarity).toHaveBeenCalledWith('JavaScript', {
        limit: 10,
        algorithm: 'jaccard'
      });
      expect(mockCache.set).toHaveBeenCalled();
    });

    test('should return cached similarities when available', async () => {
      const calculateTopicSimilaritySpy = jest.spyOn(service, 'calculateTopicSimilarity');
      mockCache.get.mockResolvedValue(JSON.stringify(mockSimilarities));

      const result = await service.findSimilarTopics('JavaScript');

      expect(result).toEqual(mockSimilarities);
      expect(calculateTopicSimilaritySpy).not.toHaveBeenCalled();
    });

    test('should support different algorithms', async () => {
      mockCache.get.mockResolvedValue(null);
      service.calculateTopicSimilarity = jest.fn().mockResolvedValue(mockSimilarities);

      await service.findSimilarTopics('JavaScript', { algorithm: 'cosine' });

      expect(service.calculateTopicSimilarity).toHaveBeenCalledWith('JavaScript', {
        limit: 10,
        algorithm: 'cosine'
      });
    });
  });

  describe('analyzeGraphStructure', () => {
    const mockAnalysis = {
      overview: {
        totalNodes: 100,
        totalRelationships: 250,
        density: 2.5,
        avgConnectionsPerNode: 5.0
      },
      centrality: {
        topNodes: [],
        hubs: [],
        connectors: [],
        isolated: []
      },
      categories: [],
      insights: [],
      healthScore: 75
    };

    test('should analyze graph structure successfully', async () => {
      mockCache.get.mockResolvedValue(null);
      service.performGraphAnalysis = jest.fn().mockResolvedValue(mockAnalysis);

      const result = await service.analyzeGraphStructure();

      expect(result).toEqual(mockAnalysis);
      expect(service.performGraphAnalysis).toHaveBeenCalled();
      expect(mockCache.set).toHaveBeenCalledWith(
        'graph_analysis',
        JSON.stringify(mockAnalysis),
        1800
      );
    });

    test('should return cached analysis when available', async () => {
      const performGraphAnalysisSpy = jest.spyOn(service, 'performGraphAnalysis');
      mockCache.get.mockResolvedValue(JSON.stringify(mockAnalysis));

      const result = await service.analyzeGraphStructure();

      expect(result).toEqual(mockAnalysis);
      expect(performGraphAnalysisSpy).not.toHaveBeenCalled();
    });
  });

  describe('helper methods', () => {
    describe('calculatePathDifficulty', () => {
      test('should calculate difficulty correctly', () => {
        expect(service.calculatePathDifficulty([])).toBe('unknown');
        expect(service.calculatePathDifficulty([{ difficulty: 1 }, { difficulty: 2 }])).toBe('easy');
        expect(service.calculatePathDifficulty([{ difficulty: 3 }, { difficulty: 3 }])).toBe('medium');
        expect(service.calculatePathDifficulty([{ difficulty: 4 }, { difficulty: 5 }])).toBe('hard');
      });
    });

    describe('estimatePathTime', () => {
      test('should estimate time correctly', () => {
        expect(service.estimatePathTime([{}, {}])).toBe('short'); // 4 hours
        expect(service.estimatePathTime([{}, {}, {}, {}, {}, {}, {}, {}])).toBe('medium'); // 16 hours
        expect(service.estimatePathTime(Array(15).fill({}))).toBe('long'); // 30 hours
      });
    });

    describe('calculatePathConfidence', () => {
      test('should calculate confidence correctly', () => {
        expect(service.calculatePathConfidence([])).toBe(0.5);
        expect(service.calculatePathConfidence([{ strength: 0.8 }, { strength: 0.6 }])).toBe(0.7);
      });
    });

    describe('generateRecommendationReason', () => {
      test('should generate appropriate reasons', () => {
        expect(service.generateRecommendationReason('prerequisite')).toContain('foundational knowledge');
        expect(service.generateRecommendationReason('related')).toContain('shares concepts');
        expect(service.generateRecommendationReason('unknown')).toContain('connected to your area');
      });
    });
  });

  describe('cache operations', () => {
    test('should handle cache get errors gracefully', async () => {
      mockCache.get.mockRejectedValue(new Error('Cache error'));

      const result = await service.getCachedResult('test-key');

      expect(result).toBeNull();
      expect(mockLogger.warn).toHaveBeenCalledWith('Cache get error:', expect.any(Error));
    });

    test('should handle cache set errors gracefully', async () => {
      mockCache.set.mockRejectedValue(new Error('Cache error'));

      await service.setCachedResult('test-key', { data: 'test' }, 3600);

      expect(mockLogger.warn).toHaveBeenCalledWith('Cache set error:', expect.any(Error));
    });

    test('should return null when cache is not available', async () => {
      service.cache = null;

      const result = await service.getCachedResult('test-key');

      expect(result).toBeNull();
    });
  });

  describe('health check', () => {
    test('should return healthy status when all systems operational', async () => {
      mockNeo4j.executeNeo4jQuery
        .mockResolvedValueOnce([{ test: 1 }]) // Connection check
        .mockResolvedValueOnce([{ nodeCount: 100 }]); // Node count

      const result = await service.checkHealth();

      expect(result).toEqual({
        status: 'healthy',
        nodeCount: 100,
        cacheAvailable: true
      });
    });

    test('should throw error when database connection fails', async () => {
      mockNeo4j.executeNeo4jQuery.mockRejectedValue(new Error('Connection failed'));

      await expect(service.checkHealth()).rejects.toThrow('Health check failed: Neo4j connection failed: Connection failed');
    });
  });

  describe('error handling', () => {
    test('should handle database errors in learning path generation', async () => {
      mockCache.get.mockResolvedValue(null);
      service.findLearningPaths = jest.fn().mockRejectedValue(new Error('Database error'));

      await expect(service.generateLearningPath('JavaScript', 'React'))
        .rejects.toThrow('Database error');
    });

    test('should handle validation errors', async () => {
      await expect(service.generateLearningPath(null, 'React'))
        .rejects.toThrow();
    });
  });
});