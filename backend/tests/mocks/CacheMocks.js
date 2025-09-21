// Jest is available globally in test environment

class CacheMocks {
  static createMockCacheService() {
    return {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      exists: jest.fn(),
      expire: jest.fn(),
      clear: jest.fn(),
      keys: jest.fn(),
      mget: jest.fn(),
      mset: jest.fn(),
      increment: jest.fn(),
      decrement: jest.fn(),
      
      // Hash operations
      hget: jest.fn(),
      hset: jest.fn(),
      hdel: jest.fn(),
      hgetall: jest.fn(),
      hkeys: jest.fn(),
      hvals: jest.fn(),
      
      // Set operations
      sadd: jest.fn(),
      srem: jest.fn(),
      smembers: jest.fn(),
      sismember: jest.fn(),
      scard: jest.fn(),
      
      // List operations
      lpush: jest.fn(),
      rpush: jest.fn(),
      lpop: jest.fn(),
      rpop: jest.fn(),
      llen: jest.fn(),
      lrange: jest.fn(),
      
      // Connection management
      connect: jest.fn(),
      disconnect: jest.fn(),
      ping: jest.fn(),
      
      // Cache statistics
      getStats: jest.fn(),
      resetStats: jest.fn()
    };
  }
  
  static setupSuccessfulCacheMocks(mockCache, data = {}) {
    // Basic get/set operations
    mockCache.get.mockImplementation((key) => {
      return Promise.resolve(data[key] || null);
    });
    
    mockCache.set.mockResolvedValue('OK');
    mockCache.del.mockResolvedValue(1);
    mockCache.exists.mockResolvedValue(1);
    mockCache.expire.mockResolvedValue(1);
    mockCache.clear.mockResolvedValue('OK');
    
    // Multi-operations
    mockCache.mget.mockImplementation((keys) => {
      return Promise.resolve(keys.map(key => data[key] || null));
    });
    
    mockCache.mset.mockResolvedValue('OK');
    
    // Increment/decrement
    mockCache.increment.mockImplementation((key, amount = 1) => {
      const current = parseInt(data[key] || '0');
      const newValue = current + amount;
      data[key] = newValue.toString();
      return Promise.resolve(newValue);
    });
    
    mockCache.decrement.mockImplementation((key, amount = 1) => {
      const current = parseInt(data[key] || '0');
      const newValue = current - amount;
      data[key] = newValue.toString();
      return Promise.resolve(newValue);
    });
    
    // Hash operations
    mockCache.hget.mockImplementation((hash, field) => {
      const hashData = data[hash] || {};
      return Promise.resolve(hashData[field] || null);
    });
    
    mockCache.hset.mockResolvedValue(1);
    mockCache.hdel.mockResolvedValue(1);
    
    mockCache.hgetall.mockImplementation((hash) => {
      return Promise.resolve(data[hash] || {});
    });
    
    // Set operations
    mockCache.sadd.mockResolvedValue(1);
    mockCache.srem.mockResolvedValue(1);
    mockCache.smembers.mockImplementation((key) => {
      return Promise.resolve(data[key] || []);
    });
    mockCache.sismember.mockResolvedValue(1);
    mockCache.scard.mockImplementation((key) => {
      const members = data[key] || [];
      return Promise.resolve(members.length);
    });
    
    // List operations
    mockCache.lpush.mockResolvedValue(1);
    mockCache.rpush.mockResolvedValue(1);
    mockCache.lpop.mockResolvedValue('mock-item');
    mockCache.rpop.mockResolvedValue('mock-item');
    mockCache.llen.mockResolvedValue(0);
    mockCache.lrange.mockResolvedValue([]);
    
    // Connection
    mockCache.connect.mockResolvedValue(undefined);
    mockCache.disconnect.mockResolvedValue(undefined);
    mockCache.ping.mockResolvedValue('PONG');
    
    // Statistics
    mockCache.getStats.mockResolvedValue({
      hits: 100,
      misses: 10,
      hitRate: 0.91,
      keys: Object.keys(data).length
    });
    
    mockCache.resetStats.mockResolvedValue(undefined);
  }
  
  static setupFailingCacheMocks(mockCache, error = new Error('Cache error')) {
    mockCache.get.mockRejectedValue(error);
    mockCache.set.mockRejectedValue(error);
    mockCache.del.mockRejectedValue(error);
    mockCache.exists.mockRejectedValue(error);
    mockCache.expire.mockRejectedValue(error);
    mockCache.clear.mockRejectedValue(error);
    mockCache.connect.mockRejectedValue(error);
  }
  
  static setupCacheWithTTL(mockCache, data = {}, ttlSeconds = 3600) {
    const cacheData = {};
    const expiry = {};
    
    // Store data with expiry times
    Object.keys(data).forEach(key => {
      cacheData[key] = data[key];
      expiry[key] = Date.now() + (ttlSeconds * 1000);
    });
    
    mockCache.get.mockImplementation((key) => {
      if (expiry[key] && Date.now() > expiry[key]) {
        delete cacheData[key];
        delete expiry[key];
        return Promise.resolve(null);
      }
      return Promise.resolve(cacheData[key] || null);
    });
    
    mockCache.set.mockImplementation((key, value, options = {}) => {
      cacheData[key] = value;
      const ttl = options.ttl || ttlSeconds;
      expiry[key] = Date.now() + (ttl * 1000);
      return Promise.resolve('OK');
    });
    
    mockCache.expire.mockImplementation((key, seconds) => {
      if (cacheData[key]) {
        expiry[key] = Date.now() + (seconds * 1000);
        return Promise.resolve(1);
      }
      return Promise.resolve(0);
    });
  }
  
  // Helper methods for common test scenarios
  static mockCacheHit(mockCache, key, value) {
    mockCache.get.mockImplementation((requestedKey) => {
      if (requestedKey === key) {
        return Promise.resolve(value);
      }
      return Promise.resolve(null);
    });
    
    mockCache.exists.mockImplementation((requestedKey) => {
      return Promise.resolve(requestedKey === key ? 1 : 0);
    });
  }
  
  static mockCacheMiss(mockCache, key) {
    mockCache.get.mockImplementation((requestedKey) => {
      return Promise.resolve(requestedKey === key ? null : 'other-value');
    });
    
    mockCache.exists.mockImplementation((requestedKey) => {
      return Promise.resolve(requestedKey === key ? 0 : 1);
    });
  }
  
  static mockCachePattern(mockCache, pattern, keys = []) {
    mockCache.keys.mockImplementation((requestedPattern) => {
      if (requestedPattern === pattern) {
        return Promise.resolve(keys);
      }
      return Promise.resolve([]);
    });
  }
  
  static createInMemoryCache() {
    const data = {};
    
    return {
      get: jest.fn().mockImplementation((key) => Promise.resolve(data[key] || null)),
      set: jest.fn().mockImplementation((key, value) => {
        data[key] = value;
        return Promise.resolve('OK');
      }),
      del: jest.fn().mockImplementation((key) => {
        const existed = key in data;
        delete data[key];
        return Promise.resolve(existed ? 1 : 0);
      }),
      exists: jest.fn().mockImplementation((key) => Promise.resolve(key in data ? 1 : 0)),
      clear: jest.fn().mockImplementation(() => {
        Object.keys(data).forEach(key => delete data[key]);
        return Promise.resolve('OK');
      }),
      keys: jest.fn().mockImplementation(() => Promise.resolve(Object.keys(data))),
      _data: data // For test inspection
    };
  }
}

module.exports = CacheMocks;