// Simple UUID mock for testing
const uuidv4 = () => `test-${Math.random().toString(36).substr(2, 9)}-${Date.now()}`;
const crypto = require('crypto');

class UserFactory {
  static create(overrides = {}) {
    const email = global.testUtils.randomEmail();
    const defaults = {
      id: uuidv4(),
      email: email,
      username: `testuser_${global.testUtils.randomString()}`,
      password_hash: this.hashPassword('testpassword123'),
      first_name: `Test${global.testUtils.randomString(5)}`,
      last_name: `User${global.testUtils.randomString(5)}`,
      role: 'user',
      preferences: {
        difficulty_level: Math.floor(Math.random() * 5) + 1,
        learning_style: this.randomLearningStyle(),
        topics_of_interest: this.randomTopics(),
        notifications: true
      },
      metadata: {
        tags: ['test', 'automated'],
        source: 'factory'
      },
      is_active: true,
      email_verified: true,
      created_at: new Date(),
      updated_at: new Date(),
      last_login: new Date(),
      test: true // Mark as test data for cleanup
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static createWithLearningHistory(activityCount = 10) {
    const user = this.create();
    
    const learningHistory = Array.from({ length: activityCount }, (_, index) => ({
      id: uuidv4(),
      user_id: user.id,
      topic_id: uuidv4(), // Would reference actual topics in real scenario
      activity_type: this.randomActivityType(),
      progress: Math.random(),
      time_spent: Math.floor(Math.random() * 3600) + 300, // 5 minutes to 1 hour
      completed: Math.random() > 0.3, // 70% completion rate
      created_at: new Date(Date.now() - (activityCount - index) * 24 * 60 * 60 * 1000),
      test: true
    }));
    
    return {
      user,
      learningHistory
    };
  }
  
  static hashPassword(password) {
    return crypto.createHash('sha256').update(password + 'test_salt').digest('hex');
  }
  
  static randomLearningStyle() {
    const styles = [
      'visual',
      'auditory',
      'kinesthetic',
      'reading_writing',
      'mixed'
    ];
    return styles[Math.floor(Math.random() * styles.length)];
  }
  
  static randomTopics() {
    const topics = [
      'programming',
      'mathematics',
      'science',
      'history',
      'literature',
      'art',
      'music',
      'philosophy'
    ];
    const count = Math.floor(Math.random() * 4) + 1;
    return topics.sort(() => 0.5 - Math.random()).slice(0, count);
  }
  
  static randomActivityType() {
    const types = [
      'read',
      'watch',
      'practice',
      'quiz',
      'discussion',
      'project'
    ];
    return types[Math.floor(Math.random() * types.length)];
  }
  
  // Create users for specific test scenarios
  static createAdmin(overrides = {}) {
    return this.create({
      role: 'admin',
      preferences: {
        ...this.create().preferences,
        admin_notifications: true
      },
      ...overrides
    });
  }
  
  static createInactive(overrides = {}) {
    return this.create({
      is_active: false,
      email_verified: false,
      last_login: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // 30 days ago
      ...overrides
    });
  }
  
  static createNewUser(overrides = {}) {
    return this.create({
      email_verified: false,
      last_login: null,
      preferences: {
        difficulty_level: 1,
        learning_style: 'mixed',
        topics_of_interest: [],
        notifications: true
      },
      created_at: new Date(),
      ...overrides
    });
  }
}

module.exports = UserFactory;