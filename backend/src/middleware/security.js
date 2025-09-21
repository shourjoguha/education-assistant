const helmet = require('helmet');
const cors = require('cors');

/**
 * Security Middleware
 * Provides CORS, security headers, and other security-related middleware
 */
class SecurityMiddleware {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
  }

  /**
   * Configure CORS middleware
   */
  configureCors() {
    const corsOptions = {
      origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        const allowedOrigins = this.getAllowedOrigins();
        
        if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        // Check for wildcard patterns
        const isAllowed = allowedOrigins.some(allowedOrigin => {
          if (allowedOrigin.includes('*')) {
            const pattern = allowedOrigin.replace(/\*/g, '.*');
            const regex = new RegExp(`^${pattern}$`);
            return regex.test(origin);
          }
          return false;
        });

        if (isAllowed) {
          return callback(null, true);
        }

        this.logger.warn('CORS blocked request', { origin, allowedOrigins });
        callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: [
        'Origin',
        'X-Requested-With',
        'Content-Type',
        'Accept',
        'Authorization',
        'X-API-Key',
        'X-Correlation-ID'
      ],
      exposedHeaders: [
        'X-Correlation-ID',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset'
      ],
      maxAge: 86400 // 24 hours
    };

    return cors(corsOptions);
  }

  /**
   * Configure Helmet security headers
   */
  configureHelmet() {
    return helmet({
      // Content Security Policy
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'", this.getApiDomain()],
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          workerSrc: ["'self'"],
          childSrc: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: this.isProduction()
        }
      },

      // HTTP Strict Transport Security
      hsts: {
        maxAge: 31536000, // 1 year
        includeSubDomains: true,
        preload: true
      },

      // X-Frame-Options
      frameguard: {
        action: 'deny'
      },

      // X-Content-Type-Options
      noSniff: true,

      // X-XSS-Protection
      xssFilter: true,

      // Referrer Policy
      referrerPolicy: {
        policy: 'strict-origin-when-cross-origin'
      },

      // Hide X-Powered-By header
      hidePoweredBy: true,

      // DNS Prefetch Control
      dnsPrefetchControl: {
        allow: false
      },

      // Expect-CT
      expectCt: {
        maxAge: 86400,
        enforce: this.isProduction()
      }
    });
  }

  /**
   * Create request sanitization middleware
   */
  createSanitizationMiddleware() {
    return (req, res, next) => {
      // Sanitize query parameters
      if (req.query) {
        req.query = this.sanitizeObject(req.query);
      }

      // Sanitize request body
      if (req.body) {
        req.body = this.sanitizeObject(req.body);
      }

      // Sanitize parameters
      if (req.params) {
        req.params = this.sanitizeObject(req.params);
      }

      next();
    };
  }

  /**
   * Create IP whitelist middleware
   */
  createIpWhitelistMiddleware(whitelist = []) {
    return (req, res, next) => {
      if (whitelist.length === 0) {
        return next();
      }

      const clientIp = this.getClientIp(req);
      
      if (!this.isIpWhitelisted(clientIp, whitelist)) {
        this.logger.warn('IP not whitelisted', { ip: clientIp, whitelist });
        return res.status(403).json({
          success: false,
          error: {
            message: 'Access denied',
            code: 'IP_NOT_WHITELISTED'
          }
        });
      }

      next();
    };
  }

  /**
   * Create request size limit middleware
   */
  createRequestSizeLimitMiddleware(limit = '10mb') {
    return (req, res, next) => {
      const contentLength = parseInt(req.get('Content-Length') || '0');
      const maxSize = this.parseSize(limit);

      if (contentLength > maxSize) {
        this.logger.warn('Request size exceeded', { 
          contentLength, 
          maxSize, 
          url: req.url 
        });
        
        return res.status(413).json({
          success: false,
          error: {
            message: 'Request entity too large',
            code: 'REQUEST_TOO_LARGE',
            details: {
              maxSize: limit,
              receivedSize: contentLength
            }
          }
        });
      }

      next();
    };
  }

  /**
   * Create security headers middleware
   */
  createSecurityHeadersMiddleware() {
    return (req, res, next) => {
      // Add custom security headers
      res.set({
        'X-API-Version': this.config.get('API_VERSION', '1.0.0'),
        'X-Request-ID': req.id || req.requestId,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      });

      next();
    };
  }

  /**
   * Get allowed origins from configuration
   */
  getAllowedOrigins() {
    const origins = this.config.get('CORS_ORIGINS', 'http://localhost:3000');
    return origins.split(',').map(origin => origin.trim());
  }

  /**
   * Get API domain for CSP
   */
  getApiDomain() {
    return this.config.get('API_DOMAIN', 'http://localhost:3001');
  }

  /**
   * Check if running in production
   */
  isProduction() {
    return this.config.get('NODE_ENV') === 'production';
  }

  /**
   * Sanitize object by removing potentially dangerous content
   */
  sanitizeObject(obj) {
    if (typeof obj !== 'object' || obj === null) {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }

    const sanitized = {};
    
    for (const [key, value] of Object.entries(obj)) {
      // Skip prototype pollution attempts
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }

      // Sanitize key
      const sanitizedKey = this.sanitizeString(key);
      
      // Sanitize value
      if (typeof value === 'string') {
        sanitized[sanitizedKey] = this.sanitizeString(value);
      } else if (typeof value === 'object') {
        sanitized[sanitizedKey] = this.sanitizeObject(value);
      } else {
        sanitized[sanitizedKey] = value;
      }
    }

    return sanitized;
  }

  /**
   * Sanitize string by removing potentially dangerous content
   */
  sanitizeString(str) {
    if (typeof str !== 'string') {
      return str;
    }

    // Remove null bytes
    str = str.replace(/\0/g, '');
    
    // Remove control characters except newlines and tabs
    str = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    
    // Limit string length to prevent DoS
    if (str.length > 10000) {
      str = str.substring(0, 10000);
    }

    return str;
  }

  /**
   * Get client IP address
   */
  getClientIp(req) {
    return req.ip || 
           req.connection?.remoteAddress || 
           req.socket?.remoteAddress ||
           req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
           'unknown';
  }

  /**
   * Check if IP is whitelisted
   */
  isIpWhitelisted(ip, whitelist) {
    return whitelist.some(whitelistedIp => {
      // Exact match
      if (ip === whitelistedIp) {
        return true;
      }

      // CIDR notation support (basic)
      if (whitelistedIp.includes('/')) {
        // This is a simplified CIDR check - in production, use a proper CIDR library
        const [network, prefixLength] = whitelistedIp.split('/');
        // For now, just check if IP starts with network part
        return ip.startsWith(network.split('.').slice(0, Math.floor(parseInt(prefixLength) / 8)).join('.'));
      }

      return false;
    });
  }

  /**
   * Parse size string to bytes
   */
  parseSize(size) {
    if (typeof size === 'number') {
      return size;
    }

    const units = {
      b: 1,
      kb: 1024,
      mb: 1024 * 1024,
      gb: 1024 * 1024 * 1024
    };

    const match = size.toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/);
    
    if (!match) {
      return 0;
    }

    const value = parseFloat(match[1]);
    const unit = match[2] || 'b';
    
    return Math.floor(value * units[unit]);
  }

  /**
   * Create security middleware factory
   */
  static create(config, logger) {
    const security = new SecurityMiddleware(config, logger);
    
    return {
      cors: security.configureCors.bind(security),
      helmet: security.configureHelmet.bind(security),
      sanitization: security.createSanitizationMiddleware.bind(security),
      ipWhitelist: security.createIpWhitelistMiddleware.bind(security),
      requestSizeLimit: security.createRequestSizeLimitMiddleware.bind(security),
      securityHeaders: security.createSecurityHeadersMiddleware.bind(security)
    };
  }
}

module.exports = SecurityMiddleware;