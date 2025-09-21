const AppError = require('./AppError');

/**
 * Conflict Error Class
 * Used for resource conflicts (409 status)
 */
class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details = {}) {
    super(message, 409, 'CONFLICT', details);
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    return this.message;
  }

  /**
   * Create conflict error for duplicate resource
   */
  static forDuplicate(resourceType, identifier = null) {
    const message = identifier ? 
      `${resourceType} with identifier '${identifier}' already exists` :
      `${resourceType} already exists`;
    
    return new ConflictError(message, {
      reason: 'duplicate_resource',
      resourceType,
      ...(identifier && { identifier })
    });
  }

  /**
   * Create conflict error for version mismatch
   */
  static forVersionMismatch(expectedVersion, actualVersion) {
    return new ConflictError(
      `Version conflict. Expected: ${expectedVersion}, Actual: ${actualVersion}`,
      {
        reason: 'version_mismatch',
        expectedVersion,
        actualVersion
      }
    );
  }

  /**
   * Create conflict error for concurrent modification
   */
  static forConcurrentModification(resourceType, resourceId) {
    return new ConflictError(
      `${resourceType} with ID ${resourceId} was modified by another process`,
      {
        reason: 'concurrent_modification',
        resourceType,
        resourceId
      }
    );
  }

  /**
   * Create conflict error for business rule violation
   */
  static forBusinessRule(rule, details = {}) {
    return new ConflictError(
      `Business rule violation: ${rule}`,
      {
        reason: 'business_rule_violation',
        rule,
        ...details
      }
    );
  }

  /**
   * Conflict errors should not be logged as errors
   */
  shouldLog() {
    return false;
  }

  /**
   * Get log level for conflict errors
   */
  getLogLevel() {
    return 'info';
  }
}

module.exports = ConflictError;