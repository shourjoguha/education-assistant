// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;
const crypto = require('crypto');

class DocumentFactory {
  static create(overrides = {}) {
    const content = `Test document content ${global.testUtils.randomString(100)}`;
    const defaults = {
      id: uuidv4(),
      title: `Test Document ${global.testUtils.randomString()}`,
      content: content,
      content_type: this.randomContentType(),
      file_path: `/test/documents/${global.testUtils.randomString()}.pdf`,
      file_size: Math.floor(Math.random() * 1000000) + 10000, // 10KB to 1MB
      file_hash: crypto.createHash('sha256').update(content).digest('hex'),
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory',
        page_count: Math.floor(Math.random() * 50) + 1
      },
      processing_status: 'completed',
      created_at: new Date(),
      updated_at: new Date(),
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createWithChunks(chunkCount = 5) {
    const document = this.create();
    
    const chunks = Array.from({ length: chunkCount }, (_, index) => ({
      id: uuidv4(),
      document_id: document.id,
      chunk_index: index,
      content: `Test chunk ${index} content ${global.testUtils.randomString(50)}`,
      start_position: index * 100,
      end_position: (index + 1) * 100,
      metadata: {
        word_count: 50,
        page_number: Math.floor(index / 2) + 1
      },
      embedding: this.generateRandomEmbedding(),
      created_at: new Date(),
      test: true
    }));
    
    return {
      document,
      chunks
    };
  }
  
  static createWithTopics(topicIds = []) {
    const document = this.create();
    
    const documentTopics = topicIds.map(topicId => ({
      id: uuidv4(),
      document_id: document.id,
      topic_id: topicId,
      relevance_score: Math.random(),
      confidence: Math.random(),
      created_at: new Date(),
      test: true
    }));
    
    return {
      document,
      documentTopics
    };
  }
  
  static randomContentType() {
    const types = [
      'application/pdf',
      'text/plain',
      'text/markdown',
      'application/msword',
      'text/html'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  static generateRandomEmbedding(dimensions = 1536) {
    return Array.from({ length: dimensions }, () => Math.random() * 2 - 1);
  }
  
  // Create documents for specific test scenarios
  static createPDF(overrides = {}) {
    return this.create({
      content_type: 'application/pdf',
      file_path: `/test/documents/${global.testUtils.randomString()}.pdf`,
      metadata: {
        tags: ['pdf', 'test'],
        page_count: Math.floor(Math.random() * 20) + 5
      },
      ...overrides
    });
  }
  
  static createMarkdown(overrides = {}) {
    return this.create({
      content_type: 'text/markdown',
      file_path: `/test/documents/${global.testUtils.randomString()}.md`,
      metadata: {
        tags: ['markdown', 'test'],
        sections: Math.floor(Math.random() * 10) + 3
      },
      ...overrides
    });
  }
  
  static createProcessing(overrides = {}) {
    return this.create({
      processing_status: 'processing',
      metadata: {
        tags: ['processing', 'test'],
        started_at: new Date()
      },
      ...overrides
    });
  }
  
  static createFailed(overrides = {}) {
    return this.create({
      processing_status: 'failed',
      metadata: {
        tags: ['failed', 'test'],
        error: 'Test processing error',
        failed_at: new Date()
      },
      ...overrides
    });
  }
}

module.exports = DocumentFactory;