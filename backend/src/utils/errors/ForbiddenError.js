const AppError = require('./AppError');

/**
 * Forbidden Error Class
 * Used for authorization failures (user is authenticated but lacks permission)
 */
class ForbiddenError extends AppError {
  constructor(message = 'Access forbidden', details = {}) {
    super(message, 403, 'FORBIDDEN', details);
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    return 'You do not have permission to access this resource.';
  }

  /**
   * Create forbidden error for insufficient permissions
   */
  static forInsufficientPermissions(requiredPermission = null) {
    const message = requiredPermission ? 
      `Insufficient permissions. Required: ${requiredPermission}` :
      'Insufficient permissions';
    
    return new ForbiddenError(message, {
      reason: 'insufficient_permissions',
      ...(requiredPermission && { requiredPermission })
    });
  }

  /**
   * Create forbidden error for resource access
   */
  static forResourceAccess(resourceType, resourceId = null) {
    const message = resourceId ? 
      `Access denied to ${resourceType} with ID ${resourceId}` :
      `Access denied to ${resourceType}`;
    
    return new ForbiddenError(message, {
      reason: 'resource_access_denied',
      resourceType,
      ...(resourceId && { resourceId })
    });
  }

  /**
   * Create forbidden error for action
   */
  static forAction(action, resourceType = null) {
    const message = resourceType ? 
      `Action '${action}' not allowed on ${resourceType}` :
      `Action '${action}' not allowed`;
    
    return new ForbiddenError(message, {
      reason: 'action_not_allowed',
      action,
      ...(resourceType && { resourceType })
    });
  }

  /**
   * Forbidden errors should be logged for security monitoring
   */
  shouldLog() {
    return true;
  }

  /**
   * Get log level for forbidden errors
   */
  getLogLevel() {
    return 'warn';
  }
}

module.exports = ForbiddenError;