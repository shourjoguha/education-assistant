const TestHelpers = require('./helpers/testHelpers');

describe('Test Setup Verification', () => {
  test('should have access to test utilities', () => {
    expect(global.testUtils).toBeDefined();
    expect(global.testUtils.randomString).toBeInstanceOf(Function);
    expect(global.testUtils.randomEmail).toBeInstanceOf(Function);
    expect(global.testUtils.randomUrl).toBeInstanceOf(Function);
  });
  
  test('should have access to test connections', () => {
    expect(global.testConnections).toBeDefined();
    expect(global.testConnections.pg).toBeDefined();
    expect(global.testConnections.redis).toBeDefined();
    expect(global.testConnections.neo4j).toBeDefined();
  });
  
  test('should be able to create test container', () => {
    const container = TestHelpers.createTestContainer();
    expect(container).toBeDefined();
    
    const logger = container.resolve('logger');
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    
    const config = container.resolve('config');
    expect(config).toBeDefined();
    expect(config.database).toBeDefined();
  });
  
  test('should be able to generate test data', () => {
    const topic = TestHelpers.generateTestData('topic');
    expect(topic).toBeDefined();
    expect(topic.id).toBeDefined();
    expect(topic.name).toBeDefined();
    expect(topic.test).toBe(true);
    
    const topics = TestHelpers.generateTestData('topic', 3);
    expect(topics).toHaveLength(3);
    expect(topics[0].test).toBe(true);
  });
  
  test('should be able to create mock request/response', () => {
    const req = TestHelpers.createMockRequest({
      method: 'POST',
      body: { test: 'data' }
    });
    
    expect(req.method).toBe('POST');
    expect(req.body.test).toBe('data');
    
    const res = TestHelpers.createMockResponse();
    expect(typeof res.status).toBe('function');
    expect(typeof res.json).toBe('function');
  });
  
  test('should generate random test data', () => {
    const str1 = global.testUtils.randomString();
    const str2 = global.testUtils.randomString();
    expect(str1).not.toBe(str2);
    expect(str1.length).toBeGreaterThan(0);
    
    const email = global.testUtils.randomEmail();
    expect(email).toMatch(/^test-.*@example\.com$/);
    
    const url = global.testUtils.randomUrl();
    expect(url).toMatch(/^https:\/\/example\.com\/.+$/);
  });
});