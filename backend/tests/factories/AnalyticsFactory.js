// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;

class AnalyticsFactory {
  static create(overrides = {}) {
    const defaults = {
      id: uuidv4(),
      user_id: uuidv4(),
      event_type: this.randomEventType(),
      event_data: this.generateEventData(),
      session_id: uuidv4(),
      ip_address: this.randomIPAddress(),
      user_agent: 'Test User Agent',
      timestamp: new Date(),
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory'
      },
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 10, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createUserSession(userId, eventCount = 5) {
    const sessionId = uuidv4();
    const baseTime = new Date();
    
    const events = Array.from({ length: eventCount }, (_, index) => {
      const eventTime = new Date(baseTime.getTime() + index * 60000); // 1 minute apart
      return this.create({
        user_id: userId,
        session_id: sessionId,
        timestamp: eventTime,
        event_type: index === 0 ? 'session_start' : this.randomEventType()
      });
    });
    
    // Add session end event
    events.push(this.create({
      user_id: userId,
      session_id: sessionId,
      event_type: 'session_end',
      timestamp: new Date(baseTime.getTime() + eventCount * 60000),
      event_data: {
        duration: eventCount * 60000,
        events_count: eventCount
      }
    }));
    
    return events;
  }
  
  static createLearningAnalytics(userId, topicId) {
    return this.create({
      user_id: userId,
      event_type: 'learning_progress',
      event_data: {
        topic_id: topicId,
        progress: Math.random(),
        time_spent: Math.floor(Math.random() * 3600) + 300,
        completion_rate: Math.random(),
        difficulty_rating: Math.floor(Math.random() * 5) + 1,
        engagement_score: Math.random()
      }
    });
  }
  
  static randomEventType() {
    const types = [
      'page_view',
      'topic_view',
      'content_access',
      'search_query',
      'learning_progress',
      'quiz_attempt',
      'document_download',
      'graph_interaction',
      'session_start',
      'session_end'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  static generateEventData() {
    const eventTypes = {
      page_view: {
        page: `/test/${global.testUtils.randomString()}`,
        referrer: global.testUtils.randomUrl(),
        load_time: Math.floor(Math.random() * 3000) + 100
      },
      topic_view: {
        topic_id: uuidv4(),
        view_duration: Math.floor(Math.random() * 300) + 30,
        scroll_depth: Math.random()
      },
      search_query: {
        query: `test query ${global.testUtils.randomString()}`,
        results_count: Math.floor(Math.random() * 50),
        click_position: Math.floor(Math.random() * 10) + 1
      },
      learning_progress: {
        topic_id: uuidv4(),
        progress: Math.random(),
        time_spent: Math.floor(Math.random() * 1800) + 300
      }
    };
    
    const eventType = this.randomEventType();
    return eventTypes[eventType] || { type: eventType };
  }
  
  static randomIPAddress() {
    return `192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
  }
  
  // Create analytics for specific test scenarios
  static createPageViewAnalytics(overrides = {}) {
    return this.create({
      event_type: 'page_view',
      event_data: {
        page: '/test/page',
        referrer: 'https://example.com',
        load_time: 1500,
        viewport: '1920x1080'
      },
      ...overrides
    });
  }
  
  static createSearchAnalytics(overrides = {}) {
    return this.create({
      event_type: 'search_query',
      event_data: {
        query: 'javascript tutorial',
        results_count: 25,
        click_position: 3,
        search_time: 150
      },
      ...overrides
    });
  }
}

module.exports = AnalyticsFactory;