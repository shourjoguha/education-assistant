const jwt = require('jsonwebtoken');
const { UnauthorizedError, ForbiddenError } = require('../utils/errors');

/**
 * Authentication Middleware
 * Handles JWT token validation and user authentication
 */
class AuthenticationMiddleware {
  constructor(config, logger, userRepository) {
    this.config = config;
    this.logger = logger;
    this.userRepository = userRepository;
    this.jwtSecret = config.get('JWT_SECRET') || 'your-secret-key';
    this.jwtExpiresIn = config.get('JWT_EXPIRES_IN') || '24h';
  }

  /**
   * Middleware to verify JWT token
   */
  verifyToken() {
    return async (req, res, next) => {
      try {
        const token = this.extractToken(req);
        
        if (!token) {
          throw new UnauthorizedError('No authentication token provided');
        }

        // Verify JWT token
        const decoded = jwt.verify(token, this.jwtSecret);
        
        // Load user from database
        const user = await this.userRepository.findById(decoded.userId);
        
        if (!user) {
          throw new UnauthorizedError('Invalid authentication token');
        }

        if (!user.isActive) {
          throw new ForbiddenError('User account is deactivated');
        }

        // Attach user to request
        req.user = user;
        req.token = token;
        req.tokenPayload = decoded;

        // Log authentication
        this.logger.debug('User authenticated', {
          userId: user.id,
          username: user.username,
          tokenExp: new Date(decoded.exp * 1000)
        });

        next();
      } catch (error) {
        if (error.name === 'JsonWebTokenError') {
          next(new UnauthorizedError('Invalid authentication token'));
        } else if (error.name === 'TokenExpiredError') {
          next(new UnauthorizedError('Authentication token has expired'));
        } else {
          next(error);
        }
      }
    };
  }

  /**
   * Optional authentication middleware (doesn't fail if no token)
   */
  optionalAuth() {
    return async (req, res, next) => {
      try {
        const token = this.extractToken(req);
        
        if (token) {
          const decoded = jwt.verify(token, this.jwtSecret);
          const user = await this.userRepository.findById(decoded.userId);
          
          if (user && user.isActive) {
            req.user = user;
            req.token = token;
            req.tokenPayload = decoded;
          }
        }
        
        next();
      } catch (error) {
        // Log but don't fail for optional auth
        this.logger.debug('Optional auth failed', { error: error.message });
        next();
      }
    };
  }

  /**
   * Middleware to check user roles
   */
  requireRole(roles) {
    if (!Array.isArray(roles)) {
      roles = [roles];
    }

    return (req, res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required'));
      }

      const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [req.user.role];
      const hasRequiredRole = roles.some(role => userRoles.includes(role));

      if (!hasRequiredRole) {
        return next(new ForbiddenError(`Access denied. Required roles: ${roles.join(', ')}`));
      }

      next();
    };
  }

  /**
   * Middleware to check user permissions
   */
  requirePermission(permission) {
    return (req, res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required'));
      }

      const userPermissions = req.user.permissions || [];
      
      if (!userPermissions.includes(permission)) {
        return next(new ForbiddenError(`Access denied. Required permission: ${permission}`));
      }

      next();
    };
  }

  /**
   * Middleware to ensure user owns resource
   */
  requireOwnership(getResourceUserId) {
    return async (req, res, next) => {
      try {
        if (!req.user) {
          return next(new UnauthorizedError('Authentication required'));
        }

        const resourceUserId = typeof getResourceUserId === 'function' 
          ? await getResourceUserId(req)
          : req.params.userId || req.body.userId;

        if (req.user.id !== resourceUserId && !req.user.roles?.includes('admin')) {
          return next(new ForbiddenError('Access denied. You can only access your own resources'));
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  }

  /**
   * Extract JWT token from request
   */
  extractToken(req) {
    // Check Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Check query parameter (for websockets or special cases)
    if (req.query.token) {
      return req.query.token;
    }

    // Check cookies (if using cookie-based auth)
    if (req.cookies && req.cookies.token) {
      return req.cookies.token;
    }

    return null;
  }

  /**
   * Generate JWT token for user
   */
  generateToken(user) {
    const payload = {
      userId: user.id,
      username: user.username,
      roles: user.roles || [user.role],
      permissions: user.permissions || []
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn,
      issuer: 'education-assistant',
      audience: 'education-assistant-users'
    });
  }

  /**
   * Generate refresh token
   */
  generateRefreshToken(user) {
    const payload = {
      userId: user.id,
      type: 'refresh'
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: '7d',
      issuer: 'education-assistant',
      audience: 'education-assistant-users'
    });
  }

  /**
   * Verify refresh token and generate new access token
   */
  async refreshToken(refreshToken) {
    try {
      const decoded = jwt.verify(refreshToken, this.jwtSecret);
      
      if (decoded.type !== 'refresh') {
        throw new UnauthorizedError('Invalid refresh token');
      }

      const user = await this.userRepository.findById(decoded.userId);
      
      if (!user || !user.isActive) {
        throw new UnauthorizedError('Invalid refresh token');
      }

      return {
        accessToken: this.generateToken(user),
        refreshToken: this.generateRefreshToken(user),
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          roles: user.roles
        }
      };
    } catch (error) {
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        throw new UnauthorizedError('Invalid or expired refresh token');
      }
      throw error;
    }
  }

  /**
   * Create authentication middleware with dependencies
   */
  static create(config, logger, userRepository) {
    const auth = new AuthenticationMiddleware(config, logger, userRepository);
    return {
      verifyToken: auth.verifyToken.bind(auth),
      optionalAuth: auth.optionalAuth.bind(auth),
      requireRole: auth.requireRole.bind(auth),
      requirePermission: auth.requirePermission.bind(auth),
      requireOwnership: auth.requireOwnership.bind(auth),
      generateToken: auth.generateToken.bind(auth),
      generateRefreshToken: auth.generateRefreshToken.bind(auth),
      refreshToken: auth.refreshToken.bind(auth)
    };
  }
}

module.exports = AuthenticationMiddleware;