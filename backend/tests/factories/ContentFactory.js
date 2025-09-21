// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;
const crypto = require('crypto');

class ContentFactory {
  static create(overrides = {}) {
    const content = `Test content ${global.testUtils.randomString(50)}`;
    const defaults = {
      id: uuidv4(),
      url: global.testUtils.randomUrl(),
      title: `Test Content ${global.testUtils.randomString()}`,
      description: `Test description for content ${global.testUtils.randomString()}`,
      content_type: this.randomContentType(),
      difficulty_level: Math.floor(Math.random() * 5) + 1,
      language: 'en',
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory',
        word_count: content.split(' ').length
      },
      content_hash: crypto.createHash('sha256').update(content).digest('hex'),
      scraped_at: new Date(),
      updated_at: new Date(),
      status: 'active',
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createWithTopics(topicIds = []) {
    const content = this.create();
    
    const contentTopics = topicIds.map(topicId => ({
      id: uuidv4(),
      content_id: content.id,
      topic_id: topicId,
      relevance_score: Math.random(),
      created_at: new Date(),
      test: true
    }));
    
    return {
      content,
      contentTopics
    };
  }
  
  static randomContentType() {
    const types = [
      'article',
      'video',
      'tutorial',
      'documentation',
      'book',
      'course',
      'blog_post',
      'research_paper'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  // Create content for specific test scenarios
  static createArticle(overrides = {}) {
    return this.create({
      content_type: 'article',
      metadata: {
        tags: ['article', 'test'],
        reading_time: Math.floor(Math.random() * 20) + 5
      },
      ...overrides
    });
  }
  
  static createVideo(overrides = {}) {
    return this.create({
      content_type: 'video',
      metadata: {
        tags: ['video', 'test'],
        duration: Math.floor(Math.random() * 3600) + 300, // 5 minutes to 1 hour
        platform: 'youtube'
      },
      ...overrides
    });
  }
  
  static createTutorial(overrides = {}) {
    return this.create({
      content_type: 'tutorial',
      metadata: {
        tags: ['tutorial', 'test'],
        steps: Math.floor(Math.random() * 10) + 3,
        difficulty: 'beginner'
      },
      ...overrides
    });
  }
}

module.exports = ContentFactory;