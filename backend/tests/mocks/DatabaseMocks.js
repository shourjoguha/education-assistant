// Jest is available globally in test environment

class DatabaseMocks {
  static createMockPgClient() {
    return {
      query: jest.fn(),
      connect: jest.fn(),
      release: jest.fn(),
      end: jest.fn()
    };
  }
  
  static createMockPgPool() {
    const mockClient = this.createMockPgClient();
    
    return {
      connect: jest.fn().mockResolvedValue(mockClient),
      query: jest.fn(),
      end: jest.fn(),
      totalCount: 0,
      idleCount: 0,
      waitingCount: 0
    };
  }
  
  static createMockRedisClient() {
    return {
      connect: jest.fn(),
      disconnect: jest.fn(),
      quit: jest.fn(),
      ping: jest.fn().mockResolvedValue('PONG'),
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      exists: jest.fn(),
      expire: jest.fn(),
      flushDb: jest.fn(),
      keys: jest.fn(),
      hget: jest.fn(),
      hset: jest.fn(),
      hdel: jest.fn(),
      hgetall: jest.fn(),
      sadd: jest.fn(),
      srem: jest.fn(),
      smembers: jest.fn(),
      sismember: jest.fn()
    };
  }
  
  static createMockNeo4jDriver() {
    const mockSession = {
      run: jest.fn(),
      close: jest.fn(),
      beginTransaction: jest.fn(),
      readTransaction: jest.fn(),
      writeTransaction: jest.fn()
    };
    
    const mockTransaction = {
      run: jest.fn(),
      commit: jest.fn(),
      rollback: jest.fn(),
      isOpen: jest.fn().mockReturnValue(true)
    };
    
    mockSession.beginTransaction.mockResolvedValue(mockTransaction);
    
    return {
      session: jest.fn().mockReturnValue(mockSession),
      close: jest.fn(),
      verifyConnectivity: jest.fn().mockResolvedValue(undefined),
      getServerInfo: jest.fn().mockResolvedValue({
        address: 'localhost:7687',
        version: '4.4.0'
      })
    };
  }
  
  static setupSuccessfulQueryMocks(mockPool, results = []) {
    mockPool.query.mockImplementation((query, params) => {
      // Simulate different query responses based on query content
      if (query.includes('SELECT') && query.includes('topics')) {
        return Promise.resolve({
          rows: results.topics || [],
          rowCount: results.topics?.length || 0
        });
      }
      
      if (query.includes('INSERT') && query.includes('RETURNING')) {
        return Promise.resolve({
          rows: [{ id: 'mock-id', ...results.inserted }],
          rowCount: 1
        });
      }
      
      if (query.includes('UPDATE')) {
        return Promise.resolve({
          rows: results.updated || [],
          rowCount: results.updated?.length || 1
        });
      }
      
      if (query.includes('DELETE')) {
        return Promise.resolve({
          rows: [],
          rowCount: results.deletedCount || 1
        });
      }
      
      // Default response
      return Promise.resolve({
        rows: results.default || [],
        rowCount: results.default?.length || 0
      });
    });
  }
  
  static setupFailingQueryMocks(mockPool, error = new Error('Database error')) {
    mockPool.query.mockRejectedValue(error);
  }
  
  static setupRedisSuccessMocks(mockRedis, data = {}) {
    mockRedis.get.mockImplementation((key) => {
      return Promise.resolve(data[key] || null);
    });
    
    mockRedis.set.mockResolvedValue('OK');
    mockRedis.del.mockResolvedValue(1);
    mockRedis.exists.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.flushDb.mockResolvedValue('OK');
  }
  
  static setupNeo4jSuccessMocks(mockDriver, results = {}) {
    const mockSession = mockDriver.session();
    
    mockSession.run.mockImplementation((query, params) => {
      // Simulate different Neo4j query responses
      if (query.includes('MATCH') && query.includes('Topic')) {
        return Promise.resolve({
          records: results.topics || [],
          summary: { counters: { nodesCreated: 0 } }
        });
      }
      
      if (query.includes('CREATE')) {
        return Promise.resolve({
          records: results.created || [],
          summary: { counters: { nodesCreated: 1 } }
        });
      }
      
      return Promise.resolve({
        records: results.default || [],
        summary: { counters: {} }
      });
    });
  }
  
  // Helper methods for common test scenarios
  static mockSuccessfulTransaction(mockPool) {
    const mockClient = this.createMockPgClient();
    mockClient.query.mockImplementation((query) => {
      if (query === 'BEGIN') return Promise.resolve();
      if (query === 'COMMIT') return Promise.resolve();
      if (query === 'ROLLBACK') return Promise.resolve();
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
    
    mockPool.connect.mockResolvedValue(mockClient);
    return mockClient;
  }
  
  static mockFailedTransaction(mockPool, error = new Error('Transaction failed')) {
    const mockClient = this.createMockPgClient();
    mockClient.query.mockImplementation((query) => {
      if (query === 'BEGIN') return Promise.resolve();
      if (query === 'ROLLBACK') return Promise.resolve();
      return Promise.reject(error);
    });
    
    mockPool.connect.mockResolvedValue(mockClient);
    return mockClient;
  }
}

module.exports = DatabaseMocks;