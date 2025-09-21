const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Authentication Controller
 * Handles user authentication, registration, and session management
 */
class AuthController extends BaseController {
  constructor(logger, config, authService, userRepository, analyticsRepository) {
    super(logger, config);
    this.authService = authService;
    this.userRepository = userRepository;
    this.analyticsRepository = analyticsRepository;
  }

  /**
   * User registration
   * POST /api/auth/register
   */
  async register(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getRegisterSchema());
      const { username, email, password, firstName, lastName } = body;

      // Check if user already exists
      const [existingUsername, existingEmail] = await Promise.all([
        this.userRepository.findByUsername(username),
        this.userRepository.findByEmail(email)
      ]);

      if (existingUsername) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError('Username is already taken');
      }

      if (existingEmail) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError('Email address is already registered');
      }

      // Create user
      const user = await this.authService.registerUser({
        username,
        email,
        password,
        firstName,
        lastName
      });

      // Generate tokens
      const tokens = await this.authService.generateTokens(user);

      // Log registration event
      await this.analyticsRepository.logAuthEvent({
        userId: user.id,
        event: 'register',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date()
      });

      return this.formatResponse({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          roles: user.roles
        },
        tokens
      }, { registered: true });
    });
  }

  /**
   * User login
   * POST /api/auth/login
   */
  async login(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getLoginSchema());
      const { username, password, rememberMe } = body;

      // Authenticate user
      const authResult = await this.authService.authenticateUser(username, password);

      if (!authResult.success) {
        const UnauthorizedError = require('../utils/errors/UnauthorizedError');
        throw new UnauthorizedError('Invalid username or password');
      }

      const user = authResult.user;

      // Check if user is active
      if (!user.isActive) {
        const ForbiddenError = require('../utils/errors/ForbiddenError');
        throw new ForbiddenError('Account is deactivated');
      }

      // Generate tokens
      const tokens = await this.authService.generateTokens(user, { rememberMe });

      // Update last login
      await this.userRepository.updateLastLogin(user.id);

      // Log login event
      await this.analyticsRepository.logAuthEvent({
        userId: user.id,
        event: 'login',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date()
      });

      return this.formatResponse({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          roles: user.roles
        },
        tokens
      }, { authenticated: true });
    });
  }

  /**
   * User logout
   * POST /api/auth/logout
   */
  async logout(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const token = req.token;
      const userId = req.user?.id;

      if (token) {
        // Blacklist the token
        await this.authService.blacklistToken(token);
      }

      // Log logout event
      if (userId) {
        await this.analyticsRepository.logAuthEvent({
          userId,
          event: 'logout',
          ip: req.ip,
          userAgent: req.get('User-Agent'),
          timestamp: new Date()
        });
      }

      return this.formatResponse({ loggedOut: true });
    });
  }

  /**
   * Refresh access token
   * POST /api/auth/refresh
   */
  async refreshToken(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getRefreshTokenSchema());
      const { refreshToken } = body;

      // Refresh tokens
      const tokens = await this.authService.refreshTokens(refreshToken);

      return this.formatResponse({ tokens }, { refreshed: true });
    });
  }

  /**
   * Forgot password
   * POST /api/auth/forgot-password
   */
  async forgotPassword(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getForgotPasswordSchema());
      const { email } = body;

      // Check if user exists
      const user = await this.userRepository.findByEmail(email);
      
      if (!user) {
        // Don't reveal if email exists or not for security
        return this.formatResponse({ 
          message: 'If the email exists, a password reset link has been sent' 
        });
      }

      // Generate password reset token
      const resetToken = await this.authService.generatePasswordResetToken(user.id);

      // Send password reset email (would be implemented with email service)
      // await this.emailService.sendPasswordResetEmail(user.email, resetToken);

      // Log password reset request
      await this.analyticsRepository.logAuthEvent({
        userId: user.id,
        event: 'password_reset_request',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date()
      });

      return this.formatResponse({ 
        message: 'If the email exists, a password reset link has been sent' 
      });
    });
  }

  /**
   * Reset password
   * POST /api/auth/reset-password
   */
  async resetPassword(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getResetPasswordSchema());
      const { token, newPassword } = body;

      // Verify reset token and update password
      const result = await this.authService.resetPassword(token, newPassword);

      if (!result.success) {
        const UnauthorizedError = require('../utils/errors/UnauthorizedError');
        throw new UnauthorizedError('Invalid or expired reset token');
      }

      // Log password reset completion
      await this.analyticsRepository.logAuthEvent({
        userId: result.userId,
        event: 'password_reset_complete',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date()
      });

      return this.formatResponse({ passwordReset: true });
    });
  }

  /**
   * Verify email
   * POST /api/auth/verify-email
   */
  async verifyEmail(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getVerifyEmailSchema());
      const { token } = body;

      // Verify email token
      const result = await this.authService.verifyEmail(token);

      if (!result.success) {
        const UnauthorizedError = require('../utils/errors/UnauthorizedError');
        throw new UnauthorizedError('Invalid or expired verification token');
      }

      // Log email verification
      await this.analyticsRepository.logAuthEvent({
        userId: result.userId,
        event: 'email_verified',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date()
      });

      return this.formatResponse({ emailVerified: true });
    });
  }

  /**
   * Resend email verification
   * POST /api/auth/resend-verification
   */
  async resendVerification(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getResendVerificationSchema());
      const { email } = body;

      // Check if user exists
      const user = await this.userRepository.findByEmail(email);
      
      if (!user) {
        // Don't reveal if email exists or not for security
        return this.formatResponse({ 
          message: 'If the email exists and is not verified, a verification link has been sent' 
        });
      }

      if (user.emailVerified) {
        return this.formatResponse({ 
          message: 'Email is already verified' 
        });
      }

      // Generate new verification token
      const verificationToken = await this.authService.generateEmailVerificationToken(user.id);

      // Send verification email (would be implemented with email service)
      // await this.emailService.sendVerificationEmail(user.email, verificationToken);

      return this.formatResponse({ 
        message: 'If the email exists and is not verified, a verification link has been sent' 
      });
    });
  }

  /**
   * Get current user session info
   * GET /api/auth/me
   */
  async getCurrentUser(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const user = req.user;

      if (!user) {
        const UnauthorizedError = require('../utils/errors/UnauthorizedError');
        throw new UnauthorizedError('No active session');
      }

      // Get additional user info
      const [preferences, stats] = await Promise.all([
        this.userRepository.getUserPreferences(user.id),
        this.analyticsRepository.getUserStats(user.id)
      ]);

      return this.formatResponse({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          roles: user.roles,
          emailVerified: user.emailVerified,
          lastLogin: user.lastLogin
        },
        preferences,
        stats
      });
    });
  }

  /**
   * Get user sessions
   * GET /api/auth/sessions
   */
  async getUserSessions(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const userId = req.user.id;

      const sessions = await this.authService.getUserSessions(userId);

      return this.formatResponse(sessions, {
        userId,
        sessionCount: sessions.length
      });
    });
  }

  /**
   * Revoke user session
   * DELETE /api/auth/sessions/:sessionId
   */
  async revokeSession(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getRevokeSessionSchema());
      const { sessionId } = params;
      const userId = req.user.id;

      // Revoke session
      const result = await this.authService.revokeSession(userId, sessionId);

      if (!result.success) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Session', sessionId);
      }

      // Log session revocation
      await this.analyticsRepository.logAuthEvent({
        userId,
        event: 'session_revoked',
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date(),
        details: { sessionId }
      });

      return this.formatResponse({ sessionRevoked: true, sessionId });
    });
  }

  // Validation Schemas

  getRegisterSchema() {
    return Joi.object({
      username: Joi.string().alphanum().min(3).max(30).required(),
      email: Joi.string().email().required(),
      password: Joi.string().min(8).max(128).pattern(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
      ).required(),
      firstName: Joi.string().min(1).max(50).required(),
      lastName: Joi.string().min(1).max(50).required()
    });
  }

  getLoginSchema() {
    return Joi.object({
      username: Joi.string().required(),
      password: Joi.string().required(),
      rememberMe: Joi.boolean().default(false)
    });
  }

  getRefreshTokenSchema() {
    return Joi.object({
      refreshToken: Joi.string().required()
    });
  }

  getForgotPasswordSchema() {
    return Joi.object({
      email: Joi.string().email().required()
    });
  }

  getResetPasswordSchema() {
    return Joi.object({
      token: Joi.string().required(),
      newPassword: Joi.string().min(8).max(128).pattern(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
      ).required()
    });
  }

  getVerifyEmailSchema() {
    return Joi.object({
      token: Joi.string().required()
    });
  }

  getResendVerificationSchema() {
    return Joi.object({
      email: Joi.string().email().required()
    });
  }

  getRevokeSessionSchema() {
    return Joi.object({
      sessionId: Joi.string().uuid().required()
    });
  }
}

module.exports = AuthController;