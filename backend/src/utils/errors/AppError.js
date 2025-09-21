/**
 * Base Application Error Class
 * All custom errors should extend this class
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = 'APP_ERROR', details = {}) {
    super(message);
    
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    this.timestamp = new Date().toISOString();
    
    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }

  /**
   * Convert error to JSON format
   */
  toJSON() {
    return {
      name: this.name,
      message: this.message,
      statusCode: this.statusCode,
      code: this.code,
      details: this.details,
      timestamp: this.timestamp,
      stack: this.stack
    };
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    return this.message;
  }

  /**
   * Check if error should be logged
   */
  shouldLog() {
    return this.statusCode >= 500;
  }

  /**
   * Get log level for this error
   */
  getLogLevel() {
    if (this.statusCode >= 500) {
      return 'error';
    } else if (this.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  }
}

module.exports = AppError;