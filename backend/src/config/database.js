const { Pool } = require('pg');
const neo4j = require('neo4j-driver');
const redis = require('redis');

// PostgreSQL connection
const pool = new Pool({
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'education_db',
  user: process.env.POSTGRES_USER || 'education_user',
  password: process.env.POSTGRES_PASSWORD || 'education_pass',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Neo4j connection
const neo4jDriver = neo4j.driver(
  process.env.NEO4J_URI || 'bolt://localhost:7687',
  neo4j.auth.basic(
    process.env.NEO4J_USER || 'neo4j',
    process.env.NEO4J_PASSWORD || 'education123'
  ),
  {
    disableLosslessIntegers: true,
    maxConnectionLifetime: 3 * 60 * 60 * 1000, // 3 hours
    maxConnectionPoolSize: 50,
    connectionAcquisitionTimeout: 2 * 60 * 1000, // 120 seconds
  }
);

// Redis connection - updated for newer redis package version
const redisClient = redis.createClient({
  socket: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        console.error('Redis: Too many retries, giving up');
        return new Error('Too many retries');
      }
      return Math.min(retries * 100, 3000);
    }
  },
  // Handle connection errors gracefully
  legacyMode: false
});

// Handle Redis events
redisClient.on('error', (err) => {
  console.error('Redis Client Error:', err);
});

redisClient.on('ready', () => {
  console.log('Redis Client Ready');
});

// Database connection functions
const connectDatabases = async () => {
  try {
    // Test PostgreSQL connection
    const pgClient = await pool.connect();
    console.log('📊 PostgreSQL connected successfully');
    pgClient.release();

    // Test Neo4j connection
    const neo4jSession = neo4jDriver.session();
    await neo4jSession.run('RETURN 1');
    await neo4jSession.close();
    console.log('🕸️  Neo4j connected successfully');

    // Connect Redis
    await redisClient.connect();
    console.log('🔄 Redis connected successfully');

    // Initialize Neo4j constraints and indexes
    await initializeNeo4jSchema();

  } catch (error) {
    console.error('❌ Database connection failed:', error);
    throw error;
  }
};

// Initialize Neo4j schema
const initializeNeo4jSchema = async () => {
  const session = neo4jDriver.session();
  
  try {
    // Create constraints and indexes for better performance
    const queries = [
      // Constraints
      'CREATE CONSTRAINT topic_name IF NOT EXISTS FOR (t:Topic) REQUIRE t.name IS UNIQUE',
      'CREATE CONSTRAINT content_url IF NOT EXISTS FOR (c:Content) REQUIRE c.url IS UNIQUE',
      
      // Indexes
      'CREATE INDEX topic_category IF NOT EXISTS FOR (t:Topic) ON (t.category)',
      'CREATE INDEX content_type IF NOT EXISTS FOR (c:Content) ON (c.type)',
      'CREATE INDEX content_status IF NOT EXISTS FOR (c:Content) ON (c.status)'
    ];

    for (const query of queries) {
      try {
        await session.run(query);
      } catch (err) {
        // Ignore constraint/index already exists errors
        if (!err.message.includes('already exists') && !err.message.includes('equivalent')) {
          console.warn('Neo4j schema warning:', err.message);
        }
      }
    }

    console.log('🔧 Neo4j schema initialized');
  } catch (error) {
    console.error('❌ Failed to initialize Neo4j schema:', error);
    throw error;
  } finally {
    await session.close();
  }
};

// Graceful shutdown
const closeDatabaseConnections = async () => {
  try {
    await pool.end();
    console.log('📊 PostgreSQL connection closed');
    
    await neo4jDriver.close();
    console.log('🕸️  Neo4j connection closed');
    
    await redisClient.disconnect();
    console.log('🔄 Redis connection closed');
  } catch (error) {
    console.error('❌ Error closing database connections:', error);
  }
};

// Export connections and utilities
module.exports = {
  // Database clients
  db: pool,
  neo4j: neo4jDriver,
  redis: redisClient,
  
  // Connection functions
  connectDatabases,
  closeDatabaseConnections,
  
  // Utility functions
  executeQuery: async (query, params = []) => {
    const client = await pool.connect();
    try {
      const result = await client.query(query, params);
      return result.rows;
    } finally {
      client.release();
    }
  },
  
  executeNeo4jQuery: async (query, params = {}) => {
    const session = neo4jDriver.session();
    try {
      const result = await session.run(query, params);
      return result.records.map(record => record.toObject());
    } finally {
      await session.close();
    }
  },
  
  // Redis helpers
  cacheGet: async (key) => {
    try {
      return await redisClient.get(key);
    } catch (error) {
      console.error('Redis GET error:', error);
      return null;
    }
  },
  
  cacheSet: async (key, value, expireInSeconds = 3600) => {
    try {
      // Use set with EX option for expiration
      await redisClient.set(key, JSON.stringify(value), {
        EX: expireInSeconds
      });
    } catch (error) {
      console.error('Redis SET error:', error);
    }
  },
  
  cacheDelete: async (key) => {
    try {
      await redisClient.del(key);
    } catch (error) {
      console.error('Redis DELETE error:', error);
    }
  }
};
