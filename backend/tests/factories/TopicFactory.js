// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

class TopicFactory {
  static create(overrides = {}) {
    const defaults = {
      id: uuidv4(),
      name: `Test Topic ${global.testUtils.randomString()}`,
      slug: `test-topic-${global.testUtils.randomString()}`,
      category: this.randomCategory(),
      difficulty_level: Math.floor(Math.random() * 5) + 1,
      description: `Test description for ${global.testUtils.randomString()}`,
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory'
      },
      status: 'active',
      created_at: new Date(),
      updated_at: new Date(),
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createWithRelationships(relationshipCount = 3) {
    const topic = this.create();
    const relatedTopics = this.createMany(relationshipCount);
    
    const relationships = relatedTopics.map(relatedTopic => ({
      id: uuidv4(),
      source_topic_id: topic.id,
      target_topic_id: relatedTopic.id,
      relationship_type: this.randomRelationshipType(),
      strength: Math.random(),
      confidence: Math.random(),
      created_at: new Date(),
      test: true
    }));
    
    return {
      topic,
      relatedTopics,
      relationships
    };
  }
  
  static randomCategory() {
    const categories = [
      'Programming',
      'Mathematics',
      'Science',
      'History',
      'Literature',
      'Art',
      'Music',
      'Philosophy'
    ];
    return categories[Math.floor(Math.random() * categories.length)];
  }
  
  static randomRelationshipType() {
    const types = [
      'prerequisite',
      'related',
      'similar',
      'opposite',
      'part_of',
      'example_of'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  // Create topic for specific test scenarios
  static createProgrammingTopic(overrides = {}) {
    return this.create({
      category: 'Programming',
      difficulty_level: 3,
      metadata: {
        tags: ['programming', 'test'],
        language: 'javascript'
      },
      ...overrides
    });
  }
  
  static createMathTopic(overrides = {}) {
    return this.create({
      category: 'Mathematics',
      difficulty_level: 4,
      metadata: {
        tags: ['mathematics', 'test'],
        level: 'advanced'
      },
      ...overrides
    });
  }
}

module.exports = TopicFactory;