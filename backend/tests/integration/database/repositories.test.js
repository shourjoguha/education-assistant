const TestHelpers = require('../../helpers/testHelpers');
const { TopicFactory, ContentFactory, DocumentFactory } = require('../../factories');

describe('Repository Integration Tests', () => {
  let testConnections;
  let topicRepo;
  let contentRepo;
  let documentRepo;

  beforeAll(async () => {
    // Use real test database connections if available, otherwise use mocks
    testConnections = global.testConnections;
    
    // Import repositories
    const TopicRepository = require('../../../src/repositories/TopicRepository');
    const ContentRepository = require('../../../src/repositories/ContentRepository');
    const DocumentRepository = require('../../../src/repositories/DocumentRepository');
    
    // Create repository instances
    topicRepo = new TopicRepository(testConnections.pg, TestHelpers.createMockLogger());
    contentRepo = new ContentRepository(testConnections.pg, TestHelpers.createMockLogger());
    documentRepo = new DocumentRepository(testConnections.pg, TestHelpers.createMockLogger());
  });

  beforeEach(async () => {
    // Clean up test data before each test
    await TestHelpers.cleanupTestData(testConnections);
  });

  afterAll(async () => {
    // Final cleanup
    await TestHelpers.cleanupTestData(testConnections);
  });

  describe('TopicRepository Integration', () => {
    test('should create and retrieve topic', async () => {
      const topicData = TopicFactory.create({
        name: 'Integration Test Topic',
        category: 'Testing',
        difficulty: 3
      });

      // Create topic
      const createdTopic = await topicRepo.create(topicData);
      expect(createdTopic).toBeDefined();
      expect(createdTopic.id).toBeDefined();
      expect(createdTopic.name).toBe(topicData.name);

      // Retrieve topic
      const retrievedTopic = await topicRepo.findById(createdTopic.id);
      expect(retrievedTopic).toBeDefined();
      expect(retrievedTopic.name).toBe(topicData.name);
      expect(retrievedTopic.category).toBe(topicData.category);
      expect(retrievedTopic.difficulty).toBe(topicData.difficulty);
    });

    test('should update topic successfully', async () => {
      const topicData = TopicFactory.create();
      const createdTopic = await topicRepo.create(topicData);

      const updateData = {
        name: 'Updated Topic Name',
        description: 'Updated description'
      };

      const updatedTopic = await topicRepo.update(createdTopic.id, updateData);
      expect(updatedTopic.name).toBe(updateData.name);
      expect(updatedTopic.description).toBe(updateData.description);

      // Verify update persisted
      const retrievedTopic = await topicRepo.findById(createdTopic.id);
      expect(retrievedTopic.name).toBe(updateData.name);
    });

    test('should delete topic successfully', async () => {
      const topicData = TopicFactory.create();
      const createdTopic = await topicRepo.create(topicData);

      // Delete topic
      const deleteResult = await topicRepo.delete(createdTopic.id);
      expect(deleteResult).toBe(true);

      // Verify deletion
      const retrievedTopic = await topicRepo.findById(createdTopic.id);
      expect(retrievedTopic).toBeNull();
    });

    test('should find topics by category', async () => {
      const category = 'Integration Testing';
      
      // Create multiple topics in the same category
      const topic1 = await topicRepo.create(TopicFactory.create({ category }));
      const topic2 = await topicRepo.create(TopicFactory.create({ category }));
      const topic3 = await topicRepo.create(TopicFactory.create({ category: 'Different Category' }));

      const topicsInCategory = await topicRepo.findByCategory(category);
      
      expect(topicsInCategory).toHaveLength(2);
      expect(topicsInCategory.map(t => t.id)).toContain(topic1.id);
      expect(topicsInCategory.map(t => t.id)).toContain(topic2.id);
      expect(topicsInCategory.map(t => t.id)).not.toContain(topic3.id);
    });

    test('should handle topic relationships', async () => {
      const topic1 = await topicRepo.create(TopicFactory.create({ name: 'JavaScript Basics' }));
      const topic2 = await topicRepo.create(TopicFactory.create({ name: 'React Framework' }));

      // Create relationship
      await topicRepo.createRelationship({
        sourceTopicId: topic1.id,
        targetTopicId: topic2.id,
        relationshipType: 'prerequisite',
        strength: 0.8
      });

      // Find related topics
      const relatedTopics = await topicRepo.findRelated(topic2.id);
      expect(relatedTopics).toHaveLength(1);
      expect(relatedTopics[0].sourceTopicId).toBe(topic1.id);
      expect(relatedTopics[0].relationshipType).toBe('prerequisite');
    });

    test('should handle concurrent topic creation', async () => {
      const topicPromises = Array.from({ length: 5 }, (_, i) =>
        topicRepo.create(TopicFactory.create({ name: `Concurrent Topic ${i}` }))
      );

      const createdTopics = await Promise.all(topicPromises);
      
      expect(createdTopics).toHaveLength(5);
      createdTopics.forEach((topic, index) => {
        expect(topic.name).toBe(`Concurrent Topic ${index}`);
        expect(topic.id).toBeDefined();
      });
    });
  });

  describe('ContentRepository Integration', () => {
    test('should create and retrieve content', async () => {
      const contentData = ContentFactory.create({
        url: 'https://example.com/test-content',
        title: 'Integration Test Content'
      });

      const createdContent = await contentRepo.create(contentData);
      expect(createdContent).toBeDefined();
      expect(createdContent.id).toBeDefined();

      const retrievedContent = await contentRepo.findById(createdContent.id);
      expect(retrievedContent.url).toBe(contentData.url);
      expect(retrievedContent.title).toBe(contentData.title);
    });

    test('should find content by URL', async () => {
      const url = 'https://example.com/unique-content';
      const contentData = ContentFactory.create({ url });

      await contentRepo.create(contentData);
      
      const foundContent = await contentRepo.findByUrl(url);
      expect(foundContent).toBeDefined();
      expect(foundContent.url).toBe(url);
    });

    test('should handle content upsert operations', async () => {
      const contentData = ContentFactory.create({
        url: 'https://example.com/upsert-test',
        title: 'Original Title'
      });

      // First upsert (create)
      const result1 = await contentRepo.upsert(contentData);
      expect(result1.created).toBe(true);

      // Second upsert (update)
      const updatedData = { ...contentData, title: 'Updated Title' };
      const result2 = await contentRepo.upsert(updatedData);
      expect(result2.created).toBe(false);

      // Verify update
      const retrievedContent = await contentRepo.findByUrl(contentData.url);
      expect(retrievedContent.title).toBe('Updated Title');
    });

    test('should search content by text', async () => {
      // Create content with searchable text
      await contentRepo.create(ContentFactory.create({
        title: 'Machine Learning Algorithms',
        description: 'A comprehensive guide to ML algorithms'
      }));

      await contentRepo.create(ContentFactory.create({
        title: 'Web Development Basics',
        description: 'Introduction to web development'
      }));

      const searchResults = await contentRepo.searchByText('machine learning');
      expect(searchResults.length).toBeGreaterThan(0);
      expect(searchResults[0].title).toContain('Machine Learning');
    });

    test('should handle content quality scoring', async () => {
      const highQualityContent = ContentFactory.create({
        qualityScore: 0.9,
        status: 'processed'
      });

      const lowQualityContent = ContentFactory.create({
        qualityScore: 0.3,
        status: 'low_quality'
      });

      await contentRepo.create(highQualityContent);
      await contentRepo.create(lowQualityContent);

      const highQualityResults = await contentRepo.findByQuality(0.8);
      expect(highQualityResults).toHaveLength(1);
      expect(highQualityResults[0].qualityScore).toBe(0.9);
    });
  });

  describe('DocumentRepository Integration', () => {
    test('should create and retrieve document', async () => {
      const documentData = DocumentFactory.create({
        fileName: 'test-document.pdf',
        filePath: '/test/documents/test-document.pdf'
      });

      const createdDocument = await documentRepo.create(documentData);
      expect(createdDocument).toBeDefined();
      expect(createdDocument.id).toBeDefined();

      const retrievedDocument = await documentRepo.findById(createdDocument.id);
      expect(retrievedDocument.fileName).toBe(documentData.fileName);
      expect(retrievedDocument.filePath).toBe(documentData.filePath);
    });

    test('should handle document chunks', async () => {
      const documentData = DocumentFactory.create();
      const createdDocument = await documentRepo.create(documentData);

      // Create document chunks
      const chunkData = {
        documentId: createdDocument.id,
        chunkIndex: 0,
        content: 'This is a test chunk of document content.',
        contentType: 'text',
        embedding: null
      };

      const createdChunk = await documentRepo.createChunk(chunkData);
      expect(createdChunk).toBeDefined();

      // Retrieve chunks for document
      const chunks = await documentRepo.getChunks(createdDocument.id);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).toBe(chunkData.content);
    });

    test('should update document processing status', async () => {
      const documentData = DocumentFactory.create({
        processingStatus: 'pending'
      });

      const createdDocument = await documentRepo.create(documentData);
      
      // Update status to processing
      await documentRepo.updateStatus(createdDocument.id, 'processing');
      
      let updatedDocument = await documentRepo.findById(createdDocument.id);
      expect(updatedDocument.processingStatus).toBe('processing');

      // Update status to completed
      await documentRepo.updateStatus(createdDocument.id, 'completed');
      
      updatedDocument = await documentRepo.findById(createdDocument.id);
      expect(updatedDocument.processingStatus).toBe('completed');
    });

    test('should find documents by processing status', async () => {
      // Create documents with different statuses
      await documentRepo.create(DocumentFactory.create({ processingStatus: 'completed' }));
      await documentRepo.create(DocumentFactory.create({ processingStatus: 'completed' }));
      await documentRepo.create(DocumentFactory.create({ processingStatus: 'failed' }));

      const completedDocs = await documentRepo.findByStatus('completed');
      expect(completedDocs).toHaveLength(2);

      const failedDocs = await documentRepo.findByStatus('failed');
      expect(failedDocs).toHaveLength(1);
    });

    test('should handle document-topic relationships', async () => {
      const document = await documentRepo.create(DocumentFactory.create());
      const topic = await topicRepo.create(TopicFactory.create());

      // Create document-topic relationship
      await documentRepo.createDocumentTopic({
        documentId: document.id,
        topicId: topic.id,
        relevanceScore: 0.8,
        extractionMethod: 'auto'
      });

      // Find topics for document
      const documentTopics = await documentRepo.getTopics(document.id);
      expect(documentTopics).toHaveLength(1);
      expect(documentTopics[0].topicId).toBe(topic.id);
      expect(documentTopics[0].relevanceScore).toBe(0.8);
    });
  });

  describe('Cross-Repository Integration', () => {
    test('should handle complex relationships between entities', async () => {
      // Create a topic
      const topic = await topicRepo.create(TopicFactory.create({
        name: 'Machine Learning',
        category: 'AI'
      }));

      // Create content related to the topic
      const content = await contentRepo.create(ContentFactory.create({
        title: 'Introduction to Machine Learning',
        description: 'Basic concepts of ML'
      }));

      // Create a document
      const document = await documentRepo.create(DocumentFactory.create({
        title: 'ML Research Paper'
      }));

      // Create relationships
      await documentRepo.createDocumentTopic({
        documentId: document.id,
        topicId: topic.id,
        relevanceScore: 0.9
      });

      // Verify relationships exist
      const documentTopics = await documentRepo.getTopics(document.id);
      expect(documentTopics).toHaveLength(1);
      expect(documentTopics[0].topicId).toBe(topic.id);

      // Clean up
      await documentRepo.delete(document.id);
      await contentRepo.delete(content.id);
      await topicRepo.delete(topic.id);
    });

    test('should handle transaction rollback on errors', async () => {
      await TestHelpers.withTestTransaction(testConnections.pg, async (client) => {
        // Create topic within transaction
        const topic = await topicRepo.create(TopicFactory.create(), client);
        expect(topic.id).toBeDefined();

        // Simulate error that should cause rollback
        throw new Error('Simulated transaction error');
      });

      // Verify topic was not persisted due to rollback
      const allTopics = await topicRepo.findAll();
      expect(allTopics.filter(t => t.test === true)).toHaveLength(0);
    });

    test('should handle concurrent operations across repositories', async () => {
      const operations = [
        () => topicRepo.create(TopicFactory.create({ name: 'Concurrent Topic 1' })),
        () => contentRepo.create(ContentFactory.create({ title: 'Concurrent Content 1' })),
        () => documentRepo.create(DocumentFactory.create({ fileName: 'concurrent-doc-1.pdf' })),
        () => topicRepo.create(TopicFactory.create({ name: 'Concurrent Topic 2' })),
        () => contentRepo.create(ContentFactory.create({ title: 'Concurrent Content 2' }))
      ];

      const results = await Promise.all(operations.map(op => op()));
      
      expect(results).toHaveLength(5);
      results.forEach(result => {
        expect(result.id).toBeDefined();
      });
    });
  });

  describe('Performance and Scalability', () => {
    test('should handle bulk operations efficiently', async () => {
      const bulkTopics = Array.from({ length: 50 }, (_, i) =>
        TopicFactory.create({ name: `Bulk Topic ${i}` })
      );

      const startTime = Date.now();
      
      // Create topics in batches
      const batchSize = 10;
      for (let i = 0; i < bulkTopics.length; i += batchSize) {
        const batch = bulkTopics.slice(i, i + batchSize);
        await Promise.all(batch.map(topic => topicRepo.create(topic)));
      }

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds

      // Verify all topics were created
      const allTopics = await topicRepo.findAll();
      const createdTopics = allTopics.filter(t => t.name.startsWith('Bulk Topic'));
      expect(createdTopics).toHaveLength(50);
    });

    test('should handle large result sets efficiently', async () => {
      // Create many topics
      const manyTopics = Array.from({ length: 100 }, (_, i) =>
        TopicFactory.create({ 
          name: `Performance Topic ${i}`,
          category: 'Performance Testing'
        })
      );

      await Promise.all(manyTopics.map(topic => topicRepo.create(topic)));

      const startTime = Date.now();
      const results = await topicRepo.findByCategory('Performance Testing');
      const endTime = Date.now();

      expect(results).toHaveLength(100);
      expect(endTime - startTime).toBeLessThan(1000); // Should complete within 1 second
    });

    test('should handle complex queries efficiently', async () => {
      // Create test data
      const topic = await topicRepo.create(TopicFactory.create({ name: 'Complex Query Topic' }));
      const content = await contentRepo.create(ContentFactory.create({ title: 'Related Content' }));
      const document = await documentRepo.create(DocumentFactory.create({ title: 'Related Document' }));

      await documentRepo.createDocumentTopic({
        documentId: document.id,
        topicId: topic.id,
        relevanceScore: 0.8
      });

      const startTime = Date.now();
      
      // Perform complex query across multiple tables
      const results = await documentRepo.findWithTopicsAndContent({
        topicName: 'Complex Query Topic',
        minRelevance: 0.5
      });

      const endTime = Date.now();

      expect(results).toHaveLength(1);
      expect(endTime - startTime).toBeLessThan(500); // Should complete within 500ms
    });
  });
});