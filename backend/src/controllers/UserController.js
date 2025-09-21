const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * User Controller
 * Handles user preferences, learning history, and profile management
 */
class UserController extends BaseController {
  constructor(logger, config, userRepository, analyticsRepository, authService) {
    super(logger, config);
    this.userRepository = userRepository;
    this.analyticsRepository = analyticsRepository;
    this.authService = authService;
  }

  /**
   * Get current user profile
   * GET /api/users/profile
   */
  async getCurrentUserProfile(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const userId = req.user.id;
      
      const [profile, preferences, stats] = await Promise.all([
        this.userRepository.findById(userId),
        this.userRepository.getUserPreferences(userId),
        this.analyticsRepository.getUserStats(userId)
      ]);

      if (!profile) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('User profile', userId);
      }

      return this.formatResponse({
        ...profile,
        preferences,
        stats
      });
    });
  }

  /**
   * Update current user profile
   * PUT /api/users/profile
   */
  async updateCurrentUserProfile(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getUpdateProfileSchema());
      const userId = req.user.id;

      // Check for email conflicts if email is being updated
      if (body.email && body.email !== req.user.email) {
        const existingUser = await this.userRepository.findByEmail(body.email);
        if (existingUser) {
          const ConflictError = require('../utils/errors/ConflictError');
          throw new ConflictError('Email address is already in use');
        }
      }

      // Update profile
      const updatedProfile = await this.userRepository.update(userId, body);

      return this.formatResponse(updatedProfile, { updated: true });
    });
  }

  /**
   * Get user preferences
   * GET /api/users/preferences
   */
  async getUserPreferences(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const userId = req.user.id;
      
      const preferences = await this.userRepository.getUserPreferences(userId);
      
      return this.formatResponse(preferences);
    });
  }

  /**
   * Update user preferences
   * PUT /api/users/preferences
   */
  async updateUserPreferences(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getUpdatePreferencesSchema());
      const userId = req.user.id;

      const updatedPreferences = await this.userRepository.updatePreferences(userId, body);

      return this.formatResponse(updatedPreferences, { updated: true });
    });
  }

  /**
   * Get user learning history
   * GET /api/users/learning-history
   */
  async getLearningHistory(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getLearningHistorySchema());
      
      const {
        page,
        limit,
        topicId,
        contentType,
        startDate,
        endDate
      } = query;

      const { offset } = this.getPaginationParams(query);
      const userId = req.user.id;

      const result = await this.analyticsRepository.getUserLearningHistory(userId, {
        topicId,
        contentType,
        startDate,
        endDate,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.history, paginationMeta);
    });
  }

  /**
   * Add learning activity
   * POST /api/users/learning-activity
   */
  async addLearningActivity(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getAddActivitySchema());
      const userId = req.user.id;

      const activity = await this.analyticsRepository.addLearningActivity({
        ...body,
        userId,
        timestamp: new Date()
      });

      return this.formatResponse(activity, { created: true });
    });
  }

  /**
   * Get user learning paths
   * GET /api/users/learning-paths
   */
  async getUserLearningPaths(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getLearningPathsSchema());
      
      const { page, limit, status } = query;
      const { offset } = this.getPaginationParams(query);
      const userId = req.user.id;

      const result = await this.userRepository.getUserLearningPaths(userId, {
        status,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.paths, paginationMeta);
    });
  }

  /**
   * Create or update learning path
   * POST /api/users/learning-paths
   */
  async createLearningPath(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getCreateLearningPathSchema());
      const userId = req.user.id;

      const learningPath = await this.userRepository.createLearningPath({
        ...body,
        userId
      });

      return this.formatResponse(learningPath, { created: true });
    });
  }

  /**
   * Update learning path progress
   * PUT /api/users/learning-paths/:pathId/progress
   */
  async updateLearningPathProgress(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, this.getPathProgressSchema().params);
      const body = this.validateBody(req, this.getPathProgressSchema().body);
      
      const { pathId } = params;
      const userId = req.user.id;

      // Check if learning path belongs to user
      const learningPath = await this.userRepository.getUserLearningPath(userId, pathId);
      if (!learningPath) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Learning path', pathId);
      }

      const updatedProgress = await this.userRepository.updateLearningPathProgress(
        userId,
        pathId,
        body
      );

      return this.formatResponse(updatedProgress, { updated: true });
    });
  }

  /**
   * Get user recommendations
   * GET /api/users/recommendations
   */
  async getUserRecommendations(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getRecommendationsSchema());
      
      const { limit, type, category } = query;
      const userId = req.user.id;

      const recommendations = await this.analyticsRepository.getUserRecommendations(userId, {
        limit,
        type,
        category
      });

      return this.formatResponse(recommendations, {
        userId,
        type: type || 'all',
        count: recommendations.length
      });
    });
  }

  /**
   * Provide recommendation feedback
   * POST /api/users/recommendations/feedback
   */
  async provideRecommendationFeedback(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getFeedbackSchema());
      const userId = req.user.id;

      const feedback = await this.analyticsRepository.addRecommendationFeedback({
        ...body,
        userId,
        timestamp: new Date()
      });

      return this.formatResponse(feedback, { created: true });
    });
  }

  /**
   * Get user analytics dashboard
   * GET /api/users/analytics
   */
  async getUserAnalytics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getAnalyticsSchema());
      const { period } = query;
      const userId = req.user.id;

      const analytics = await this.analyticsRepository.getUserAnalytics(userId, {
        period
      });

      return this.formatResponse(analytics, {
        period,
        userId,
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Change user password
   * POST /api/users/change-password
   */
  async changePassword(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getChangePasswordSchema());
      const { currentPassword, newPassword } = body;
      const userId = req.user.id;

      // Verify current password
      const isValidPassword = await this.authService.verifyPassword(
        userId,
        currentPassword
      );

      if (!isValidPassword) {
        const UnauthorizedError = require('../utils/errors/UnauthorizedError');
        throw new UnauthorizedError('Current password is incorrect');
      }

      // Update password
      await this.authService.updatePassword(userId, newPassword);

      // Log security event
      await this.analyticsRepository.logSecurityEvent({
        userId,
        event: 'password_change',
        timestamp: new Date(),
        ip: req.ip
      });

      return this.formatResponse({ passwordChanged: true });
    });
  }

  /**
   * Get user bookmarks
   * GET /api/users/bookmarks
   */
  async getUserBookmarks(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getBookmarksSchema());
      
      const { page, limit, type } = query;
      const { offset } = this.getPaginationParams(query);
      const userId = req.user.id;

      const result = await this.userRepository.getUserBookmarks(userId, {
        type,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.bookmarks, paginationMeta);
    });
  }

  /**
   * Add bookmark
   * POST /api/users/bookmarks
   */
  async addBookmark(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getAddBookmarkSchema());
      const userId = req.user.id;

      // Check if bookmark already exists
      const existingBookmark = await this.userRepository.findBookmark(
        userId,
        body.resourceType,
        body.resourceId
      );

      if (existingBookmark) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError('Bookmark already exists');
      }

      const bookmark = await this.userRepository.addBookmark({
        ...body,
        userId
      });

      return this.formatResponse(bookmark, { created: true });
    });
  }

  /**
   * Remove bookmark
   * DELETE /api/users/bookmarks/:bookmarkId
   */
  async removeBookmark(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id: bookmarkId } = params;
      const userId = req.user.id;

      // Check if bookmark exists and belongs to user
      const bookmark = await this.userRepository.findBookmarkById(bookmarkId);
      if (!bookmark || bookmark.userId !== userId) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Bookmark', bookmarkId);
      }

      await this.userRepository.removeBookmark(bookmarkId);

      return this.formatResponse({ deleted: true, bookmarkId });
    });
  }

  // Validation Schemas

  getUpdateProfileSchema() {
    return Joi.object({
      firstName: Joi.string().min(1).max(50).optional(),
      lastName: Joi.string().min(1).max(50).optional(),
      email: Joi.string().email().optional(),
      bio: Joi.string().max(500).optional(),
      avatar: Joi.string().uri().optional()
    });
  }

  getUpdatePreferencesSchema() {
    return Joi.object({
      language: Joi.string().length(2).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      topics: Joi.array().items(Joi.number().integer().positive()).optional(),
      notifications: Joi.object({
        email: Joi.boolean().optional(),
        push: Joi.boolean().optional(),
        recommendations: Joi.boolean().optional(),
        learningReminders: Joi.boolean().optional()
      }).optional(),
      privacy: Joi.object({
        profileVisibility: Joi.string().valid('public', 'private').optional(),
        showLearningHistory: Joi.boolean().optional(),
        showRecommendations: Joi.boolean().optional()
      }).optional()
    });
  }

  getLearningHistorySchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      topicId: Joi.number().integer().positive().optional(),
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional(),
      startDate: Joi.date().iso().optional(),
      endDate: Joi.date().iso().optional()
    });
  }

  getAddActivitySchema() {
    return Joi.object({
      resourceType: Joi.string().valid('topic', 'content', 'document').required(),
      resourceId: Joi.number().integer().positive().required(),
      activityType: Joi.string().valid(
        'view', 'bookmark', 'complete', 'rate', 'share'
      ).required(),
      duration: Joi.number().integer().min(0).optional(),
      progress: Joi.number().min(0).max(1).optional(),
      rating: Joi.number().integer().min(1).max(5).optional(),
      notes: Joi.string().max(500).optional()
    });
  }

  getLearningPathsSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      status: Joi.string().valid('active', 'completed', 'paused').optional()
    });
  }

  getCreateLearningPathSchema() {
    return Joi.object({
      name: Joi.string().min(1).max(255).required(),
      description: Joi.string().max(1000).optional(),
      topicIds: Joi.array().items(Joi.number().integer().positive()).min(1).required(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      estimatedDuration: Joi.number().integer().min(1).optional(), // in minutes
      isPublic: Joi.boolean().default(false)
    });
  }

  getPathProgressSchema() {
    return {
      params: Joi.object({
        pathId: Joi.number().integer().positive().required()
      }),
      body: Joi.object({
        topicId: Joi.number().integer().positive().required(),
        progress: Joi.number().min(0).max(1).required(),
        timeSpent: Joi.number().integer().min(0).optional(),
        notes: Joi.string().max(500).optional()
      })
    };
  }

  getRecommendationsSchema() {
    return Joi.object({
      limit: Joi.number().integer().min(1).max(50).default(10),
      type: Joi.string().valid('topics', 'content', 'paths').optional(),
      category: Joi.string().max(100).optional()
    });
  }

  getFeedbackSchema() {
    return Joi.object({
      recommendationId: Joi.string().required(),
      feedback: Joi.string().valid('helpful', 'not_helpful', 'irrelevant').required(),
      rating: Joi.number().integer().min(1).max(5).optional(),
      comments: Joi.string().max(500).optional()
    });
  }

  getAnalyticsSchema() {
    return Joi.object({
      period: Joi.string().valid('week', 'month', 'quarter', 'year').default('month')
    });
  }

  getChangePasswordSchema() {
    return Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(8).max(128).pattern(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/
      ).required()
    });
  }

  getBookmarksSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      type: Joi.string().valid('topic', 'content', 'document').optional()
    });
  }

  getAddBookmarkSchema() {
    return Joi.object({
      resourceType: Joi.string().valid('topic', 'content', 'document').required(),
      resourceId: Joi.number().integer().positive().required(),
      notes: Joi.string().max(500).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
    });
  }
}

module.exports = UserController;