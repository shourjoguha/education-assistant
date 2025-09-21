/**
 * Health Check Routes
 * Provides comprehensive health monitoring endpoints
 */

const express = require('express');
const os = require('os');
const { Pool } = require('pg');

const router = express.Router();

/**
 * Basic health check endpoint
 */
router.get('/', async (req, res) => {
  try {
    const healthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development'
    };

    res.status(200).json(healthStatus);
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

/**
 * Detailed health check with dependencies
 */
router.get('/detailed', async (req, res) => {
  const checks = {
    app: { status: 'unknown', message: '', duration: 0 },
    database: { status: 'unknown', message: '', duration: 0 },
    redis: { status: 'unknown', message: '', duration: 0 },
    neo4j: { status: 'unknown', message: '', duration: 0 },
    memory: { status: 'unknown', message: '', duration: 0 },
    disk: { status: 'unknown', message: '', duration: 0 }
  };

  // Check application health
  const appStart = Date.now();
  try {
    checks.app = {
      status: 'healthy',
      message: 'Application is running',
      duration: Date.now() - appStart,
      details: {
        uptime: process.uptime(),
        pid: process.pid,
        node_version: process.version,
        platform: process.platform
      }
    };
  } catch (error) {
    checks.app = {
      status: 'unhealthy',
      message: error.message,
      duration: Date.now() - appStart
    };
  }

  // Check database connection
  const dbStart = Date.now();
  try {
    const db = req.container?.resolve('db');
    if (db) {
      const client = await db.connect();
      try {
        const result = await client.query('SELECT NOW() as current_time, version() as version');
        checks.database = {
          status: 'healthy',
          message: 'Database connection successful',
          duration: Date.now() - dbStart,
          details: {
            current_time: result.rows[0].current_time,
            version: result.rows[0].version.split(' ')[0]
          }
        };
      } finally {
        client.release();
      }
    } else {
      checks.database = {
        status: 'unhealthy',
        message: 'Database connection not available',
        duration: Date.now() - dbStart
      };
    }
  } catch (error) {
    checks.database = {
      status: 'unhealthy',
      message: `Database error: ${error.message}`,
      duration: Date.now() - dbStart
    };
  }

  // Check Redis connection
  const redisStart = Date.now();
  try {
    const redis = req.container?.resolve('redis');
    if (redis && redis.isReady) {
      const pong = await redis.ping();
      checks.redis = {
        status: pong === 'PONG' ? 'healthy' : 'unhealthy',
        message: pong === 'PONG' ? 'Redis connection successful' : 'Redis ping failed',
        duration: Date.now() - redisStart,
        details: {
          response: pong
        }
      };
    } else {
      checks.redis = {
        status: 'unhealthy',
        message: 'Redis connection not available',
        duration: Date.now() - redisStart
      };
    }
  } catch (error) {
    checks.redis = {
      status: 'unhealthy',
      message: `Redis error: ${error.message}`,
      duration: Date.now() - redisStart
    };
  }

  // Check Neo4j connection
  const neo4jStart = Date.now();
  try {
    const neo4j = req.container?.resolve('neo4j');
    if (neo4j) {
      const session = neo4j.session();
      try {
        const result = await session.run('CALL dbms.components() YIELD name, versions, edition');
        const component = result.records[0];
        checks.neo4j = {
          status: 'healthy',
          message: 'Neo4j connection successful',
          duration: Date.now() - neo4jStart,
          details: {
            name: component.get('name'),
            version: component.get('versions')[0],
            edition: component.get('edition')
          }
        };
      } finally {
        await session.close();
      }
    } else {
      checks.neo4j = {
        status: 'unhealthy',
        message: 'Neo4j connection not available',
        duration: Date.now() - neo4jStart
      };
    }
  } catch (error) {
    checks.neo4j = {
      status: 'unhealthy',
      message: `Neo4j error: ${error.message}`,
      duration: Date.now() - neo4jStart
    };
  }

  // Check memory usage
  const memStart = Date.now();
  try {
    const memUsage = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memPercentage = (usedMem / totalMem) * 100;

    checks.memory = {
      status: memPercentage < 90 ? 'healthy' : 'unhealthy',
      message: `Memory usage: ${memPercentage.toFixed(1)}%`,
      duration: Date.now() - memStart,
      details: {
        rss: Math.round(memUsage.rss / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
        external: Math.round(memUsage.external / 1024 / 1024),
        systemTotal: Math.round(totalMem / 1024 / 1024),
        systemFree: Math.round(freeMem / 1024 / 1024),
        systemUsedPercentage: memPercentage.toFixed(1)
      }
    };
  } catch (error) {
    checks.memory = {
      status: 'unhealthy',
      message: `Memory check error: ${error.message}`,
      duration: Date.now() - memStart
    };
  }

  // Check disk usage (simplified)
  const diskStart = Date.now();
  try {
    const stats = require('fs').statSync('.');
    checks.disk = {
      status: 'healthy',
      message: 'Disk accessible',
      duration: Date.now() - diskStart,
      details: {
        accessible: true
      }
    };
  } catch (error) {
    checks.disk = {
      status: 'unhealthy',
      message: `Disk check error: ${error.message}`,
      duration: Date.now() - diskStart
    };
  }

  // Determine overall health
  const healthyCount = Object.values(checks).filter(check => check.status === 'healthy').length;
  const totalChecks = Object.keys(checks).length;
  const overallHealthy = healthyCount === totalChecks;

  const response = {
    status: overallHealthy ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    checks,
    summary: {
      total_checks: totalChecks,
      healthy_checks: healthyCount,
      unhealthy_checks: totalChecks - healthyCount,
      health_percentage: Math.round((healthyCount / totalChecks) * 100)
    }
  };

  res.status(overallHealthy ? 200 : 503).json(response);
});

/**
 * Readiness probe endpoint
 */
router.get('/ready', async (req, res) => {
  try {
    // Check critical dependencies
    const db = req.container?.resolve('db');
    const redis = req.container?.resolve('redis');

    if (!db) {
      throw new Error('Database connection not available');
    }

    if (!redis || !redis.isReady) {
      throw new Error('Redis connection not available');
    }

    // Quick database check
    const client = await db.connect();
    try {
      await client.query('SELECT 1');
    } finally {
      client.release();
    }

    res.status(200).json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      message: 'Application is ready to serve requests'
    });
  } catch (error) {
    res.status(503).json({
      status: 'not_ready',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

/**
 * Liveness probe endpoint
 */
router.get('/live', (req, res) => {
  // Simple liveness check - just verify the process is running
  res.status(200).json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    pid: process.pid
  });
});

/**
 * Metrics endpoint for monitoring
 */
router.get('/metrics', async (req, res) => {
  try {
    const memUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();
    
    // Get database connection pool stats if available
    let dbStats = {};
    try {
      const db = req.container?.resolve('db');
      if (db && db.totalCount !== undefined) {
        dbStats = {
          total_connections: db.totalCount,
          idle_connections: db.idleCount,
          waiting_connections: db.waitingCount
        };
      }
    } catch (error) {
      // Ignore database stats errors
    }

    const metrics = {
      timestamp: new Date().toISOString(),
      process: {
        uptime: process.uptime(),
        pid: process.pid,
        memory: {
          rss: memUsage.rss,
          heap_total: memUsage.heapTotal,
          heap_used: memUsage.heapUsed,
          external: memUsage.external
        },
        cpu: {
          user: cpuUsage.user,
          system: cpuUsage.system
        }
      },
      system: {
        platform: process.platform,
        arch: process.arch,
        node_version: process.version,
        total_memory: os.totalmem(),
        free_memory: os.freemem(),
        load_average: os.loadavg(),
        cpu_count: os.cpus().length
      },
      database: dbStats
    };

    res.status(200).json(metrics);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to collect metrics',
      message: error.message
    });
  }
});

module.exports = router;