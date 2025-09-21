const Joi = require('joi');
const { ValidationError } = require('../utils/errors');

/**
 * Validation Middleware
 * Provides request validation using Joi schemas
 */
class ValidationMiddleware {
  constructor(logger) {
    this.logger = logger;
  }

  /**
   * Validate request body
   */
  validateBody(schema, options = {}) {
    return (req, res, next) => {
      try {
        const validationOptions = {
          abortEarly: false,
          allowUnknown: false,
          stripUnknown: true,
          ...options
        };

        const { error, value } = schema.validate(req.body, validationOptions);
        
        if (error) {
          const details = this.formatValidationErrors(error.details);
          throw new ValidationError('Request body validation failed', details);
        }
        
        req.body = value;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  /**
   * Validate request query parameters
   */
  validateQuery(schema, options = {}) {
    return (req, res, next) => {
      try {
        const validationOptions = {
          abortEarly: false,
          allowUnknown: true, // Allow unknown query params by default
          stripUnknown: false,
          ...options
        };

        const { error, value } = schema.validate(req.query, validationOptions);
        
        if (error) {
          const details = this.formatValidationErrors(error.details);
          throw new ValidationError('Query parameters validation failed', details);
        }
        
        req.query = value;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  /**
   * Validate request parameters
   */
  validateParams(schema, options = {}) {
    return (req, res, next) => {
      try {
        const validationOptions = {
          abortEarly: false,
          allowUnknown: false,
          stripUnknown: true,
          ...options
        };

        const { error, value } = schema.validate(req.params, validationOptions);
        
        if (error) {
          const details = this.formatValidationErrors(error.details);
          throw new ValidationError('URL parameters validation failed', details);
        }
        
        req.params = value;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  /**
   * Validate request headers
   */
  validateHeaders(schema, options = {}) {
    return (req, res, next) => {
      try {
        const validationOptions = {
          abortEarly: false,
          allowUnknown: true, // Allow unknown headers
          stripUnknown: false,
          ...options
        };

        const { error, value } = schema.validate(req.headers, validationOptions);
        
        if (error) {
          const details = this.formatValidationErrors(error.details);
          throw new ValidationError('Request headers validation failed', details);
        }
        
        // Don't modify headers, just validate
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  /**
   * Validate multiple parts of request
   */
  validateRequest(schemas, options = {}) {
    return (req, res, next) => {
      try {
        const errors = [];

        // Validate body if schema provided
        if (schemas.body) {
          const { error } = schemas.body.validate(req.body, {
            abortEarly: false,
            allowUnknown: false,
            stripUnknown: true,
            ...options.body
          });
          
          if (error) {
            errors.push(...error.details.map(detail => ({
              ...this.formatValidationError(detail),
              location: 'body'
            })));
          }
        }

        // Validate query if schema provided
        if (schemas.query) {
          const { error } = schemas.query.validate(req.query, {
            abortEarly: false,
            allowUnknown: true,
            stripUnknown: false,
            ...options.query
          });
          
          if (error) {
            errors.push(...error.details.map(detail => ({
              ...this.formatValidationError(detail),
              location: 'query'
            })));
          }
        }

        // Validate params if schema provided
        if (schemas.params) {
          const { error } = schemas.params.validate(req.params, {
            abortEarly: false,
            allowUnknown: false,
            stripUnknown: true,
            ...options.params
          });
          
          if (error) {
            errors.push(...error.details.map(detail => ({
              ...this.formatValidationError(detail),
              location: 'params'
            })));
          }
        }

        // Validate headers if schema provided
        if (schemas.headers) {
          const { error } = schemas.headers.validate(req.headers, {
            abortEarly: false,
            allowUnknown: true,
            stripUnknown: false,
            ...options.headers
          });
          
          if (error) {
            errors.push(...error.details.map(detail => ({
              ...this.formatValidationError(detail),
              location: 'headers'
            })));
          }
        }

        if (errors.length > 0) {
          throw new ValidationError('Request validation failed', errors);
        }

        next();
      } catch (err) {
        next(err);
      }
    };
  }

  /**
   * Format validation errors for consistent response
   */
  formatValidationErrors(details) {
    return details.map(detail => this.formatValidationError(detail));
  }

  /**
   * Format single validation error
   */
  formatValidationError(detail) {
    return {
      field: detail.path.join('.'),
      message: detail.message,
      value: detail.context?.value,
      type: detail.type,
      ...(detail.context?.limit && { limit: detail.context.limit })
    };
  }

  /**
   * Create common validation schemas
   */
  static createCommonSchemas() {
    return {
      // ID parameter validation
      id: Joi.object({
        id: Joi.alternatives().try(
          Joi.number().integer().positive(),
          Joi.string().uuid(),
          Joi.string().pattern(/^[a-zA-Z0-9_-]+$/)
        ).required()
      }),

      // Pagination validation
      pagination: Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(20),
        sortBy: Joi.string().optional(),
        sortOrder: Joi.string().valid('asc', 'desc').default('asc')
      }),

      // Search validation
      search: Joi.object({
        q: Joi.string().min(1).max(500).required(),
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(20)
      }),

      // Date range validation
      dateRange: Joi.object({
        startDate: Joi.date().iso(),
        endDate: Joi.date().iso().min(Joi.ref('startDate'))
      }),

      // File upload validation
      fileUpload: Joi.object({
        filename: Joi.string().required(),
        mimetype: Joi.string().valid(
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          'text/markdown'
        ).required(),
        size: Joi.number().max(10 * 1024 * 1024) // 10MB max
      })
    };
  }

  /**
   * Create topic-specific validation schemas
   */
  static createTopicSchemas() {
    return {
      createTopic: Joi.object({
        name: Joi.string().min(1).max(255).required(),
        description: Joi.string().max(1000).optional(),
        category: Joi.string().min(1).max(100).required(),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        prerequisites: Joi.array().items(Joi.number().integer().positive()).optional(),
        tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
      }),

      updateTopic: Joi.object({
        name: Joi.string().min(1).max(255).optional(),
        description: Joi.string().max(1000).optional(),
        category: Joi.string().min(1).max(100).optional(),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        prerequisites: Joi.array().items(Joi.number().integer().positive()).optional(),
        tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
      }),

      topicRelationship: Joi.object({
        sourceTopicId: Joi.number().integer().positive().required(),
        targetTopicId: Joi.number().integer().positive().required(),
        relationshipType: Joi.string().valid(
          'prerequisite', 'related', 'similar', 'subtopic', 'parent'
        ).required(),
        strength: Joi.number().min(0).max(1).default(0.5),
        confidence: Joi.number().min(0).max(1).default(0.5)
      })
    };
  }

  /**
   * Create content-specific validation schemas
   */
  static createContentSchemas() {
    return {
      createContent: Joi.object({
        url: Joi.string().uri().required(),
        title: Joi.string().min(1).max(500).required(),
        description: Joi.string().max(2000).optional(),
        contentType: Joi.string().valid(
          'article', 'video', 'document', 'course', 'tutorial', 'book'
        ).required(),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        language: Joi.string().length(2).default('en'),
        tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
        topicIds: Joi.array().items(Joi.number().integer().positive()).optional()
      }),

      updateContent: Joi.object({
        title: Joi.string().min(1).max(500).optional(),
        description: Joi.string().max(2000).optional(),
        contentType: Joi.string().valid(
          'article', 'video', 'document', 'course', 'tutorial', 'book'
        ).optional(),
        difficulty: Joi.number().integer().min(1).max(5).optional(),
        language: Joi.string().length(2).optional(),
        tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
        topicIds: Joi.array().items(Joi.number().integer().positive()).optional()
      }),

      scrapeContent: Joi.object({
        urls: Joi.array().items(Joi.string().uri()).min(1).max(10).required(),
        options: Joi.object({
          depth: Joi.number().integer().min(1).max(3).default(1),
          followLinks: Joi.boolean().default(false),
          extractImages: Joi.boolean().default(false),
          timeout: Joi.number().integer().min(1000).max(30000).default(10000)
        }).optional()
      })
    };
  }

  /**
   * Create user-specific validation schemas
   */
  static createUserSchemas() {
    return {
      createUser: Joi.object({
        username: Joi.string().alphanum().min(3).max(30).required(),
        email: Joi.string().email().required(),
        password: Joi.string().min(8).max(128).pattern(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
        ).required(),
        firstName: Joi.string().min(1).max(50).optional(),
        lastName: Joi.string().min(1).max(50).optional()
      }),

      updateUser: Joi.object({
        firstName: Joi.string().min(1).max(50).optional(),
        lastName: Joi.string().min(1).max(50).optional(),
        email: Joi.string().email().optional(),
        preferences: Joi.object({
          language: Joi.string().length(2).optional(),
          difficulty: Joi.number().integer().min(1).max(5).optional(),
          topics: Joi.array().items(Joi.number().integer().positive()).optional()
        }).optional()
      }),

      login: Joi.object({
        username: Joi.string().required(),
        password: Joi.string().required()
      }),

      changePassword: Joi.object({
        currentPassword: Joi.string().required(),
        newPassword: Joi.string().min(8).max(128).pattern(
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
        ).required()
      })
    };
  }

  /**
   * Create validation middleware factory
   */
  static create(logger) {
    const validator = new ValidationMiddleware(logger);
    
    return {
      body: validator.validateBody.bind(validator),
      query: validator.validateQuery.bind(validator),
      params: validator.validateParams.bind(validator),
      headers: validator.validateHeaders.bind(validator),
      request: validator.validateRequest.bind(validator),
      schemas: {
        common: ValidationMiddleware.createCommonSchemas(),
        topic: ValidationMiddleware.createTopicSchemas(),
        content: ValidationMiddleware.createContentSchemas(),
        user: ValidationMiddleware.createUserSchemas()
      }
    };
  }
}

module.exports = ValidationMiddleware;