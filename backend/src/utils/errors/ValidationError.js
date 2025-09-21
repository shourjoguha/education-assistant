const AppError = require('./AppError');

/**
 * Validation Error Class
 * Used for input validation failures
 */
class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = []) {
    super(message, 400, 'VALIDATION_ERROR', { validationErrors: details });
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    if (this.details.validationErrors && this.details.validationErrors.length > 0) {
      const errors = this.details.validationErrors
        .map(error => `${error.field}: ${error.message}`)
        .join(', ');
      return `Validation failed: ${errors}`;
    }
    return this.message;
  }

  /**
   * Get validation errors in a structured format
   */
  getValidationErrors() {
    return this.details.validationErrors || [];
  }

  /**
   * Check if specific field has validation error
   */
  hasFieldError(fieldName) {
    return this.getValidationErrors().some(error => error.field === fieldName);
  }

  /**
   * Get validation error for specific field
   */
  getFieldError(fieldName) {
    return this.getValidationErrors().find(error => error.field === fieldName);
  }

  /**
   * Add validation error for field
   */
  addFieldError(field, message, value = null) {
    if (!this.details.validationErrors) {
      this.details.validationErrors = [];
    }
    
    this.details.validationErrors.push({
      field,
      message,
      ...(value !== null && { value })
    });
    
    return this;
  }

  /**
   * Create validation error from Joi error
   */
  static fromJoiError(joiError, customMessage = null) {
    const details = joiError.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message,
      value: detail.context?.value
    }));
    
    return new ValidationError(customMessage || 'Validation failed', details);
  }

  /**
   * Create validation error for single field
   */
  static forField(field, message, value = null) {
    return new ValidationError(`Validation failed for field '${field}'`, [{
      field,
      message,
      ...(value !== null && { value })
    }]);
  }

  /**
   * Validation errors should not be logged as errors
   */
  shouldLog() {
    return false;
  }

  /**
   * Get log level for validation errors
   */
  getLogLevel() {
    return 'debug';
  }
}

module.exports = ValidationError;