const { Pool } = require('pg');
const neo4j = require('neo4j-driver');
const redis = require('redis');

/**
 * Database Manager
 * Manages connections to PostgreSQL, Neo4j, and Redis
 */
class DatabaseManager {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.connections = {
      postgres: null,
      neo4j: null,
      redis: null
    };
    this.isConnected = false;
  }

  /**
   * Initialize all database connections
   */
  async initialize() {
    try {
      await this.connectPostgreSQL();
      await this.connectNeo4j();
      await this.connectRedis();
      
      this.isConnected = true;
      this.logger.info('All database connections established successfully');
      
      return this.connections;
    } catch (error) {
      this.logger.error('Failed to initialize database connections:', error);
      throw error;
    }
  }

  /**
   * Connect to PostgreSQL with enhanced connection pooling
   */
  async connectPostgreSQL() {
    const pgConfig = this.config.getDatabase().postgres;
    
    this.connections.postgres = new Pool({
      host: pgConfig.host,
      port: pgConfig.port,
      database: pgConfig.database,
      user: pgConfig.user,
      password: pgConfig.password,
      max: pgConfig.max || 20,
      min: pgConfig.min || 2,
      idleTimeoutMillis: pgConfig.idleTimeoutMillis || 30000,
      connectionTimeoutMillis: pgConfig.connectionTimeoutMillis || 2000,
      acquireTimeoutMillis: pgConfig.acquireTimeoutMillis || 60000,
      createTimeoutMillis: pgConfig.createTimeoutMillis || 30000,
      destroyTimeoutMillis: pgConfig.destroyTimeoutMillis || 5000,
      reapIntervalMillis: pgConfig.reapIntervalMillis || 1000,
      createRetryIntervalMillis: pgConfig.createRetryIntervalMillis || 200,
      propagateCreateError: false
    });

    // Set up connection pool event handlers
    this.connections.postgres.on('connect', (client) => {
      this.logger.debug('New PostgreSQL client connected');
    });

    this.connections.postgres.on('acquire', (client) => {
      this.logger.debug('PostgreSQL client acquired from pool');
    });

    this.connections.postgres.on('remove', (client) => {
      this.logger.debug('PostgreSQL client removed from pool');
    });

    this.connections.postgres.on('error', (err, client) => {
      this.logger.error('PostgreSQL pool error:', err);
    });

    // Test connection
    const client = await this.connections.postgres.connect();
    await client.query('SELECT 1');
    client.release();
    
    this.logger.info(`PostgreSQL connected successfully with pool size ${pgConfig.max || 20}`);
  }

  /**
   * Connect to Neo4j
   */
  async connectNeo4j() {
    const neo4jConfig = this.config.getDatabase().neo4j;
    
    this.connections.neo4j = neo4j.driver(
      neo4jConfig.uri,
      neo4j.auth.basic(neo4jConfig.user, neo4jConfig.password),
      {
        disableLosslessIntegers: true,
        maxConnectionLifetime: neo4jConfig.maxConnectionLifetime,
        maxConnectionPoolSize: neo4jConfig.maxConnectionPoolSize,
        connectionAcquisitionTimeout: neo4jConfig.connectionAcquisitionTimeout
      }
    );

    // Test connection
    const session = this.connections.neo4j.session();
    await session.run('RETURN 1');
    await session.close();
    
    this.logger.info('Neo4j connected successfully');
    
    // Initialize schema
    await this.initializeNeo4jSchema();
  }

  /**
   * Connect to Redis
   */
  async connectRedis() {
    const redisConfig = this.config.getCache().redis;
    
    this.connections.redis = redis.createClient({
      socket: {
        host: redisConfig.host,
        port: redisConfig.port,
        reconnectStrategy: (retries) => {
          if (retries > redisConfig.maxReconnectAttempts) {
            this.logger.error('Redis: Too many retries, giving up');
            return new Error('Too many retries');
          }
          return Math.min(retries * redisConfig.retryDelayOnFailover, 3000);
        }
      },
      password: redisConfig.password,
      database: redisConfig.db,
      legacyMode: false
    });

    // Set up event handlers
    this.connections.redis.on('error', (err) => {
      this.logger.error('Redis Client Error:', err);
    });

    this.connections.redis.on('ready', () => {
      this.logger.info('Redis Client Ready');
    });

    this.connections.redis.on('reconnecting', () => {
      this.logger.warn('Redis Client Reconnecting');
    });

    // Connect to Redis
    await this.connections.redis.connect();
    
    this.logger.info('Redis connected successfully');
  }

  /**
   * Initialize Neo4j schema (constraints and indexes)
   */
  async initializeNeo4jSchema() {
    const session = this.connections.neo4j.session();
    
    try {
      const queries = [
        // Constraints
        'CREATE CONSTRAINT topic_name IF NOT EXISTS FOR (t:Topic) REQUIRE t.name IS UNIQUE',
        'CREATE CONSTRAINT content_url IF NOT EXISTS FOR (c:Content) REQUIRE c.url IS UNIQUE',
        'CREATE CONSTRAINT document_id IF NOT EXISTS FOR (d:Document) REQUIRE d.id IS UNIQUE',
        'CREATE CONSTRAINT user_id IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE',
        
        // Indexes
        'CREATE INDEX topic_category IF NOT EXISTS FOR (t:Topic) ON (t.category)',
        'CREATE INDEX topic_difficulty IF NOT EXISTS FOR (t:Topic) ON (t.difficulty)',
        'CREATE INDEX content_type IF NOT EXISTS FOR (c:Content) ON (c.type)',
        'CREATE INDEX content_status IF NOT EXISTS FOR (c:Content) ON (c.status)',
        'CREATE INDEX document_status IF NOT EXISTS FOR (d:Document) ON (d.status)',
        'CREATE INDEX user_email IF NOT EXISTS FOR (u:User) ON (u.email)'
      ];

      for (const query of queries) {
        try {
          await session.run(query);
        } catch (err) {
          // Ignore constraint/index already exists errors
          if (!err.message.includes('already exists') && !err.message.includes('equivalent')) {
            this.logger.warn('Neo4j schema warning:', err.message);
          }
        }
      }

      this.logger.info('Neo4j schema initialized');
    } catch (error) {
      this.logger.error('Failed to initialize Neo4j schema:', error);
      throw error;
    } finally {
      await session.close();
    }
  }

  /**
   * Get PostgreSQL connection pool
   */
  getPostgreSQL() {
    if (!this.connections.postgres) {
      throw new Error('PostgreSQL connection not initialized');
    }
    return this.connections.postgres;
  }

  /**
   * Get Neo4j driver
   */
  getNeo4j() {
    if (!this.connections.neo4j) {
      throw new Error('Neo4j connection not initialized');
    }
    return this.connections.neo4j;
  }

  /**
   * Get Redis client
   */
  getRedis() {
    if (!this.connections.redis) {
      throw new Error('Redis connection not initialized');
    }
    return this.connections.redis;
  }

  /**
   * Execute PostgreSQL query with performance monitoring
   */
  async executeQuery(query, params = [], options = {}) {
    const startTime = Date.now();
    const client = await this.connections.postgres.connect();
    
    try {
      // Set query timeout if specified
      if (options.timeout) {
        await client.query(`SET statement_timeout = ${options.timeout}`);
      }
      
      const result = await client.query(query, params);
      const duration = Date.now() - startTime;
      
      // Log slow queries
      if (duration > (options.slowQueryThreshold || 1000)) {
        this.logger.warn(`Slow PostgreSQL query detected (${duration}ms):`, {
          query: query.substring(0, 100),
          duration,
          params: params.length
        });
      }
      
      return result.rows;
    } finally {
      client.release();
    }
  }

  /**
   * Execute PostgreSQL query within a transaction
   */
  async executeTransaction(callback, options = {}) {
    const client = await this.connections.postgres.connect();
    
    try {
      await client.query('BEGIN');
      
      if (options.isolationLevel) {
        await client.query(`SET TRANSACTION ISOLATION LEVEL ${options.isolationLevel}`);
      }
      
      const result = await callback(client);
      await client.query('COMMIT');
      
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Execute Neo4j query with performance monitoring
   */
  async executeNeo4jQuery(query, params = {}, options = {}) {
    const startTime = Date.now();
    const session = this.connections.neo4j.session({
      database: options.database || 'neo4j',
      defaultAccessMode: options.accessMode || neo4j.session.READ
    });
    
    try {
      const result = await session.run(query, params);
      const duration = Date.now() - startTime;
      
      // Log slow queries
      if (duration > (options.slowQueryThreshold || 1000)) {
        this.logger.warn(`Slow Neo4j query detected (${duration}ms):`, {
          query: query.substring(0, 100),
          duration,
          paramCount: Object.keys(params).length
        });
      }
      
      return result.records.map(record => record.toObject());
    } finally {
      await session.close();
    }
  }

  /**
   * Execute Neo4j transaction
   */
  async executeNeo4jTransaction(callback, options = {}) {
    const session = this.connections.neo4j.session({
      database: options.database || 'neo4j',
      defaultAccessMode: options.accessMode || neo4j.session.WRITE
    });
    
    try {
      return await session.executeWrite(callback);
    } finally {
      await session.close();
    }
  }

  /**
   * Redis cache operations
   */
  async cacheGet(key) {
    try {
      return await this.connections.redis.get(key);
    } catch (error) {
      this.logger.error('Redis GET error:', error);
      return null;
    }
  }

  async cacheSet(key, value, expireInSeconds = 3600) {
    try {
      await this.connections.redis.set(key, JSON.stringify(value), {
        EX: expireInSeconds
      });
    } catch (error) {
      this.logger.error('Redis SET error:', error);
    }
  }

  async cacheDelete(key) {
    try {
      await this.connections.redis.del(key);
    } catch (error) {
      this.logger.error('Redis DELETE error:', error);
    }
  }

  /**
   * Health check for all connections
   */
  async healthCheck() {
    const health = {
      postgres: { status: 'unknown', error: null },
      neo4j: { status: 'unknown', error: null },
      redis: { status: 'unknown', error: null }
    };

    // Check PostgreSQL
    try {
      await this.executeQuery('SELECT 1');
      health.postgres.status = 'healthy';
    } catch (error) {
      health.postgres.status = 'unhealthy';
      health.postgres.error = error.message;
    }

    // Check Neo4j
    try {
      await this.executeNeo4jQuery('RETURN 1');
      health.neo4j.status = 'healthy';
    } catch (error) {
      health.neo4j.status = 'unhealthy';
      health.neo4j.error = error.message;
    }

    // Check Redis
    try {
      await this.connections.redis.ping();
      health.redis.status = 'healthy';
    } catch (error) {
      health.redis.status = 'unhealthy';
      health.redis.error = error.message;
    }

    return health;
  }

  /**
   * Close all database connections
   */
  async close() {
    const closePromises = [];

    if (this.connections.postgres) {
      closePromises.push(
        this.connections.postgres.end().then(() => {
          this.logger.info('PostgreSQL connection closed');
        })
      );
    }

    if (this.connections.neo4j) {
      closePromises.push(
        this.connections.neo4j.close().then(() => {
          this.logger.info('Neo4j connection closed');
        })
      );
    }

    if (this.connections.redis) {
      closePromises.push(
        this.connections.redis.disconnect().then(() => {
          this.logger.info('Redis connection closed');
        })
      );
    }

    try {
      await Promise.all(closePromises);
      this.isConnected = false;
      this.logger.info('All database connections closed');
    } catch (error) {
      this.logger.error('Error closing database connections:', error);
      throw error;
    }
  }

  /**
   * Get connection status
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      connections: {
        postgres: !!this.connections.postgres,
        neo4j: !!this.connections.neo4j,
        redis: !!this.connections.redis
      }
    };
  }
}

module.exports = DatabaseManager;