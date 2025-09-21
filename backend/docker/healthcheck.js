#!/usr/bin/env node

/**
 * Docker Health Check Script
 * Performs comprehensive health checks for the application
 */

const http = require('http');
const { Pool } = require('pg');
const redis = require('redis');
const neo4j = require('neo4j-driver');

// Configuration from environment variables
const config = {
  app: {
    host: process.env.HOST || 'localhost',
    port: process.env.PORT || 3001,
    timeout: 5000
  },
  postgres: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: process.env.POSTGRES_PORT || 5432,
    database: process.env.POSTGRES_DB || 'education_db',
    user: process.env.POSTGRES_USER || 'education_user',
    password: process.env.POSTGRES_PASSWORD || 'education_pass'
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379
  },
  neo4j: {
    uri: process.env.NEO4J_URI || 'bolt://localhost:7687',
    user: process.env.NEO4J_USER || 'neo4j',
    password: process.env.NEO4J_PASSWORD || 'education123'
  }
};

/**
 * Health check results
 */
const healthChecks = {
  app: { status: 'unknown', message: '', duration: 0 },
  postgres: { status: 'unknown', message: '', duration: 0 },
  redis: { status: 'unknown', message: '', duration: 0 },
  neo4j: { status: 'unknown', message: '', duration: 0 }
};

/**
 * Check application health endpoint
 */
async function checkAppHealth() {
  const startTime = Date.now();
  
  return new Promise((resolve) => {
    const options = {
      hostname: config.app.host,
      port: config.app.port,
      path: '/api/health',
      method: 'GET',
      timeout: config.app.timeout
    };

    const req = http.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        const duration = Date.now() - startTime;
        
        try {
          const response = JSON.parse(data);
          
          if (res.statusCode === 200 && response.status === 'healthy') {
            healthChecks.app = {
              status: 'healthy',
              message: 'Application is responding',
              duration
            };
          } else {
            healthChecks.app = {
              status: 'unhealthy',
              message: `HTTP ${res.statusCode}: ${response.message || 'Unknown error'}`,
              duration
            };
          }
        } catch (error) {
          healthChecks.app = {
            status: 'unhealthy',
            message: `Invalid response: ${error.message}`,
            duration
          };
        }
        
        resolve();
      });
    });

    req.on('error', (error) => {
      const duration = Date.now() - startTime;
      healthChecks.app = {
        status: 'unhealthy',
        message: `Connection error: ${error.message}`,
        duration
      };
      resolve();
    });

    req.on('timeout', () => {
      const duration = Date.now() - startTime;
      healthChecks.app = {
        status: 'unhealthy',
        message: 'Request timeout',
        duration
      };
      req.destroy();
      resolve();
    });

    req.end();
  });
}

/**
 * Check PostgreSQL database connection
 */
async function checkPostgresHealth() {
  const startTime = Date.now();
  
  try {
    const pool = new Pool({
      ...config.postgres,
      max: 1,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 1000
    });

    const client = await pool.connect();
    
    try {
      // Simple query to test connection
      const result = await client.query('SELECT 1 as health_check');
      
      if (result.rows[0].health_check === 1) {
        healthChecks.postgres = {
          status: 'healthy',
          message: 'Database connection successful',
          duration: Date.now() - startTime
        };
      } else {
        healthChecks.postgres = {
          status: 'unhealthy',
          message: 'Database query returned unexpected result',
          duration: Date.now() - startTime
        };
      }
    } finally {
      client.release();
      await pool.end();
    }
  } catch (error) {
    healthChecks.postgres = {
      status: 'unhealthy',
      message: `Database error: ${error.message}`,
      duration: Date.now() - startTime
    };
  }
}

/**
 * Check Redis connection
 */
async function checkRedisHealth() {
  const startTime = Date.now();
  
  try {
    const client = redis.createClient({
      socket: {
        host: config.redis.host,
        port: config.redis.port,
        connectTimeout: 5000
      }
    });

    client.on('error', (error) => {
      healthChecks.redis = {
        status: 'unhealthy',
        message: `Redis error: ${error.message}`,
        duration: Date.now() - startTime
      };
    });

    await client.connect();
    
    // Test Redis with ping
    const pong = await client.ping();
    
    if (pong === 'PONG') {
      healthChecks.redis = {
        status: 'healthy',
        message: 'Redis connection successful',
        duration: Date.now() - startTime
      };
    } else {
      healthChecks.redis = {
        status: 'unhealthy',
        message: 'Redis ping returned unexpected response',
        duration: Date.now() - startTime
      };
    }
    
    await client.disconnect();
  } catch (error) {
    healthChecks.redis = {
      status: 'unhealthy',
      message: `Redis connection error: ${error.message}`,
      duration: Date.now() - startTime
    };
  }
}

/**
 * Check Neo4j connection
 */
async function checkNeo4jHealth() {
  const startTime = Date.now();
  
  try {
    const driver = neo4j.driver(
      config.neo4j.uri,
      neo4j.auth.basic(config.neo4j.user, config.neo4j.password),
      {
        connectionTimeout: 5000,
        maxConnectionLifetime: 10000
      }
    );

    const session = driver.session();
    
    try {
      // Simple query to test connection
      const result = await session.run('RETURN 1 as health_check');
      const record = result.records[0];
      
      if (record && record.get('health_check').toNumber() === 1) {
        healthChecks.neo4j = {
          status: 'healthy',
          message: 'Neo4j connection successful',
          duration: Date.now() - startTime
        };
      } else {
        healthChecks.neo4j = {
          status: 'unhealthy',
          message: 'Neo4j query returned unexpected result',
          duration: Date.now() - startTime
        };
      }
    } finally {
      await session.close();
      await driver.close();
    }
  } catch (error) {
    healthChecks.neo4j = {
      status: 'unhealthy',
      message: `Neo4j error: ${error.message}`,
      duration: Date.now() - startTime
    };
  }
}

/**
 * Run all health checks
 */
async function runHealthChecks() {
  console.log('🏥 Running health checks...');
  
  // Run all checks in parallel
  await Promise.all([
    checkAppHealth(),
    checkPostgresHealth(),
    checkRedisHealth(),
    checkNeo4jHealth()
  ]);
  
  // Determine overall health
  const allHealthy = Object.values(healthChecks).every(check => check.status === 'healthy');
  const anyUnhealthy = Object.values(healthChecks).some(check => check.status === 'unhealthy');
  
  let overallStatus = 'healthy';
  if (anyUnhealthy) {
    overallStatus = 'unhealthy';
  } else if (Object.values(healthChecks).some(check => check.status === 'unknown')) {
    overallStatus = 'degraded';
  }
  
  // Output results
  console.log('\n📊 Health Check Results:');
  console.log('========================');
  
  Object.entries(healthChecks).forEach(([service, check]) => {
    const icon = check.status === 'healthy' ? '✅' : 
                 check.status === 'unhealthy' ? '❌' : '⚠️';
    console.log(`${icon} ${service.toUpperCase()}: ${check.status} (${check.duration}ms)`);
    if (check.message) {
      console.log(`   ${check.message}`);
    }
  });
  
  console.log(`\n🎯 Overall Status: ${overallStatus.toUpperCase()}`);
  
  // Exit with appropriate code
  if (overallStatus === 'healthy') {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

/**
 * Handle timeout
 */
const timeout = setTimeout(() => {
  console.error('❌ Health check timeout after 30 seconds');
  process.exit(1);
}, 30000);

// Run health checks
runHealthChecks()
  .catch((error) => {
    console.error('❌ Health check failed:', error.message);
    process.exit(1);
  })
  .finally(() => {
    clearTimeout(timeout);
  });