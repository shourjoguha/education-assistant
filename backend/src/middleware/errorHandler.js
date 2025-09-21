const { 
  AppError, 
  ValidationError, 
  NotFoundError, 
  DatabaseError, 
  UnauthorizedError, 
  ForbiddenError, 
  ConflictError,
  isAppError 
} = require('../utils/errors');

/**
 * Centralized Error Handling Middleware
 * Handles all application errors and formats responses consistently
 */
class ErrorHandler {
  constructor(logger) {
    this.logger = logger;
  }

  /**
   * Main error handling middleware
   */
  handle() {
    return (error, req, res, next) => {
      // Set correlation ID for logging
      const correlationId = req.id || req.requestId || this.generateCorrelationId();
      const childLogger = this.logger.child(correlationId);

      try {
        // Log the error with appropriate level
        this.logError(error, req, childLogger);

        // Handle different error types
        const errorResponse = this.formatErrorResponse(error, correlationId);
        const statusCode = this.getStatusCode(error);

        // Set security headers for error responses
        this.setSecurityHeaders(res);

        // Send error response
        res.status(statusCode).json(errorResponse);

      } catch (handlingError) {
        // Fallback error handling
        childLogger.error('Error in error handler:', handlingError);
        this.sendFallbackError(res, correlationId);
      }
    };
  }

  /**
   * Log error with appropriate level and context
   */
  logError(error, req, logger) {
    const errorContext = {
      url: req.url,
      method: req.method,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      userId: req.user?.id,
      body: this.sanitizeRequestBody(req.body),
      query: req.query,
      params: req.params,
      errorType: error.constructor.name,
      ...(error.code && { errorCode: error.code }),
      ...(error.statusCode && { statusCode: error.statusCode })
    };

    // Use error's preferred log level if available
    const logLevel = error.getLogLevel ? error.getLogLevel() : 'error';
    
    if (error.shouldLog && !error.shouldLog()) {
      logger.debug('Request error (not logged):', {
        message: error.message,
        ...errorContext
      });
    } else {
      logger[logLevel]('Request error:', {
        message: error.message,
        stack: error.stack,
        ...errorContext
      });
    }
  }

  /**
   * Format error response for client
   */
  formatErrorResponse(error, correlationId) {
    const baseResponse = {
      success: false,
      error: {
        message: this.getUserMessage(error),
        code: this.getErrorCode(error),
        correlationId
      },
      meta: {
        timestamp: new Date().toISOString()
      }
    };

    // Add additional details for specific error types
    if (error instanceof ValidationError) {
      baseResponse.error.details = error.getValidationErrors();
    }

    // Add debug information in development
    if (process.env.NODE_ENV === 'development') {
      baseResponse.debug = {
        originalMessage: error.message,
        stack: error.stack,
        type: error.constructor.name
      };
    }

    return baseResponse;
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage(error) {
    // Use custom user message if available
    if (error.getUserMessage && typeof error.getUserMessage === 'function') {
      return error.getUserMessage();
    }

    // Use message for known error types
    if (isAppError(error)) {
      return error.message;
    }

    // Handle common Node.js errors
    if (error.code === 'ENOENT') {
      return 'Requested file or resource not found';
    }

    if (error.code === 'EACCES') {
      return 'Permission denied';
    }

    if (error.name === 'SyntaxError') {
      return 'Invalid request format';
    }

    if (error.name === 'CastError') {
      return 'Invalid data format';
    }

    // Generic message for unknown errors
    return 'An unexpected error occurred';
  }

  /**
   * Get error code for response
   */
  getErrorCode(error) {
    if (error.code) {
      return error.code;
    }

    // Map common error types to codes
    const errorCodeMap = {
      'ValidationError': 'VALIDATION_ERROR',
      'NotFoundError': 'NOT_FOUND',
      'UnauthorizedError': 'UNAUTHORIZED',
      'ForbiddenError': 'FORBIDDEN',
      'ConflictError': 'CONFLICT',
      'DatabaseError': 'DATABASE_ERROR',
      'SyntaxError': 'INVALID_JSON',
      'CastError': 'INVALID_DATA_TYPE'
    };

    return errorCodeMap[error.constructor.name] || 'INTERNAL_ERROR';
  }

  /**
   * Get HTTP status code for error
   */
  getStatusCode(error) {
    // Use explicit status code if available
    if (error.statusCode) {
      return error.statusCode;
    }

    // Map error types to status codes
    const statusCodeMap = {
      'ValidationError': 400,
      'NotFoundError': 404,
      'UnauthorizedError': 401,
      'ForbiddenError': 403,
      'ConflictError': 409,
      'DatabaseError': 500,
      'SyntaxError': 400,
      'CastError': 400
    };

    return statusCodeMap[error.constructor.name] || 500;
  }

  /**
   * Set security headers for error responses
   */
  setSecurityHeaders(res) {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-XSS-Protection': '1; mode=block'
    });
  }

  /**
   * Send fallback error response when error handling fails
   */
  sendFallbackError(res, correlationId) {
    const fallbackResponse = {
      success: false,
      error: {
        message: 'An unexpected error occurred',
        code: 'INTERNAL_ERROR',
        correlationId
      },
      meta: {
        timestamp: new Date().toISOString()
      }
    };

    res.status(500).json(fallbackResponse);
  }

  /**
   * Sanitize request body for logging (remove sensitive data)
   */
  sanitizeRequestBody(body) {
    if (!body || typeof body !== 'object') {
      return body;
    }

    const sensitiveFields = [
      'password', 'token', 'secret', 'key', 'auth',
      'authorization', 'credential', 'private'
    ];

    const sanitized = { ...body };

    for (const field of sensitiveFields) {
      if (sanitized[field]) {
        sanitized[field] = '[REDACTED]';
      }
    }

    return sanitized;
  }

  /**
   * Generate correlation ID for error tracking
   */
  generateCorrelationId() {
    return `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Handle 404 errors (route not found)
   */
  handleNotFound() {
    return (req, res, next) => {
      const error = NotFoundError.forRoute(req.path, req.method);
      next(error);
    };
  }

  /**
   * Handle async route errors
   */
  asyncHandler(fn) {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }

  /**
   * Create error handler middleware with logger
   */
  static create(logger) {
    const handler = new ErrorHandler(logger);
    return {
      handle: handler.handle.bind(handler),
      handleNotFound: handler.handleNotFound.bind(handler),
      asyncHandler: handler.asyncHandler.bind(handler)
    };
  }
}

module.exports = ErrorHandler;