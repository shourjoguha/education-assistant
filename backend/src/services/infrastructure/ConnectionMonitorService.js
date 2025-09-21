const BaseService = require('../base/BaseService');

/**
 * Connection Monitor Service
 * Monitors database connections and provides health checks and leak detection
 */
class ConnectionMonitorService extends BaseService {
  constructor(config, logger, databaseManager) {
    super(logger, config);
    this.databaseManager = databaseManager;
    this.monitoringInterval = config.getDatabase().monitoringInterval || 30000; // 30 seconds
    this.connectionThresholds = config.getDatabase().connectionThresholds || {
      postgres: { warning: 15, critical: 18 },
      redis: { warning: 80, critical: 90 }
    };
    
    // Connection metrics
    this.metrics = {
      postgres: {
        activeConnections: 0,
        totalConnections: 0,
        idleConnections: 0,
        waitingClients: 0,
        errors: 0,
        slowQueries: 0
      },
      neo4j: {
        activeConnections: 0,
        errors: 0,
        slowQueries: 0
      },
      redis: {
        connectedClients: 0,
        blockedClients: 0,
        errors: 0,
        memoryUsage: 0
      }
    };
    
    // Connection leak detection
    this.connectionLeaks = new Map();
    this.leakDetectionEnabled = config.getDatabase().leakDetection || true;
    this.leakThreshold = config.getDatabase().leakThreshold || 60000; // 1 minute
    
    this.monitoringTimer = null;
  }

  /**
   * Initialize connection monitoring
   */
  async onInitialize() {
    this.logger.info('Starting connection monitoring service');
    this.startMonitoring();
  }

  /**
   * Start periodic monitoring
   */
  startMonitoring() {
    this.monitoringTimer = setInterval(async () => {
      try {
        await this.collectMetrics();
        await this.detectConnectionLeaks();
        await this.checkConnectionHealth();
      } catch (error) {
        this.logger.error('Error during connection monitoring:', error);
      }
    }, this.monitoringInterval);
  }

  /**
   * Collect connection metrics from all databases
   */
  async collectMetrics() {
    await Promise.all([
      this.collectPostgreSQLMetrics(),
      this.collectNeo4jMetrics(),
      this.collectRedisMetrics()
    ]);
  }

  /**
   * Collect PostgreSQL connection metrics
   */
  async collectPostgreSQLMetrics() {
    try {
      const pool = this.databaseManager.getPostgreSQL();
      
      this.metrics.postgres = {
        activeConnections: pool.totalCount,
        totalConnections: pool.totalCount,
        idleConnections: pool.idleCount,
        waitingClients: pool.waitingCount,
        errors: this.metrics.postgres.errors,
        slowQueries: this.metrics.postgres.slowQueries
      };

      // Check for connection threshold warnings
      if (this.metrics.postgres.activeConnections >= this.connectionThresholds.postgres.critical) {
        this.logger.error(`PostgreSQL connection count critical: ${this.metrics.postgres.activeConnections}`);
      } else if (this.metrics.postgres.activeConnections >= this.connectionThresholds.postgres.warning) {
        this.logger.warn(`PostgreSQL connection count warning: ${this.metrics.postgres.activeConnections}`);
      }

    } catch (error) {
      this.metrics.postgres.errors++;
      this.logger.error('Failed to collect PostgreSQL metrics:', error);
    }
  }

  /**
   * Collect Neo4j connection metrics
   */
  async collectNeo4jMetrics() {
    try {
      const driver = this.databaseManager.getNeo4j();
      
      // Neo4j doesn't expose detailed connection metrics easily
      // We'll track basic health and error counts
      const session = driver.session();
      const start = Date.now();
      
      await session.run('RETURN 1');
      const duration = Date.now() - start;
      
      await session.close();
      
      // Track slow queries (> 1 second)
      if (duration > 1000) {
        this.metrics.neo4j.slowQueries++;
        this.logger.warn(`Slow Neo4j query detected: ${duration}ms`);
      }

    } catch (error) {
      this.metrics.neo4j.errors++;
      this.logger.error('Failed to collect Neo4j metrics:', error);
    }
  }

  /**
   * Collect Redis connection metrics
   */
  async collectRedisMetrics() {
    try {
      const redis = this.databaseManager.getRedis();
      const info = await redis.info('clients');
      const memory = await redis.info('memory');
      
      const clientInfo = this.parseRedisInfo(info);
      const memoryInfo = this.parseRedisInfo(memory);
      
      this.metrics.redis = {
        connectedClients: clientInfo.connected_clients || 0,
        blockedClients: clientInfo.blocked_clients || 0,
        errors: this.metrics.redis.errors,
        memoryUsage: memoryInfo.used_memory || 0
      };

      // Check Redis memory usage
      const maxMemory = memoryInfo.maxmemory || 0;
      if (maxMemory > 0) {
        const memoryPercent = (this.metrics.redis.memoryUsage / maxMemory) * 100;
        
        if (memoryPercent >= this.connectionThresholds.redis.critical) {
          this.logger.error(`Redis memory usage critical: ${memoryPercent.toFixed(2)}%`);
        } else if (memoryPercent >= this.connectionThresholds.redis.warning) {
          this.logger.warn(`Redis memory usage warning: ${memoryPercent.toFixed(2)}%`);
        }
      }

    } catch (error) {
      this.metrics.redis.errors++;
      this.logger.error('Failed to collect Redis metrics:', error);
    }
  }

  /**
   * Detect potential connection leaks
   */
  async detectConnectionLeaks() {
    if (!this.leakDetectionEnabled) {
      return;
    }

    const now = Date.now();
    
    // Check PostgreSQL for long-running connections
    try {
      const longRunningQueries = await this.databaseManager.executeQuery(`
        SELECT 
          pid,
          now() - pg_stat_activity.query_start AS duration,
          query,
          state
        FROM pg_stat_activity 
        WHERE (now() - pg_stat_activity.query_start) > interval '${this.leakThreshold / 1000} seconds'
          AND state = 'active'
      `);

      for (const query of longRunningQueries) {
        const leakKey = `postgres_${query.pid}`;
        
        if (!this.connectionLeaks.has(leakKey)) {
          this.connectionLeaks.set(leakKey, {
            type: 'postgres',
            pid: query.pid,
            duration: query.duration,
            query: query.query,
            detected: now
          });
          
          this.logger.warn(`Potential PostgreSQL connection leak detected:`, {
            pid: query.pid,
            duration: query.duration,
            query: query.query.substring(0, 100)
          });
        }
      }

    } catch (error) {
      this.logger.error('Failed to detect PostgreSQL connection leaks:', error);
    }

    // Clean up resolved leaks
    for (const [key, leak] of this.connectionLeaks.entries()) {
      if (now - leak.detected > this.leakThreshold * 2) {
        this.connectionLeaks.delete(key);
      }
    }
  }

  /**
   * Check overall connection health
   */
  async checkConnectionHealth() {
    const health = await this.databaseManager.healthCheck();
    
    for (const [db, status] of Object.entries(health)) {
      if (status.status === 'unhealthy') {
        this.logger.error(`Database ${db} is unhealthy:`, status.error);
      }
    }
  }

  /**
   * Get current connection metrics
   */
  getMetrics() {
    return {
      ...this.metrics,
      connectionLeaks: Array.from(this.connectionLeaks.values()),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Get connection health summary
   */
  async getHealthSummary() {
    const dbHealth = await this.databaseManager.healthCheck();
    const metrics = this.getMetrics();
    
    return {
      overall: Object.values(dbHealth).every(db => db.status === 'healthy') ? 'healthy' : 'degraded',
      databases: dbHealth,
      metrics: metrics,
      alerts: this.generateAlerts()
    };
  }

  /**
   * Generate alerts based on current metrics
   */
  generateAlerts() {
    const alerts = [];
    
    // PostgreSQL alerts
    if (this.metrics.postgres.activeConnections >= this.connectionThresholds.postgres.critical) {
      alerts.push({
        level: 'critical',
        type: 'connection_limit',
        database: 'postgres',
        message: `PostgreSQL connections at critical level: ${this.metrics.postgres.activeConnections}`
      });
    }
    
    if (this.metrics.postgres.waitingClients > 0) {
      alerts.push({
        level: 'warning',
        type: 'connection_queue',
        database: 'postgres',
        message: `${this.metrics.postgres.waitingClients} clients waiting for PostgreSQL connections`
      });
    }
    
    // Connection leak alerts
    if (this.connectionLeaks.size > 0) {
      alerts.push({
        level: 'warning',
        type: 'connection_leak',
        database: 'multiple',
        message: `${this.connectionLeaks.size} potential connection leaks detected`
      });
    }
    
    return alerts;
  }

  /**
   * Force cleanup of connection leaks
   */
  async cleanupLeaks() {
    let cleaned = 0;
    
    for (const [key, leak] of this.connectionLeaks.entries()) {
      try {
        if (leak.type === 'postgres') {
          // Terminate long-running PostgreSQL connections
          await this.databaseManager.executeQuery(
            'SELECT pg_terminate_backend($1)',
            [leak.pid]
          );
          cleaned++;
        }
        
        this.connectionLeaks.delete(key);
        
      } catch (error) {
        this.logger.error(`Failed to cleanup connection leak ${key}:`, error);
      }
    }
    
    this.logger.info(`Cleaned up ${cleaned} connection leaks`);
    return cleaned;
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
   * Stop monitoring
   */
  async onDispose() {
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
      this.monitoringTimer = null;
    }
    
    this.logger.info('Connection monitoring service stopped');
  }
}

module.exports = ConnectionMonitorService;