const EventEmitter = require('events');

/**
 * Base Service Class
 * Provides common service functionality and event emission
 */
class BaseService extends EventEmitter {
  constructor(logger, config, eventEmitter = null) {
    super();
    this.logger = logger;
    this.config = config;
    this.globalEvents = eventEmitter;
    this.serviceName = this.constructor.name;
    this.initialized = false;
  }

  /**
   * Initialize the service
   */
  async initialize() {
    if (this.initialized) {
      return;
    }

    try {
      await this.onInitialize();
      this.initialized = true;
      this.logger.info(`${this.serviceName} initialized successfully`);
      this.emitEvent('service.initialized', { serviceName: this.serviceName });
    } catch (error) {
      this.logger.error(`Failed to initialize ${this.serviceName}:`, error);
      throw error;
    }
  }

  /**
   * Override this method in derived classes for custom initialization
   */
  async onInitialize() {
    // Default implementation - no-op
  }

  /**
   * Execute operation with standardized error handling and logging
   */
  async execute(operationName, operation, context = {}) {
    const startTime = Date.now();
    const operationId = this.generateOperationId();
    
    try {
      this.logOperationStart(operationName, operationId, context);
      
      const result = await operation();
      
      this.logOperationSuccess(operationName, operationId, startTime);
      this.emitEvent('operation.completed', {
        serviceName: this.serviceName,
        operationName,
        operationId,
        duration: Date.now() - startTime,
        success: true
      });
      
      return result;
      
    } catch (error) {
      this.logOperationError(operationName, operationId, error, startTime);
      this.emitEvent('operation.failed', {
        serviceName: this.serviceName,
        operationName,
        operationId,
        duration: Date.now() - startTime,
        error: error.message,
        success: false
      });
      
      throw this.wrapError(error, operationName, context);
    }
  }

  /**
   * Emit event both locally and globally
   */
  emitEvent(eventName, data = {}) {
    const eventData = {
      timestamp: new Date().toISOString(),
      serviceName: this.serviceName,
      ...data
    };

    // Emit locally
    this.emit(eventName, eventData);
    
    // Emit globally if global event emitter is available
    if (this.globalEvents) {
      this.globalEvents.emit(eventName, eventData);
    }
  }

  /**
   * Handle errors with proper context and logging
   */
  handleError(error, operation = 'unknown', context = {}) {
    const wrappedError = this.wrapError(error, operation, context);
    
    this.logger.error(`${this.serviceName} error in ${operation}:`, {
      error: error.message,
      stack: error.stack,
      context,
      serviceName: this.serviceName,
      operation
    });
    
    this.emitEvent('service.error', {
      operation,
      error: error.message,
      context
    });
    
    return wrappedError;
  }

  /**
   * Wrap error with service context
   */
  wrapError(error, operation, context = {}) {
    // If it's already a custom error, just add context
    if (error.isOperational) {
      error.context = { ...error.context, ...context, serviceName: this.serviceName, operation };
      return error;
    }
    
    // Create appropriate error type based on the original error
    const AppError = require('../../utils/errors/AppError');
    
    return new AppError(
      error.message || 'Service operation failed',
      error.statusCode || 500,
      error.code || 'SERVICE_ERROR',
      {
        originalError: error.message,
        serviceName: this.serviceName,
        operation,
        ...context
      }
    );
  }

  /**
   * Validate input data
   */
  validateInput(data, schema, errorMessage = 'Invalid input data') {
    if (!schema) {
      return data;
    }

    const { error, value } = schema.validate(data, {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true
    });

    if (error) {
      const ValidationError = require('../../utils/errors/ValidationError');
      const details = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));
      
      throw new ValidationError(errorMessage, details);
    }

    return value;
  }

  /**
   * Create operation context for tracking
   */
  createOperationContext(additionalContext = {}) {
    return {
      serviceName: this.serviceName,
      timestamp: new Date().toISOString(),
      operationId: this.generateOperationId(),
      ...additionalContext
    };
  }

  /**
   * Log operation start
   */
  logOperationStart(operationName, operationId, context) {
    this.logger.debug(`${this.serviceName}.${operationName} started`, {
      operationId,
      serviceName: this.serviceName,
      operationName,
      context
    });
  }

  /**
   * Log operation success
   */
  logOperationSuccess(operationName, operationId, startTime) {
    const duration = Date.now() - startTime;
    this.logger.debug(`${this.serviceName}.${operationName} completed`, {
      operationId,
      serviceName: this.serviceName,
      operationName,
      duration: `${duration}ms`,
      success: true
    });
  }

  /**
   * Log operation error
   */
  logOperationError(operationName, operationId, error, startTime) {
    const duration = Date.now() - startTime;
    this.logger.error(`${this.serviceName}.${operationName} failed`, {
      operationId,
      serviceName: this.serviceName,
      operationName,
      duration: `${duration}ms`,
      error: error.message,
      stack: error.stack,
      success: false
    });
  }

  /**
   * Generate unique operation ID
   */
  generateOperationId() {
    return `op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get service health status
   */
  async getHealthStatus() {
    try {
      const status = await this.checkHealth();
      return {
        serviceName: this.serviceName,
        status: 'healthy',
        initialized: this.initialized,
        timestamp: new Date().toISOString(),
        ...status
      };
    } catch (error) {
      return {
        serviceName: this.serviceName,
        status: 'unhealthy',
        initialized: this.initialized,
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Override this method in derived classes for custom health checks
   */
  async checkHealth() {
    return { details: 'No specific health checks implemented' };
  }

  /**
   * Get service metrics
   */
  getMetrics() {
    return {
      serviceName: this.serviceName,
      initialized: this.initialized,
      uptime: this.initialized ? Date.now() - this.initTime : 0,
      eventListeners: this.listenerCount(),
      memoryUsage: process.memoryUsage()
    };
  }

  /**
   * Cleanup resources
   */
  async dispose() {
    try {
      await this.onDispose();
      this.removeAllListeners();
      this.initialized = false;
      this.logger.info(`${this.serviceName} disposed successfully`);
    } catch (error) {
      this.logger.error(`Error disposing ${this.serviceName}:`, error);
      throw error;
    }
  }

  /**
   * Override this method in derived classes for custom cleanup
   */
  async onDispose() {
    // Default implementation - no-op
  }

  /**
   * Retry operation with exponential backoff
   */
  async retry(operation, options = {}) {
    const {
      maxRetries = 3,
      baseDelay = 1000,
      maxDelay = 10000,
      backoffFactor = 2,
      retryCondition = () => true
    } = options;

    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        
        if (attempt > maxRetries || !retryCondition(error)) {
          break;
        }
        
        const delay = Math.min(baseDelay * Math.pow(backoffFactor, attempt - 1), maxDelay);
        
        this.logger.warn(`${this.serviceName} operation failed, retrying in ${delay}ms`, {
          attempt,
          maxRetries,
          error: error.message
        });
        
        await this.sleep(delay);
      }
    }
    
    throw lastError;
  }

  /**
   * Sleep utility
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Batch process items with concurrency control
   */
  async batchProcess(items, processor, options = {}) {
    const {
      batchSize = 10,
      concurrency = 3,
      onProgress = null,
      onError = null
    } = options;

    const results = [];
    const errors = [];
    
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const batchPromises = batch.map(async (item, index) => {
        try {
          const result = await processor(item, i + index);
          results.push({ index: i + index, result });
          
          if (onProgress) {
            onProgress(i + index + 1, items.length);
          }
          
          return result;
        } catch (error) {
          const errorInfo = { index: i + index, item, error };
          errors.push(errorInfo);
          
          if (onError) {
            onError(errorInfo);
          }
          
          throw error;
        }
      });
      
      // Process batch with concurrency control
      const semaphore = new Array(Math.min(concurrency, batch.length)).fill(null);
      await Promise.allSettled(
        semaphore.map(async (_, semIndex) => {
          for (let j = semIndex; j < batchPromises.length; j += concurrency) {
            await batchPromises[j];
          }
        })
      );
    }
    
    return { results, errors };
  }
}

module.exports = BaseService;