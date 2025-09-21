const AppError = require('./AppError');

/**
 * Database Error Class
 * Used for database operation failures
 */
class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', originalError = null, details = {}) {
    super(message, 500, 'DATABASE_ERROR', {
      ...details,
      ...(originalError && {
        originalError: {
          message: originalError.message,
          code: originalError.code,
          constraint: originalError.constraint,
          table: originalError.table,
          column: originalError.column
        }
      })
    });
    
    this.originalError = originalError;
  }

  /**
   * Get user-friendly error message
   */
  getUserMessage() {
    // Don't expose internal database details to users
    if (this.isConstraintViolation()) {
      return this.getConstraintViolationMessage();
    }
    
    if (this.isConnectionError()) {
      return 'Database connection error. Please try again later.';
    }
    
    return 'A database error occurred. Please try again later.';
  }

  /**
   * Check if error is a constraint violation
   */
  isConstraintViolation() {
    return this.originalError && (
      this.originalError.code === '23505' || // unique_violation
      this.originalError.code === '23503' || // foreign_key_violation
      this.originalError.code === '23502' || // not_null_violation
      this.originalError.code === '23514'    // check_violation
    );
  }

  /**
   * Check if error is a connection error
   */
  isConnectionError() {
    return this.originalError && (
      this.originalError.code === 'ECONNREFUSED' ||
      this.originalError.code === 'ENOTFOUND' ||
      this.originalError.code === 'ETIMEDOUT' ||
      this.originalError.message?.includes('connection')
    );
  }

  /**
   * Get user-friendly constraint violation message
   */
  getConstraintViolationMessage() {
    if (!this.originalError) {
      return 'Data constraint violation';
    }

    const { code, constraint, table, column } = this.originalError;
    
    switch (code) {
      case '23505': // unique_violation
        if (constraint && constraint.includes('_pkey')) {
          return 'A record with this ID already exists';
        }
        if (column) {
          return `A record with this ${column} already exists`;
        }
        return 'A record with these values already exists';
        
      case '23503': // foreign_key_violation
        return 'Referenced record does not exist';
        
      case '23502': // not_null_violation
        if (column) {
          return `Field '${column}' is required`;
        }
        return 'Required field is missing';
        
      case '23514': // check_violation
        if (constraint) {
          return `Data validation failed: ${constraint}`;
        }
        return 'Data validation failed';
        
      default:
        return 'Data constraint violation';
    }
  }

  /**
   * Create database error for connection issues
   */
  static forConnection(originalError) {
    return new DatabaseError(
      'Database connection failed',
      originalError,
      { type: 'connection' }
    );
  }

  /**
   * Create database error for query issues
   */
  static forQuery(query, originalError, params = null) {
    return new DatabaseError(
      'Database query failed',
      originalError,
      { 
        type: 'query',
        query: query.substring(0, 200), // Truncate long queries
        ...(params && { paramCount: params.length })
      }
    );
  }

  /**
   * Create database error for transaction issues
   */
  static forTransaction(originalError) {
    return new DatabaseError(
      'Database transaction failed',
      originalError,
      { type: 'transaction' }
    );
  }

  /**
   * Create database error for constraint violations
   */
  static forConstraint(constraint, originalError) {
    return new DatabaseError(
      `Constraint violation: ${constraint}`,
      originalError,
      { type: 'constraint', constraint }
    );
  }

  /**
   * Database errors should always be logged
   */
  shouldLog() {
    return true;
  }

  /**
   * Get log level for database errors
   */
  getLogLevel() {
    if (this.isConnectionError()) {
      return 'error';
    }
    
    if (this.isConstraintViolation()) {
      return 'warn';
    }
    
    return 'error';
  }
}

module.exports = DatabaseError;