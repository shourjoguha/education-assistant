// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

class LearningPathFactory {
  static create(overrides = {}) {
    const defaults = {
      id: uuidv4(),
      user_id: uuidv4(),
      name: `Test Learning Path ${global.testUtils.randomString()}`,
      description: `Test description for learning path ${global.testUtils.randomString()}`,
      difficulty_level: Math.floor(Math.random() * 5) + 1,
      estimated_duration: Math.floor(Math.random() * 100) + 10, // 10-110 hours
      status: 'active',
      progress: Math.random(),
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory',
        category: this.randomCategory()
      },
      created_at: new Date(),
      updated_at: new Date(),
      started_at: new Date(Date.now() - Math.floor(Math.random() * 30) * 24 * 60 * 60 * 1000),
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createWithSteps(stepCount = 5) {
    const learningPath = this.create();
    
    const steps = Array.from({ length: stepCount }, (_, index) => ({
      id: uuidv4(),
      learning_path_id: learningPath.id,
      topic_id: uuidv4(),
      step_order: index + 1,
      is_completed: index < Math.floor(stepCount * learningPath.progress),
      estimated_duration: Math.floor(Math.random() * 10) + 2, // 2-12 hours
      actual_duration: index < Math.floor(stepCount * learningPath.progress) 
        ? Math.floor(Math.random() * 15) + 1 
        : null,
      completed_at: index < Math.floor(stepCount * learningPath.progress) 
        ? new Date(Date.now() - (stepCount - index) * 24 * 60 * 60 * 1000)
        : null,
      metadata: {
        difficulty: Math.floor(Math.random() * 5) + 1,
        prerequisites: index > 0 ? [steps[index - 1]?.id] : []
      },
      created_at: new Date(),
      test: true
    }));
    
    return {
      learningPath,
      steps
    };
  }
  
  static createWithRecommendations(userId, topicIds = []) {
    const learningPath = this.create({ user_id: userId });
    
    const recommendations = topicIds.map((topicId, index) => ({
      id: uuidv4(),
      learning_path_id: learningPath.id,
      topic_id: topicId,
      recommendation_score: Math.random(),
      reasoning: `Recommended based on ${this.randomReasoningType()}`,
      order_index: index,
      is_accepted: Math.random() > 0.3, // 70% acceptance rate
      created_at: new Date(),
      test: true
    }));
    
    return {
      learningPath,
      recommendations
    };
  }
  
  static randomCategory() {
    const categories = [
      'Programming',
      'Data Science',
      'Web Development',
      'Mobile Development',
      'DevOps',
      'Machine Learning',
      'Cybersecurity',
      'UI/UX Design'
    ];
    return categories[Math.floor(Math.random() * categories.length)];
  }
  
  static randomReasoningType() {
    const types = [
      'user preferences',
      'learning history',
      'skill gaps',
      'popular trends',
      'prerequisite analysis',
      'peer recommendations'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  // Create learning paths for specific test scenarios
  static createBeginnerPath(overrides = {}) {
    return this.create({
      difficulty_level: 1,
      estimated_duration: 20,
      metadata: {
        tags: ['beginner', 'test'],
        category: 'Programming',
        target_audience: 'beginners'
      },
      ...overrides
    });
  }
  
  static createAdvancedPath(overrides = {}) {
    return this.create({
      difficulty_level: 5,
      estimated_duration: 80,
      metadata: {
        tags: ['advanced', 'test'],
        category: 'Machine Learning',
        prerequisites: ['basic programming', 'mathematics']
      },
      ...overrides
    });
  }
  
  static createCompletedPath(overrides = {}) {
    return this.create({
      status: 'completed',
      progress: 1.0,
      completed_at: new Date(),
      metadata: {
        tags: ['completed', 'test'],
        completion_rate: 1.0,
        final_score: Math.floor(Math.random() * 30) + 70 // 70-100
      },
      ...overrides
    });
  }
  
  static createInProgressPath(overrides = {}) {
    const progress = Math.random() * 0.8 + 0.1; // 10-90% progress
    return this.create({
      status: 'in_progress',
      progress: progress,
      metadata: {
        tags: ['in_progress', 'test'],
        last_activity: new Date(Date.now() - Math.floor(Math.random() * 7) * 24 * 60 * 60 * 1000)
      },
      ...overrides
    });
  }
}

module.exports = LearningPathFactory;