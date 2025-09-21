/**
 * Monitoring and Metrics Middleware
 * Collects application metrics and performance data
 */

const os = require('os');
const EventEmitter = require('events');

/**
 * Metrics collector class
 */
class MetricsCollector extends EventEmitter {
  constructor() {
    super();
    this.metrics = {
      requests: {
        total: 0,
        by_method: {},
        by_status: {},
        by_endpoint: {},
        response_times: []
      },
      errors: {
        total: 0,
        by_type: {},
        by_endpoint: {}
      },
      database: {
        queries: 0,
        query_times: [],
        connections: 0,
        errors: 0
      },
      cache: {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0
      },
      system: {
        memory_usage: [],
        cpu_usage: [],
        uptime: 0
      }
    };
    
    this.startTime = Date.now();
    this.collectSystemMetrics();
  }

  /**
   * Record HTTP request metrics
   */
  recordRequest(req, res, responseTime) {
    this.metrics.requests.total++;
    
    // By method
    const method = req.method;
    this.metrics.requests.by_method[method] = (this.metrics.requests.by_method[method] || 0) + 1;
    
    // By status code
    const status = res.statusCode;
    const statusGroup = `${Math.floor(status / 100)}xx`;
    this.metrics.requests.by_status[statusGroup] = (this.metrics.requests.by_status[statusGroup] || 0) + 1;
    
    // By endpoint (normalized)
    const endpoint = this.normalizeEndpoint(req.route?.path || req.path);
    this.metrics.requests.by_endpoint[endpoint] = (this.metrics.requests.by_endpoint[endpoint] || 0) + 1;
    
    // Response times (keep last 1000)
    this.metrics.requests.response_times.push(responseTime);
    if (this.metrics.requests.response_times.length > 1000) {
      this.metrics.requests.response_times.shift();
    }
    
    this.emit('request', { method, status, endpoint, responseTime });
  }

  /**
   * Record error metrics
   */
  recordError(error, req) {
    this.metrics.errors.total++;
    
    // By error type
    const errorType = error.constructor.name;
    this.metrics.errors.by_type[errorType] = (this.metrics.errors.by_type[errorType] || 0) + 1;
    
    // By endpoint
    if (req) {
      const endpoint = this.normalizeEndpoint(req.route?.path || req.path);
      this.metrics.errors.by_endpoint[endpoint] = (this.metrics.errors.by_endpoint[endpoint] || 0) + 1;
    }
    
    this.emit('error', { error: errorType, endpoint: req?.path });
  }

  /**
   * Record database metrics
   */
  recordDatabaseQuery(queryTime, success = true) {
    this.metrics.database.queries++;
    
    if (success) {
      this.metrics.database.query_times.push(queryTime);
      if (this.metrics.database.query_times.length > 1000) {
        this.metrics.database.query_times.shift();
      }
    } else {
      this.metrics.database.errors++;
    }
    
    this.emit('database_query', { queryTime, success });
  }

  /**
   * Record cache metrics
   */
  recordCacheOperation(operation, hit = null) {
    switch (operation) {
      case 'get':
        if (hit) {
          this.metrics.cache.hits++;
        } else {
          this.metrics.cache.misses++;
        }
        break;
      case 'set':
        this.metrics.cache.sets++;
        break;
      case 'delete':
        this.metrics.cache.deletes++;
        break;
    }
    
    this.emit('cache_operation', { operation, hit });
  }

  /**
   * Normalize endpoint paths for grouping
   */
  normalizeEndpoint(path) {
    if (!path) return 'unknown';
    
    // Replace IDs and UUIDs with placeholders
    return path
      .replace(/\/\d+/g, '/:id')
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')
      .replace(/\/[a-f0-9]{24}/g, '/:objectid');
  }

  /**
   * Collect system metrics periodically
   */
  collectSystemMetrics() {
    const collectMetrics = () => {
      // Memory usage
      const memUsage = process.memoryUsage();
      this.metrics.system.memory_usage.push({
        timestamp: Date.now(),
        rss: memUsage.rss,
        heapTotal: memUsage.heapTotal,
        heapUsed: memUsage.heapUsed,
        external: memUsage.external
      });
      
      // Keep last 100 measurements
      if (this.metrics.system.memory_usage.length > 100) {
        this.metrics.system.memory_usage.shift();
      }
      
      // CPU usage
      const cpuUsage = process.cpuUsage();
      this.metrics.system.cpu_usage.push({
        timestamp: Date.now(),
        user: cpuUsage.user,
        system: cpuUsage.system
      });
      
      if (this.metrics.system.cpu_usage.length > 100) {
        this.metrics.system.cpu_usage.shift();
      }
      
      // Uptime
      this.metrics.system.uptime = process.uptime();
    };
    
    // Collect immediately and then every 30 seconds
    collectMetrics();
    setInterval(collectMetrics, 30000);
  }

  /**
   * Get current metrics
   */
  getMetrics() {
    const now = Date.now();
    const uptime = (now - this.startTime) / 1000;
    
    // Calculate response time percentiles
    const responseTimes = this.metrics.requests.response_times.sort((a, b) => a - b);
    const responseTimeStats = {
      count: responseTimes.length,
      min: responseTimes[0] || 0,
      max: responseTimes[responseTimes.length - 1] || 0,
      avg: responseTimes.length > 0 ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length : 0,
      p50: this.percentile(responseTimes, 0.5),
      p90: this.percentile(responseTimes, 0.9),
      p95: this.percentile(responseTimes, 0.95),
      p99: this.percentile(responseTimes, 0.99)
    };
    
    // Calculate database query time stats
    const queryTimes = this.metrics.database.query_times.sort((a, b) => a - b);
    const queryTimeStats = {
      count: queryTimes.length,
      avg: queryTimes.length > 0 ? queryTimes.reduce((a, b) => a + b, 0) / queryTimes.length : 0,
      p50: this.percentile(queryTimes, 0.5),
      p90: this.percentile(queryTimes, 0.9),
      p95: this.percentile(queryTimes, 0.95)
    };
    
    // Calculate rates (per minute)
    const requestRate = (this.metrics.requests.total / uptime) * 60;
    const errorRate = (this.metrics.errors.total / uptime) * 60;
    
    return {
      timestamp: now,
      uptime,
      requests: {
        ...this.metrics.requests,
        response_time_stats: responseTimeStats,
        rate_per_minute: requestRate
      },
      errors: {
        ...this.metrics.errors,
        rate_per_minute: errorRate,
        error_percentage: this.metrics.requests.total > 0 ? 
          (this.metrics.errors.total / this.metrics.requests.total) * 100 : 0
      },
      database: {
        ...this.metrics.database,
        query_time_stats: queryTimeStats
      },
      cache: {
        ...this.metrics.cache,
        hit_rate: this.metrics.cache.hits + this.metrics.cache.misses > 0 ?
          (this.metrics.cache.hits / (this.metrics.cache.hits + this.metrics.cache.misses)) * 100 : 0
      },
      system: {
        ...this.metrics.system,
        current_memory: process.memoryUsage(),
        load_average: os.loadavg(),
        free_memory: os.freemem(),
        total_memory: os.totalmem()
      }
    };
  }

  /**
   * Calculate percentile
   */
  percentile(arr, p) {
    if (arr.length === 0) return 0;
    const index = Math.ceil(arr.length * p) - 1;
    return arr[index] || 0;
  }

  /**
   * Reset metrics
   */
  reset() {
    this.metrics = {
      requests: {
        total: 0,
        by_method: {},
        by_status: {},
        by_endpoint: {},
        response_times: []
      },
      errors: {
        total: 0,
        by_type: {},
        by_endpoint: {}
      },
      database: {
        queries: 0,
        query_times: [],
        connections: 0,
        errors: 0
      },
      cache: {
        hits: 0,
        misses: 0,
        sets: 0,
        deletes: 0
      },
      system: {
        memory_usage: [],
        cpu_usage: [],
        uptime: 0
      }
    };
    this.startTime = Date.now();
  }
}

// Global metrics collector instance
const metricsCollector = new MetricsCollector();

/**
 * Request monitoring middleware
 */
function requestMonitoring() {
  return (req, res, next) => {
    const startTime = Date.now();
    
    // Override res.end to capture response time
    const originalEnd = res.end;
    res.end = function(...args) {
      const responseTime = Date.now() - startTime;
      metricsCollector.recordRequest(req, res, responseTime);
      originalEnd.apply(this, args);
    };
    
    next();
  };
}

/**
 * Error monitoring middleware
 */
function errorMonitoring() {
  return (error, req, res, next) => {
    metricsCollector.recordError(error, req);
    next(error);
  };
}

/**
 * Database monitoring wrapper
 */
function monitorDatabaseQuery(queryFunction) {
  return async function(...args) {
    const startTime = Date.now();
    let success = true;
    
    try {
      const result = await queryFunction.apply(this, args);
      return result;
    } catch (error) {
      success = false;
      throw error;
    } finally {
      const queryTime = Date.now() - startTime;
      metricsCollector.recordDatabaseQuery(queryTime, success);
    }
  };
}

/**
 * Cache monitoring wrapper
 */
function monitorCacheOperation(operation, cacheFunction) {
  return async function(...args) {
    try {
      const result = await cacheFunction.apply(this, args);
      
      if (operation === 'get') {
        metricsCollector.recordCacheOperation('get', result !== null && result !== undefined);
      } else {
        metricsCollector.recordCacheOperation(operation);
      }
      
      return result;
    } catch (error) {
      metricsCollector.recordCacheOperation(operation, false);
      throw error;
    }
  };
}

/**
 * Performance monitoring decorator
 */
function monitorPerformance(name) {
  return function(target, propertyKey, descriptor) {
    const originalMethod = descriptor.value;
    
    descriptor.value = async function(...args) {
      const startTime = Date.now();
      
      try {
        const result = await originalMethod.apply(this, args);
        const duration = Date.now() - startTime;
        
        metricsCollector.emit('performance', {
          name: `${target.constructor.name}.${propertyKey}`,
          duration,
          success: true
        });
        
        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        
        metricsCollector.emit('performance', {
          name: `${target.constructor.name}.${propertyKey}`,
          duration,
          success: false,
          error: error.message
        });
        
        throw error;
      }
    };
    
    return descriptor;
  };
}

/**
 * Alert thresholds
 */
const ALERT_THRESHOLDS = {
  response_time_p95: 2000, // 2 seconds
  error_rate: 5, // 5%
  memory_usage: 85, // 85% of available memory
  database_query_time_p95: 1000, // 1 second
  cache_hit_rate: 80 // 80%
};

/**
 * Check for alerts
 */
function checkAlerts() {
  const metrics = metricsCollector.getMetrics();
  const alerts = [];
  
  // Response time alert
  if (metrics.requests.response_time_stats.p95 > ALERT_THRESHOLDS.response_time_p95) {
    alerts.push({
      type: 'high_response_time',
      severity: 'warning',
      message: `95th percentile response time is ${metrics.requests.response_time_stats.p95}ms`,
      threshold: ALERT_THRESHOLDS.response_time_p95,
      current: metrics.requests.response_time_stats.p95
    });
  }
  
  // Error rate alert
  if (metrics.errors.error_percentage > ALERT_THRESHOLDS.error_rate) {
    alerts.push({
      type: 'high_error_rate',
      severity: 'critical',
      message: `Error rate is ${metrics.errors.error_percentage.toFixed(2)}%`,
      threshold: ALERT_THRESHOLDS.error_rate,
      current: metrics.errors.error_percentage
    });
  }
  
  // Memory usage alert
  const memoryUsagePercent = (metrics.system.current_memory.heapUsed / metrics.system.current_memory.heapTotal) * 100;
  if (memoryUsagePercent > ALERT_THRESHOLDS.memory_usage) {
    alerts.push({
      type: 'high_memory_usage',
      severity: 'warning',
      message: `Memory usage is ${memoryUsagePercent.toFixed(1)}%`,
      threshold: ALERT_THRESHOLDS.memory_usage,
      current: memoryUsagePercent
    });
  }
  
  // Database query time alert
  if (metrics.database.query_time_stats.p95 > ALERT_THRESHOLDS.database_query_time_p95) {
    alerts.push({
      type: 'slow_database_queries',
      severity: 'warning',
      message: `95th percentile database query time is ${metrics.database.query_time_stats.p95}ms`,
      threshold: ALERT_THRESHOLDS.database_query_time_p95,
      current: metrics.database.query_time_stats.p95
    });
  }
  
  // Cache hit rate alert
  if (metrics.cache.hit_rate < ALERT_THRESHOLDS.cache_hit_rate) {
    alerts.push({
      type: 'low_cache_hit_rate',
      severity: 'info',
      message: `Cache hit rate is ${metrics.cache.hit_rate.toFixed(1)}%`,
      threshold: ALERT_THRESHOLDS.cache_hit_rate,
      current: metrics.cache.hit_rate
    });
  }
  
  return alerts;
}

/**
 * Metrics endpoint middleware
 */
function metricsEndpoint() {
  return (req, res) => {
    const metrics = metricsCollector.getMetrics();
    const alerts = checkAlerts();
    
    res.json({
      success: true,
      data: {
        metrics,
        alerts,
        thresholds: ALERT_THRESHOLDS
      }
    });
  };
}

module.exports = {
  MetricsCollector,
  metricsCollector,
  requestMonitoring,
  errorMonitoring,
  monitorDatabaseQuery,
  monitorCacheOperation,
  monitorPerformance,
  checkAlerts,
  metricsEndpoint,
  ALERT_THRESHOLDS
};