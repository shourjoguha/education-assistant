const AppError = require('./AppError');

/**
 * Unauthorized Error Class
 * Used for authentication failures
 */
class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', details = {}) {
    super(message, 401, 'UNAUTHORIZED', details);
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    return 'Authentication required. Please log in to access this resource.';
  }

  /**
   * Create unauthorized error for missing token
   */
  static forMissingToken() {
    return new UnauthorizedError(
      'Access token required',
      { reason: 'missing_token' }
    );
  }

  /**
   * Create unauthorized error for invalid token
   */
  static forInvalidToken() {
    return new UnauthorizedError(
      'Invalid access token',
      { reason: 'invalid_token' }
    );
  }

  /**
   * Create unauthorized error for expired token
   */
  static forExpiredToken() {
    return new UnauthorizedError(
      'Access token has expired',
      { reason: 'expired_token' }
    );
  }

  /**
   * Create unauthorized error for invalid credentials
   */
  static forInvalidCredentials() {
    return new UnauthorizedError(
      'Invalid username or password',
      { reason: 'invalid_credentials' }
    );
  }

  /**
   * Unauthorized errors should not be logged as errors
   */
  shouldLog() {
    return false;
  }

  /**
   * Get log level for unauthorized errors
   */
  getLogLevel() {
    return 'warn';
  }
}

module.exports = UnauthorizedError;