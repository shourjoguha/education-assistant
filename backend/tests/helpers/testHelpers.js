const DIContainer = require('../../src/core/DIContainer');
const ConfigurationService = require('../../src/config/ConfigurationService');
const DatabaseMocks = require('../mocks/DatabaseMocks');
const CacheMocks = require('../mocks/CacheMocks');

class TestHelpers {
  static createTestContainer() {
    const container = new DIContainer();
    
    // Register mock services
    container.register('logger', () => this.createMockLogger());
    container.register('config', () => this.createTestConfig());
    container.register('database', () => DatabaseMocks.createMockPgPool());
    container.register('redis', () => DatabaseMocks.createMockRedisClient());
    container.register('neo4j', () => DatabaseMocks.createMockNeo4jDriver());
    container.register('cache', () => CacheMocks.createMockCacheService());
    
    return container;
  }
  
  static createMockLogger() {
    return {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      trace: jest.fn(),
      child: jest.fn().mockReturnThis(),
      level: 'info'
    };
  }
  
  static createTestConfig() {
    const config = {
      database: {
        host: 'localhost',
        port: 5432,
        database: 'test_db',
        username: 'test_user',
        password: 'test_password',
        pool: {
          min: 1,
          max: 5
        }
      },
      redis: {
        host: 'localhost',
        port: 6379,
        db: 1
      },
      neo4j: {
        uri: 'bolt://localhost:7687',
        username: 'neo4j',
        password: 'test_password'
      },
      openai: {
        apiKey: 'test-api-key',
        model: 'gpt-3.5-turbo',
        embeddingModel: 'text-embedding-ada-002'
      },
      cache: {
        ttl: 3600,
        prefix: 'test:'
      },
      server: {
        port: 3001,
        cors: {
          origin: 'http://localhost:3000'
        }
      },
      document: {
        repoPath: '../document repo',
        blobStoragePath: './storage/blobs',
        chunkSize: 1000,
        chunkOverlap: 200
      },
      search: {
        defaultLimit: 10,
        maxLimit: 100,
        cacheTimeout: 1800,
        minQueryLength: 2
      }
    };
    
    // Add get method to mimic ConfigurationService
    config.get = function(path, defaultValue) {
      const keys = path.split('.');
      let value = this;
      for (const key of keys) {
        if (value && typeof value === 'object' && key in value) {
          value = value[key];
        } else {
          return defaultValue;
        }
      }
      return value;
    };
    
    return config;
  }
  
  static async createTestDatabase() {
    const mockPool = DatabaseMocks.createMockPgPool();
    DatabaseMocks.setupSuccessfulQueryMocks(mockPool);
    return mockPool;
  }
  
  static async createTestRedis() {
    const mockRedis = DatabaseMocks.createMockRedisClient();
    DatabaseMocks.setupRedisSuccessMocks(mockRedis);
    return mockRedis;
  }
  
  static async createTestNeo4j() {
    const mockDriver = DatabaseMocks.createMockNeo4jDriver();
    DatabaseMocks.setupNeo4jSuccessMocks(mockDriver);
    return mockDriver;
  }
  
  static createMockRequest(overrides = {}) {
    const req = {
      method: 'GET',
      url: '/test',
      headers: {},
      query: {},
      params: {},
      body: {},
      user: null,
      ip: '127.0.0.1',
      get: jest.fn().mockImplementation((header) => {
        return overrides.headers?.[header.toLowerCase()] || null;
      }),
      // Prevent circular references in serialization
      toJSON: function() {
        return {
          method: this.method,
          url: this.url,
          headers: this.headers,
          query: this.query,
          params: this.params,
          body: this.body,
          user: this.user,
          ip: this.ip
        };
      },
      ...overrides
    };
    
    return req;
  }
  
  static createMockResponse() {
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      end: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis(),
      clearCookie: jest.fn().mockReturnThis(),
      redirect: jest.fn().mockReturnThis(),
      locals: {},
      headersSent: false,
      // Prevent circular references in serialization
      toJSON: function() {
        return {
          statusCode: this.statusCode,
          locals: this.locals,
          headersSent: this.headersSent
        };
      }
    };
    
    return res;
  }
  
  static createMockNext() {
    return jest.fn();
  }
  
  static async withTestTransaction(pool, callback) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('ROLLBACK');
      return result;
    } finally {
      client.release();
    }
  }
  
  static async waitForCondition(condition, timeout = 5000, interval = 100) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await condition()) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, interval));
    }
    throw new Error(`Condition not met within ${timeout}ms`);
  }
  
  static generateTestData(type, count = 1, overrides = {}) {
    const { 
      TopicFactory, 
      ContentFactory, 
      DocumentFactory, 
      UserFactory,
      AnalyticsFactory,
      LearningPathFactory 
    } = require('../factories');
    
    const factories = {
      topic: TopicFactory,
      content: ContentFactory,
      document: DocumentFactory,
      user: UserFactory,
      analytics: AnalyticsFactory,
      learningPath: LearningPathFactory
    };
    
    const factory = factories[type];
    if (!factory) {
      throw new Error(`Unknown factory type: ${type}`);
    }
    
    if (count === 1) {
      return factory.create(overrides);
    } else {
      return factory.createMany(count, overrides);
    }
  }
  
  static async cleanupTestData(connections) {
    // Clean up PostgreSQL test data
    if (connections.pg) {
      try {
        await connections.pg.query('DELETE FROM topics WHERE test = true');
        await connections.pg.query('DELETE FROM content_sources WHERE test = true');
        await connections.pg.query('DELETE FROM documents WHERE test = true');
        await connections.pg.query('DELETE FROM users WHERE test = true');
        await connections.pg.query('DELETE FROM analytics WHERE test = true');
        await connections.pg.query('DELETE FROM learning_paths WHERE test = true');
      } catch (error) {
        // Ignore cleanup errors in tests
      }
    }
    
    // Clean up Redis test data
    if (connections.redis) {
      try {
        await connections.redis.flushDb();
      } catch (error) {
        // Ignore cleanup errors in tests
      }
    }
    
    // Clean up Neo4j test data
    if (connections.neo4j) {
      let session;
      try {
        session = connections.neo4j.session();
        await session.run('MATCH (n) WHERE n.test = true DELETE n');
      } catch (error) {
        // Ignore cleanup errors in tests
      } finally {
        if (session) {
          await session.close();
        }
      }
    }
  }
  
  static createTestUser(overrides = {}) {
    return {
      id: 'test-user-id',
      email: 'test@example.com',
      username: 'testuser',
      role: 'user',
      preferences: {
        difficulty_level: 3,
        learning_style: 'visual',
        topics_of_interest: ['programming']
      },
      ...overrides
    };
  }
  
  static createAuthenticatedRequest(user = null, overrides = {}) {
    const testUser = user || this.createTestUser();
    return this.createMockRequest({
      user: testUser,
      headers: {
        authorization: 'Bearer test-jwt-token'
      },
      ...overrides
    });
  }
  
  static expectValidationError(error, field = null) {
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ValidationError');
    if (field) {
      expect(error.details).toHaveProperty(field);
    }
  }
  
  static expectDatabaseError(error) {
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('DatabaseError');
  }
  
  static expectNotFoundError(error) {
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('NotFoundError');
  }
  
  static async expectAsyncThrow(asyncFn, errorType = Error) {
    await expect(asyncFn()).rejects.toThrow(errorType);
  }
  
  static mockConsole() {
    const originalConsole = global.console;
    global.console = {
      ...console,
      log: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn()
    };
    
    return () => {
      global.console = originalConsole;
    };
  }
  
  static createPerformanceTimer() {
    const start = process.hrtime.bigint();
    
    return {
      elapsed: () => {
        const end = process.hrtime.bigint();
        return Number(end - start) / 1000000; // Convert to milliseconds
      },
      
      expectFasterThan: (maxMs) => {
        const elapsed = this.elapsed();
        expect(elapsed).toBeLessThan(maxMs);
      }
    };
  }
}

module.exports = TestHelpers;