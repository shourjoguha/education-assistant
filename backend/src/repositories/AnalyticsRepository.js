const BaseRepository = require('./base/BaseRepository');

/**
 * Analytics Repository
 * Handles usage tracking, metrics collection, and recommendation history
 */
class AnalyticsRepository extends BaseRepository {
  constructor(database, cache, logger) {
    super(database, cache, logger);
  }

  /**
   * Override base methods
   */
  getTableName() {
    return 'analytics_events';
  }

  getCachePrefix() {
    return 'analytics:';
  }

  getCacheTtl() {
    return 3600; // 1 hour for analytics data
  }

  /**
   * Track user interaction event
   */
  async trackEvent(eventData, options = {}) {
    const {
      user_id,
      event_type,
      entity_type = null,
      entity_id = null,
      properties = {},
      session_id = null,
      ip_address = null,
      user_agent = null
    } = eventData;

    try {
      const query = `
        INSERT INTO analytics_events 
        (user_id, event_type, entity_type, entity_id, properties, 
         session_id, ip_address, user_agent, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
        RETURNING id, created_at
      `;

      const result = await this.executeQuery(query, [
        user_id,
        event_type,
        entity_type,
        entity_id,
        JSON.stringify(properties),
        session_id,
        ip_address,
        user_agent
      ]);

      // Invalidate related analytics caches
      await this.invalidateCachePattern('getUserAnalytics:*');
      await this.invalidateCachePattern('getSystemMetrics:*');

      this.logger.debug(`Tracked event: ${event_type} for user ${user_id}`);
      return result[0];

    } catch (error) {
      this.logger.error('Error tracking analytics event:', error);
      throw this.wrapDatabaseError(error, 'trackEvent', { eventData });
    }
  }

  /**
   * Get user analytics and behavior patterns
   */
  async getUserAnalytics(userId, options = {}) {
    const { 
      timeRange = '30 days',
      eventTypes = null,
      includeDetails = false,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getUserAnalytics', { userId, timeRange, eventTypes, includeDetails });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Get event summary
      let summaryQuery = `
        SELECT 
          event_type,
          COUNT(*) as event_count,
          COUNT(DISTINCT DATE(created_at)) as active_days,
          MIN(created_at) as first_event,
          MAX(created_at) as last_event
        FROM analytics_events
        WHERE user_id = $1 
          AND created_at >= NOW() - INTERVAL '${timeRange}'
      `;

      const params = [userId];
      let paramIndex = 2;

      if (eventTypes && eventTypes.length > 0) {
        const placeholders = eventTypes.map(() => `$${paramIndex++}`).join(', ');
        summaryQuery += ` AND event_type IN (${placeholders})`;
        params.push(...eventTypes);
      }

      summaryQuery += ' GROUP BY event_type ORDER BY event_count DESC';

      const eventSummary = await this.executeQuery(summaryQuery, params);

      // Get daily activity pattern
      const dailyQuery = `
        SELECT 
          DATE(created_at) as date,
          COUNT(*) as events,
          COUNT(DISTINCT event_type) as unique_event_types,
          COUNT(DISTINCT session_id) as sessions
        FROM analytics_events
        WHERE user_id = $1 
          AND created_at >= NOW() - INTERVAL '${timeRange}'
        GROUP BY DATE(created_at)
        ORDER BY date DESC
      `;

      const dailyActivity = await this.executeQuery(dailyQuery, [userId]);

      // Get entity interaction summary
      const entityQuery = `
        SELECT 
          entity_type,
          entity_id,
          COUNT(*) as interaction_count,
          COUNT(DISTINCT event_type) as event_types,
          MAX(created_at) as last_interaction
        FROM analytics_events
        WHERE user_id = $1 
          AND created_at >= NOW() - INTERVAL '${timeRange}'
          AND entity_type IS NOT NULL
        GROUP BY entity_type, entity_id
        ORDER BY interaction_count DESC
        LIMIT 20
      `;

      const entityInteractions = await this.executeQuery(entityQuery, [userId]);

      let analytics = {
        user_id: userId,
        time_range: timeRange,
        summary: {
          total_events: eventSummary.reduce((sum, e) => sum + parseInt(e.event_count), 0),
          unique_event_types: eventSummary.length,
          active_days: Math.max(...dailyActivity.map(d => parseInt(d.events) > 0 ? 1 : 0).concat([0])),
          avg_events_per_day: dailyActivity.length > 0 ? 
            Math.round(eventSummary.reduce((sum, e) => sum + parseInt(e.event_count), 0) / dailyActivity.length) : 0
        },
        event_breakdown: eventSummary,
        daily_activity: dailyActivity,
        top_entities: entityInteractions,
        generated_at: new Date().toISOString()
      };

      // Include detailed events if requested
      if (includeDetails) {
        const detailsQuery = `
          SELECT *
          FROM analytics_events
          WHERE user_id = $1 
            AND created_at >= NOW() - INTERVAL '${timeRange}'
          ORDER BY created_at DESC
          LIMIT 100
        `;

        const detailedEvents = await this.executeQuery(detailsQuery, [userId]);
        analytics.recent_events = detailedEvents;
      }

      if (useCache) {
        await this.setCache(cacheKey, analytics, 1800); // 30 minutes
      }

      return analytics;

    } catch (error) {
      this.logger.error(`Error getting user analytics for ${userId}:`, error);
      throw this.wrapDatabaseError(error, 'getUserAnalytics', { userId, options });
    }
  }

  /**
   * Get system-wide metrics and usage statistics
   */
  async getSystemMetrics(options = {}) {
    const { 
      timeRange = '7 days',
      groupBy = 'day', // 'hour', 'day', 'week'
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getSystemMetrics', { timeRange, groupBy });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Determine date truncation based on groupBy
      const dateTrunc = groupBy === 'hour' ? 'hour' : 
                       groupBy === 'week' ? 'week' : 'day';

      // Get overall metrics
      const overviewQuery = `
        SELECT 
          COUNT(*) as total_events,
          COUNT(DISTINCT user_id) as unique_users,
          COUNT(DISTINCT session_id) as unique_sessions,
          COUNT(DISTINCT event_type) as unique_event_types,
          MIN(created_at) as first_event,
          MAX(created_at) as last_event
        FROM analytics_events
        WHERE created_at >= NOW() - INTERVAL '${timeRange}'
      `;

      const overview = await this.executeQuery(overviewQuery);

      // Get time-series data
      const timeSeriesQuery = `
        SELECT 
          DATE_TRUNC('${dateTrunc}', created_at) as period,
          COUNT(*) as events,
          COUNT(DISTINCT user_id) as unique_users,
          COUNT(DISTINCT session_id) as sessions
        FROM analytics_events
        WHERE created_at >= NOW() - INTERVAL '${timeRange}'
        GROUP BY DATE_TRUNC('${dateTrunc}', created_at)
        ORDER BY period ASC
      `;

      const timeSeries = await this.executeQuery(timeSeriesQuery);

      // Get top events
      const topEventsQuery = `
        SELECT 
          event_type,
          COUNT(*) as count,
          COUNT(DISTINCT user_id) as unique_users
        FROM analytics_events
        WHERE created_at >= NOW() - INTERVAL '${timeRange}'
        GROUP BY event_type
        ORDER BY count DESC
        LIMIT 10
      `;

      const topEvents = await this.executeQuery(topEventsQuery);

      // Get top entities
      const topEntitiesQuery = `
        SELECT 
          entity_type,
          entity_id,
          COUNT(*) as interactions,
          COUNT(DISTINCT user_id) as unique_users,
          COUNT(DISTINCT event_type) as event_types
        FROM analytics_events
        WHERE created_at >= NOW() - INTERVAL '${timeRange}'
          AND entity_type IS NOT NULL
        GROUP BY entity_type, entity_id
        ORDER BY interactions DESC
        LIMIT 20
      `;

      const topEntities = await this.executeQuery(topEntitiesQuery);

      // Get user engagement metrics
      const engagementQuery = `
        SELECT 
          COUNT(DISTINCT user_id) FILTER (WHERE event_count = 1) as single_event_users,
          COUNT(DISTINCT user_id) FILTER (WHERE event_count BETWEEN 2 AND 5) as low_engagement_users,
          COUNT(DISTINCT user_id) FILTER (WHERE event_count BETWEEN 6 AND 20) as medium_engagement_users,
          COUNT(DISTINCT user_id) FILTER (WHERE event_count > 20) as high_engagement_users,
          AVG(event_count) as avg_events_per_user
        FROM (
          SELECT user_id, COUNT(*) as event_count
          FROM analytics_events
          WHERE created_at >= NOW() - INTERVAL '${timeRange}'
          GROUP BY user_id
        ) user_events
      `;

      const engagement = await this.executeQuery(engagementQuery);

      const metrics = {
        time_range: timeRange,
        group_by: groupBy,
        overview: overview[0],
        time_series: timeSeries,
        top_events: topEvents,
        top_entities: topEntities,
        user_engagement: engagement[0],
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, metrics, 1800); // 30 minutes
      }

      return metrics;

    } catch (error) {
      this.logger.error('Error getting system metrics:', error);
      throw this.wrapDatabaseError(error, 'getSystemMetrics', { options });
    }
  }

  /**
   * Track recommendation interactions
   */
  async trackRecommendation(recommendationData, options = {}) {
    const {
      user_id,
      recommendation_type,
      recommended_entity_type,
      recommended_entity_id,
      algorithm_used,
      confidence_score = null,
      context = {},
      interaction_type = 'shown' // 'shown', 'clicked', 'dismissed', 'completed'
    } = recommendationData;

    try {
      const query = `
        INSERT INTO recommendation_history 
        (user_id, recommendation_type, recommended_entity_type, recommended_entity_id,
         algorithm_used, confidence_score, context, interaction_type, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
        RETURNING id
      `;

      const result = await this.executeQuery(query, [
        user_id,
        recommendation_type,
        recommended_entity_type,
        recommended_entity_id,
        algorithm_used,
        confidence_score,
        JSON.stringify(context),
        interaction_type
      ]);

      // Also track as analytics event
      await this.trackEvent({
        user_id,
        event_type: 'recommendation_interaction',
        entity_type: recommended_entity_type,
        entity_id: recommended_entity_id,
        properties: {
          recommendation_type,
          algorithm_used,
          confidence_score,
          interaction_type,
          context
        }
      });

      return result[0];

    } catch (error) {
      this.logger.error('Error tracking recommendation:', error);
      throw this.wrapDatabaseError(error, 'trackRecommendation', { recommendationData });
    }
  }

  /**
   * Get recommendation performance metrics
   */
  async getRecommendationMetrics(options = {}) {
    const { 
      timeRange = '30 days',
      algorithmFilter = null,
      recommendationType = null,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getRecommendationMetrics', { timeRange, algorithmFilter, recommendationType });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      let baseQuery = `
        FROM recommendation_history rh
        WHERE rh.created_at >= NOW() - INTERVAL '${timeRange}'
      `;

      const params = [];
      let paramIndex = 1;

      if (algorithmFilter) {
        baseQuery += ` AND rh.algorithm_used = $${paramIndex++}`;
        params.push(algorithmFilter);
      }

      if (recommendationType) {
        baseQuery += ` AND rh.recommendation_type = $${paramIndex++}`;
        params.push(recommendationType);
      }

      // Get overall metrics
      const overviewQuery = `
        SELECT 
          COUNT(*) as total_recommendations,
          COUNT(DISTINCT user_id) as unique_users,
          COUNT(*) FILTER (WHERE interaction_type = 'clicked') as clicks,
          COUNT(*) FILTER (WHERE interaction_type = 'completed') as completions,
          COUNT(*) FILTER (WHERE interaction_type = 'dismissed') as dismissals,
          AVG(confidence_score) FILTER (WHERE confidence_score IS NOT NULL) as avg_confidence
        ${baseQuery}
      `;

      const overview = await this.executeQuery(overviewQuery, params);

      // Calculate rates
      const totalRecs = parseInt(overview[0].total_recommendations);
      const clicks = parseInt(overview[0].clicks);
      const completions = parseInt(overview[0].completions);

      overview[0].click_through_rate = totalRecs > 0 ? Math.round((clicks / totalRecs) * 100 * 100) / 100 : 0;
      overview[0].completion_rate = clicks > 0 ? Math.round((completions / clicks) * 100 * 100) / 100 : 0;

      // Get performance by algorithm
      const algorithmQuery = `
        SELECT 
          algorithm_used,
          COUNT(*) as recommendations,
          COUNT(*) FILTER (WHERE interaction_type = 'clicked') as clicks,
          COUNT(*) FILTER (WHERE interaction_type = 'completed') as completions,
          AVG(confidence_score) FILTER (WHERE confidence_score IS NOT NULL) as avg_confidence
        ${baseQuery}
        GROUP BY algorithm_used
        ORDER BY recommendations DESC
      `;

      const algorithmPerformance = await this.executeQuery(algorithmQuery, params);

      // Calculate rates for each algorithm
      algorithmPerformance.forEach(alg => {
        const total = parseInt(alg.recommendations);
        const clicks = parseInt(alg.clicks);
        const completions = parseInt(alg.completions);
        
        alg.click_through_rate = total > 0 ? Math.round((clicks / total) * 100 * 100) / 100 : 0;
        alg.completion_rate = clicks > 0 ? Math.round((completions / clicks) * 100 * 100) / 100 : 0;
      });

      // Get performance by recommendation type
      const typeQuery = `
        SELECT 
          recommendation_type,
          COUNT(*) as recommendations,
          COUNT(*) FILTER (WHERE interaction_type = 'clicked') as clicks,
          COUNT(*) FILTER (WHERE interaction_type = 'completed') as completions
        ${baseQuery}
        GROUP BY recommendation_type
        ORDER BY recommendations DESC
      `;

      const typePerformance = await this.executeQuery(typeQuery, params);

      // Calculate rates for each type
      typePerformance.forEach(type => {
        const total = parseInt(type.recommendations);
        const clicks = parseInt(type.clicks);
        const completions = parseInt(type.completions);
        
        type.click_through_rate = total > 0 ? Math.round((clicks / total) * 100 * 100) / 100 : 0;
        type.completion_rate = clicks > 0 ? Math.round((completions / clicks) * 100 * 100) / 100 : 0;
      });

      // Get daily trends
      const trendsQuery = `
        SELECT 
          DATE(created_at) as date,
          COUNT(*) as recommendations,
          COUNT(*) FILTER (WHERE interaction_type = 'clicked') as clicks,
          COUNT(*) FILTER (WHERE interaction_type = 'completed') as completions
        ${baseQuery}
        GROUP BY DATE(created_at)
        ORDER BY date DESC
        LIMIT 30
      `;

      const dailyTrends = await this.executeQuery(trendsQuery, params);

      const metrics = {
        time_range: timeRange,
        overview: overview[0],
        by_algorithm: algorithmPerformance,
        by_type: typePerformance,
        daily_trends: dailyTrends,
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, metrics, 1800); // 30 minutes
      }

      return metrics;

    } catch (error) {
      this.logger.error('Error getting recommendation metrics:', error);
      throw this.wrapDatabaseError(error, 'getRecommendationMetrics', { options });
    }
  }

  /**
   * Get content performance analytics
   */
  async getContentAnalytics(options = {}) {
    const { 
      timeRange = '30 days',
      contentType = null,
      topicId = null,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getContentAnalytics', { timeRange, contentType, topicId });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Get content interaction metrics
      let contentQuery = `
        SELECT 
          ae.entity_id as content_id,
          COUNT(*) as total_interactions,
          COUNT(DISTINCT ae.user_id) as unique_users,
          COUNT(*) FILTER (WHERE ae.event_type = 'content_view') as views,
          COUNT(*) FILTER (WHERE ae.event_type = 'content_complete') as completions,
          AVG(CAST(ae.properties->>'duration_seconds' AS INTEGER)) FILTER (
            WHERE ae.properties->>'duration_seconds' IS NOT NULL
          ) as avg_engagement_time
        FROM analytics_events ae
        WHERE ae.created_at >= NOW() - INTERVAL '${timeRange}'
          AND ae.entity_type = 'content'
      `;

      const params = [];
      let paramIndex = 1;

      if (contentType) {
        contentQuery += ` AND ae.properties->>'content_type' = $${paramIndex++}`;
        params.push(contentType);
      }

      if (topicId) {
        contentQuery += ` AND ae.properties->>'topic_id' = $${paramIndex++}`;
        params.push(topicId.toString());
      }

      contentQuery += `
        GROUP BY ae.entity_id
        HAVING COUNT(*) > 0
        ORDER BY total_interactions DESC
        LIMIT 50
      `;

      const contentMetrics = await this.executeQuery(contentQuery, params);

      // Calculate engagement rates
      contentMetrics.forEach(content => {
        const views = parseInt(content.views);
        const completions = parseInt(content.completions);
        
        content.completion_rate = views > 0 ? Math.round((completions / views) * 100 * 100) / 100 : 0;
        content.avg_engagement_time = Math.round(parseFloat(content.avg_engagement_time) || 0);
      });

      // Get topic performance if not filtered by specific topic
      let topicMetrics = [];
      if (!topicId) {
        const topicQuery = `
          SELECT 
            ae.properties->>'topic_id' as topic_id,
            COUNT(*) as interactions,
            COUNT(DISTINCT ae.user_id) as unique_users,
            COUNT(DISTINCT ae.entity_id) as unique_content_items
          FROM analytics_events ae
          WHERE ae.created_at >= NOW() - INTERVAL '${timeRange}'
            AND ae.entity_type = 'content'
            AND ae.properties->>'topic_id' IS NOT NULL
          GROUP BY ae.properties->>'topic_id'
          ORDER BY interactions DESC
          LIMIT 20
        `;

        topicMetrics = await this.executeQuery(topicQuery);
      }

      const analytics = {
        time_range: timeRange,
        content_performance: contentMetrics,
        topic_performance: topicMetrics,
        summary: {
          total_content_items: contentMetrics.length,
          total_interactions: contentMetrics.reduce((sum, c) => sum + parseInt(c.total_interactions), 0),
          total_unique_users: Math.max(...contentMetrics.map(c => parseInt(c.unique_users)).concat([0])),
          avg_completion_rate: contentMetrics.length > 0 ? 
            Math.round(contentMetrics.reduce((sum, c) => sum + c.completion_rate, 0) / contentMetrics.length * 100) / 100 : 0
        },
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, analytics, 1800);
      }

      return analytics;

    } catch (error) {
      this.logger.error('Error getting content analytics:', error);
      throw this.wrapDatabaseError(error, 'getContentAnalytics', { options });
    }
  }

  /**
   * Clean up old analytics data
   */
  async cleanupOldData(options = {}) {
    const { 
      retentionDays = 365,
      batchSize = 1000 
    } = options;

    try {
      let deletedCount = 0;

      // Delete old analytics events
      const eventsQuery = `
        DELETE FROM analytics_events 
        WHERE id IN (
          SELECT id FROM analytics_events 
          WHERE created_at < NOW() - INTERVAL '${retentionDays} days'
          LIMIT ${batchSize}
        )
      `;

      let result = await this.executeQuery(eventsQuery);
      deletedCount += result.length;

      // Delete old recommendation history
      const recsQuery = `
        DELETE FROM recommendation_history 
        WHERE id IN (
          SELECT id FROM recommendation_history 
          WHERE created_at < NOW() - INTERVAL '${retentionDays} days'
          LIMIT ${batchSize}
        )
      `;

      result = await this.executeQuery(recsQuery);
      deletedCount += result.length;

      // Clear related caches
      await this.invalidateCachePattern('*');

      this.logger.info(`Cleaned up ${deletedCount} old analytics records`);
      return { deleted_count: deletedCount };

    } catch (error) {
      this.logger.error('Error cleaning up old analytics data:', error);
      throw this.wrapDatabaseError(error, 'cleanupOldData', { options });
    }
  }
}

module.exports = AnalyticsRepository;