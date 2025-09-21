const AppError = require('./AppError');

/**
 * Too Many Requests Error (HTTP 429)
 * Thrown when rate limits are exceeded
 */
class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests', details = {}) {
    super(message, 429, 'TOO_MANY_REQUESTS', details);
  }

  /**
   * Get user-friendly message
   */
  getUserMessage() {
    if (this.details.resetTime) {
      const resetTime = new Date(this.details.resetTime);
      return `${this.message}. Please try again after ${resetTime.toLocaleTimeString()}.`;
    }
    
    return `${this.message}. Please try again later.`;
  }

  /**
   * Get log level for this error
   */
  getLogLevel() {
    return 'warn'; // Rate limit violations are warnings, not errors
  }

  /**
   * Check if this error should be logged
   */
  shouldLog() {
    return true; // Always log rate limit violations for monitoring
  }

  /**
   * Create rate limit error with details
   */
  static withDetails(limit, current, remaining, resetTime) {
    return new TooManyRequestsError(
      'Rate limit exceeded',
      {
        limit,
        current,
        remaining,
        resetTime: new Date(resetTime)
      }
    );
  }

  /**
   * Create rate limit error for specific endpoint
   */
  static forEndpoint(endpoint, limit, resetTime) {
    return new TooManyRequestsError(
      `Rate limit exceeded for ${endpoint}`,
      {
        endpoint,
        limit,
        resetTime: new Date(resetTime)
      }
    );
  }
}

module.exports = TooManyRequestsError;