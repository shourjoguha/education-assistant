const fs = require('fs').promises;
const path = require('path');

/**
 * Test Documentation Generator
 * Creates comprehensive documentation for the test suite
 */
class TestDocGenerator {
  constructor() {
    this.docsDir = path.join(__dirname, '../../docs');
  }

  /**
   * Generate complete test documentation
   */
  async generateDocumentation() {
    await this.ensureDocsDirectory();

    const docs = {
      overview: await this.generateOverview(),
      testingGuide: await this.generateTestingGuide(),
      bestPractices: await this.generateBestPractices(),
      factoryGuide: await this.generateFactoryGuide(),
      mockingGuide: await this.generateMockingGuide()
    };

    await this.saveDocumentation(docs);
    return docs;
  }

  /**
   * Ensure docs directory exists
   */
  async ensureDocsDirectory() {
    try {
      await fs.mkdir(this.docsDir, { recursive: true });
    } catch (error) {
      // Directory already exists
    }
  }

  /**
   * Generate testing overview
   */
  async generateOverview() {
    return `# Testing Overview

## Test Structure

The test suite is organized into the following categories:

### Unit Tests (\`tests/unit/\`)
- **Services**: Test business logic in isolation
- **Repositories**: Test data access layer
- **Models**: Test domain models and validation
- **Utils**: Test utility functions

### Integration Tests (\`tests/integration/\`)
- **API**: Test HTTP endpoints end-to-end
- **Database**: Test repository operations with real database
- **Workflows**: Test complete business workflows

### Performance Tests (\`tests/integration/performance/\`)
- **Search Performance**: Test search operations under load
- **Database Performance**: Test database operations efficiency
- **Memory Usage**: Test memory consumption patterns

## Test Infrastructure

### Factories (\`tests/factories/\`)
- **TopicFactory**: Generate test topic data
- **ContentFactory**: Generate test content data
- **DocumentFactory**: Generate test document data
- **UserFactory**: Generate test user data
- **AnalyticsFactory**: Generate test analytics data
- **LearningPathFactory**: Generate test learning path data

### Mocks (\`tests/mocks/\`)
- **DatabaseMocks**: Mock database connections and operations
- **ExternalServiceMocks**: Mock external APIs and services
- **CacheMocks**: Mock caching operations
- **FileMocks**: Mock file system operations

### Helpers (\`tests/helpers/\`)
- **TestHelpers**: Common test utilities and setup functions

## Running Tests

\`\`\`bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run specific test types
npm run test:unit
npm run test:integration

# Run tests in watch mode
npm run test:watch

# Run tests for CI
npm run test:ci
\`\`\`

## Coverage Requirements

- **Lines**: 80%+
- **Functions**: 80%+
- **Branches**: 75%+
- **Statements**: 80%+

Higher thresholds apply to critical components like services (85%+).
`;
  }

  /**
   * Generate testing guide
   */
  async generateTestingGuide() {
    return `# Testing Guide

## Writing Unit Tests

### Service Tests
\`\`\`javascript
const MyService = require('../../../src/services/MyService');
const TestHelpers = require('../../helpers/testHelpers');

describe('MyService', () => {
  let service;
  let mockDependency;

  beforeEach(() => {
    mockDependency = { method: jest.fn() };
    service = new MyService(mockDependency, TestHelpers.createMockLogger());
  });

  test('should perform operation successfully', async () => {
    mockDependency.method.mockResolvedValue('success');
    
    const result = await service.performOperation();
    
    expect(result).toBe('success');
    expect(mockDependency.method).toHaveBeenCalled();
  });
});
\`\`\`

### Repository Tests
\`\`\`javascript
const MyRepository = require('../../../src/repositories/MyRepository');
const { DatabaseMocks } = require('../../mocks');

describe('MyRepository', () => {
  let repository;
  let mockDb;

  beforeEach(() => {
    mockDb = DatabaseMocks.createMockPgPool();
    repository = new MyRepository(mockDb, TestHelpers.createMockLogger());
  });

  test('should create entity successfully', async () => {
    const entityData = { name: 'Test Entity' };
    const createdEntity = { id: 1, ...entityData };
    
    DatabaseMocks.setupSuccessfulQueryMocks(mockDb, {
      inserted: createdEntity
    });

    const result = await repository.create(entityData);
    
    expect(result).toEqual(createdEntity);
  });
});
\`\`\`

## Writing Integration Tests

### API Integration Tests
\`\`\`javascript
const request = require('supertest');
const app = require('../../../src/app');

describe('API Integration', () => {
  test('should handle complete workflow', async () => {
    const response = await request(app)
      .post('/api/entities')
      .send({ name: 'Test Entity' })
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data.id).toBeDefined();
  });
});
\`\`\`

### Database Integration Tests
\`\`\`javascript
describe('Database Integration', () => {
  beforeEach(async () => {
    await TestHelpers.cleanupTestData(global.testConnections);
  });

  test('should persist data correctly', async () => {
    const entity = await repository.create(testData);
    const retrieved = await repository.findById(entity.id);
    
    expect(retrieved).toEqual(entity);
  });
});
\`\`\`

## Test Data Management

### Using Factories
\`\`\`javascript
const { TopicFactory } = require('../../factories');

// Create single entity
const topic = TopicFactory.create({ name: 'Custom Topic' });

// Create multiple entities
const topics = TopicFactory.createMany(5);

// Create with relationships
const { topic, relatedTopics } = TopicFactory.createWithRelationships(3);
\`\`\`

### Using Test Helpers
\`\`\`javascript
// Generate random test data
const randomTopic = TestHelpers.generateTestData('topic');
const randomTopics = TestHelpers.generateTestData('topic', 5);

// Create authenticated request
const req = TestHelpers.createAuthenticatedRequest(user);

// Wait for async conditions
await TestHelpers.waitForCondition(
  () => document.status === 'completed',
  5000
);
\`\`\`

## Error Testing

### Testing Error Conditions
\`\`\`javascript
test('should handle validation errors', async () => {
  const invalidData = { /* invalid data */ };
  
  await expect(service.create(invalidData))
    .rejects.toThrow('Validation failed');
});

test('should handle database errors', async () => {
  mockDb.query.mockRejectedValue(new Error('Database error'));
  
  await expect(repository.findAll())
    .rejects.toThrow('Database error');
});
\`\`\`

### Testing Error Recovery
\`\`\`javascript
test('should retry on transient failures', async () => {
  mockService.method
    .mockRejectedValueOnce(new Error('Transient error'))
    .mockResolvedValueOnce('success');

  const result = await serviceWithRetry.performOperation();
  
  expect(result).toBe('success');
  expect(mockService.method).toHaveBeenCalledTimes(2);
});
\`\`\`
`;
  }

  /**
   * Generate best practices guide
   */
  async generateBestPractices() {
    return `# Testing Best Practices

## Test Organization

### File Naming
- Unit tests: \`ComponentName.test.js\`
- Integration tests: \`feature-name.test.js\`
- Performance tests: \`component-performance.test.js\`

### Test Structure
\`\`\`javascript
describe('ComponentName', () => {
  describe('methodName', () => {
    test('should handle normal case', () => {
      // Arrange
      const input = 'test input';
      
      // Act
      const result = component.method(input);
      
      // Assert
      expect(result).toBe('expected output');
    });

    test('should handle edge case', () => {
      // Test edge cases
    });

    test('should handle error case', () => {
      // Test error conditions
    });
  });
});
\`\`\`

## Test Data Management

### Use Factories
- Always use factories for test data generation
- Keep factories simple and focused
- Use factory overrides for specific test cases

### Avoid Hard-coded Data
\`\`\`javascript
// Bad
const user = { id: 1, name: 'John Doe', email: 'john@example.com' };

// Good
const user = UserFactory.create({ name: 'John Doe' });
\`\`\`

## Mocking Guidelines

### Mock External Dependencies
- Always mock external APIs
- Mock database connections in unit tests
- Use real databases only in integration tests

### Mock Levels
\`\`\`javascript
// Unit tests - mock everything external
const mockDb = DatabaseMocks.createMockPgPool();

// Integration tests - use real databases
const realDb = global.testConnections.pg;
\`\`\`

## Async Testing

### Handle Promises Correctly
\`\`\`javascript
// Use async/await
test('should handle async operation', async () => {
  const result = await service.asyncMethod();
  expect(result).toBeDefined();
});

// Or return promise
test('should handle async operation', () => {
  return service.asyncMethod().then(result => {
    expect(result).toBeDefined();
  });
});
\`\`\`

### Test Error Cases
\`\`\`javascript
test('should handle async errors', async () => {
  mockService.method.mockRejectedValue(new Error('Async error'));
  
  await expect(service.performAsync()).rejects.toThrow('Async error');
});
\`\`\`

## Performance Testing

### Set Reasonable Timeouts
\`\`\`javascript
test('should complete within time limit', async () => {
  const startTime = Date.now();
  await service.performOperation();
  const duration = Date.now() - startTime;
  
  expect(duration).toBeLessThan(1000); // 1 second
});
\`\`\`

### Test Memory Usage
\`\`\`javascript
test('should not leak memory', async () => {
  const initialMemory = process.memoryUsage().heapUsed;
  
  for (let i = 0; i < 100; i++) {
    await service.performOperation();
  }
  
  if (global.gc) global.gc();
  
  const finalMemory = process.memoryUsage().heapUsed;
  const memoryIncrease = finalMemory - initialMemory;
  
  expect(memoryIncrease).toBeLessThan(10 * 1024 * 1024); // 10MB
});
\`\`\`

## Test Maintenance

### Keep Tests Simple
- One assertion per test when possible
- Clear test names that describe expected behavior
- Minimal setup and teardown

### Regular Cleanup
- Remove obsolete tests
- Update tests when code changes
- Maintain test factories and mocks

### Documentation
- Comment complex test logic
- Document test scenarios and edge cases
- Keep README files updated
`;
  }

  /**
   * Generate factory guide
   */
  async generateFactoryGuide() {
    return `# Test Factory Guide

## Available Factories

### TopicFactory
\`\`\`javascript
const { TopicFactory } = require('../factories');

// Basic usage
const topic = TopicFactory.create();
const topics = TopicFactory.createMany(5);

// With overrides
const programmingTopic = TopicFactory.create({
  category: 'Programming',
  difficulty: 3
});

// Specialized factories
const programmingTopic = TopicFactory.createProgrammingTopic();
const mathTopic = TopicFactory.createMathTopic();

// With relationships
const { topic, relatedTopics, relationships } = TopicFactory.createWithRelationships(3);
\`\`\`

### ContentFactory
\`\`\`javascript
const { ContentFactory } = require('../factories');

// Basic content
const content = ContentFactory.create();

// Specific content types
const article = ContentFactory.createArticle();
const video = ContentFactory.createVideo();
const tutorial = ContentFactory.createTutorial();

// With topics
const { content, contentTopics } = ContentFactory.createWithTopics(['topic-1', 'topic-2']);
\`\`\`

### DocumentFactory
\`\`\`javascript
const { DocumentFactory } = require('../factories');

// Basic document
const document = DocumentFactory.create();

// Specific document types
const pdf = DocumentFactory.createPDF();
const markdown = DocumentFactory.createMarkdown();

// With processing status
const processing = DocumentFactory.createProcessing();
const failed = DocumentFactory.createFailed();

// With chunks
const { document, chunks } = DocumentFactory.createWithChunks(5);
\`\`\`

## Creating Custom Factories

\`\`\`javascript
class CustomFactory {
  static create(overrides = {}) {
    const defaults = {
      id: this.generateId(),
      name: \`Test \${this.randomString()}\`,
      createdAt: new Date(),
      test: true // Always mark as test data
    };
    
    return { ...defaults, ...overrides };
  }
  
  static createMany(count = 5, overrides = {}) {
    return Array.from({ length: count }, () => this.create(overrides));
  }
  
  static generateId() {
    return \`test-\${Math.random().toString(36).substr(2, 9)}-\${Date.now()}\`;
  }
  
  static randomString(length = 10) {
    return Math.random().toString(36).substring(2, length + 2);
  }
}
\`\`\`

## Factory Best Practices

1. **Always mark test data**: Include \`test: true\` in all factory data
2. **Use realistic data**: Generate data that resembles real-world scenarios
3. **Support overrides**: Allow customization through overrides parameter
4. **Provide specialized methods**: Create methods for common test scenarios
5. **Generate unique values**: Ensure IDs and unique fields are actually unique
6. **Include relationships**: Provide methods to create related entities
7. **Keep it simple**: Don't add business logic to factories
`;
  }

  /**
   * Generate mocking guide
   */
  async generateMockingGuide() {
    return `# Mocking Guide

## Available Mocks

### Database Mocks
\`\`\`javascript
const { DatabaseMocks } = require('../mocks');

// PostgreSQL mocks
const mockPool = DatabaseMocks.createMockPgPool();
DatabaseMocks.setupSuccessfulQueryMocks(mockPool, {
  topics: [{ id: 1, name: 'Test Topic' }]
});

// Redis mocks
const mockRedis = DatabaseMocks.createMockRedisClient();
DatabaseMocks.setupRedisSuccessMocks(mockRedis, {
  'key1': 'value1'
});

// Neo4j mocks
const mockNeo4j = DatabaseMocks.createMockNeo4jDriver();
DatabaseMocks.setupNeo4jSuccessMocks(mockNeo4j, {
  topics: [{ name: 'Test Topic' }]
});
\`\`\`

### External Service Mocks
\`\`\`javascript
const { ExternalServiceMocks } = require('../mocks');

// HTTP client mocks
const mockAxios = ExternalServiceMocks.createMockAxios();
ExternalServiceMocks.setupSuccessfulHttpMocks(mockAxios, {
  'https://api.example.com/data': { data: 'mock response' }
});

// OpenAI mocks
const mockOpenAI = ExternalServiceMocks.createMockOpenAI();
ExternalServiceMocks.setupOpenAIMocks(mockOpenAI, {
  chatCompletion: 'Mock AI response'
});

// Web scraping mocks
const mockCheerio = ExternalServiceMocks.createMockCheerio();
ExternalServiceMocks.setupScrapingMocks(mockCheerio, {
  text: 'Mock scraped content'
});
\`\`\`

### Cache Mocks
\`\`\`javascript
const { CacheMocks } = require('../mocks');

// Basic cache mock
const mockCache = CacheMocks.createMockCacheService();
CacheMocks.setupSuccessfulCacheMocks(mockCache, {
  'cache-key': 'cached-value'
});

// In-memory cache for testing
const inMemoryCache = CacheMocks.createInMemoryCache();
\`\`\`

## Mocking Best Practices

### 1. Mock at the Right Level
- **Unit tests**: Mock all external dependencies
- **Integration tests**: Use real databases, mock external APIs
- **E2E tests**: Minimize mocking

### 2. Use Realistic Mock Data
\`\`\`javascript
// Bad - unrealistic data
mockService.getData.mockResolvedValue({ id: 1, name: 'test' });

// Good - realistic data using factories
mockService.getData.mockResolvedValue(TopicFactory.create());
\`\`\`

### 3. Test Both Success and Failure Cases
\`\`\`javascript
test('should handle success', async () => {
  mockService.method.mockResolvedValue('success');
  // Test success case
});

test('should handle failure', async () => {
  mockService.method.mockRejectedValue(new Error('Service error'));
  // Test error handling
});
\`\`\`

### 4. Verify Mock Interactions
\`\`\`javascript
test('should call dependency with correct parameters', async () => {
  await service.performOperation('param1', 'param2');
  
  expect(mockDependency.method).toHaveBeenCalledWith('param1', 'param2');
  expect(mockDependency.method).toHaveBeenCalledTimes(1);
});
\`\`\`

### 5. Reset Mocks Between Tests
\`\`\`javascript
afterEach(() => {
  jest.clearAllMocks();
});
\`\`\`
`;
  }

  /**
   * Save all documentation
   */
  async saveDocumentation(docs) {
    for (const [name, content] of Object.entries(docs)) {
      const filePath = path.join(this.docsDir, `${name}.md`);
      await fs.writeFile(filePath, content);
      console.log(`Documentation saved: ${filePath}`);
    }

    // Create index file
    const indexContent = `# Test Documentation Index

- [Testing Overview](./overview.md)
- [Testing Guide](./testingGuide.md)
- [Best Practices](./bestPractices.md)
- [Factory Guide](./factoryGuide.md)
- [Mocking Guide](./mockingGuide.md)

Generated: ${new Date().toISOString()}
`;

    await fs.writeFile(path.join(this.docsDir, 'README.md'), indexContent);
  }
}

module.exports = TestDocGenerator;