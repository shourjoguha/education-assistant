const { Pool } = require('pg');
const redis = require('redis');
const neo4j = require('neo4j-driver');

// Global test configuration
global.testConfig = {
  database: {
    host: process.env.TEST_DB_HOST || 'localhost',
    port: process.env.TEST_DB_PORT || 5432,
    database: process.env.TEST_DB_NAME || 'education_assistant_test',
    username: process.env.TEST_DB_USER || 'postgres',
    password: process.env.TEST_DB_PASSWORD || 'password'
  },
  redis: {
    host: process.env.TEST_REDIS_HOST || 'localhost',
    port: process.env.TEST_REDIS_PORT || 6379,
    db: process.env.TEST_REDIS_DB || 1
  },
  neo4j: {
    uri: process.env.TEST_NEO4J_URI || 'bolt://localhost:7687',
    username: process.env.TEST_NEO4J_USER || 'neo4j',
    password: process.env.TEST_NEO4J_PASSWORD || 'password'
  }
};

// Global test database connections
let pgPool;
let redisClient;
let neo4jDriver;

// Setup before all tests
beforeAll(async () => {
  // For unit tests, use mocked connections by default
  // Integration tests can override these with real connections
  const DatabaseMocks = require('./mocks/DatabaseMocks');
  
  // Setup mock PostgreSQL test database
  pgPool = DatabaseMocks.createMockPgPool();
  DatabaseMocks.setupSuccessfulQueryMocks(pgPool);
  
  // Setup mock Redis test client
  redisClient = DatabaseMocks.createMockRedisClient();
  DatabaseMocks.setupRedisSuccessMocks(redisClient);
  
  // Setup mock Neo4j test driver
  neo4jDriver = DatabaseMocks.createMockNeo4jDriver();
  DatabaseMocks.setupNeo4jSuccessMocks(neo4jDriver);
  
  // Store connections globally for tests
  global.testConnections = {
    pg: pgPool,
    redis: redisClient,
    neo4j: neo4jDriver
  };
});

// Cleanup after each test
afterEach(async () => {
  // Reset mock calls for fresh state between tests
  if (redisClient.flushDb && typeof redisClient.flushDb.mockReset === 'function') {
    redisClient.flushDb.mockReset();
  }
  
  if (pgPool.query && typeof pgPool.query.mockReset === 'function') {
    pgPool.query.mockReset();
  }
  
  if (neo4jDriver.session && typeof neo4jDriver.session.mockReset === 'function') {
    neo4jDriver.session.mockReset();
  }
});

// Cleanup after all tests
afterAll(async () => {
  // For mocked connections, no real cleanup needed
  // Integration tests should override this behavior
});

// Global test utilities
global.testUtils = {
  // Create a test transaction that will be rolled back
  async withTransaction(callback) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('ROLLBACK');
      return result;
    } finally {
      client.release();
    }
  },
  
  // Wait for a condition to be true
  async waitFor(condition, timeout = 5000, interval = 100) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await condition()) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, interval));
    }
    throw new Error(`Condition not met within ${timeout}ms`);
  },
  
  // Generate random test data
  randomString: (length = 10) => {
    return Math.random().toString(36).substring(2, length + 2);
  },
  
  randomEmail: () => {
    return `test-${global.testUtils.randomString()}@example.com`;
  },
  
  randomUrl: () => {
    return `https://example.com/${global.testUtils.randomString()}`;
  }
};

// Suppress console logs during tests unless DEBUG is set
if (!process.env.DEBUG) {
  global.console = {
    ...console,
    log: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn()
  };
}