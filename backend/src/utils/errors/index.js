/**
 * Error Classes Export
 * Centralized export for all custom error classes
 */

const AppError = require('./AppError');
const ValidationError = require('./ValidationError');
const NotFoundError = require('./NotFoundError');
const DatabaseError = require('./DatabaseError');
const UnauthorizedError = require('./UnauthorizedError');
const ForbiddenError = require('./ForbiddenError');
const ConflictError = require('./ConflictError');
const TooManyRequestsError = require('./TooManyRequestsError');

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  DatabaseError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  TooManyRequestsError,

  // Convenience factory methods
  createValidationError: (message, details) => new ValidationError(message, details),
  createNotFoundError: (resource, identifier) => new NotFoundError(resource, identifier),
  createDatabaseError: (message, originalError, details) => new DatabaseError(message, originalError, details),
  createUnauthorizedError: (message, details) => new UnauthorizedError(message, details),
  createForbiddenError: (message, details) => new ForbiddenError(message, details),
  createConflictError: (message, details) => new ConflictError(message, details),
  createTooManyRequestsError: (message, details) => new TooManyRequestsError(message, details),

  // Error type checking utilities
  isAppError: (error) => error instanceof AppError,
  isValidationError: (error) => error instanceof ValidationError,
  isNotFoundError: (error) => error instanceof NotFoundError,
  isDatabaseError: (error) => error instanceof DatabaseError,
  isUnauthorizedError: (error) => error instanceof UnauthorizedError,
  isForbiddenError: (error) => error instanceof ForbiddenError,
  isConflictError: (error) => error instanceof ConflictError,
  isTooManyRequestsError: (error) => error instanceof TooManyRequestsError,
  
  // Error classification
  isClientError: (error) => error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500,
  isServerError: (error) => error instanceof AppError && error.statusCode >= 500,
  isOperationalError: (error) => error instanceof AppError && error.isOperational
};