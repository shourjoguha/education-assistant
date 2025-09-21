const fs = require('fs');
const path = require('path');

/**
 * Logger Utility Class
 * Provides structured logging with different levels and outputs
 */
class Logger {
  constructor(config = null) {
    this.config = config;
    this.logLevels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3,
      trace: 4
    };
    
    this.currentLevel = this.getLogLevel();
    this.logDir = this.getLogDirectory();
    this.correlationId = null;
    
    this.ensureLogDirectory();
  }

  /**
   * Get log level from configuration
   */
  getLogLevel() {
    if (this.config) {
      return this.config.get('logging.level', 'info');
    }
    
    return process.env.LOG_LEVEL || 'info';
  }

  /**
   * Get log directory from configuration
   */
  getLogDirectory() {
    if (this.config) {
      return this.config.get('logging.directory', './logs');
    }
    
    return process.env.LOG_DIR || './logs';
  }

  /**
   * Ensure log directory exists
   */
  ensureLogDirectory() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  /**
   * Set correlation ID for request tracking
   */
  setCorrelationId(id) {
    this.correlationId = id;
    return this;
  }

  /**
   * Create child logger with correlation ID
   */
  child(correlationId) {
    const childLogger = new Logger(this.config);
    childLogger.setCorrelationId(correlationId);
    return childLogger;
  }

  /**
   * Check if log level should be logged
   */
  shouldLog(level) {
    return this.logLevels[level] <= this.logLevels[this.currentLevel];
  }

  /**
   * Format log message
   */
  formatMessage(level, message, meta = {}) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: level.toUpperCase(),
      message,
      ...(this.correlationId && { correlationId: this.correlationId }),
      ...(meta && Object.keys(meta).length > 0 && { meta }),
      pid: process.pid,
      hostname: require('os').hostname()
    };

    return logEntry;
  }

  /**
   * Write log to console
   */
  writeToConsole(logEntry) {
    const { level, timestamp, message, correlationId, meta } = logEntry;
    
    // Color coding for console output
    const colors = {
      ERROR: '\x1b[31m', // Red
      WARN: '\x1b[33m',  // Yellow
      INFO: '\x1b[36m',  // Cyan
      DEBUG: '\x1b[35m', // Magenta
      TRACE: '\x1b[37m'  // White
    };
    
    const reset = '\x1b[0m';
    const color = colors[level] || '';
    
    let output = `${color}[${timestamp}] ${level}${reset}: ${message}`;
    
    if (correlationId) {
      output += ` (${correlationId})`;
    }
    
    if (meta && Object.keys(meta).length > 0) {
      output += `\n${JSON.stringify(meta, null, 2)}`;
    }
    
    // Use appropriate console method
    const consoleMethod = level === 'ERROR' ? 'error' : 
                         level === 'WARN' ? 'warn' : 'log';
    
    console[consoleMethod](output);
  }

  /**
   * Write log to file
   */
  async writeToFile(logEntry) {
    try {
      const { level } = logEntry;
      const date = new Date().toISOString().split('T')[0];
      
      // Separate files for different log levels
      const fileName = level === 'ERROR' ? 
        `error-${date}.log` : 
        `app-${date}.log`;
      
      const filePath = path.join(this.logDir, fileName);
      const logLine = JSON.stringify(logEntry) + '\n';
      
      await fs.promises.appendFile(filePath, logLine);
    } catch (error) {
      // Fallback to console if file writing fails
      console.error('Failed to write to log file:', error);
      this.writeToConsole(logEntry);
    }
  }

  /**
   * Log message with specified level
   */
  log(level, message, meta = {}) {
    if (!this.shouldLog(level)) {
      return;
    }

    const logEntry = this.formatMessage(level, message, meta);
    
    // Always write to console in development
    if (process.env.NODE_ENV !== 'production') {
      this.writeToConsole(logEntry);
    }
    
    // Write to file in production or if configured
    if (process.env.NODE_ENV === 'production' || process.env.LOG_TO_FILE === 'true') {
      this.writeToFile(logEntry);
    }
  }

  /**
   * Error level logging
   */
  error(message, meta = {}) {
    // Handle Error objects
    if (message instanceof Error) {
      meta = {
        ...meta,
        stack: message.stack,
        name: message.name
      };
      message = message.message;
    }
    
    this.log('error', message, meta);
  }

  /**
   * Warning level logging
   */
  warn(message, meta = {}) {
    this.log('warn', message, meta);
  }

  /**
   * Info level logging
   */
  info(message, meta = {}) {
    this.log('info', message, meta);
  }

  /**
   * Debug level logging
   */
  debug(message, meta = {}) {
    this.log('debug', message, meta);
  }

  /**
   * Trace level logging
   */
  trace(message, meta = {}) {
    this.log('trace', message, meta);
  }

  /**
   * Log HTTP request
   */
  logRequest(req, res = null) {
    const meta = {
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      ...(req.user && { userId: req.user.id }),
      ...(res && { statusCode: res.statusCode })
    };

    this.info('HTTP Request', meta);
  }

  /**
   * Log HTTP response
   */
  logResponse(req, res, responseTime = null) {
    const meta = {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      ...(responseTime && { responseTime: `${responseTime}ms` }),
      ...(req.user && { userId: req.user.id })
    };

    const level = res.statusCode >= 400 ? 'warn' : 'info';
    this.log(level, 'HTTP Response', meta);
  }

  /**
   * Log database query
   */
  logQuery(query, params = [], duration = null) {
    const meta = {
      query: query.substring(0, 200), // Truncate long queries
      paramCount: params.length,
      ...(duration && { duration: `${duration}ms` })
    };

    this.debug('Database Query', meta);
  }

  /**
   * Log performance metrics
   */
  logPerformance(operation, duration, meta = {}) {
    this.info('Performance Metric', {
      operation,
      duration: `${duration}ms`,
      ...meta
    });
  }

  /**
   * Log security events
   */
  logSecurity(event, details = {}) {
    this.warn('Security Event', {
      event,
      ...details,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Create structured log for audit trail
   */
  audit(action, resource, userId = null, details = {}) {
    this.info('Audit Log', {
      action,
      resource,
      ...(userId && { userId }),
      ...details,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Log application startup
   */
  logStartup(appName, version, port) {
    this.info('Application Started', {
      appName,
      version,
      port,
      nodeVersion: process.version,
      environment: process.env.NODE_ENV || 'development',
      pid: process.pid
    });
  }

  /**
   * Log application shutdown
   */
  logShutdown(reason = 'Unknown') {
    this.info('Application Shutdown', {
      reason,
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Create timer for measuring operation duration
   */
  timer(label) {
    const startTime = Date.now();
    
    return {
      end: (meta = {}) => {
        const duration = Date.now() - startTime;
        this.logPerformance(label, duration, meta);
        return duration;
      }
    };
  }

  /**
   * Flush logs (useful for testing)
   */
  async flush() {
    // In a real implementation, this would ensure all async log writes are complete
    return Promise.resolve();
  }
}

module.exports = Logger;