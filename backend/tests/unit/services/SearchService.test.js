const SearchService = require('../../../src/services/core/SearchService');
const TestHelpers = require('../../helpers/testHelpers');
const { CacheMocks, DatabaseMocks } = require('../../mocks');

describe('SearchService', () => {
  let service;
  let mockDatabaseManager;
  let mockCache;
  let mockLogger;
  let mockConfig;

  beforeEach(() => {
    // Create mocks
    mockDatabaseManager = {
      executeQuery: jest.fn()
    };

    mockCache = CacheMocks.createMockCacheService();
    CacheMocks.setupSuccessfulCacheMocks(mockCache);

    mockLogger = TestHelpers.createMockLogger();
    
    mockConfig = {
      get: jest.fn().mockImplementation((key, defaultValue) => {
        const configs = {
          'search.defaultLimit': 10,
          'search.maxLimit': 100,
          'search.cacheTimeout': 1800,
          'search.minQueryLength': 2,
          'search.vectorSimilarityThreshold': 0.7,
          'search.textSearchThreshold': 0.1,
          'openai.apiKey': 'sk-test-key'
        };
        return configs[key] || defaultValue;
      })
    };

    // Create service instance
    service = new SearchService(
      mockDatabaseManager,
      mockCache,
      mockLogger,
      mockConfig
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    test('should initialize with correct dependencies and configuration', () => {
      expect(service.db).toBe(mockDatabaseManager);
      expect(service.cache).toBe(mockCache);
      expect(service.logger).toBe(mockLogger);
      expect(service.defaultLimit).toBe(10);
      expect(service.maxLimit).toBe(100);
      expect(service.cacheTimeout).toBe(1800);
      expect(service.minQueryLength).toBe(2);
      expect(service.vectorSimilarityThreshold).toBe(0.7);
      expect(service.textSearchThreshold).toBe(0.1);
    });
  });

  describe('onInitialize', () => {
    test('should initialize OpenAI client when API key is available', async () => {
      service.initializeOpenAI = jest.fn().mockResolvedValue();
      service.verifyDatabaseConnections = jest.fn().mockResolvedValue();

      await service.onInitialize();

      expect(service.initializeOpenAI).toHaveBeenCalled();
      expect(service.verifyDatabaseConnections).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('SearchService initialized successfully');
    });

    test('should handle missing OpenAI API key', async () => {
      mockConfig.get.mockImplementation((key, defaultValue) => {
        if (key === 'openai.apiKey') return null;
        const configs = {
          'search.defaultLimit': 10,
          'search.maxLimit': 100,
          'search.cacheTimeout': 1800,
          'search.minQueryLength': 2,
          'search.vectorSimilarityThreshold': 0.7,
          'search.textSearchThreshold': 0.1
        };
        return configs[key] || defaultValue;
      });

      service.verifyDatabaseConnections = jest.fn().mockResolvedValue();

      await service.onInitialize();

      expect(mockLogger.info).toHaveBeenCalledWith('OpenAI not configured - vector search disabled');
    });
  });

  describe('search', () => {
    const mockQuery = 'machine learning algorithms';
    const mockOptions = {
      limit: 10,
      type: 'hybrid'
    };

    test('should perform search successfully', async () => {
      mockCache.get.mockResolvedValue(null);
      service.performHybridSearch = jest.fn().mockResolvedValue([
        { id: 'doc-1', title: 'ML Document', similarity: 0.9, type: 'document' }
      ]);
      service.rankSearchResults = jest.fn().mockResolvedValue([
        { id: 'doc-1', title: 'ML Document', finalScore: 0.9, type: 'document' }
      ]);

      const result = await service.search(mockQuery, mockOptions);

      expect(service.performHybridSearch).toHaveBeenCalledWith(mockQuery, expect.objectContaining({
        type: 'hybrid',
        limit: 10
      }));
      expect(service.rankSearchResults).toHaveBeenCalled();
      expect(mockCache.set).toHaveBeenCalled();
      expect(result).toHaveProperty('results');
      expect(result.results).toHaveLength(1);
    });

    test('should return cached results when available', async () => {
      const cachedResults = [
        { id: 'cached-1', title: 'Cached Result', finalScore: 0.8 }
      ];

      // Spy on the method
      const performHybridSearchSpy = jest.spyOn(service, 'performHybridSearch');

      mockCache.get.mockResolvedValue(JSON.stringify(cachedResults));

      const result = await service.search(mockQuery, mockOptions);

      expect(result.results).toHaveLength(1);
      expect(performHybridSearchSpy).not.toHaveBeenCalled();
      expect(mockLogger.debug).toHaveBeenCalledWith('Returning cached search results');
    });

    test('should validate input parameters', async () => {
      await expect(service.search('')).rejects.toThrow();
      await expect(service.search(mockQuery, { limit: 0 })).rejects.toThrow();
    });
  });

  describe('performVectorSearch', () => {
    const mockQuery = 'neural networks';
    const mockOptions = { limit: 5 };
    const mockEmbedding = [0.1, 0.2, 0.3, 0.4, 0.5];

    test('should perform vector search when OpenAI is available', async () => {
      service.openai = {
        embeddings: {
          create: jest.fn().mockResolvedValue({
            data: [{ embedding: mockEmbedding }]
          })
        }
      };

      const mockDocResults = [
        { id: 'doc-1', title: 'Neural Networks Guide', similarity: 0.9 }
      ];

      mockDatabaseManager.executeQuery.mockResolvedValue([
        {
          content: 'Neural networks content',
          file_name: 'neural_networks.pdf',
          title: 'Neural Networks Guide',
          similarity: 0.9
        }
      ]);

      const result = await service.performVectorSearch(mockQuery, mockOptions);

      expect(service.openai.embeddings.create).toHaveBeenCalledWith({
        model: 'text-embedding-ada-002',
        input: mockQuery
      });
      expect(result).toBeInstanceOf(Array);
    });

    test('should throw error when OpenAI not available', async () => {
      service.openai = null;

      await expect(service.performVectorSearch(mockQuery, mockOptions))
        .rejects.toThrow('Vector search requires OpenAI embeddings');
    });

    test('should handle embedding generation errors', async () => {
      service.openai = {
        embeddings: {
          create: jest.fn().mockRejectedValue(new Error('API error'))
        }
      };

      await expect(service.performVectorSearch(mockQuery, mockOptions))
        .rejects.toThrow('API error');
    });
  });

  describe('performTextSearch', () => {
    const mockQuery = 'machine learning';
    const mockOptions = { limit: 10 };

    test('should perform text search successfully', async () => {
      // Mock Neo4j query for topics
      const mockExecuteNeo4jQuery = jest.fn().mockResolvedValue([
        {
          t: { name: 'Machine Learning', description: 'ML description', category: 'AI' },
          contentCount: 5,
          relevance: 0.9
        }
      ]);

      // Mock the database module
      jest.doMock('../../../src/config/database', () => ({
        executeNeo4jQuery: mockExecuteNeo4jQuery
      }));

      // Mock PostgreSQL queries
      mockDatabaseManager.executeQuery.mockResolvedValue([
        {
          id: 1,
          title: 'ML Tutorial',
          description: 'Learn ML',
          relevance: 0.8
        }
      ]);

      const result = await service.performTextSearch(mockQuery, mockOptions);

      expect(result).toBeInstanceOf(Array);
    });
  });

  describe('helper methods', () => {
    test('should preprocess query correctly', () => {
      const query = 'Machine Learning Algorithms and Neural Networks';
      const processed = service.preprocessQuery(query);

      expect(processed).toBeInstanceOf(Array);
      expect(processed.length).toBeGreaterThan(0);
      expect(processed).toContain('machine');
      expect(processed).toContain('learning');
    });

    test('should calculate query relevance', () => {
      const result = {
        title: 'Machine Learning Tutorial',
        content: 'Learn about machine learning algorithms'
      };
      const query = 'machine learning';

      const relevance = service.calculateQueryRelevance(result, query);

      expect(relevance).toBeGreaterThanOrEqual(0);
      expect(relevance).toBeLessThanOrEqual(1);
    });

    test('should generate cache key', () => {
      const query = 'test query';
      const options = { limit: 10, offset: 0, filters: {} };
      const searchType = 'hybrid';

      const cacheKey = service.generateCacheKey(query, options, searchType);

      expect(cacheKey).toMatch(/^search:/);
      expect(typeof cacheKey).toBe('string');
    });
  });

  describe('analytics', () => {
    test('should get search analytics', () => {
      service.searchAnalytics.totalSearches = 100;
      service.searchAnalytics.avgResponseTime = 250;
      service.searchAnalytics.popularQueries.set('machine learning', 10);

      const analytics = service.getSearchAnalytics();

      expect(analytics).toEqual({
        totalSearches: 100,
        avgResponseTime: 250,
        popularQueries: [['machine learning', 10]],
        searchTypeDistribution: service.searchAnalytics.searchTypes
      });
    });

    test('should update search analytics', () => {
      const initialCount = service.searchAnalytics.totalSearches;
      
      service.updateSearchAnalytics('test query');

      expect(service.searchAnalytics.totalSearches).toBe(initialCount + 1);
      expect(service.searchAnalytics.popularQueries.get('test query')).toBe(1);
    });
  });

  describe('health check', () => {
    test('should return healthy status', async () => {
      service.verifyDatabaseConnections = jest.fn().mockResolvedValue();

      const health = await service.checkHealth();

      expect(health).toEqual({
        status: 'healthy',
        vectorSearchAvailable: false, // OpenAI not mocked as available
        totalSearches: 0,
        avgResponseTime: 0
      });
    });

    test('should detect unhealthy status', async () => {
      service.verifyDatabaseConnections = jest.fn().mockRejectedValue(new Error('Database error'));

      await expect(service.checkHealth()).rejects.toThrow('Health check failed: Database error');
    });
  });

  describe('error handling', () => {
    test('should handle cache errors gracefully', async () => {
      mockCache.get.mockRejectedValue(new Error('Cache error'));

      const result = await service.getCachedResult('test-key');

      expect(result).toBeNull();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Cache get error:',
        expect.any(Error)
      );
    });
  });

  describe('cleanup and disposal', () => {
    test('should dispose resources properly', async () => {
      service.searchAnalytics.popularQueries.set('test', 1);

      await service.onDispose();

      expect(service.searchAnalytics.popularQueries.size).toBe(0);
      expect(mockLogger.info).toHaveBeenCalledWith('SearchService disposed');
    });
  });
});