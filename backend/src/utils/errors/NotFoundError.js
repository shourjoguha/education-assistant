const AppError = require('./AppError');

/**
 * Not Found Error Class
 * Used when requested resources are not found
 */
class NotFoundError extends AppError {
  constructor(resource = 'Resource', identifier = null, customMessage = null) {
    const message = customMessage || 
      (identifier ? `${resource} with identifier '${identifier}' not found` : `${resource} not found`);
    
    super(message, 404, 'NOT_FOUND', {
      resource,
      identifier
    });
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    return this.message;
  }

  /**
   * Create not found error for entity by ID
   */
  static forId(entityName, id) {
    return new NotFoundError(entityName, id);
  }

  /**
   * Create not found error for entity by field
   */
  static forField(entityName, fieldName, fieldValue) {
    const message = `${entityName} with ${fieldName} '${fieldValue}' not found`;
    return new NotFoundError(entityName, fieldValue, message);
  }

  /**
   * Create not found error for route/endpoint
   */
  static forRoute(path, method = null) {
    const message = method ? 
      `Route '${method} ${path}' not found` : 
      `Route '${path}' not found`;
    
    return new NotFoundError('Route', path, message);
  }

  /**
   * Create not found error for file
   */
  static forFile(filePath) {
    return new NotFoundError('File', filePath, `File '${filePath}' not found`);
  }

  /**
   * Not found errors should not be logged as errors
   */
  shouldLog() {
    return false;
  }

  /**
   * Get log level for not found errors
   */
  getLogLevel() {
    return 'debug';
  }
}

module.exports = NotFoundError;