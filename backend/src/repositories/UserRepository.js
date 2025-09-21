const BaseRepository = require('./base/BaseRepository');

/**
 * User Repository
 * Handles user management, preferences, and learning progress tracking
 */
class UserRepository extends BaseRepository {
  constructor(database, cache, logger) {
    super(database, cache, logger);
  }

  /**
   * Override base methods
   */
  getTableName() {
    return 'users';
  }

  getCachePrefix() {
    return 'user:';
  }

  getCacheTtl() {
    return 1800; // 30 minutes for user data
  }

  /**
   * Find user by email with caching
   */
  async findByEmail(email, options = {}) {
    const { includePreferences = false, useCache = true } = options;

    const cacheKey = `${this.cachePrefix}email:${Buffer.from(email).toString('base64')}`;

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug(`Cache hit for user email: ${email}`);
          return cached;
        }
      }

      let query = 'SELECT * FROM users WHERE email = $1 AND status = $2';
      const params = [email, 'active'];

      if (includePreferences) {
        query = `
          SELECT u.*, up.preferences, up.learning_style, up.difficulty_preference
          FROM users u
          LEFT JOIN user_preferences up ON u.id = up.user_id
          WHERE u.email = $1 AND u.status = $2
        `;
      }

      const result = await this.executeQuery(query, params);
      const user = result.length > 0 ? result[0] : null;

      if (user && useCache) {
        await this.setCache(cacheKey, user, this.cacheTtl);
      }

      return user;

    } catch (error) {
      this.logger.error(`Error finding user by email ${email}:`, error);
      throw this.wrapDatabaseError(error, 'findByEmail', { email, options });
    }
  }

  /**
   * Create user with default preferences
   */
  async createWithPreferences(userData, preferences = {}) {
    try {
      return await this.transaction(async (tx) => {
        // Create the user
        const user = await this.createWithTransaction(tx, {
          ...userData,
          status: 'active',
          created_at: new Date(),
          last_login: null
        });

        // Create default preferences
        const defaultPreferences = {
          user_id: user.id,
          learning_style: preferences.learning_style || 'visual',
          difficulty_preference: preferences.difficulty_preference || 3,
          preferred_categories: preferences.preferred_categories || [],
          notification_settings: preferences.notification_settings || {
            email_notifications: true,
            push_notifications: false,
            learning_reminders: true
          },
          privacy_settings: preferences.privacy_settings || {
            profile_visibility: 'private',
            progress_sharing: false
          },
          preferences: preferences.custom || {},
          created_at: new Date()
        };

        await this.createUserPreferences(tx, defaultPreferences);

        // Initialize learning progress tracking
        await this.initializeLearningProgress(tx, user.id);

        this.logger.debug(`Created user with preferences: ${user.email}`);
        return user;
      });

    } catch (error) {
      this.logger.error('Error creating user with preferences:', error);
      throw this.wrapDatabaseError(error, 'createWithPreferences', { userData });
    }
  }

  /**
   * Update user preferences
   */
  async updatePreferences(userId, preferences, options = {}) {
    const { merge = true } = options;

    try {
      return await this.transaction(async (tx) => {
        // Get existing preferences
        const existingQuery = 'SELECT * FROM user_preferences WHERE user_id = $1';
        const existing = await tx.executeQuery(existingQuery, [userId]);

        let query, params;

        if (existing.length === 0) {
          // Create new preferences
          query = `
            INSERT INTO user_preferences 
            (user_id, learning_style, difficulty_preference, preferred_categories, 
             notification_settings, privacy_settings, preferences, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
            RETURNING *
          `;
          params = [
            userId,
            preferences.learning_style || 'visual',
            preferences.difficulty_preference || 3,
            JSON.stringify(preferences.preferred_categories || []),
            JSON.stringify(preferences.notification_settings || {}),
            JSON.stringify(preferences.privacy_settings || {}),
            JSON.stringify(preferences.custom || {})
          ];
        } else {
          // Update existing preferences
          const current = existing[0];
          const updated = merge ? {
            learning_style: preferences.learning_style || current.learning_style,
            difficulty_preference: preferences.difficulty_preference || current.difficulty_preference,
            preferred_categories: preferences.preferred_categories || current.preferred_categories,
            notification_settings: { ...current.notification_settings, ...preferences.notification_settings },
            privacy_settings: { ...current.privacy_settings, ...preferences.privacy_settings },
            preferences: { ...current.preferences, ...preferences.custom }
          } : preferences;

          query = `
            UPDATE user_preferences 
            SET learning_style = $2,
                difficulty_preference = $3,
                preferred_categories = $4,
                notification_settings = $5,
                privacy_settings = $6,
                preferences = $7,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = $1
            RETURNING *
          `;
          params = [
            userId,
            updated.learning_style,
            updated.difficulty_preference,
            JSON.stringify(updated.preferred_categories),
            JSON.stringify(updated.notification_settings),
            JSON.stringify(updated.privacy_settings),
            JSON.stringify(updated.preferences)
          ];
        }

        const result = await tx.executeQuery(query, params);
        
        // Invalidate user cache
        await this.invalidateCache(userId);
        
        return result[0];
      });

    } catch (error) {
      this.logger.error(`Error updating preferences for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'updatePreferences', { userId, preferences });
    }
  }

  /**
   * Track learning progress for a topic
   */
  async updateLearningProgress(userId, topicId, progressData, options = {}) {
    const { 
      status = 'in_progress',
      completionPercentage = null,
      timeSpent = null,
      notes = null 
    } = progressData;

    try {
      return await this.transaction(async (tx) => {
        // Check if progress record exists
        const existingQuery = `
          SELECT * FROM user_topic_progress 
          WHERE user_id = $1 AND topic_id = $2
        `;
        const existing = await tx.executeQuery(existingQuery, [userId, topicId]);

        let query, params;

        if (existing.length === 0) {
          // Create new progress record
          query = `
            INSERT INTO user_topic_progress 
            (user_id, topic_id, status, completion_percentage, time_spent_minutes, 
             notes, started_at, last_accessed_at, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            RETURNING *
          `;
          params = [userId, topicId, status, completionPercentage, timeSpent, notes];
        } else {
          // Update existing progress
          const current = existing[0];
          const updatedTimeSpent = timeSpent ? 
            (current.time_spent_minutes || 0) + timeSpent : 
            current.time_spent_minutes;

          query = `
            UPDATE user_topic_progress 
            SET status = $3,
                completion_percentage = COALESCE($4, completion_percentage),
                time_spent_minutes = $5,
                notes = COALESCE($6, notes),
                last_accessed_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
          `;

          if (status === 'completed' && !current.completed_at) {
            query += ', completed_at = CURRENT_TIMESTAMP';
          }

          query += ' WHERE user_id = $1 AND topic_id = $2 RETURNING *';
          
          params = [userId, topicId, status, completionPercentage, updatedTimeSpent, notes];
        }

        const result = await tx.executeQuery(query, params);
        
        // Update user's overall learning statistics
        await this.updateLearningStats(tx, userId);
        
        return result[0];
      });

    } catch (error) {
      this.logger.error(`Error updating learning progress for user ${userId}, topic ${topicId}:`, error);
      throw this.wrapDatabaseError(error, 'updateLearningProgress', { userId, topicId, progressData });
    }
  }

  /**
   * Get user's learning progress with analytics
   */
  async getLearningProgress(userId, options = {}) {
    const { 
      topicIds = null,
      status = null,
      includeStats = true,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getLearningProgress', { userId, topicIds, status, includeStats });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Get progress records
      const qb = this.createQueryBuilder()
        .select([
          'utp.*',
          't.name as topic_name',
          't.category as topic_category',
          't.difficulty_level'
        ])
        .join('topics t', 'utp.topic_id = t.id')
        .where('utp.user_id', userId);

      if (topicIds && topicIds.length > 0) {
        qb.whereIn('utp.topic_id', topicIds);
      }

      if (status) {
        qb.where('utp.status', status);
      }

      const { query, parameters } = qb
        .orderBy('utp.last_accessed_at', 'DESC')
        .build();

      // Replace table name in query
      const finalQuery = query.replace('FROM user_topic_progress', 'FROM user_topic_progress utp');
      const progress = await this.executeQuery(finalQuery, parameters);

      let result = { progress };

      // Include statistics if requested
      if (includeStats) {
        const stats = await this.getUserLearningStats(userId, { useCache: false });
        result.statistics = stats;
      }

      if (useCache) {
        await this.setCache(cacheKey, result, 900); // 15 minutes
      }

      return result;

    } catch (error) {
      this.logger.error(`Error getting learning progress for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'getLearningProgress', { userId, options });
    }
  }

  /**
   * Get user learning statistics
   */
  async getUserLearningStats(userId, options = {}) {
    const { useCache = true } = options;

    const cacheKey = `${this.cachePrefix}stats:${userId}`;

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const query = `
        SELECT 
          COUNT(*) as total_topics,
          COUNT(*) FILTER (WHERE status = 'completed') as completed_topics,
          COUNT(*) FILTER (WHERE status = 'in_progress') as in_progress_topics,
          COUNT(*) FILTER (WHERE status = 'not_started') as not_started_topics,
          AVG(completion_percentage) FILTER (WHERE completion_percentage IS NOT NULL) as avg_completion,
          SUM(time_spent_minutes) as total_time_spent,
          AVG(time_spent_minutes) FILTER (WHERE time_spent_minutes > 0) as avg_time_per_topic,
          COUNT(DISTINCT DATE(last_accessed_at)) as active_days_last_30,
          MAX(last_accessed_at) as last_activity
        FROM user_topic_progress
        WHERE user_id = $1
          AND last_accessed_at >= NOW() - INTERVAL '30 days'
      `;

      const result = await this.executeQuery(query, [userId]);
      const stats = result[0];

      // Get category breakdown
      const categoryQuery = `
        SELECT 
          t.category,
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE utp.status = 'completed') as completed,
          AVG(utp.completion_percentage) as avg_completion
        FROM user_topic_progress utp
        JOIN topics t ON utp.topic_id = t.id
        WHERE utp.user_id = $1
        GROUP BY t.category
        ORDER BY completed DESC, total DESC
      `;

      const categoryStats = await this.executeQuery(categoryQuery, [userId]);

      const learningStats = {
        overview: {
          total_topics: parseInt(stats.total_topics) || 0,
          completed_topics: parseInt(stats.completed_topics) || 0,
          in_progress_topics: parseInt(stats.in_progress_topics) || 0,
          not_started_topics: parseInt(stats.not_started_topics) || 0,
          completion_rate: stats.total_topics > 0 ? 
            Math.round((stats.completed_topics / stats.total_topics) * 100) : 0,
          avg_completion: Math.round(parseFloat(stats.avg_completion) || 0),
          total_time_spent: parseInt(stats.total_time_spent) || 0,
          avg_time_per_topic: Math.round(parseFloat(stats.avg_time_per_topic) || 0),
          active_days_last_30: parseInt(stats.active_days_last_30) || 0,
          last_activity: stats.last_activity
        },
        by_category: categoryStats.map(cat => ({
          category: cat.category,
          total: parseInt(cat.total),
          completed: parseInt(cat.completed),
          completion_rate: cat.total > 0 ? Math.round((cat.completed / cat.total) * 100) : 0,
          avg_completion: Math.round(parseFloat(cat.avg_completion) || 0)
        })),
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, learningStats, 1800); // 30 minutes
      }

      return learningStats;

    } catch (error) {
      this.logger.error(`Error getting learning stats for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'getUserLearningStats', { userId });
    }
  }

  /**
   * Create or update learning path for user
   */
  async createLearningPath(userId, pathData, options = {}) {
    const { 
      name,
      description,
      topicIds,
      difficulty = 'intermediate',
      estimatedDuration = null 
    } = pathData;

    try {
      return await this.transaction(async (tx) => {
        // Create learning path
        const pathQuery = `
          INSERT INTO user_learning_paths 
          (user_id, name, description, difficulty, estimated_duration_hours, 
           topic_count, status, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, 'active', CURRENT_TIMESTAMP)
          RETURNING *
        `;

        const path = await tx.executeQuery(pathQuery, [
          userId, name, description, difficulty, estimatedDuration, topicIds.length
        ]);

        const pathId = path[0].id;

        // Add topics to the path
        for (let i = 0; i < topicIds.length; i++) {
          const topicQuery = `
            INSERT INTO learning_path_topics 
            (learning_path_id, topic_id, sequence_order, status, created_at)
            VALUES ($1, $2, $3, 'not_started', CURRENT_TIMESTAMP)
          `;

          await tx.executeQuery(topicQuery, [pathId, topicIds[i], i + 1]);
        }

        this.logger.debug(`Created learning path for user ${userId}: ${name}`);
        return path[0];
      });

    } catch (error) {
      this.logger.error(`Error creating learning path for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'createLearningPath', { userId, pathData });
    }
  }

  /**
   * Get user's learning paths with progress
   */
  async getLearningPaths(userId, options = {}) {
    const { status = 'active', includeProgress = true, useCache = true } = options;

    const cacheKey = this.generateCacheKey('getLearningPaths', { userId, status, includeProgress });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Get learning paths
      const pathsQuery = `
        SELECT ulp.*,
               COUNT(lpt.topic_id) as total_topics,
               COUNT(lpt.topic_id) FILTER (WHERE lpt.status = 'completed') as completed_topics,
               AVG(CASE WHEN utp.completion_percentage IS NOT NULL 
                   THEN utp.completion_percentage ELSE 0 END) as avg_progress
        FROM user_learning_paths ulp
        LEFT JOIN learning_path_topics lpt ON ulp.id = lpt.learning_path_id
        LEFT JOIN user_topic_progress utp ON lpt.topic_id = utp.topic_id AND utp.user_id = ulp.user_id
        WHERE ulp.user_id = $1 AND ulp.status = $2
        GROUP BY ulp.id
        ORDER BY ulp.created_at DESC
      `;

      const paths = await this.executeQuery(pathsQuery, [userId, status]);

      // Get detailed progress for each path if requested
      if (includeProgress && paths.length > 0) {
        for (const path of paths) {
          const topicsQuery = `
            SELECT lpt.*, t.name as topic_name, t.category, t.difficulty_level,
                   utp.status as progress_status, utp.completion_percentage,
                   utp.last_accessed_at
            FROM learning_path_topics lpt
            JOIN topics t ON lpt.topic_id = t.id
            LEFT JOIN user_topic_progress utp ON lpt.topic_id = utp.topic_id AND utp.user_id = $1
            WHERE lpt.learning_path_id = $2
            ORDER BY lpt.sequence_order ASC
          `;

          const topics = await this.executeQuery(topicsQuery, [userId, path.id]);
          path.topics = topics;
        }
      }

      if (useCache) {
        await this.setCache(cacheKey, paths, 1800);
      }

      return paths;

    } catch (error) {
      this.logger.error(`Error getting learning paths for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'getLearningPaths', { userId, options });
    }
  }

  /**
   * Record user activity for analytics
   */
  async recordActivity(userId, activityData, options = {}) {
    const {
      activity_type,
      entity_type = null,
      entity_id = null,
      metadata = {},
      duration_seconds = null
    } = activityData;

    try {
      const query = `
        INSERT INTO user_activities 
        (user_id, activity_type, entity_type, entity_id, metadata, 
         duration_seconds, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
        RETURNING id
      `;

      const result = await this.executeQuery(query, [
        userId,
        activity_type,
        entity_type,
        entity_id,
        JSON.stringify(metadata),
        duration_seconds
      ]);

      // Update user's last activity
      await this.update(userId, { last_activity: new Date() });

      return result[0];

    } catch (error) {
      this.logger.error(`Error recording activity for user ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'recordActivity', { userId, activityData });
    }
  }

  /**
   * Helper method to create user preferences
   */
  async createUserPreferences(tx, preferences) {
    const query = `
      INSERT INTO user_preferences 
      (user_id, learning_style, difficulty_preference, preferred_categories, 
       notification_settings, privacy_settings, preferences, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id
    `;

    return await tx.executeQuery(query, [
      preferences.user_id,
      preferences.learning_style,
      preferences.difficulty_preference,
      JSON.stringify(preferences.preferred_categories),
      JSON.stringify(preferences.notification_settings),
      JSON.stringify(preferences.privacy_settings),
      JSON.stringify(preferences.preferences),
      preferences.created_at
    ]);
  }

  /**
   * Helper method to initialize learning progress tracking
   */
  async initializeLearningProgress(tx, userId) {
    // This could initialize with some default topics or be left empty
    // For now, we'll just log that the user is ready for learning tracking
    this.logger.debug(`Initialized learning progress tracking for user ${userId}`);
  }

  /**
   * Helper method to update user learning statistics
   */
  async updateLearningStats(tx, userId) {
    // Update user's learning statistics in the users table
    const statsQuery = `
      UPDATE users 
      SET total_topics_studied = (
        SELECT COUNT(*) FROM user_topic_progress WHERE user_id = $1
      ),
      topics_completed = (
        SELECT COUNT(*) FROM user_topic_progress WHERE user_id = $1 AND status = 'completed'
      ),
      total_study_time = (
        SELECT COALESCE(SUM(time_spent_minutes), 0) FROM user_topic_progress WHERE user_id = $1
      ),
      last_activity = CURRENT_TIMESTAMP
      WHERE id = $1
    `;

    await tx.executeQuery(statsQuery, [userId]);
  }
}

module.exports = UserRepository;