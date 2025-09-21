const BaseService = require('../base/BaseService');

/**
 * Database Performance Monitoring Service
 * Monitors query performance, slow queries, and database health
 */
class DatabasePerformanceService extends BaseService {
  constructor(config, logger, databaseManager) {
    super(logger, config);
    this.databaseManager = databaseManager;
    this.slowQueryThreshold = config.getDatabase().slowQueryThreshold || 1000; // 1 second
    this.monitoringInterval = config.getDatabase().performanceMonitoringInterval || 60000; // 1 minute
    
    // Performance metrics
    this.metrics = {
      postgres: {
        totalQueries: 0,
        slowQueries: 0,
        averageQueryTime: 0,
        connectionPoolUsage: 0,
        cacheHitRatio: 0,
        indexUsage: 0
      },
      neo4j: {
        totalQueries: 0,
        slowQueries: 0,
        averageQueryTime: 0,
        memoryUsage: 0,
        cacheHitRatio: 0
      }
    };
    
    // Query performance tracking
    this.queryPerformance = new Map();
    this.slowQueries = [];
    this.maxSlowQueries = 100;
    
    this.monitoringTimer = null;
  }

  /**
   * Initialize performance monitoring
   */
  async onInitialize() {
    this.logger.info('Starting database performance monitoring');
    this.startPerformanceMonitoring();
    await this.setupSlowQueryLogging();
  }

  /**
   * Start periodic performance monitoring
   */
  startPerformanceMonitoring() {
    this.monitoringTimer = setInterval(async () => {
      try {
        await this.collectPerformanceMetrics();
        await this.analyzeQueryPerformance();
        await this.checkDatabaseHealth();
      } catch (error) {
        this.logger.error('Error during performance monitoring:', error);
      }
    }, this.monitoringInterval);
  }

  /**
   * Set up slow query logging for PostgreSQL
   */
  async setupSlowQueryLogging() {
    try {
      // Enable slow query logging
      await this.databaseManager.executeQuery(`
        ALTER SYSTEM SET log_min_duration_statement = ${this.slowQueryThreshold};
      `);
      
      await this.databaseManager.executeQuery('SELECT pg_reload_conf();');
      
      this.logger.info(`Slow query logging enabled for queries > ${this.slowQueryThreshold}ms`);
    } catch (error) {
      this.logger.warn('Failed to enable slow query logging:', error.message);
    }
  }

  /**
   * Collect comprehensive performance metrics
   */
  async collectPerformanceMetrics() {
    await Promise.all([
      this.collectPostgreSQLMetrics(),
      this.collectNeo4jMetrics()
    ]);
  }

  /**
   * Collect PostgreSQL performance metrics
   */
  async collectPostgreSQLMetrics() {
    try {
      // Database statistics
      const dbStats = await this.databaseManager.executeQuery(`
        SELECT 
          numbackends,
          xact_commit,
          xact_rollback,
          blks_read,
          blks_hit,
          tup_returned,
          tup_fetched,
          tup_inserted,
          tup_updated,
          tup_deleted
        FROM pg_stat_database 
        WHERE datname = current_database()
      `);

      if (dbStats.length > 0) {
        const stats = dbStats[0];
        
        // Calculate cache hit ratio
        const totalReads = parseInt(stats.blks_read) + parseInt(stats.blks_hit);
        const cacheHitRatio = totalReads > 0 ? 
          (parseInt(stats.blks_hit) / totalReads) * 100 : 0;

        this.metrics.postgres.cacheHitRatio = cacheHitRatio;
        this.metrics.postgres.connectionPoolUsage = parseInt(stats.numbackends);
      }

      // Index usage statistics
      const indexStats = await this.databaseManager.executeQuery(`
        SELECT 
          schemaname,
          tablename,
          indexname,
          idx_scan,
          idx_tup_read,
          idx_tup_fetch
        FROM pg_stat_user_indexes
        ORDER BY idx_scan DESC
        LIMIT 10
      `);

      // Calculate overall index usage
      const totalIndexScans = indexStats.reduce((sum, idx) => sum + parseInt(idx.idx_scan), 0);
      this.metrics.postgres.indexUsage = totalIndexScans;

      // Table statistics for unused indexes
      const unusedIndexes = await this.databaseManager.executeQuery(`
        SELECT 
          schemaname,
          tablename,
          indexname,
          pg_size_pretty(pg_relation_size(indexrelid)) as size
        FROM pg_stat_user_indexes
        WHERE idx_scan = 0
          AND schemaname = 'public'
        ORDER BY pg_relation_size(indexrelid) DESC
      `);

      if (unusedIndexes.length > 0) {
        this.logger.warn(`Found ${unusedIndexes.length} unused indexes:`, 
          unusedIndexes.map(idx => `${idx.tablename}.${idx.indexname} (${idx.size})`));
      }

      // Long running queries
      const longRunningQueries = await this.databaseManager.executeQuery(`
        SELECT 
          pid,
          now() - pg_stat_activity.query_start AS duration,
          query,
          state
        FROM pg_stat_activity 
        WHERE (now() - pg_stat_activity.query_start) > interval '${this.slowQueryThreshold / 1000} seconds'
          AND state = 'active'
          AND pid <> pg_backend_pid()
      `);

      this.metrics.postgres.slowQueries = longRunningQueries.length;

    } catch (error) {
      this.logger.error('Failed to collect PostgreSQL metrics:', error);
    }
  }

  /**
   * Collect Neo4j performance metrics
   */
  async collectNeo4jMetrics() {
    try {
      // Get Neo4j metrics using system queries
      const memoryStats = await this.databaseManager.executeNeo4jQuery(`
        CALL dbms.queryJmx("java.lang:type=Memory") 
        YIELD attributes 
        RETURN attributes.HeapMemoryUsage.used as heapUsed,
               attributes.HeapMemoryUsage.max as heapMax
      `);

      if (memoryStats.length > 0) {
        const stats = memoryStats[0];
        this.metrics.neo4j.memoryUsage = (stats.heapUsed / stats.heapMax) * 100;
      }

      // Query performance statistics
      const queryStats = await this.databaseManager.executeNeo4jQuery(`
        CALL dbms.listQueries() 
        YIELD queryId, query, elapsedTimeMillis, status
        WHERE elapsedTimeMillis > ${this.slowQueryThreshold}
        RETURN count(*) as slowQueryCount
      `);

      if (queryStats.length > 0) {
        this.metrics.neo4j.slowQueries = queryStats[0].slowQueryCount || 0;
      }

    } catch (error) {
      this.logger.error('Failed to collect Neo4j metrics:', error);
    }
  }

  /**
   * Track query performance
   */
  trackQuery(database, query, duration, params = {}) {
    const queryKey = this.generateQueryKey(query);
    
    if (!this.queryPerformance.has(queryKey)) {
      this.queryPerformance.set(queryKey, {
        query: query.substring(0, 100),
        database,
        count: 0,
        totalDuration: 0,
        averageDuration: 0,
        maxDuration: 0,
        minDuration: Infinity,
        lastExecuted: null
      });
    }

    const stats = this.queryPerformance.get(queryKey);
    stats.count++;
    stats.totalDuration += duration;
    stats.averageDuration = stats.totalDuration / stats.count;
    stats.maxDuration = Math.max(stats.maxDuration, duration);
    stats.minDuration = Math.min(stats.minDuration, duration);
    stats.lastExecuted = new Date();

    // Track slow queries
    if (duration > this.slowQueryThreshold) {
      this.addSlowQuery({
        database,
        query: query.substring(0, 200),
        duration,
        params: Object.keys(params).length,
        timestamp: new Date()
      });

      this.logger.warn(`Slow ${database} query detected (${duration}ms):`, {
        query: query.substring(0, 100),
        duration,
        params: Object.keys(params).length
      });
    }

    // Update database metrics
    if (database === 'postgres') {
      this.metrics.postgres.totalQueries++;
      this.metrics.postgres.averageQueryTime = 
        (this.metrics.postgres.averageQueryTime + duration) / 2;
    } else if (database === 'neo4j') {
      this.metrics.neo4j.totalQueries++;
      this.metrics.neo4j.averageQueryTime = 
        (this.metrics.neo4j.averageQueryTime + duration) / 2;
    }
  }

  /**
   * Add slow query to tracking
   */
  addSlowQuery(slowQuery) {
    this.slowQueries.push(slowQuery);
    
    // Keep only the most recent slow queries
    if (this.slowQueries.length > this.maxSlowQueries) {
      this.slowQueries = this.slowQueries.slice(-this.maxSlowQueries);
    }
  }

  /**
   * Generate a key for query tracking
   */
  generateQueryKey(query) {
    // Normalize query by removing parameters and whitespace
    return query
      .replace(/\$\d+/g, '?')  // Replace PostgreSQL parameters
      .replace(/\{[^}]+\}/g, '?')  // Replace Neo4j parameters
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /**
   * Analyze query performance and suggest optimizations
   */
  async analyzeQueryPerformance() {
    const slowestQueries = Array.from(this.queryPerformance.values())
      .sort((a, b) => b.averageDuration - a.averageDuration)
      .slice(0, 10);

    for (const query of slowestQueries) {
      if (query.averageDuration > this.slowQueryThreshold) {
        await this.suggestQueryOptimization(query);
      }
    }
  }

  /**
   * Suggest query optimizations
   */
  async suggestQueryOptimization(queryStats) {
    const suggestions = [];

    // Check for missing indexes (PostgreSQL)
    if (queryStats.database === 'postgres') {
      try {
        const explainResult = await this.databaseManager.executeQuery(
          `EXPLAIN (FORMAT JSON) ${queryStats.query}`
        );

        const plan = explainResult[0]['QUERY PLAN'][0];
        if (this.containsSeqScan(plan)) {
          suggestions.push('Consider adding indexes for sequential scans');
        }

        if (this.containsSort(plan)) {
          suggestions.push('Consider adding indexes to avoid sorting');
        }

      } catch (error) {
        // Query might not be valid for EXPLAIN
        this.logger.debug('Could not analyze query plan:', error.message);
      }
    }

    // General suggestions based on query patterns
    if (queryStats.query.includes('SELECT *')) {
      suggestions.push('Avoid SELECT * - specify only needed columns');
    }

    if (queryStats.query.includes('LIKE %')) {
      suggestions.push('Consider full-text search instead of LIKE with leading wildcard');
    }

    if (queryStats.count > 100 && queryStats.averageDuration > 100) {
      suggestions.push('High-frequency query - consider caching results');
    }

    if (suggestions.length > 0) {
      this.logger.info(`Query optimization suggestions for: ${queryStats.query}`, {
        suggestions,
        averageDuration: queryStats.averageDuration,
        executionCount: queryStats.count
      });
    }
  }

  /**
   * Check if query plan contains sequential scan
   */
  containsSeqScan(plan) {
    if (plan['Node Type'] === 'Seq Scan') {
      return true;
    }
    
    if (plan.Plans) {
      return plan.Plans.some(subPlan => this.containsSeqScan(subPlan));
    }
    
    return false;
  }

  /**
   * Check if query plan contains sort operation
   */
  containsSort(plan) {
    if (plan['Node Type'] === 'Sort') {
      return true;
    }
    
    if (plan.Plans) {
      return plan.Plans.some(subPlan => this.containsSort(subPlan));
    }
    
    return false;
  }

  /**
   * Check overall database health
   */
  async checkDatabaseHealth() {
    const health = {
      postgres: { status: 'healthy', issues: [] },
      neo4j: { status: 'healthy', issues: [] }
    };

    // PostgreSQL health checks
    if (this.metrics.postgres.cacheHitRatio < 90) {
      health.postgres.issues.push(`Low cache hit ratio: ${this.metrics.postgres.cacheHitRatio.toFixed(2)}%`);
      health.postgres.status = 'warning';
    }

    if (this.metrics.postgres.slowQueries > 10) {
      health.postgres.issues.push(`High number of slow queries: ${this.metrics.postgres.slowQueries}`);
      health.postgres.status = 'warning';
    }

    // Neo4j health checks
    if (this.metrics.neo4j.memoryUsage > 85) {
      health.neo4j.issues.push(`High memory usage: ${this.metrics.neo4j.memoryUsage.toFixed(2)}%`);
      health.neo4j.status = 'warning';
    }

    // Log health issues
    for (const [db, status] of Object.entries(health)) {
      if (status.status !== 'healthy') {
        this.logger.warn(`Database ${db} health issues:`, status.issues);
      }
    }

    return health;
  }

  /**
   * Get performance metrics
   */
  getMetrics() {
    return {
      ...this.metrics,
      queryPerformance: Array.from(this.queryPerformance.values())
        .sort((a, b) => b.averageDuration - a.averageDuration)
        .slice(0, 20),
      slowQueries: this.slowQueries.slice(-20),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Get performance report
   */
  async getPerformanceReport() {
    const metrics = this.getMetrics();
    const health = await this.checkDatabaseHealth();
    
    return {
      summary: {
        postgres: {
          totalQueries: metrics.postgres.totalQueries,
          averageQueryTime: `${metrics.postgres.averageQueryTime.toFixed(2)}ms`,
          cacheHitRatio: `${metrics.postgres.cacheHitRatio.toFixed(2)}%`,
          slowQueries: metrics.postgres.slowQueries,
          status: health.postgres.status
        },
        neo4j: {
          totalQueries: metrics.neo4j.totalQueries,
          averageQueryTime: `${metrics.neo4j.averageQueryTime.toFixed(2)}ms`,
          memoryUsage: `${metrics.neo4j.memoryUsage.toFixed(2)}%`,
          slowQueries: metrics.neo4j.slowQueries,
          status: health.neo4j.status
        }
      },
      topSlowQueries: metrics.queryPerformance.slice(0, 10),
      recentSlowQueries: metrics.slowQueries.slice(-10),
      healthIssues: {
        postgres: health.postgres.issues,
        neo4j: health.neo4j.issues
      },
      recommendations: await this.generateRecommendations()
    };
  }

  /**
   * Generate performance recommendations
   */
  async generateRecommendations() {
    const recommendations = [];

    // PostgreSQL recommendations
    if (this.metrics.postgres.cacheHitRatio < 90) {
      recommendations.push({
        type: 'postgres',
        priority: 'high',
        issue: 'Low cache hit ratio',
        recommendation: 'Increase shared_buffers or add more RAM'
      });
    }

    if (this.metrics.postgres.slowQueries > 5) {
      recommendations.push({
        type: 'postgres',
        priority: 'medium',
        issue: 'Multiple slow queries',
        recommendation: 'Review and optimize slow queries, add missing indexes'
      });
    }

    // Neo4j recommendations
    if (this.metrics.neo4j.memoryUsage > 80) {
      recommendations.push({
        type: 'neo4j',
        priority: 'high',
        issue: 'High memory usage',
        recommendation: 'Increase heap size or optimize queries to use less memory'
      });
    }

    return recommendations;
  }

  /**
   * Reset performance metrics
   */
  resetMetrics() {
    this.metrics = {
      postgres: {
        totalQueries: 0,
        slowQueries: 0,
        averageQueryTime: 0,
        connectionPoolUsage: 0,
        cacheHitRatio: 0,
        indexUsage: 0
      },
      neo4j: {
        totalQueries: 0,
        slowQueries: 0,
        averageQueryTime: 0,
        memoryUsage: 0,
        cacheHitRatio: 0
      }
    };
    
    this.queryPerformance.clear();
    this.slowQueries = [];
    
    this.logger.info('Performance metrics reset');
  }

  /**
   * Stop performance monitoring
   */
  async onDispose() {
    if (this.monitoringTimer) {
      clearInterval(this.monitoringTimer);
      this.monitoringTimer = null;
    }
    
    this.logger.info('Database performance monitoring stopped');
  }
}

module.exports = DatabasePerformanceService;