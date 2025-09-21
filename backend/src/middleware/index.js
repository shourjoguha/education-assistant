/**
 * Middleware Export
 * Centralized export for all middleware components
 */

const ErrorHandler = require('./errorHandler');
const RequestLogger = require('./requestLogger');
const AuthenticationMiddleware = require('./authentication');
const ValidationMiddleware = require('./validation');
const RateLimitingMiddleware = require('./rateLimiting');
const SecurityMiddleware = require('./security');

/**
 * Create middleware factory with dependencies
 */
function createMiddleware(dependencies) {
  const { config, logger, userRepository, cacheService } = dependencies;

  // Create middleware instances
  const errorHandler = ErrorHandler.create(logger);
  const requestLogger = RequestLogger.create(logger);
  const authentication = AuthenticationMiddleware.create(config, logger, userRepository);
  const validation = ValidationMiddleware.create(logger);
  const rateLimiting = RateLimitingMiddleware.create(config, logger, cacheService);
  const security = SecurityMiddleware.create(config, logger);

  return {
    // Error handling
    errorHandler: errorHandler.handle,
    notFoundHandler: errorHandler.handleNotFound,
    asyncHandler: errorHandler.asyncHandler,

    // Request logging
    requestLogger,

    // Authentication & Authorization
    auth: {
      verifyToken: authentication.verifyToken,
      optionalAuth: authentication.optionalAuth,
      requireRole: authentication.requireRole,
      requirePermission: authentication.requirePermission,
      requireOwnership: authentication.requireOwnership,
      generateToken: authentication.generateToken,
      generateRefreshToken: authentication.generateRefreshToken,
      refreshToken: authentication.refreshToken
    },

    // Validation
    validate: {
      body: validation.body,
      query: validation.query,
      params: validation.params,
      headers: validation.headers,
      request: validation.request,
      schemas: validation.schemas
    },

    // Rate limiting
    rateLimit: {
      general: rateLimiting.general,
      strict: rateLimiting.strict,
      auth: rateLimiting.auth,
      api: rateLimiting.api,
      search: rateLimiting.search,
      upload: rateLimiting.upload,
      dynamic: rateLimiting.dynamic,
      custom: rateLimiting.custom
    },

    // Security
    security: {
      cors: security.cors,
      helmet: security.helmet,
      sanitization: security.sanitization,
      ipWhitelist: security.ipWhitelist,
      requestSizeLimit: security.requestSizeLimit,
      securityHeaders: security.securityHeaders
    }
  };
}

/**
 * Create standard middleware stack for API routes
 */
function createStandardStack(middleware, options = {}) {
  const stack = [];

  // Security headers (always first)
  stack.push(middleware.security.helmet());
  stack.push(middleware.security.securityHeaders());

  // CORS (early in the stack)
  stack.push(middleware.security.cors());

  // Request logging
  if (options.enableLogging !== false) {
    stack.push(middleware.requestLogger);
  }

  // Request sanitization
  if (options.enableSanitization !== false) {
    stack.push(middleware.security.sanitization());
  }

  // Rate limiting
  if (options.rateLimit) {
    const rateLimiter = typeof options.rateLimit === 'string' 
      ? middleware.rateLimit[options.rateLimit]()
      : options.rateLimit;
    stack.push(rateLimiter);
  }

  // Request size limit
  if (options.requestSizeLimit) {
    stack.push(middleware.security.requestSizeLimit(options.requestSizeLimit));
  }

  // Authentication (if required)
  if (options.auth === 'required') {
    stack.push(middleware.auth.verifyToken());
  } else if (options.auth === 'optional') {
    stack.push(middleware.auth.optionalAuth());
  }

  // Role-based access control
  if (options.roles) {
    stack.push(middleware.auth.requireRole(options.roles));
  }

  // Permission-based access control
  if (options.permissions) {
    stack.push(middleware.auth.requirePermission(options.permissions));
  }

  return stack;
}

/**
 * Create authentication middleware stack
 */
function createAuthStack(middleware, options = {}) {
  return [
    middleware.security.helmet(),
    middleware.security.cors(),
    middleware.requestLogger,
    middleware.rateLimit.auth(options.rateLimitOptions),
    middleware.security.sanitization(),
    ...(options.validation ? [options.validation] : [])
  ];
}

/**
 * Create public API middleware stack
 */
function createPublicStack(middleware, options = {}) {
  return [
    middleware.security.helmet(),
    middleware.security.cors(),
    middleware.requestLogger,
    middleware.rateLimit.general(options.rateLimitOptions),
    middleware.security.sanitization(),
    middleware.auth.optionalAuth()
  ];
}

/**
 * Create protected API middleware stack
 */
function createProtectedStack(middleware, options = {}) {
  return [
    middleware.security.helmet(),
    middleware.security.cors(),
    middleware.requestLogger,
    middleware.rateLimit.api(options.tier || 'standard'),
    middleware.security.sanitization(),
    middleware.auth.verifyToken(),
    ...(options.roles ? [middleware.auth.requireRole(options.roles)] : []),
    ...(options.permissions ? [middleware.auth.requirePermission(options.permissions)] : [])
  ];
}

/**
 * Create admin API middleware stack
 */
function createAdminStack(middleware, options = {}) {
  return [
    middleware.security.helmet(),
    middleware.security.cors(),
    middleware.requestLogger,
    middleware.rateLimit.strict(options.rateLimitOptions),
    middleware.security.sanitization(),
    middleware.auth.verifyToken(),
    middleware.auth.requireRole(['admin', 'superadmin']),
    ...(options.ipWhitelist ? [middleware.security.ipWhitelist(options.ipWhitelist)] : [])
  ];
}

module.exports = {
  createMiddleware,
  createStandardStack,
  createAuthStack,
  createPublicStack,
  createProtectedStack,
  createAdminStack,
  
  // Individual middleware classes for direct use
  ErrorHandler,
  RequestLogger,
  AuthenticationMiddleware,
  ValidationMiddleware,
  RateLimitingMiddleware,
  SecurityMiddleware
};