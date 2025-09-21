const rateLimit = require('express-rate-limit');
const { TooManyRequestsError } = require('../utils/errors');

/**
 * Rate Limiting Middleware
 * Provides configurable rate limiting for different endpoints
 */
class RateLimitingMiddleware {
  constructor(config, logger, cacheService) {
    this.config = config;
    this.logger = logger;
    this.cacheService = cacheService;
  }

  /**
   * Create general rate limiter
   */
  createGeneralLimiter(options = {}) {
    const defaultOptions = {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // limit each IP to 100 requests per windowMs
      message: 'Too many requests from this IP, please try again later',
      standardHeaders: true,
      legacyHeaders: false,
      ...options
    };

    return rateLimit({
      ...defaultOptions,
      handler: this.createRateLimitHandler(),
      keyGenerator: this.createKeyGenerator(),
      store: this.createStore()
    });
  }

  /**
   * Create strict rate limiter for sensitive endpoints
   */
  createStrictLimiter(options = {}) {
    const defaultOptions = {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 5, // limit each IP to 5 requests per windowMs
      message: 'Too many requests for this sensitive operation',
      ...options
    };

    return this.createGeneralLimiter(defaultOptions);
  }

  /**
   * Create authentication rate limiter
   */
  createAuthLimiter(options = {}) {
    const defaultOptions = {
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 10, // limit each IP to 10 login attempts per windowMs
      message: 'Too many authentication attempts, please try again later',
      skipSuccessfulRequests: true, // Don't count successful requests
      ...options
    };

    return this.createGeneralLimiter(defaultOptions);
  }

  /**
   * Create API rate limiter with different tiers
   */
  createApiLimiter(tier = 'standard') {
    const tierConfigs = {
      free: {
        windowMs: 60 * 60 * 1000, // 1 hour
        max: 100,
        message: 'Free tier rate limit exceeded. Upgrade for higher limits.'
      },
      standard: {
        windowMs: 60 * 60 * 1000, // 1 hour
        max: 1000,
        message: 'Standard tier rate limit exceeded.'
      },
      premium: {
        windowMs: 60 * 60 * 1000, // 1 hour
        max: 10000,
        message: 'Premium tier rate limit exceeded.'
      }
    };

    const config = tierConfigs[tier] || tierConfigs.standard;
    return this.createGeneralLimiter(config);
  }

  /**
   * Create search rate limiter
   */
  createSearchLimiter(options = {}) {
    const defaultOptions = {
      windowMs: 60 * 1000, // 1 minute
      max: 30, // limit each IP to 30 search requests per minute
      message: 'Too many search requests, please slow down',
      ...options
    };

    return this.createGeneralLimiter(defaultOptions);
  }

  /**
   * Create upload rate limiter
   */
  createUploadLimiter(options = {}) {
    const defaultOptions = {
      windowMs: 60 * 60 * 1000, // 1 hour
      max: 10, // limit each IP to 10 uploads per hour
      message: 'Upload rate limit exceeded, please try again later',
      ...options
    };

    return this.createGeneralLimiter(defaultOptions);
  }

  /**
   * Create dynamic rate limiter based on user tier
   */
  createDynamicLimiter() {
    return (req, res, next) => {
      // Determine user tier
      const userTier = this.getUserTier(req);
      
      // Get appropriate limiter
      const limiter = this.createApiLimiter(userTier);
      
      // Apply limiter
      limiter(req, res, next);
    };
  }

  /**
   * Create rate limit handler
   */
  createRateLimitHandler() {
    return (req, res, next) => {
      const error = new TooManyRequestsError(
        'Rate limit exceeded',
        {
          limit: req.rateLimit.limit,
          current: req.rateLimit.current,
          remaining: req.rateLimit.remaining,
          resetTime: new Date(Date.now() + req.rateLimit.resetTime)
        }
      );

      // Log rate limit violation
      this.logger.warn('Rate limit exceeded', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        url: req.url,
        method: req.method,
        userId: req.user?.id,
        limit: req.rateLimit.limit,
        current: req.rateLimit.current
      });

      next(error);
    };
  }

  /**
   * Create key generator for rate limiting
   */
  createKeyGenerator() {
    return (req) => {
      // Use user ID if authenticated, otherwise use IP
      if (req.user && req.user.id) {
        return `user:${req.user.id}`;
      }
      
      // Use IP address with user agent for better uniqueness
      const userAgent = req.get('User-Agent') || 'unknown';
      const userAgentHash = this.hashString(userAgent);
      
      return `ip:${req.ip}:${userAgentHash}`;
    };
  }

  /**
   * Create Redis store for rate limiting (if available)
   */
  createStore() {
    if (this.cacheService && this.cacheService.isRedisAvailable()) {
      // Use Redis store for distributed rate limiting
      const RedisStore = require('rate-limit-redis');
      return new RedisStore({
        client: this.cacheService.getRedisClient(),
        prefix: 'rl:',
        resetExpiryOnChange: true
      });
    }
    
    // Fallback to memory store
    return undefined; // express-rate-limit will use default MemoryStore
  }

  /**
   * Get user tier for dynamic rate limiting
   */
  getUserTier(req) {
    if (!req.user) {
      return 'free';
    }

    // Check user subscription or role
    if (req.user.subscription === 'premium' || req.user.roles?.includes('premium')) {
      return 'premium';
    }

    if (req.user.subscription === 'standard' || req.user.roles?.includes('standard')) {
      return 'standard';
    }

    return 'free';
  }

  /**
   * Simple hash function for strings
   */
  hashString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Middleware to skip rate limiting for certain conditions
   */
  createSkipFunction(conditions = {}) {
    return (req) => {
      // Skip for admin users
      if (conditions.skipAdmin && req.user?.roles?.includes('admin')) {
        return true;
      }

      // Skip for internal requests
      if (conditions.skipInternal && req.headers['x-internal-request']) {
        return true;
      }

      // Skip for whitelisted IPs
      if (conditions.whitelist && conditions.whitelist.includes(req.ip)) {
        return true;
      }

      // Skip for specific user agents (like health checks)
      if (conditions.skipUserAgents) {
        const userAgent = req.get('User-Agent') || '';
        return conditions.skipUserAgents.some(ua => userAgent.includes(ua));
      }

      return false;
    };
  }

  /**
   * Create rate limiter with custom configuration
   */
  createCustomLimiter(config) {
    const defaultConfig = {
      windowMs: 15 * 60 * 1000,
      max: 100,
      message: 'Rate limit exceeded',
      standardHeaders: true,
      legacyHeaders: false
    };

    return rateLimit({
      ...defaultConfig,
      ...config,
      handler: this.createRateLimitHandler(),
      keyGenerator: this.createKeyGenerator(),
      store: this.createStore(),
      skip: config.skip || this.createSkipFunction(config.skipConditions || {})
    });
  }

  /**
   * Create rate limiting middleware factory
   */
  static create(config, logger, cacheService) {
    const rateLimiter = new RateLimitingMiddleware(config, logger, cacheService);
    
    return {
      general: rateLimiter.createGeneralLimiter.bind(rateLimiter),
      strict: rateLimiter.createStrictLimiter.bind(rateLimiter),
      auth: rateLimiter.createAuthLimiter.bind(rateLimiter),
      api: rateLimiter.createApiLimiter.bind(rateLimiter),
      search: rateLimiter.createSearchLimiter.bind(rateLimiter),
      upload: rateLimiter.createUploadLimiter.bind(rateLimiter),
      dynamic: rateLimiter.createDynamicLimiter.bind(rateLimiter),
      custom: rateLimiter.createCustomLimiter.bind(rateLimiter)
    };
  }
}

// Create TooManyRequestsError if it doesn't exist
try {
  require('../utils/errors/TooManyRequestsError');
} catch (error) {
  // Create the error class if it doesn't exist
  const AppError = require('../utils/errors/AppError');
  
  class TooManyRequestsError extends AppError {
    constructor(message = 'Too many requests', details = {}) {
      super(message, 429, 'TOO_MANY_REQUESTS', details);
    }
  }
  
  // Export it for use
  module.exports.TooManyRequestsError = TooManyRequestsError;
}

module.exports = RateLimitingMiddleware;