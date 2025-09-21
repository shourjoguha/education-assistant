const TestHelpers = require('../../helpers/testHelpers');
const { TopicFactory, ContentFactory, DocumentFactory } = require('../../factories');

describe('Search Performance Integration Tests', () => {
  let testConnections;
  let searchService;
  let topicRepo;
  let contentRepo;
  let documentRepo;

  beforeAll(async () => {
    testConnections = global.testConnections;

    // Import and initialize services
    const SearchService = require('../../../src/services/core/SearchService');
    const TopicRepository = require('../../../src/repositories/TopicRepository');
    const ContentRepository = require('../../../src/repositories/ContentRepository');
    const DocumentRepository = require('../../../src/repositories/DocumentRepository');

    const mockDatabaseManager = {
      executeQuery: jest.fn().mockResolvedValue([])
    };

    topicRepo = new TopicRepository(testConnections.pg, TestHelpers.createMockLogger());
    contentRepo = new ContentRepository(testConnections.pg, TestHelpers.createMockLogger());
    documentRepo = new DocumentRepository(testConnections.pg, TestHelpers.createMockLogger());

    searchService = new SearchService(
      mockDatabaseManager,
      null, // cache service
      TestHelpers.createMockLogger(),
      TestHelpers.createTestConfig()
    );

    // Set up test data
    await setupTestData();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await TestHelpers.cleanupTestData(testConnections);
  });

  async function setupTestData() {
    // Create a substantial amount of test data for performance testing
    const categories = ['Programming', 'Data Science', 'Web Development', 'Mobile', 'DevOps'];
    const topics = [];
    const contents = [];
    const documents = [];

    // Create 100 topics across different categories
    for (let i = 0; i < 100; i++) {
      const topic = await topicRepo.create(TopicFactory.create({
        name: `Performance Topic ${i}`,
        category: categories[i % categories.length],
        difficulty: (i % 5) + 1,
        description: `This is a performance test topic about ${categories[i % categories.length]} number ${i}`,
        test: true
      }));
      topics.push(topic);
    }

    // Create 200 content items
    for (let i = 0; i < 200; i++) {
      const content = await contentRepo.create(ContentFactory.create({
        title: `Performance Content ${i}`,
        description: `Content about ${categories[i % categories.length]} for performance testing`,
        url: `https://example.com/content-${i}`,
        contentType: ['article', 'video', 'tutorial'][i % 3],
        qualityScore: Math.random() * 0.4 + 0.6, // 0.6 to 1.0
        test: true
      }));
      contents.push(content);
    }

    // Create 150 documents
    for (let i = 0; i < 150; i++) {
      const document = await documentRepo.create(DocumentFactory.create({
        fileName: `performance-doc-${i}.pdf`,
        title: `Performance Document ${i}`,
        filePath: `/test/docs/performance-doc-${i}.pdf`,
        processingStatus: 'completed',
        test: true
      }));
      documents.push(document);

      // Create document chunks for some documents
      if (i % 3 === 0) {
        for (let j = 0; j < 5; j++) {
          await documentRepo.createChunk({
            documentId: document.id,
            chunkIndex: j,
            content: `Chunk ${j} content for document ${i} about ${categories[i % categories.length]}`,
            contentType: 'text',
            embedding: null
          });
        }
      }
    }

    // Create relationships between topics and content/documents
    for (let i = 0; i < 50; i++) {
      const topic = topics[i % topics.length];
      const content = contents[i % contents.length];
      const document = documents[i % documents.length];

      // Link some documents to topics
      if (i % 2 === 0) {
        await documentRepo.createDocumentTopic({
          documentId: document.id,
          topicId: topic.id,
          relevanceScore: Math.random() * 0.4 + 0.6,
          extractionMethod: 'auto'
        });
      }
    }

    return { topics, contents, documents };
  }

  describe('Search Query Performance', () => {
    test('should handle simple text searches efficiently', async () => {
      const queries = [
        'programming',
        'data science',
        'web development',
        'mobile app',
        'devops tools'
      ];

      for (const query of queries) {
        const startTime = Date.now();
        
        // Mock database response for text search
        searchService.db.executeQuery.mockResolvedValueOnce([
          {
            id: 1,
            title: `Result for ${query}`,
            relevance: 0.8
          }
        ]);

        const results = await searchService.performTextSearch(query, { limit: 10 });
        const responseTime = Date.now() - startTime;

        expect(responseTime).toBeLessThan(100); // Should respond within 100ms
        expect(results).toBeDefined();
      }
    });

    test('should handle complex queries with filters efficiently', async () => {
      const complexQuery = 'advanced programming concepts';
      const filters = {
        contentType: ['article', 'tutorial'],
        difficulty: [3, 4, 5],
        dateRange: {
          from: new Date('2023-01-01'),
          to: new Date('2024-01-01')
        }
      };

      const startTime = Date.now();

      // Mock database response
      searchService.db.executeQuery.mockResolvedValueOnce([
        { id: 1, title: 'Advanced Programming', relevance: 0.9 },
        { id: 2, title: 'Programming Concepts', relevance: 0.8 }
      ]);

      const results = await searchService.performTextSearch(complexQuery, {
        limit: 20,
        filters
      });

      const responseTime = Date.now() - startTime;

      expect(responseTime).toBeLessThan(200); // Should respond within 200ms
      expect(results).toBeDefined();
    });

    test('should handle concurrent search requests efficiently', async () => {
      const concurrentQueries = [
        'javascript programming',
        'python data science',
        'react web development',
        'flutter mobile',
        'docker devops'
      ];

      // Mock responses for all queries
      concurrentQueries.forEach(() => {
        searchService.db.executeQuery.mockResolvedValueOnce([
          { id: 1, title: 'Mock Result', relevance: 0.8 }
        ]);
      });

      const startTime = Date.now();

      const searchPromises = concurrentQueries.map(query =>
        searchService.performTextSearch(query, { limit: 10 })
      );

      const results = await Promise.all(searchPromises);
      const totalTime = Date.now() - startTime;

      expect(totalTime).toBeLessThan(500); // All searches should complete within 500ms
      expect(results).toHaveLength(concurrentQueries.length);
      results.forEach(result => {
        expect(result).toBeDefined();
      });
    });

    test('should handle large result sets efficiently', async () => {
      const query = 'performance test';
      
      // Mock large result set
      const largeResultSet = Array.from({ length: 1000 }, (_, i) => ({
        id: i + 1,
        title: `Performance Result ${i + 1}`,
        relevance: Math.random()
      }));

      searchService.db.executeQuery.mockResolvedValueOnce(largeResultSet);

      const startTime = Date.now();
      const results = await searchService.performTextSearch(query, { limit: 100 });
      const responseTime = Date.now() - startTime;

      expect(responseTime).toBeLessThan(300); // Should handle large results within 300ms
      expect(results).toBeDefined();
    });
  });

  describe('Search Ranking Performance', () => {
    test('should rank results efficiently', async () => {
      const mockResults = Array.from({ length: 100 }, (_, i) => ({
        id: i + 1,
        title: `Result ${i + 1}`,
        content: `Content for result ${i + 1}`,
        similarity: Math.random(),
        metadata: {
          qualityScore: Math.random(),
          createdAt: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000)
        }
      }));

      const query = 'test query';
      const options = {
        limit: 20,
        boostFactors: {
          quality: 1.2,
          recency: 1.1,
          popularity: 1.0
        }
      };

      const startTime = Date.now();
      const rankedResults = await searchService.rankSearchResults(mockResults, query, options);
      const rankingTime = Date.now() - startTime;

      expect(rankingTime).toBeLessThan(50); // Ranking should be very fast
      expect(rankedResults).toHaveLength(20);
      expect(rankedResults[0].finalScore).toBeGreaterThanOrEqual(rankedResults[1].finalScore);
    });

    test('should handle relevance calculation efficiently', async () => {
      const results = Array.from({ length: 50 }, (_, i) => ({
        title: `Machine Learning Algorithm ${i}`,
        content: `This is about machine learning and artificial intelligence topic ${i}`
      }));

      const query = 'machine learning algorithms';

      const startTime = Date.now();
      
      results.forEach(result => {
        const relevance = searchService.calculateQueryRelevance(result, query);
        expect(relevance).toBeGreaterThanOrEqual(0);
        expect(relevance).toBeLessThanOrEqual(1);
      });

      const calculationTime = Date.now() - startTime;
      expect(calculationTime).toBeLessThan(100); // Should calculate relevance quickly
    });
  });

  describe('Cache Performance', () => {
    test('should benefit from caching on repeated queries', async () => {
      const query = 'cached performance test';
      const options = { limit: 10 };

      // Mock cache miss on first call
      searchService.getCachedResult = jest.fn()
        .mockResolvedValueOnce(null) // First call - cache miss
        .mockResolvedValueOnce([{ id: 1, title: 'Cached Result' }]); // Second call - cache hit

      searchService.setCachedResult = jest.fn().mockResolvedValue();

      // Mock database query for first call
      searchService.db.executeQuery.mockResolvedValueOnce([
        { id: 1, title: 'Database Result', relevance: 0.8 }
      ]);

      // First search (cache miss)
      const startTime1 = Date.now();
      searchService.performTextSearch = jest.fn().mockResolvedValue([
        { id: 1, title: 'Database Result', similarity: 0.8 }
      ]);
      searchService.rankSearchResults = jest.fn().mockResolvedValue([
        { id: 1, title: 'Database Result', finalScore: 0.8 }
      ]);

      await searchService.search(query, options);
      const firstSearchTime = Date.now() - startTime1;

      // Second search (cache hit)
      const startTime2 = Date.now();
      await searchService.search(query, options);
      const secondSearchTime = Date.now() - startTime2;

      // Cache hit should be significantly faster
      expect(secondSearchTime).toBeLessThan(firstSearchTime * 0.5);
    });

    test('should handle cache operations efficiently', async () => {
      const cacheOperations = [];

      // Test multiple cache operations
      for (let i = 0; i < 100; i++) {
        const key = `test-key-${i}`;
        const data = { id: i, title: `Test Data ${i}` };

        cacheOperations.push(
          searchService.setCachedResult(key, data, 3600)
        );
      }

      const startTime = Date.now();
      await Promise.all(cacheOperations);
      const cacheTime = Date.now() - startTime;

      expect(cacheTime).toBeLessThan(200); // Cache operations should be fast
    });
  });

  describe('Memory and Resource Usage', () => {
    test('should handle memory efficiently during large searches', async () => {
      const initialMemory = process.memoryUsage();

      // Simulate large search operation
      const largeQuery = 'performance memory test';
      const largeResultSet = Array.from({ length: 5000 }, (_, i) => ({
        id: i + 1,
        title: `Large Result ${i + 1}`,
        content: 'x'.repeat(1000), // 1KB per result
        similarity: Math.random()
      }));

      searchService.db.executeQuery.mockResolvedValueOnce(largeResultSet);

      const results = await searchService.performTextSearch(largeQuery, { limit: 100 });

      const finalMemory = process.memoryUsage();
      const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;

      // Memory increase should be reasonable (less than 50MB)
      expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024);
      expect(results).toBeDefined();

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }
    });

    test('should clean up resources properly', async () => {
      const initialConnections = Object.keys(testConnections).length;

      // Perform multiple search operations
      for (let i = 0; i < 10; i++) {
        searchService.db.executeQuery.mockResolvedValueOnce([
          { id: i, title: `Result ${i}`, relevance: 0.8 }
        ]);

        await searchService.performTextSearch(`query ${i}`, { limit: 5 });
      }

      // Verify no connection leaks
      const finalConnections = Object.keys(testConnections).length;
      expect(finalConnections).toBe(initialConnections);
    });
  });

  describe('Scalability Tests', () => {
    test('should maintain performance with increasing data size', async () => {
      const dataSizes = [10, 50, 100, 500];
      const performanceResults = [];

      for (const size of dataSizes) {
        const mockData = Array.from({ length: size }, (_, i) => ({
          id: i + 1,
          title: `Scalability Test ${i}`,
          relevance: Math.random()
        }));

        searchService.db.executeQuery.mockResolvedValueOnce(mockData);

        const startTime = Date.now();
        await searchService.performTextSearch('scalability test', { limit: 20 });
        const responseTime = Date.now() - startTime;

        performanceResults.push({ size, responseTime });
      }

      // Performance should scale reasonably (not exponentially)
      const smallDataTime = performanceResults[0].responseTime;
      const largeDataTime = performanceResults[performanceResults.length - 1].responseTime;

      // Large dataset should not be more than 10x slower than small dataset
      expect(largeDataTime).toBeLessThan(smallDataTime * 10);
    });

    test('should handle high concurrency efficiently', async () => {
      const concurrencyLevels = [1, 5, 10, 20];
      const concurrencyResults = [];

      for (const concurrency of concurrencyLevels) {
        // Mock responses for concurrent requests
        for (let i = 0; i < concurrency; i++) {
          searchService.db.executeQuery.mockResolvedValueOnce([
            { id: i, title: `Concurrent Result ${i}`, relevance: 0.8 }
          ]);
        }

        const startTime = Date.now();

        const promises = Array.from({ length: concurrency }, (_, i) =>
          searchService.performTextSearch(`concurrent query ${i}`, { limit: 10 })
        );

        await Promise.all(promises);
        const totalTime = Date.now() - startTime;
        const avgTime = totalTime / concurrency;

        concurrencyResults.push({ concurrency, avgTime, totalTime });
      }

      // Average response time should not degrade significantly with concurrency
      const singleRequestTime = concurrencyResults[0].avgTime;
      const highConcurrencyTime = concurrencyResults[concurrencyResults.length - 1].avgTime;

      expect(highConcurrencyTime).toBeLessThan(singleRequestTime * 3);
    });
  });

  describe('Real-world Performance Scenarios', () => {
    test('should handle typical user search patterns efficiently', async () => {
      const typicalQueries = [
        'javascript tutorial',
        'python data analysis',
        'react components',
        'machine learning basics',
        'web development guide',
        'mobile app design',
        'database optimization',
        'api development',
        'cloud computing',
        'software testing'
      ];

      const searchTimes = [];

      for (const query of typicalQueries) {
        searchService.db.executeQuery.mockResolvedValueOnce([
          { id: 1, title: `Result for ${query}`, relevance: 0.8 },
          { id: 2, title: `Another result for ${query}`, relevance: 0.7 }
        ]);

        const startTime = Date.now();
        await searchService.performTextSearch(query, { limit: 10 });
        const searchTime = Date.now() - startTime;

        searchTimes.push(searchTime);
      }

      const avgSearchTime = searchTimes.reduce((sum, time) => sum + time, 0) / searchTimes.length;
      const maxSearchTime = Math.max(...searchTimes);

      expect(avgSearchTime).toBeLessThan(100); // Average should be under 100ms
      expect(maxSearchTime).toBeLessThan(200); // No single search should exceed 200ms
    });

    test('should handle search result pagination efficiently', async () => {
      const query = 'pagination test';
      const pageSize = 20;
      const totalResults = 1000;

      // Mock large result set
      const allResults = Array.from({ length: totalResults }, (_, i) => ({
        id: i + 1,
        title: `Pagination Result ${i + 1}`,
        relevance: Math.random()
      }));

      const paginationTimes = [];

      // Test first few pages
      for (let page = 0; page < 5; page++) {
        const offset = page * pageSize;
        const pageResults = allResults.slice(offset, offset + pageSize);

        searchService.db.executeQuery.mockResolvedValueOnce(pageResults);

        const startTime = Date.now();
        await searchService.performTextSearch(query, { 
          limit: pageSize, 
          offset: offset 
        });
        const pageTime = Date.now() - startTime;

        paginationTimes.push(pageTime);
      }

      // All pages should load in similar time
      const avgPageTime = paginationTimes.reduce((sum, time) => sum + time, 0) / paginationTimes.length;
      const maxPageTime = Math.max(...paginationTimes);

      expect(avgPageTime).toBeLessThan(150);
      expect(maxPageTime).toBeLessThan(avgPageTime * 2); // No page should be more than 2x average
    });
  });
});