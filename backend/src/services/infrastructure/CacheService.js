const BaseService = require('../base/BaseService');

/**
 * Cache Service
 * Provides caching functionality with Redis backend and fallback strategies
 */
class CacheService extends BaseService {
  constructor(config, logger, redisClient = null) {
    super(logger, config);
    this.redis = redisClient;
    this.defaultTtl = config.getCache().defaultTtl;
    this.keyPrefix = config.getCache().keyPrefix;
    
    // Fallback cache for when Redis is unavailable
    this.memoryCache = new Map();
    this.memoryCacheMaxSize = config.getCache().memoryCacheMaxSize || 1000;
    this.memoryCacheTtl = config.getCache().memoryCacheTtl || 300; // 5 minutes
    
    // Connection monitoring
    this.isRedisAvailable = false;
    this.connectionRetries = 0;
    this.maxRetries = config.getCache().maxRetries || 3;
    this.retryDelay = config.getCache().retryDelay || 1000;
    
    // Performance metrics
    this.metrics = {
      hits: 0,
      misses: 0,
      errors: 0,
      redisHits: 0,
      memoryHits: 0,
      operations: 0
    };
    
    // Cache warming configuration
    this.warmupKeys = config.getCache().warmupKeys || [];
    
    // Start connection monitoring
    this.startConnectionMonitoring();
  }

  /**
   * Initialize cache service with Redis client
   */
  async onInitialize() {
    if (!this.redis) {
      this.logger.warn('Redis client not provided, using memory cache only');
      return;
    }
    
    try {
      // Test Redis connection
      await this.redis.ping();
      this.isRedisAvailable = true;
      this.connectionRetries = 0;
      this.logger.info('CacheService initialized with Redis backend');
      
      // Set up Redis event handlers
      this.setupRedisEventHandlers();
      
      // Warm up cache if configured
      await this.warmupCache();
      
    } catch (error) {
      this.logger.warn('Redis connection failed, falling back to memory cache:', error.message);
      this.isRedisAvailable = false;
    }
  }

  /**
   * Set up Redis event handlers for connection monitoring
   */
  setupRedisEventHandlers() {
    this.redis.on('error', (error) => {
      this.logger.error('Redis error:', error);
      this.isRedisAvailable = false;
      this.metrics.errors++;
    });

    this.redis.on('connect', () => {
      this.logger.info('Redis connected');
      this.isRedisAvailable = true;
      this.connectionRetries = 0;
    });

    this.redis.on('ready', () => {
      this.logger.info('Redis ready');
      this.isRedisAvailable = true;
    });

    this.redis.on('end', () => {
      this.logger.warn('Redis connection ended');
      this.isRedisAvailable = false;
    });

    this.redis.on('reconnecting', () => {
      this.logger.info('Redis reconnecting...');
      this.connectionRetries++;
    });
  }

  /**
   * Start connection monitoring and automatic reconnection
   */
  startConnectionMonitoring() {
    setInterval(async () => {
      if (!this.isRedisAvailable && this.redis && this.connectionRetries < this.maxRetries) {
        try {
          await this.redis.ping();
          this.isRedisAvailable = true;
          this.connectionRetries = 0;
          this.logger.info('Redis connection restored');
        } catch (error) {
          this.connectionRetries++;
          this.logger.debug(`Redis connection check failed (attempt ${this.connectionRetries}/${this.maxRetries})`);
        }
      }
      
      // Clean up memory cache periodically
      this.cleanupMemoryCache();
      
    }, 30000); // Check every 30 seconds
  }

  /**
   * Warm up cache with frequently accessed keys
   */
  async warmupCache() {
    if (this.warmupKeys.length === 0) {
      return;
    }

    this.logger.info(`Warming up cache with ${this.warmupKeys.length} keys`);
    
    for (const key of this.warmupKeys) {
      try {
        // Check if key exists and extend its TTL
        const exists = await this.exists(key);
        if (exists) {
          await this.expire(key, this.defaultTtl);
        }
      } catch (error) {
        this.logger.warn(`Failed to warm up cache key ${key}:`, error.message);
      }
    }
  }

  /**
   * Clean up expired entries from memory cache
   */
  cleanupMemoryCache() {
    const now = Date.now();
    let cleaned = 0;
    
    for (const [key, entry] of this.memoryCache.entries()) {
      if (entry.expires && entry.expires < now) {
        this.memoryCache.delete(key);
        cleaned++;
      }
    }
    
    // If memory cache is too large, remove oldest entries
    if (this.memoryCache.size > this.memoryCacheMaxSize) {
      const entries = Array.from(this.memoryCache.entries());
      entries.sort((a, b) => a[1].created - b[1].created);
      
      const toRemove = entries.slice(0, this.memoryCache.size - this.memoryCacheMaxSize);
      for (const [key] of toRemove) {
        this.memoryCache.delete(key);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      this.logger.debug(`Cleaned up ${cleaned} entries from memory cache`);
    }
  }

  /**
   * Get value from cache with fallback to memory cache
   */
  async get(key) {
    return this.execute('get', async () => {
      this.metrics.operations++;
      const fullKey = this.buildKey(key);
      
      // Try Redis first if available
      if (this.isRedisAvailable && this.redis) {
        try {
          const value = await this.redis.get(fullKey);
          
          if (value !== null) {
            this.metrics.hits++;
            this.metrics.redisHits++;
            
            try {
              const parsed = JSON.parse(value);
              // Also cache in memory for faster subsequent access
              this.setMemoryCache(key, parsed, this.memoryCacheTtl);
              return parsed;
            } catch (error) {
              this.logger.warn(`Failed to parse cached value for key ${fullKey}:`, error);
              return null;
            }
          }
        } catch (error) {
          this.logger.warn(`Redis get failed for key ${fullKey}, falling back to memory cache:`, error.message);
          this.isRedisAvailable = false;
          this.metrics.errors++;
        }
      }
      
      // Fallback to memory cache
      const memoryValue = this.getMemoryCache(key);
      if (memoryValue !== null) {
        this.metrics.hits++;
        this.metrics.memoryHits++;
        return memoryValue;
      }
      
      this.metrics.misses++;
      return null;
    });
  }

  /**
   * Set value in cache with fallback to memory cache
   */
  async set(key, value, ttl = null) {
    return this.execute('set', async () => {
      this.metrics.operations++;
      const fullKey = this.buildKey(key);
      const serializedValue = JSON.stringify(value);
      const expiration = ttl || this.defaultTtl;
      
      // Always cache in memory for fast access
      this.setMemoryCache(key, value, Math.min(expiration, this.memoryCacheTtl));
      
      // Try Redis if available
      if (this.isRedisAvailable && this.redis) {
        try {
          await this.redis.set(fullKey, serializedValue, {
            EX: expiration
          });
          return true;
        } catch (error) {
          this.logger.warn(`Redis set failed for key ${fullKey}:`, error.message);
          this.isRedisAvailable = false;
          this.metrics.errors++;
          // Continue with memory cache only
        }
      }
      
      return true;
    });
  }

  /**
   * Set value in memory cache
   */
  setMemoryCache(key, value, ttl) {
    const now = Date.now();
    this.memoryCache.set(key, {
      value: value,
      created: now,
      expires: ttl > 0 ? now + (ttl * 1000) : null
    });
  }

  /**
   * Get value from memory cache
   */
  getMemoryCache(key) {
    const entry = this.memoryCache.get(key);
    if (!entry) {
      return null;
    }
    
    // Check if expired
    if (entry.expires && entry.expires < Date.now()) {
      this.memoryCache.delete(key);
      return null;
    }
    
    return entry.value;
  }

  /**
   * Delete value from cache
   */
  async del(key) {
    return this.execute('del', async () => {
      const fullKey = this.buildKey(key);
      const result = await this.redis.del(fullKey);
      return result > 0;
    });
  }

  /**
   * Check if key exists in cache
   */
  async exists(key) {
    return this.execute('exists', async () => {
      const fullKey = this.buildKey(key);
      const result = await this.redis.exists(fullKey);
      return result === 1;
    });
  }

  /**
   * Set expiration for existing key
   */
  async expire(key, ttl) {
    return this.execute('expire', async () => {
      const fullKey = this.buildKey(key);
      const result = await this.redis.expire(fullKey, ttl);
      return result === 1;
    });
  }

  /**
   * Get time to live for key
   */
  async ttl(key) {
    return this.execute('ttl', async () => {
      const fullKey = this.buildKey(key);
      return await this.redis.ttl(fullKey);
    });
  }

  /**
   * Increment numeric value
   */
  async incr(key, amount = 1) {
    return this.execute('incr', async () => {
      const fullKey = this.buildKey(key);
      if (amount === 1) {
        return await this.redis.incr(fullKey);
      } else {
        return await this.redis.incrBy(fullKey, amount);
      }
    });
  }

  /**
   * Decrement numeric value
   */
  async decr(key, amount = 1) {
    return this.execute('decr', async () => {
      const fullKey = this.buildKey(key);
      if (amount === 1) {
        return await this.redis.decr(fullKey);
      } else {
        return await this.redis.decrBy(fullKey, amount);
      }
    });
  }

  /**
   * Get multiple values at once
   */
  async mget(keys) {
    return this.execute('mget', async () => {
      const fullKeys = keys.map(key => this.buildKey(key));
      const values = await this.redis.mGet(fullKeys);
      
      return values.map(value => {
        if (value === null) {
          return null;
        }
        
        try {
          return JSON.parse(value);
        } catch (error) {
          this.logger.warn('Failed to parse cached value in mget:', error);
          return null;
        }
      });
    });
  }

  /**
   * Set multiple values at once
   */
  async mset(keyValuePairs, ttl = null) {
    return this.execute('mset', async () => {
      const pipeline = this.redis.multi();
      
      for (const [key, value] of Object.entries(keyValuePairs)) {
        const fullKey = this.buildKey(key);
        const serializedValue = JSON.stringify(value);
        
        if (ttl) {
          pipeline.set(fullKey, serializedValue, { EX: ttl });
        } else {
          pipeline.set(fullKey, serializedValue);
        }
      }
      
      await pipeline.exec();
      return true;
    });
  }

  /**
   * Delete keys matching pattern
   */
  async deletePattern(pattern) {
    return this.execute('deletePattern', async () => {
      const fullPattern = this.buildKey(pattern);
      const keys = await this.redis.keys(fullPattern);
      
      if (keys.length === 0) {
        return 0;
      }
      
      return await this.redis.del(keys);
    });
  }

  /**
   * Get or set pattern - get value, or set it if not exists
   */
  async getOrSet(key, factory, ttl = null) {
    return this.execute('getOrSet', async () => {
      // Try to get existing value
      let value = await this.get(key);
      
      if (value !== null) {
        return value;
      }
      
      // Generate new value
      value = await factory();
      
      // Cache the new value
      await this.set(key, value, ttl);
      
      return value;
    });
  }

  /**
   * Cache with tags for group invalidation
   */
  async setWithTags(key, value, tags = [], ttl = null) {
    return this.execute('setWithTags', async () => {
      // Set the main value
      await this.set(key, value, ttl);
      
      // Add key to each tag set
      const pipeline = this.redis.multi();
      for (const tag of tags) {
        const tagKey = this.buildTagKey(tag);
        pipeline.sAdd(tagKey, this.buildKey(key));
        
        // Set expiration for tag set (longer than cache items)
        const tagTtl = (ttl || this.defaultTtl) * 2;
        pipeline.expire(tagKey, tagTtl);
      }
      
      await pipeline.exec();
      return true;
    });
  }

  /**
   * Invalidate all keys with specific tag
   */
  async invalidateTag(tag) {
    return this.execute('invalidateTag', async () => {
      const tagKey = this.buildTagKey(tag);
      const keys = await this.redis.sMembers(tagKey);
      
      if (keys.length === 0) {
        return 0;
      }
      
      // Delete all keys and the tag set
      const pipeline = this.redis.multi();
      pipeline.del(keys);
      pipeline.del(tagKey);
      
      await pipeline.exec();
      return keys.length;
    });
  }

  /**
   * Get comprehensive cache statistics
   */
  async getStats() {
    return this.execute('getStats', async () => {
      const stats = {
        redis: {
          available: this.isRedisAvailable,
          connectionRetries: this.connectionRetries,
          memory: null,
          keyspace: null
        },
        memoryCache: {
          size: this.memoryCache.size,
          maxSize: this.memoryCacheMaxSize,
          usage: `${this.memoryCache.size}/${this.memoryCacheMaxSize}`
        },
        metrics: {
          ...this.metrics,
          hitRate: this.metrics.operations > 0 ? 
            ((this.metrics.hits / this.metrics.operations) * 100).toFixed(2) + '%' : '0%',
          redisHitRate: this.metrics.hits > 0 ? 
            ((this.metrics.redisHits / this.metrics.hits) * 100).toFixed(2) + '%' : '0%',
          memoryHitRate: this.metrics.hits > 0 ? 
            ((this.metrics.memoryHits / this.metrics.hits) * 100).toFixed(2) + '%' : '0%'
        }
      };
      
      // Get Redis stats if available
      if (this.isRedisAvailable && this.redis) {
        try {
          const info = await this.redis.info('memory');
          const keyspace = await this.redis.info('keyspace');
          
          stats.redis.memory = this.parseRedisInfo(info);
          stats.redis.keyspace = this.parseRedisInfo(keyspace);
        } catch (error) {
          this.logger.warn('Failed to get Redis stats:', error.message);
        }
      }
      
      return stats;
    });
  }

  /**
   * Reset performance metrics
   */
  resetMetrics() {
    this.metrics = {
      hits: 0,
      misses: 0,
      errors: 0,
      redisHits: 0,
      memoryHits: 0,
      operations: 0
    };
    this.logger.info('Cache metrics reset');
  }

  /**
   * Clear all cache (use with caution)
   */
  async clear() {
    return this.execute('clear', async () => {
      await this.redis.flushDb();
      this.logger.warn('Cache cleared - all keys deleted');
      return true;
    });
  }

  /**
   * Build full cache key with prefix
   */
  buildKey(key) {
    return `${this.keyPrefix}${key}`;
  }

  /**
   * Build tag key for tag-based invalidation
   */
  buildTagKey(tag) {
    return `${this.keyPrefix}tag:${tag}`;
  }

  /**
   * Parse Redis INFO command output
   */
  parseRedisInfo(info) {
    const result = {};
    const lines = info.split('\r\n');
    
    for (const line of lines) {
      if (line.includes(':')) {
        const [key, value] = line.split(':');
        result[key] = isNaN(value) ? value : Number(value);
      }
    }
    
    return result;
  }

  /**
   * Comprehensive health check for cache service
   */
  async checkHealth() {
    const health = {
      status: 'healthy',
      redis: {
        available: this.isRedisAvailable,
        connected: false,
        memory: 'unknown',
        keys: 0,
        error: null
      },
      memoryCache: {
        size: this.memoryCache.size,
        maxSize: this.memoryCacheMaxSize,
        healthy: this.memoryCache.size < this.memoryCacheMaxSize * 0.9
      },
      metrics: this.metrics
    };

    // Check Redis health
    if (this.redis) {
      try {
        await this.redis.ping();
        health.redis.connected = true;
        
        const stats = await this.getStats();
        if (stats.redis.memory) {
          health.redis.memory = stats.redis.memory.used_memory_human || 'unknown';
        }
        if (stats.redis.keyspace) {
          health.redis.keys = stats.redis.keyspace.keys || 0;
        }
      } catch (error) {
        health.redis.error = error.message;
        health.status = this.memoryCache.size > 0 ? 'degraded' : 'unhealthy';
      }
    } else {
      health.status = 'degraded';
      health.redis.error = 'Redis client not available';
    }

    // Check memory cache health
    if (!health.memoryCache.healthy) {
      health.status = health.status === 'healthy' ? 'degraded' : health.status;
    }

    return health;
  }

  /**
   * Cleanup on service disposal
   */
  async onDispose() {
    // Redis client cleanup is handled by DatabaseManager
    this.logger.info('CacheService disposed');
  }
}

module.exports = CacheService;