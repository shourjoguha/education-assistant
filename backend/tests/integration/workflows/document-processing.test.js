const request = require('supertest');
const path = require('path');
const fs = require('fs').promises;
const TestHelpers = require('../../helpers/testHelpers');
const { FileMocks } = require('../../mocks');

describe('Document Processing Workflow Integration Tests', () => {
  let app;
  let testConnections;
  let documentService;
  let topicService;
  let mockFileSystem;

  beforeAll(async () => {
    // Set up test application
    const express = require('express');
    app = express();
    app.use(express.json());

    // Get test connections
    testConnections = global.testConnections;

    // Create mock file system
    mockFileSystem = FileMocks.createMockFs();
    FileMocks.setupSuccessfulFsMocks(mockFileSystem, {
      '/test/documents/sample.pdf': Buffer.from('Sample PDF content'),
      '/test/documents/sample.txt': 'Sample text content for processing',
      '/test/documents/sample.md': '# Sample Markdown\n\nThis is a test document.'
    });

    // Mock file system operations
    jest.doMock('fs', () => ({
      promises: mockFileSystem,
      createReadStream: jest.fn(),
      createWriteStream: jest.fn()
    }));

    // Initialize services
    const DocumentService = require('../../../src/services/core/DocumentService');
    const TopicRepository = require('../../../src/repositories/TopicRepository');
    const DocumentRepository = require('../../../src/repositories/DocumentRepository');

    const documentRepo = new DocumentRepository(testConnections.pg, TestHelpers.createMockLogger());
    const topicRepo = new TopicRepository(testConnections.pg, TestHelpers.createMockLogger());

    documentService = new DocumentService(
      documentRepo,
      null, // cache service
      TestHelpers.createMockLogger(),
      TestHelpers.createTestConfig()
    );

    // Set up API routes
    app.post('/api/documents/upload', async (req, res) => {
      try {
        const result = await documentService.processDocumentSafely(req.body.filePath, 'uploaded');
        res.json({ success: true, data: result });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    app.get('/api/documents/:id/status', async (req, res) => {
      try {
        const status = await documentService.getProcessingStatus(req.params.id);
        res.json({ success: true, data: status });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    app.get('/api/documents/:id/topics', async (req, res) => {
      try {
        const topics = await documentRepo.getTopics(req.params.id);
        res.json({ success: true, data: topics });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });
  });

  beforeEach(async () => {
    // Clean up test data
    await TestHelpers.cleanupTestData(testConnections);
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await TestHelpers.cleanupTestData(testConnections);
  });

  describe('Complete Document Processing Workflow', () => {
    test('should process document from upload to topic extraction', async () => {
      // Step 1: Simulate document upload
      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/sample.txt',
          fileName: 'sample.txt'
        })
        .expect(200);

      expect(uploadResponse.body.success).toBe(true);

      // Step 2: Wait for processing to complete (in real scenario, this would be async)
      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status === 'completed';
        },
        5000
      );

      // Step 3: Verify document was processed
      const statusResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/status`)
        .expect(200);

      expect(statusResponse.body.data.status).toBe('completed');

      // Step 4: Verify topics were extracted
      const topicsResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/topics`)
        .expect(200);

      expect(topicsResponse.body.success).toBe(true);
      expect(topicsResponse.body.data).toBeInstanceOf(Array);
    });

    test('should handle document processing errors gracefully', async () => {
      // Simulate a corrupted file
      mockFileSystem.readFile.mockRejectedValueOnce(new Error('File corrupted'));

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/corrupted.pdf',
          fileName: 'corrupted.pdf'
        })
        .expect(500);

      expect(uploadResponse.body.success).toBe(false);
      expect(uploadResponse.body.error).toContain('File corrupted');
    });

    test('should process multiple documents concurrently', async () => {
      const documentPaths = [
        '/test/documents/sample1.txt',
        '/test/documents/sample2.txt',
        '/test/documents/sample3.txt'
      ];

      // Set up mock files
      documentPaths.forEach(filePath => {
        mockFileSystem.readFile.mockResolvedValueOnce(`Content for ${path.basename(filePath)}`);
      });

      // Upload multiple documents simultaneously
      const uploadPromises = documentPaths.map(filePath =>
        request(app)
          .post('/api/documents/upload')
          .send({
            filePath,
            fileName: path.basename(filePath)
          })
      );

      const responses = await Promise.all(uploadPromises);

      // Verify all uploads succeeded
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
      });

      // Wait for all processing to complete
      const documentIds = responses.map(r => r.body.data.id);
      
      await Promise.all(documentIds.map(id =>
        TestHelpers.waitForCondition(
          async () => {
            const statusResponse = await request(app).get(`/api/documents/${id}/status`);
            return statusResponse.body.data.status === 'completed';
          },
          10000
        )
      ));

      // Verify all documents were processed
      const statusPromises = documentIds.map(id =>
        request(app).get(`/api/documents/${id}/status`)
      );

      const statusResponses = await Promise.all(statusPromises);
      statusResponses.forEach(response => {
        expect(response.body.data.status).toBe('completed');
      });
    });

    test('should handle large document processing', async () => {
      // Create a large document content
      const largeContent = 'Large document content. '.repeat(10000);
      mockFileSystem.readFile.mockResolvedValueOnce(largeContent);

      const startTime = Date.now();

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/large-document.txt',
          fileName: 'large-document.txt'
        })
        .expect(200);

      // Wait for processing
      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status === 'completed';
        },
        15000 // Longer timeout for large documents
      );

      const processingTime = Date.now() - startTime;
      expect(processingTime).toBeLessThan(15000); // Should complete within 15 seconds

      // Verify document was processed successfully
      const statusResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/status`)
        .expect(200);

      expect(statusResponse.body.data.status).toBe('completed');
    });
  });

  describe('Document Content Extraction Workflow', () => {
    test('should extract content from different file types', async () => {
      const testFiles = [
        { path: '/test/documents/sample.txt', type: 'text/plain' },
        { path: '/test/documents/sample.md', type: 'text/markdown' },
        { path: '/test/documents/sample.pdf', type: 'application/pdf' }
      ];

      for (const file of testFiles) {
        const uploadResponse = await request(app)
          .post('/api/documents/upload')
          .send({
            filePath: file.path,
            fileName: path.basename(file.path)
          })
          .expect(200);

        // Wait for processing
        await TestHelpers.waitForCondition(
          async () => {
            const statusResponse = await request(app)
              .get(`/api/documents/${uploadResponse.body.data.id}/status`);
            return statusResponse.body.data.status !== 'processing';
          },
          5000
        );

        const statusResponse = await request(app)
          .get(`/api/documents/${uploadResponse.body.data.id}/status`);

        // Should either be completed or have a specific error for unsupported types
        expect(['completed', 'failed']).toContain(statusResponse.body.data.status);
      }
    });

    test('should chunk large documents appropriately', async () => {
      // Create content that should be split into multiple chunks
      const longContent = Array.from({ length: 100 }, (_, i) => 
        `This is sentence ${i + 1} of a very long document that should be chunked appropriately.`
      ).join(' ');

      mockFileSystem.readFile.mockResolvedValueOnce(longContent);

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/long-document.txt',
          fileName: 'long-document.txt'
        })
        .expect(200);

      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status === 'completed';
        },
        10000
      );

      // Verify document was chunked
      const documentId = uploadResponse.body.data.id;
      const chunks = await documentService.documentRepo.getChunks(documentId);
      
      expect(chunks.length).toBeGreaterThan(1);
      expect(chunks.every(chunk => chunk.content.length <= 1000)).toBe(true);
    });
  });

  describe('Topic Extraction and Linking Workflow', () => {
    test('should extract and link relevant topics', async () => {
      // Create some topics first
      const topicRepo = new (require('../../../src/repositories/TopicRepository'))(
        testConnections.pg, 
        TestHelpers.createMockLogger()
      );

      await topicRepo.create({
        name: 'JavaScript',
        category: 'Programming',
        difficulty: 2,
        test: true
      });

      await topicRepo.create({
        name: 'Machine Learning',
        category: 'AI',
        difficulty: 4,
        test: true
      });

      // Upload document with content related to these topics
      const contentWithTopics = 'This document covers JavaScript programming and machine learning algorithms.';
      mockFileSystem.readFile.mockResolvedValueOnce(contentWithTopics);

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/topics-document.txt',
          fileName: 'topics-document.txt'
        })
        .expect(200);

      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status === 'completed';
        },
        5000
      );

      // Check extracted topics
      const topicsResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/topics`)
        .expect(200);

      expect(topicsResponse.body.data.length).toBeGreaterThan(0);
      
      const topicNames = topicsResponse.body.data.map(t => t.name);
      expect(topicNames).toContain('JavaScript');
    });

    test('should handle documents with no matching topics', async () => {
      const contentWithoutTopics = 'This is a document about completely unrelated subject matter that has no matching topics in the database.';
      mockFileSystem.readFile.mockResolvedValueOnce(contentWithoutTopics);

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/no-topics-document.txt',
          fileName: 'no-topics-document.txt'
        })
        .expect(200);

      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status === 'completed';
        },
        5000
      );

      const topicsResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/topics`)
        .expect(200);

      expect(topicsResponse.body.data).toHaveLength(0);
    });
  });

  describe('Error Recovery and Resilience', () => {
    test('should recover from temporary database failures', async () => {
      // Simulate database failure during processing
      const originalQuery = testConnections.pg.query;
      let failureCount = 0;

      testConnections.pg.query = jest.fn().mockImplementation((...args) => {
        failureCount++;
        if (failureCount <= 2) {
          return Promise.reject(new Error('Temporary database failure'));
        }
        return originalQuery.apply(testConnections.pg, args);
      });

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/resilience-test.txt',
          fileName: 'resilience-test.txt'
        });

      // Should eventually succeed after retries
      expect(uploadResponse.status).toBe(200);

      // Restore original query function
      testConnections.pg.query = originalQuery;
    });

    test('should handle file system errors gracefully', async () => {
      // Simulate file system error
      mockFileSystem.readFile.mockRejectedValueOnce(new Error('File system error'));

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/fs-error-test.txt',
          fileName: 'fs-error-test.txt'
        })
        .expect(500);

      expect(uploadResponse.body.success).toBe(false);
      expect(uploadResponse.body.error).toContain('File system error');
    });

    test('should handle memory pressure during processing', async () => {
      // Simulate memory-intensive document
      const memoryIntensiveContent = 'x'.repeat(1000000); // 1MB of content
      mockFileSystem.readFile.mockResolvedValueOnce(memoryIntensiveContent);

      const uploadResponse = await request(app)
        .post('/api/documents/upload')
        .send({
          filePath: '/test/documents/memory-test.txt',
          fileName: 'memory-test.txt'
        })
        .expect(200);

      await TestHelpers.waitForCondition(
        async () => {
          const statusResponse = await request(app)
            .get(`/api/documents/${uploadResponse.body.data.id}/status`);
          return statusResponse.body.data.status !== 'processing';
        },
        10000
      );

      // Should complete successfully despite large size
      const statusResponse = await request(app)
        .get(`/api/documents/${uploadResponse.body.data.id}/status`);

      expect(statusResponse.body.data.status).toBe('completed');
    });
  });

  describe('Performance and Scalability', () => {
    test('should maintain performance under load', async () => {
      const concurrentUploads = 10;
      const uploadPromises = [];

      for (let i = 0; i < concurrentUploads; i++) {
        mockFileSystem.readFile.mockResolvedValueOnce(`Content for document ${i}`);
        
        uploadPromises.push(
          request(app)
            .post('/api/documents/upload')
            .send({
              filePath: `/test/documents/load-test-${i}.txt`,
              fileName: `load-test-${i}.txt`
            })
        );
      }

      const startTime = Date.now();
      const responses = await Promise.all(uploadPromises);
      const uploadTime = Date.now() - startTime;

      // All uploads should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
      });

      // Should complete uploads within reasonable time
      expect(uploadTime).toBeLessThan(5000);

      // Wait for all processing to complete
      const documentIds = responses.map(r => r.body.data.id);
      
      const processingStartTime = Date.now();
      await Promise.all(documentIds.map(id =>
        TestHelpers.waitForCondition(
          async () => {
            const statusResponse = await request(app).get(`/api/documents/${id}/status`);
            return statusResponse.body.data.status !== 'processing';
          },
          15000
        )
      ));
      const processingTime = Date.now() - processingStartTime;

      // Processing should complete within reasonable time
      expect(processingTime).toBeLessThan(15000);
    });

    test('should handle batch processing efficiently', async () => {
      const batchSize = 5;
      const documents = Array.from({ length: batchSize }, (_, i) => ({
        path: `/test/documents/batch-${i}.txt`,
        content: `Batch document ${i} content with various topics and information.`
      }));

      // Set up mock files
      documents.forEach(doc => {
        mockFileSystem.readFile.mockResolvedValueOnce(doc.content);
      });

      const startTime = Date.now();

      // Process batch
      const uploadPromises = documents.map(doc =>
        request(app)
          .post('/api/documents/upload')
          .send({
            filePath: doc.path,
            fileName: path.basename(doc.path)
          })
      );

      const responses = await Promise.all(uploadPromises);
      const batchTime = Date.now() - startTime;

      expect(responses.every(r => r.status === 200)).toBe(true);
      expect(batchTime).toBeLessThan(3000); // Batch should complete quickly
    });
  });
});