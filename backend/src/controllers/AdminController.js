const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Admin Controller
 * Handles system management and monitoring endpoints
 */
class AdminController extends BaseController {
  constructor(logger, config, userRepository, analyticsRepository, cacheService, knowledgeGraphService) {
    super(logger, config);
    this.userRepository = userRepository;
    this.analyticsRepository = analyticsRepository;
    this.cacheService = cacheService;
    this.knowledgeGraphService = knowledgeGraphService;
  }

  /**
   * Get system health status
   * GET /api/admin/health
   */
  async getSystemHealth(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const healthChecks = await this.performHealthChecks();
      
      const overallStatus = this.determineOverallHealth(healthChecks);
      
      return this.formatResponse({
        status: overallStatus,
        timestamp: new Date().toISOString(),
        checks: healthChecks,
        uptime: process.uptime(),
        version: this.config.get('API_VERSION', '1.0.0')
      });
    });
  }

  /**
   * Get system metrics
   * GET /api/admin/metrics
   */
  async getSystemMetrics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getMetricsSchema());
      const { period, detailed } = query;

      // Check cache first
      const cacheKey = `admin-metrics:${period}:${detailed}`;
      const cached = await this.cacheService.get(cacheKey);
      
      if (cached) {
        return this.formatResponse(cached, { cached: true });
      }

      const metrics = await this.collectSystemMetrics(period, detailed);

      // Cache for 5 minutes
      await this.cacheService.set(cacheKey, metrics, 300);

      return this.formatResponse(metrics, {
        period,
        detailed,
        cached: false,
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Get user management dashboard
   * GET /api/admin/users
   */
  async getUserManagement(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getUserManagementSchema());
      
      const {
        page,
        limit,
        sortBy,
        sortOrder,
        status,
        role,
        search
      } = query;

      const { offset } = this.getPaginationParams(query);
      const filters = this.getFilterParams(query, ['status', 'role']);

      // Get users with filters
      const result = await this.userRepository.findWithFilters({
        search,
        filters,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.users, paginationMeta);
    });
  }

  /**
   * Update user status or role
   * PUT /api/admin/users/:id
   */
  async updateUser(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getUpdateUserSchema());
      const { id } = params;

      // Check if user exists
      const existingUser = await this.userRepository.findById(id);
      if (!existingUser) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('User', id);
      }

      // Prevent self-modification of critical fields
      if (req.user.id === parseInt(id)) {
        if (body.status === 'inactive' || body.roles) {
          const ForbiddenError = require('../utils/errors/ForbiddenError');
          throw new ForbiddenError('Cannot modify your own status or roles');
        }
      }

      // Update user
      const updatedUser = await this.userRepository.update(id, {
        ...body,
        updatedBy: req.user?.id
      });

      // Log admin action
      await this.logAdminAction(req.user.id, 'user_update', {
        targetUserId: id,
        changes: body
      });

      return this.formatResponse(updatedUser, { updated: true });
    });
  }

  /**
   * Get content management dashboard
   * GET /api/admin/content
   */
  async getContentManagement(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getContentManagementSchema());
      const { period, status, contentType } = query;

      const contentStats = await this.analyticsRepository.getContentStatistics({
        period,
        status,
        contentType
      });

      return this.formatResponse(contentStats, {
        period,
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Get system logs
   * GET /api/admin/logs
   */
  async getSystemLogs(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getLogsSchema());
      
      const {
        page,
        limit,
        level,
        startDate,
        endDate,
        search
      } = query;

      const { offset } = this.getPaginationParams(query);

      const result = await this.analyticsRepository.getSystemLogs({
        level,
        startDate,
        endDate,
        search,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.logs, paginationMeta);
    });
  }

  /**
   * Clear system cache
   * POST /api/admin/cache/clear
   */
  async clearCache(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getClearCacheSchema());
      const { pattern, confirm } = body;

      if (!confirm) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Cache clear operation must be confirmed');
      }

      const clearedKeys = await this.cacheService.clearPattern(pattern || '*');

      // Log admin action
      await this.logAdminAction(req.user.id, 'cache_clear', {
        pattern: pattern || 'all',
        clearedKeys: clearedKeys.length
      });

      return this.formatResponse({
        cleared: true,
        pattern: pattern || 'all',
        keysCleared: clearedKeys.length
      });
    });
  }

  /**
   * Get database statistics
   * GET /api/admin/database/stats
   */
  async getDatabaseStats(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const stats = await this.analyticsRepository.getDatabaseStatistics();
      
      return this.formatResponse(stats, {
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Run database maintenance
   * POST /api/admin/database/maintenance
   */
  async runDatabaseMaintenance(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getMaintenanceSchema());
      const { operations, confirm } = body;

      if (!confirm) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Database maintenance operation must be confirmed');
      }

      const results = await this.analyticsRepository.runMaintenance(operations);

      // Log admin action
      await this.logAdminAction(req.user.id, 'database_maintenance', {
        operations,
        results
      });

      return this.formatResponse(results, {
        maintenance: true,
        operations
      });
    });
  }

  /**
   * Get knowledge graph statistics
   * GET /api/admin/graph/stats
   */
  async getGraphStats(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      const stats = await this.knowledgeGraphService.getGraphStatistics();
      
      return this.formatResponse(stats, {
        generatedAt: new Date().toISOString()
      });
    });
  }

  /**
   * Rebuild knowledge graph
   * POST /api/admin/graph/rebuild
   */
  async rebuildGraph(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getRebuildGraphSchema());
      const { confirm, options } = body;

      if (!confirm) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Graph rebuild operation must be confirmed');
      }

      const job = await this.knowledgeGraphService.rebuildGraph({
        ...options,
        userId: req.user.id
      });

      // Log admin action
      await this.logAdminAction(req.user.id, 'graph_rebuild', {
        jobId: job.id,
        options
      });

      return this.formatResponse({
        jobId: job.id,
        status: 'started',
        estimatedTime: job.estimatedTime
      }, {
        rebuilding: true,
        jobId: job.id
      });
    });
  }

  /**
   * Get admin activity log
   * GET /api/admin/activity
   */
  async getAdminActivity(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getActivitySchema());
      
      const {
        page,
        limit,
        action,
        userId,
        startDate,
        endDate
      } = query;

      const { offset } = this.getPaginationParams(query);

      const result = await this.analyticsRepository.getAdminActivity({
        action,
        userId,
        startDate,
        endDate,
        pagination: { limit, offset }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.activities, paginationMeta);
    });
  }

  // Helper Methods

  async performHealthChecks() {
    const checks = {};

    try {
      // Database health
      await this.userRepository.healthCheck();
      checks.database = { status: 'healthy', message: 'Database connection OK' };
    } catch (error) {
      checks.database = { status: 'unhealthy', message: error.message };
    }

    try {
      // Cache health
      await this.cacheService.healthCheck();
      checks.cache = { status: 'healthy', message: 'Cache connection OK' };
    } catch (error) {
      checks.cache = { status: 'unhealthy', message: error.message };
    }

    try {
      // Knowledge graph health
      await this.knowledgeGraphService.healthCheck();
      checks.knowledgeGraph = { status: 'healthy', message: 'Knowledge graph OK' };
    } catch (error) {
      checks.knowledgeGraph = { status: 'unhealthy', message: error.message };
    }

    // Memory usage
    const memUsage = process.memoryUsage();
    const memUsageMB = {
      rss: Math.round(memUsage.rss / 1024 / 1024),
      heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
      external: Math.round(memUsage.external / 1024 / 1024)
    };

    checks.memory = {
      status: memUsageMB.heapUsed < 512 ? 'healthy' : 'warning',
      usage: memUsageMB
    };

    return checks;
  }

  determineOverallHealth(checks) {
    const statuses = Object.values(checks).map(check => check.status);
    
    if (statuses.includes('unhealthy')) {
      return 'unhealthy';
    } else if (statuses.includes('warning')) {
      return 'warning';
    } else {
      return 'healthy';
    }
  }

  async collectSystemMetrics(period, detailed) {
    const metrics = {
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        cpu: process.cpuUsage()
      },
      database: await this.analyticsRepository.getDatabaseMetrics(period),
      cache: await this.cacheService.getMetrics(),
      api: await this.analyticsRepository.getApiMetrics(period)
    };

    if (detailed) {
      metrics.detailed = {
        users: await this.analyticsRepository.getUserMetrics(period),
        content: await this.analyticsRepository.getContentMetrics(period),
        search: await this.analyticsRepository.getSearchMetrics(period)
      };
    }

    return metrics;
  }

  async logAdminAction(userId, action, details) {
    try {
      await this.analyticsRepository.logAdminAction({
        userId,
        action,
        details,
        timestamp: new Date(),
        ip: this.getClientIp()
      });
    } catch (error) {
      this.logger.error('Failed to log admin action', { error: error.message });
    }
  }

  getClientIp() {
    // This would be set by middleware in a real implementation
    return 'unknown';
  }

  // Validation Schemas

  getMetricsSchema() {
    return Joi.object({
      period: Joi.string().valid('hour', 'day', 'week', 'month').default('day'),
      detailed: Joi.boolean().default(false)
    });
  }

  getUserManagementSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      status: Joi.string().valid('active', 'inactive', 'pending').optional(),
      role: Joi.string().valid('user', 'admin', 'superadmin').optional(),
      search: Joi.string().min(1).max(255).optional()
    });
  }

  getUpdateUserSchema() {
    return Joi.object({
      status: Joi.string().valid('active', 'inactive', 'pending').optional(),
      roles: Joi.array().items(Joi.string().valid('user', 'admin', 'superadmin')).optional(),
      permissions: Joi.array().items(Joi.string()).optional(),
      notes: Joi.string().max(1000).optional()
    });
  }

  getContentManagementSchema() {
    return Joi.object({
      period: Joi.string().valid('day', 'week', 'month', 'year').default('week'),
      status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional(),
      contentType: Joi.string().valid(
        'article', 'video', 'document', 'course', 'tutorial', 'book'
      ).optional()
    });
  }

  getLogsSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      level: Joi.string().valid('error', 'warn', 'info', 'debug').optional(),
      startDate: Joi.date().iso().optional(),
      endDate: Joi.date().iso().optional(),
      search: Joi.string().min(1).max(255).optional()
    });
  }

  getClearCacheSchema() {
    return Joi.object({
      pattern: Joi.string().max(100).optional(),
      confirm: Joi.boolean().valid(true).required()
    });
  }

  getMaintenanceSchema() {
    return Joi.object({
      operations: Joi.array().items(
        Joi.string().valid('vacuum', 'reindex', 'analyze', 'cleanup_logs')
      ).min(1).required(),
      confirm: Joi.boolean().valid(true).required()
    });
  }

  getRebuildGraphSchema() {
    return Joi.object({
      confirm: Joi.boolean().valid(true).required(),
      options: Joi.object({
        fullRebuild: Joi.boolean().default(false),
        updateRelationships: Joi.boolean().default(true),
        recalculateWeights: Joi.boolean().default(true)
      }).optional()
    });
  }

  getActivitySchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      action: Joi.string().optional(),
      userId: Joi.number().integer().positive().optional(),
      startDate: Joi.date().iso().optional(),
      endDate: Joi.date().iso().optional()
    });
  }
}

module.exports = AdminController;