const Joi = require('joi');

/**
 * Base Controller Class
 * Provides standardized request/response handling for all controllers
 */
class BaseController {
  constructor(logger, config) {
    this.logger = logger;
    this.config = config;
  }

  /**
   * Handle HTTP request with standardized error handling and response formatting
   */
  async handleRequest(req, res, next, handler) {
    const startTime = Date.now();
    const requestId = req.id || this.generateRequestId();
    
    try {
      // Add request context
      req.requestId = requestId;
      req.startTime = startTime;
      
      // Log request
      this.logRequest(req);
      
      // Execute handler
      const result = await handler(req, res, next);
      
      // Format and send response if not already sent
      if (!res.headersSent && result !== undefined) {
        this.sendResponse(res, result, requestId, startTime);
      }
      
    } catch (error) {
      this.handleError(error, req, res, next);
    }
  }

  /**
   * Validate request input against Joi schema
   */
  validateInput(schema, data, options = {}) {
    const validationOptions = {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true,
      ...options
    };

    const { error, value } = schema.validate(data, validationOptions);
    
    if (error) {
      const ValidationError = require('../../utils/errors/ValidationError');
      const details = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));
      
      throw new ValidationError('Validation failed', details);
    }
    
    return value;
  }

  /**
   * Validate request body
   */
  validateBody(req, schema, options = {}) {
    return this.validateInput(schema, req.body, options);
  }

  /**
   * Validate request query parameters
   */
  validateQuery(req, schema, options = {}) {
    return this.validateInput(schema, req.query, options);
  }

  /**
   * Validate request parameters
   */
  validateParams(req, schema, options = {}) {
    return this.validateInput(schema, req.params, options);
  }

  /**
   * Format successful response
   */
  formatResponse(data, meta = {}) {
    const response = {
      success: true,
      data,
      meta: {
        timestamp: new Date().toISOString(),
        ...meta
      }
    };

    return response;
  }

  /**
   * Format error response
   */
  formatErrorResponse(error, requestId = null) {
    const response = {
      success: false,
      error: {
        message: error.message || 'An error occurred',
        code: error.code || 'INTERNAL_ERROR',
        ...(error.details && { details: error.details }),
        ...(requestId && { requestId })
      },
      meta: {
        timestamp: new Date().toISOString()
      }
    };

    return response;
  }

  /**
   * Send successful response
   */
  sendResponse(res, data, requestId = null, startTime = null) {
    let response;
    
    // Check if data is already a formatted response
    if (data && typeof data === 'object' && data.hasOwnProperty('success')) {
      // Data is already formatted, just add processing metadata
      response = { ...data };
      if (startTime) {
        response.meta = { ...response.meta, processingTime: `${Date.now() - startTime}ms` };
      }
      if (requestId) {
        response.meta = { ...response.meta, requestId };
      }
    } else {
      // Data needs formatting
      const meta = {};
      
      if (startTime) {
        meta.processingTime = `${Date.now() - startTime}ms`;
      }
      
      if (requestId) {
        meta.requestId = requestId;
      }

      response = this.formatResponse(data, meta);
    }
    
    // Set appropriate status code
    const statusCode = this.getSuccessStatusCode(data);
    res.status(statusCode).json(response);
    
    // Log response
    this.logResponse(res, response, startTime);
  }

  /**
   * Send error response
   */
  sendErrorResponse(res, error, requestId = null) {
    const statusCode = this.getErrorStatusCode(error);
    const response = this.formatErrorResponse(error, requestId);
    
    res.status(statusCode).json(response);
  }

  /**
   * Handle errors with proper logging and response
   */
  handleError(error, req, res, next) {
    const requestId = req.requestId;
    
    // Log error with context
    this.logError(error, req);
    
    // Send error response if not already sent
    if (!res.headersSent) {
      this.sendErrorResponse(res, error, requestId);
    }
    
    // Call next middleware if available
    if (next && typeof next === 'function') {
      next(error);
    }
  }

  /**
   * Get appropriate success status code
   */
  getSuccessStatusCode(data) {
    if (data === null || data === undefined) {
      return 204; // No Content
    }
    
    if (Array.isArray(data) && data.length === 0) {
      return 200; // OK (empty array)
    }
    
    return 200; // OK
  }

  /**
   * Get appropriate error status code
   */
  getErrorStatusCode(error) {
    if (error.statusCode) {
      return error.statusCode;
    }
    
    // Map error types to status codes
    const errorTypeMap = {
      'ValidationError': 400,
      'NotFoundError': 404,
      'UnauthorizedError': 401,
      'ForbiddenError': 403,
      'ConflictError': 409,
      'DatabaseError': 500
    };
    
    return errorTypeMap[error.constructor.name] || 500;
  }

  /**
   * Log incoming request
   */
  logRequest(req) {
    this.logger.info('Incoming request', {
      requestId: req.requestId,
      method: req.method,
      url: req.url,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      userId: req.user?.id,
      ...(req.body && Object.keys(req.body).length > 0 && { 
        bodyKeys: Object.keys(req.body) 
      })
    });
  }

  /**
   * Log outgoing response
   */
  logResponse(res, response, startTime) {
    const processingTime = startTime ? Date.now() - startTime : null;
    
    this.logger.info('Outgoing response', {
      statusCode: res.statusCode,
      success: response.success,
      ...(processingTime && { processingTime: `${processingTime}ms` }),
      ...(response.meta?.requestId && { requestId: response.meta.requestId })
    });
  }

  /**
   * Log error with context
   */
  logError(error, req) {
    this.logger.error('Request error', {
      error: error.message,
      stack: error.stack,
      requestId: req.requestId,
      method: req.method,
      url: req.url,
      userId: req.user?.id,
      errorType: error.constructor.name,
      ...(error.code && { errorCode: error.code }),
      ...(error.details && { errorDetails: error.details })
    });
  }

  /**
   * Generate unique request ID
   */
  generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Extract pagination parameters from query
   */
  getPaginationParams(query, defaults = {}) {
    const page = Math.max(1, parseInt(query.page) || defaults.page || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit) || defaults.limit || 20));
    const offset = (page - 1) * limit;
    
    return { page, limit, offset };
  }

  /**
   * Extract sorting parameters from query
   */
  getSortParams(query, allowedFields = [], defaultSort = {}) {
    const sortBy = query.sortBy || defaultSort.field || 'id';
    const sortOrder = (query.sortOrder || defaultSort.order || 'asc').toLowerCase();
    
    // Validate sort field
    if (allowedFields.length > 0 && !allowedFields.includes(sortBy)) {
      const ValidationError = require('../../utils/errors/ValidationError');
      throw new ValidationError(`Invalid sort field: ${sortBy}. Allowed fields: ${allowedFields.join(', ')}`);
    }
    
    // Validate sort order
    if (!['asc', 'desc'].includes(sortOrder)) {
      const ValidationError = require('../../utils/errors/ValidationError');
      throw new ValidationError('Sort order must be "asc" or "desc"');
    }
    
    return { sortBy, sortOrder };
  }

  /**
   * Extract filter parameters from query
   */
  getFilterParams(query, allowedFilters = []) {
    const filters = {};
    
    for (const [key, value] of Object.entries(query)) {
      if (allowedFilters.includes(key) && value !== undefined && value !== '') {
        filters[key] = value;
      }
    }
    
    return filters;
  }

  /**
   * Create paginated response metadata
   */
  createPaginationMeta(totalCount, page, limit) {
    const totalPages = Math.ceil(totalCount / limit);
    
    return {
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1
      }
    };
  }

  /**
   * Async wrapper for route handlers
   */
  asyncHandler(handler) {
    return (req, res, next) => {
      return this.handleRequest(req, res, next, handler);
    };
  }

  /**
   * Create validation schemas for common patterns
   */
  static createIdSchema() {
    return Joi.object({
      id: Joi.alternatives().try(
        Joi.number().integer().positive(),
        Joi.string().uuid()
      ).required()
    });
  }

  static createPaginationSchema() {
    return Joi.object({
      page: Joi.number().integer().min(1).default(1),
      limit: Joi.number().integer().min(1).max(100).default(20),
      sortBy: Joi.string().optional(),
      sortOrder: Joi.string().valid('asc', 'desc').default('asc')
    });
  }

  static createSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      ...this.createPaginationSchema().describe().keys
    });
  }
}

module.exports = BaseController;