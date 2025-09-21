const { v4: uuidv4 } = require('uuid');

/**
 * Request Logging Middleware
 * Logs HTTP requests with correlation IDs and performance metrics
 */
class RequestLogger {
  constructor(logger, options = {}) {
    this.logger = logger;
    this.options = {
      includeBody: false,
      includeQuery: true,
      includeHeaders: false,
      maxBodySize: 1024,
      sensitiveHeaders: ['authorization', 'cookie', 'x-api-key'],
      sensitiveBodyFields: ['password', 'token', 'secret'],
      ...options
    };
  }

  /**
   * Create request logging middleware
   */
  middleware() {
    return (req, res, next) => {
      // Generate correlation ID
      const correlationId = this.generateCorrelationId();
      req.id = correlationId;
      req.requestId = correlationId;
      req.startTime = Date.now();

      // Create child logger with correlation ID
      req.logger = this.logger.child(correlationId);

      // Add correlation ID to response headers
      res.set('X-Correlation-ID', correlationId);

      // Log incoming request
      this.logIncomingRequest(req);

      // Capture response data
      const originalSend = res.send;
      const originalJson = res.json;
      let responseBody = null;

      res.send = function(body) {
        responseBody = body;
        return originalSend.call(this, body);
      };

      res.json = function(obj) {
        responseBody = obj;
        return originalJson.call(this, obj);
      };

      // Log response when finished
      res.on('finish', () => {
        this.logOutgoingResponse(req, res, responseBody);
      });

      // Log response on close (for aborted requests)
      res.on('close', () => {
        if (!res.headersSent) {
          req.logger.warn('Request aborted', {
            method: req.method,
            url: req.url,
            duration: `${Date.now() - req.startTime}ms`
          });
        }
      });

      next();
    };
  }

  /**
   * Log incoming HTTP request
   */
  logIncomingRequest(req) {
    const requestData = {
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: this.getClientIP(req),
      contentType: req.get('Content-Type'),
      contentLength: req.get('Content-Length'),
      ...(req.user && { userId: req.user.id })
    };

    // Include query parameters if enabled
    if (this.options.includeQuery && Object.keys(req.query).length > 0) {
      requestData.query = req.query;
    }

    // Include headers if enabled
    if (this.options.includeHeaders) {
      requestData.headers = this.sanitizeHeaders(req.headers);
    }

    // Include body if enabled and present
    if (this.options.includeBody && req.body) {
      requestData.body = this.sanitizeBody(req.body);
    }

    req.logger.info('Incoming request', requestData);
  }

  /**
   * Log outgoing HTTP response
   */
  logOutgoingResponse(req, res, responseBody) {
    const duration = Date.now() - req.startTime;
    const responseData = {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      contentLength: res.get('Content-Length'),
      ...(req.user && { userId: req.user.id })
    };

    // Include response body for errors or if explicitly enabled
    if (this.shouldIncludeResponseBody(res, responseBody)) {
      responseData.responseBody = this.truncateResponseBody(responseBody);
    }

    // Determine log level based on status code
    const logLevel = this.getResponseLogLevel(res.statusCode);
    
    req.logger[logLevel]('Outgoing response', responseData);

    // Log performance warning for slow requests
    if (duration > 5000) { // 5 seconds
      req.logger.warn('Slow request detected', {
        method: req.method,
        url: req.url,
        duration: `${duration}ms`,
        statusCode: res.statusCode
      });
    }
  }

  /**
   * Get client IP address
   */
  getClientIP(req) {
    return req.ip || 
           req.connection?.remoteAddress || 
           req.socket?.remoteAddress ||
           req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
           'unknown';
  }

  /**
   * Sanitize headers by removing sensitive information
   */
  sanitizeHeaders(headers) {
    const sanitized = { ...headers };
    
    for (const sensitiveHeader of this.options.sensitiveHeaders) {
      if (sanitized[sensitiveHeader]) {
        sanitized[sensitiveHeader] = '[REDACTED]';
      }
    }
    
    return sanitized;
  }

  /**
   * Sanitize request body by removing sensitive fields
   */
  sanitizeBody(body) {
    if (!body || typeof body !== 'object') {
      return this.truncateBody(body);
    }

    const sanitized = { ...body };
    
    for (const sensitiveField of this.options.sensitiveBodyFields) {
      if (sanitized[sensitiveField]) {
        sanitized[sensitiveField] = '[REDACTED]';
      }
    }
    
    return this.truncateBody(sanitized);
  }

  /**
   * Truncate body if it exceeds maximum size
   */
  truncateBody(body) {
    const bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
    
    if (bodyStr.length > this.options.maxBodySize) {
      return bodyStr.substring(0, this.options.maxBodySize) + '... [TRUNCATED]';
    }
    
    return body;
  }

  /**
   * Determine if response body should be included in logs
   */
  shouldIncludeResponseBody(res, responseBody) {
    // Always include for error responses
    if (res.statusCode >= 400) {
      return true;
    }
    
    // Include if explicitly enabled and body is small
    if (this.options.includeBody && responseBody) {
      const bodySize = JSON.stringify(responseBody).length;
      return bodySize <= this.options.maxBodySize;
    }
    
    return false;
  }

  /**
   * Truncate response body for logging
   */
  truncateResponseBody(responseBody) {
    if (!responseBody) {
      return null;
    }
    
    const bodyStr = typeof responseBody === 'string' ? 
      responseBody : 
      JSON.stringify(responseBody);
    
    if (bodyStr.length > this.options.maxBodySize) {
      return bodyStr.substring(0, this.options.maxBodySize) + '... [TRUNCATED]';
    }
    
    return responseBody;
  }

  /**
   * Get appropriate log level for response status code
   */
  getResponseLogLevel(statusCode) {
    if (statusCode >= 500) {
      return 'error';
    } else if (statusCode >= 400) {
      return 'warn';
    } else if (statusCode >= 300) {
      return 'info';
    } else {
      return 'info';
    }
  }

  /**
   * Generate correlation ID
   */
  generateCorrelationId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Create request logger middleware with options
   */
  static create(logger, options = {}) {
    const requestLogger = new RequestLogger(logger, options);
    return requestLogger.middleware();
  }

  /**
   * Create development-friendly request logger
   */
  static createDevelopment(logger) {
    return this.create(logger, {
      includeBody: true,
      includeQuery: true,
      includeHeaders: false,
      maxBodySize: 2048
    });
  }

  /**
   * Create production-optimized request logger
   */
  static createProduction(logger) {
    return this.create(logger, {
      includeBody: false,
      includeQuery: false,
      includeHeaders: false,
      maxBodySize: 512
    });
  }
}

// Install uuid package if not already installed
try {
  require('uuid');
} catch (error) {
  // Fallback UUID generation if uuid package is not available
  RequestLogger.prototype.generateCorrelationId = function() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };
}

module.exports = RequestLogger;