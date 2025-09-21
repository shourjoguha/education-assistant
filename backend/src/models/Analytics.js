const Joi = require('joi');
const BaseModel = require('./base/BaseModel');

/**
 * Analytics Model
 * Represents analytics data aggregation and reporting
 */
class Analytics extends BaseModel {
  constructor(data = {}) {
    super(data);
    this.metrics = {};
    this.aggregations = {};
  }

  /**
   * Define validation schema for Analytics
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      metric_type: Joi.string()
        .valid(
          'user_activity',
          'learning_progress',
          'content_engagement',
          'topic_popularity',
          'search_analytics',
          'system_performance',
          'recommendation_effectiveness',
          'path_completion',
          'skill_assessment',
          'feedback_analysis'
        )
        .required()
        .messages({
          'any.only': 'Metric type must be one of the predefined types'
        }),
      
      entity_type: Joi.string()
        .valid('user', 'topic', 'content', 'document', 'learning_path', 'system', 'global')
        .required()
        .messages({
          'any.only': 'Entity type must be one of the predefined types'
        }),
      
      entity_id: Joi.alternatives()
        .try(
          Joi.number().integer().positive(),
          Joi.string().valid('global', 'system')
        )
        .allow(null)
        .optional(),
      
      time_period: Joi.string()
        .valid('hourly', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom')
        .required(),
      
      start_date: Joi.date()
        .required()
        .messages({
          'any.required': 'Start date is required'
        }),
      
      end_date: Joi.date()
        .greater(Joi.ref('start_date'))
        .required()
        .messages({
          'date.greater': 'End date must be after start date',
          'any.required': 'End date is required'
        }),
      
      metrics: Joi.object({
        // User activity metrics
        active_users: Joi.number().integer().min(0).optional(),
        new_users: Joi.number().integer().min(0).optional(),
        returning_users: Joi.number().integer().min(0).optional(),
        session_count: Joi.number().integer().min(0).optional(),
        avg_session_duration_minutes: Joi.number().min(0).precision(2).optional(),
        
        // Learning progress metrics
        paths_started: Joi.number().integer().min(0).optional(),
        paths_completed: Joi.number().integer().min(0).optional(),
        steps_completed: Joi.number().integer().min(0).optional(),
        avg_completion_rate: Joi.number().min(0).max(1).precision(4).optional(),
        avg_time_to_completion_hours: Joi.number().min(0).precision(2).optional(),
        
        // Content engagement metrics
        content_views: Joi.number().integer().min(0).optional(),
        unique_content_views: Joi.number().integer().min(0).optional(),
        avg_time_on_content_minutes: Joi.number().min(0).precision(2).optional(),
        content_ratings_count: Joi.number().integer().min(0).optional(),
        avg_content_rating: Joi.number().min(1).max(5).precision(2).optional(),
        
        // Topic popularity metrics
        topic_searches: Joi.number().integer().min(0).optional(),
        topic_views: Joi.number().integer().min(0).optional(),
        learning_paths_including_topic: Joi.number().integer().min(0).optional(),
        avg_topic_difficulty: Joi.number().min(1).max(5).precision(2).optional(),
        
        // Search analytics
        search_queries: Joi.number().integer().min(0).optional(),
        successful_searches: Joi.number().integer().min(0).optional(),
        avg_results_per_search: Joi.number().min(0).precision(2).optional(),
        zero_result_searches: Joi.number().integer().min(0).optional(),
        
        // System performance metrics
        avg_response_time_ms: Joi.number().min(0).precision(2).optional(),
        error_rate: Joi.number().min(0).max(1).precision(4).optional(),
        uptime_percentage: Joi.number().min(0).max(100).precision(2).optional(),
        
        // Recommendation effectiveness
        recommendations_shown: Joi.number().integer().min(0).optional(),
        recommendations_clicked: Joi.number().integer().min(0).optional(),
        recommendation_click_rate: Joi.number().min(0).max(1).precision(4).optional(),
        
        // Custom metrics
        custom_metrics: Joi.object().optional()
      })
        .required(),
      
      aggregation_level: Joi.string()
        .valid('raw', 'summary', 'detailed')
        .default('summary')
        .optional(),
      
      filters: Joi.object({
        user_roles: Joi.array().items(Joi.string()).optional(),
        topic_categories: Joi.array().items(Joi.string()).optional(),
        difficulty_levels: Joi.array().items(Joi.number().integer().min(1).max(5)).optional(),
        content_types: Joi.array().items(Joi.string()).optional(),
        user_segments: Joi.array().items(Joi.string()).optional(),
        geographic_regions: Joi.array().items(Joi.string()).optional()
      })
        .default({})
        .optional(),
      
      metadata: Joi.object({
        data_source: Joi.string().max(100).optional(),
        collection_method: Joi.string().max(100).optional(),
        sample_size: Joi.number().integer().min(0).optional(),
        confidence_level: Joi.number().min(0).max(1).optional(),
        margin_of_error: Joi.number().min(0).max(1).optional(),
        notes: Joi.string().max(1000).optional()
      })
        .default({})
        .optional(),
      
      status: Joi.string()
        .valid('collecting', 'processing', 'completed', 'failed', 'archived')
        .default('collecting')
        .optional(),
      
      generated_by: Joi.string()
        .valid('system', 'scheduled_job', 'user_request', 'api_call')
        .default('system')
        .optional(),
      
      generated_at: Joi.date()
        .default(() => new Date())
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'metric_type', 'entity_type', 'entity_id', 'time_period',
      'start_date', 'end_date', 'metrics', 'aggregation_level',
      'filters', 'metadata'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'metric_type', 'entity_type', 'entity_id', 'time_period',
      'start_date', 'end_date', 'metrics', 'aggregation_level',
      'filters', 'metadata', 'status', 'generated_by', 'generated_at',
      'created_at', 'updated_at'
    ];
  }

  /**
   * Calculate derived metrics from base metrics
   */
  calculateDerivedMetrics() {
    const metrics = this.get('metrics') || {};
    const derived = {};

    // User engagement metrics
    if (metrics.active_users && metrics.session_count) {
      derived.avg_sessions_per_user = Math.round((metrics.session_count / metrics.active_users) * 100) / 100;
    }

    if (metrics.returning_users && metrics.active_users) {
      derived.user_retention_rate = Math.round((metrics.returning_users / metrics.active_users) * 10000) / 100;
    }

    // Learning effectiveness metrics
    if (metrics.paths_completed && metrics.paths_started) {
      derived.path_completion_rate = Math.round((metrics.paths_completed / metrics.paths_started) * 10000) / 100;
    }

    if (metrics.recommendations_clicked && metrics.recommendations_shown) {
      derived.recommendation_effectiveness = Math.round((metrics.recommendations_clicked / metrics.recommendations_shown) * 10000) / 100;
    }

    // Search effectiveness
    if (metrics.successful_searches && metrics.search_queries) {
      derived.search_success_rate = Math.round((metrics.successful_searches / metrics.search_queries) * 10000) / 100;
    }

    if (metrics.zero_result_searches && metrics.search_queries) {
      derived.zero_result_rate = Math.round((metrics.zero_result_searches / metrics.search_queries) * 10000) / 100;
    }

    // Content engagement
    if (metrics.unique_content_views && metrics.content_views) {
      derived.content_uniqueness_ratio = Math.round((metrics.unique_content_views / metrics.content_views) * 10000) / 100;
    }

    // Update metrics with derived values
    const updatedMetrics = { ...metrics, ...derived };
    this.set('metrics', updatedMetrics);

    this.emit('derived_metrics.calculated', { derived });

    return derived;
  }

  /**
   * Add metric value
   */
  addMetric(metricName, value) {
    if (typeof value !== 'number' || value < 0) {
      throw new Error('Metric value must be a non-negative number');
    }

    const metrics = this.get('metrics') || {};
    metrics[metricName] = value;
    
    this.set('metrics', metrics);
    this.emit('metric.added', { metricName, value });

    return this;
  }

  /**
   * Increment metric value
   */
  incrementMetric(metricName, increment = 1) {
    const metrics = this.get('metrics') || {};
    const currentValue = metrics[metricName] || 0;
    
    metrics[metricName] = currentValue + increment;
    this.set('metrics', metrics);
    this.emit('metric.incremented', { metricName, increment, newValue: metrics[metricName] });

    return this;
  }

  /**
   * Get metric value
   */
  getMetric(metricName, defaultValue = 0) {
    const metrics = this.get('metrics') || {};
    return metrics[metricName] !== undefined ? metrics[metricName] : defaultValue;
  }

  /**
   * Compare with another analytics record
   */
  compareWith(otherAnalytics) {
    const thisMetrics = this.get('metrics') || {};
    const otherMetrics = otherAnalytics.get('metrics') || {};
    
    const comparison = {};
    
    // Get all unique metric names
    const allMetrics = new Set([...Object.keys(thisMetrics), ...Object.keys(otherMetrics)]);
    
    for (const metricName of allMetrics) {
      const thisValue = thisMetrics[metricName] || 0;
      const otherValue = otherMetrics[metricName] || 0;
      
      const difference = thisValue - otherValue;
      const percentageChange = otherValue !== 0 ? (difference / otherValue) * 100 : 0;
      
      comparison[metricName] = {
        current: thisValue,
        previous: otherValue,
        difference: Math.round(difference * 100) / 100,
        percentage_change: Math.round(percentageChange * 100) / 100,
        trend: difference > 0 ? 'up' : difference < 0 ? 'down' : 'stable'
      };
    }
    
    return comparison;
  }

  /**
   * Generate summary statistics
   */
  generateSummary() {
    const metrics = this.get('metrics') || {};
    const metricValues = Object.values(metrics).filter(v => typeof v === 'number');
    
    if (metricValues.length === 0) {
      return null;
    }

    const sum = metricValues.reduce((acc, val) => acc + val, 0);
    const avg = sum / metricValues.length;
    const min = Math.min(...metricValues);
    const max = Math.max(...metricValues);
    
    // Calculate median
    const sorted = [...metricValues].sort((a, b) => a - b);
    const median = sorted.length % 2 === 0
      ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)];

    return {
      total_metrics: Object.keys(metrics).length,
      sum: Math.round(sum * 100) / 100,
      average: Math.round(avg * 100) / 100,
      median: Math.round(median * 100) / 100,
      minimum: min,
      maximum: max,
      range: max - min
    };
  }

  /**
   * Apply filters to determine if record matches criteria
   */
  matchesFilters(filterCriteria) {
    const recordFilters = this.get('filters') || {};
    
    for (const [filterKey, filterValues] of Object.entries(filterCriteria)) {
      const recordValues = recordFilters[filterKey];
      
      if (!recordValues || !Array.isArray(recordValues)) {
        continue;
      }
      
      // Check if any filter value matches record values
      const hasMatch = filterValues.some(value => recordValues.includes(value));
      if (!hasMatch) {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Get time period duration in days
   */
  getTimePeriodDuration() {
    const startDate = this.get('start_date');
    const endDate = this.get('end_date');
    
    if (!startDate || !endDate) {
      return null;
    }
    
    const diffTime = Math.abs(endDate - startDate);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  /**
   * Check if analytics record is current (within last period)
   */
  isCurrent() {
    const endDate = this.get('end_date');
    const timePeriod = this.get('time_period');
    
    if (!endDate) {
      return false;
    }
    
    const now = new Date();
    const periodDurations = {
      'hourly': 1000 * 60 * 60, // 1 hour
      'daily': 1000 * 60 * 60 * 24, // 1 day
      'weekly': 1000 * 60 * 60 * 24 * 7, // 1 week
      'monthly': 1000 * 60 * 60 * 24 * 30, // 30 days
      'quarterly': 1000 * 60 * 60 * 24 * 90, // 90 days
      'yearly': 1000 * 60 * 60 * 24 * 365 // 365 days
    };
    
    const periodDuration = periodDurations[timePeriod] || periodDurations['daily'];
    const timeSinceEnd = now - endDate;
    
    return timeSinceEnd <= periodDuration;
  }

  /**
   * Export metrics to different formats
   */
  exportMetrics(format = 'json') {
    const data = {
      metadata: {
        metric_type: this.get('metric_type'),
        entity_type: this.get('entity_type'),
        entity_id: this.get('entity_id'),
        time_period: this.get('time_period'),
        start_date: this.get('start_date'),
        end_date: this.get('end_date'),
        generated_at: this.get('generated_at')
      },
      metrics: this.get('metrics'),
      summary: this.generateSummary(),
      filters: this.get('filters')
    };

    switch (format.toLowerCase()) {
      case 'csv':
        return this.convertToCSV(data);
      case 'json':
      default:
        return JSON.stringify(data, null, 2);
    }
  }

  /**
   * Convert metrics to CSV format
   */
  convertToCSV(data) {
    const metrics = data.metrics || {};
    const headers = ['metric_name', 'value'];
    const rows = Object.entries(metrics).map(([name, value]) => [name, value]);
    
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n');
    
    return csvContent;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.summary = this.generateSummary();
    json.time_period_duration_days = this.getTimePeriodDuration();
    json.is_current = this.isCurrent();
    
    // Include derived metrics if requested
    if (options.includeDerived) {
      this.calculateDerivedMetrics();
    }
    
    return json;
  }

  /**
   * Create analytics record with automatic derived metrics
   */
  static create(data) {
    const analytics = new Analytics(data);
    
    // Calculate derived metrics
    analytics.calculateDerivedMetrics();
    
    return analytics;
  }

  /**
   * Aggregate multiple analytics records
   */
  static aggregate(analyticsRecords, aggregationType = 'sum') {
    if (!Array.isArray(analyticsRecords) || analyticsRecords.length === 0) {
      throw new Error('Analytics records array is required for aggregation');
    }

    const firstRecord = analyticsRecords[0];
    const aggregatedMetrics = {};
    
    // Get all unique metric names
    const allMetricNames = new Set();
    analyticsRecords.forEach(record => {
      const metrics = record.get('metrics') || {};
      Object.keys(metrics).forEach(name => allMetricNames.add(name));
    });

    // Aggregate each metric
    for (const metricName of allMetricNames) {
      const values = analyticsRecords
        .map(record => record.getMetric(metricName, 0))
        .filter(value => typeof value === 'number');

      if (values.length === 0) continue;

      switch (aggregationType) {
        case 'sum':
          aggregatedMetrics[metricName] = values.reduce((sum, val) => sum + val, 0);
          break;
        case 'average':
          aggregatedMetrics[metricName] = values.reduce((sum, val) => sum + val, 0) / values.length;
          break;
        case 'max':
          aggregatedMetrics[metricName] = Math.max(...values);
          break;
        case 'min':
          aggregatedMetrics[metricName] = Math.min(...values);
          break;
        default:
          aggregatedMetrics[metricName] = values.reduce((sum, val) => sum + val, 0);
      }
    }

    // Create aggregated record
    const aggregatedData = {
      metric_type: firstRecord.get('metric_type'),
      entity_type: 'global',
      entity_id: 'aggregated',
      time_period: firstRecord.get('time_period'),
      start_date: new Date(Math.min(...analyticsRecords.map(r => r.get('start_date')))),
      end_date: new Date(Math.max(...analyticsRecords.map(r => r.get('end_date')))),
      metrics: aggregatedMetrics,
      aggregation_level: 'summary',
      metadata: {
        aggregation_type: aggregationType,
        source_records_count: analyticsRecords.length,
        aggregated_at: new Date()
      }
    };

    return new Analytics(aggregatedData);
  }

  /**
   * Get available metric types
   */
  static getAvailableMetricTypes() {
    return [
      { type: 'user_activity', description: 'User activity and engagement metrics' },
      { type: 'learning_progress', description: 'Learning progress and completion metrics' },
      { type: 'content_engagement', description: 'Content viewing and interaction metrics' },
      { type: 'topic_popularity', description: 'Topic popularity and usage metrics' },
      { type: 'search_analytics', description: 'Search behavior and effectiveness metrics' },
      { type: 'system_performance', description: 'System performance and reliability metrics' },
      { type: 'recommendation_effectiveness', description: 'Recommendation system performance' },
      { type: 'path_completion', description: 'Learning path completion analytics' },
      { type: 'skill_assessment', description: 'Skill assessment and progression metrics' },
      { type: 'feedback_analysis', description: 'User feedback and satisfaction metrics' }
    ];
  }

  /**
   * Get available time periods
   */
  static getAvailableTimePeriods() {
    return [
      { period: 'hourly', description: 'Hourly aggregation' },
      { period: 'daily', description: 'Daily aggregation' },
      { period: 'weekly', description: 'Weekly aggregation' },
      { period: 'monthly', description: 'Monthly aggregation' },
      { period: 'quarterly', description: 'Quarterly aggregation' },
      { period: 'yearly', description: 'Yearly aggregation' },
      { period: 'custom', description: 'Custom time period' }
    ];
  }
}

module.exports = Analytics;