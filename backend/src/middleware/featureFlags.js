/**
 * Feature Flags Middleware
 * Manages feature rollout and backward compatibility
 */

/**
 * Feature Flag Configuration
 */
const FEATURE_FLAGS = {
  // New refactored services
  'enhanced_search': {
    enabled: true,
    description: 'Enhanced search with vector similarity',
    enabledVersions: ['v2'],
    rolloutPercentage: 100,
    dependencies: ['vector_search']
  },

  'knowledge_graph_v2': {
    enabled: true,
    description: 'Refactored knowledge graph service',
    enabledVersions: ['v2'],
    rolloutPercentage: 100,
    dependencies: []
  },

  'document_chunking': {
    enabled: true,
    description: 'Document chunking and embedding',
    enabledVersions: ['v2'],
    rolloutPercentage: 100,
    dependencies: ['enhanced_search']
  },

  'learning_paths': {
    enabled: true,
    description: 'Personalized learning paths',
    enabledVersions: ['v2'],
    rolloutPercentage: 100,
    dependencies: ['knowledge_graph_v2']
  },

  'analytics_tracking': {
    enabled: true,
    description: 'Enhanced analytics and user tracking',
    enabledVersions: ['v2'],
    rolloutPercentage: 100,
    dependencies: []
  },

  'content_quality_scoring': {
    enabled: true,
    description: 'Automatic content quality assessment',
    enabledVersions: ['v2'],
    rolloutPercentage: 80,
    dependencies: []
  },

  'real_time_recommendations': {
    enabled: false,
    description: 'Real-time content recommendations',
    enabledVersions: ['v2'],
    rolloutPercentage: 0,
    dependencies: ['knowledge_graph_v2', 'analytics_tracking']
  },

  // Legacy compatibility features
  'legacy_api_support': {
    enabled: true,
    description: 'Support for legacy API endpoints',
    enabledVersions: ['v1'],
    rolloutPercentage: 100,
    dependencies: []
  },

  'legacy_response_format': {
    enabled: true,
    description: 'Legacy response format transformation',
    enabledVersions: ['v1'],
    rolloutPercentage: 100,
    dependencies: ['legacy_api_support']
  },

  // Experimental features
  'ai_content_generation': {
    enabled: false,
    description: 'AI-powered content generation',
    enabledVersions: ['v2'],
    rolloutPercentage: 0,
    dependencies: ['enhanced_search'],
    experimental: true
  },

  'collaborative_filtering': {
    enabled: false,
    description: 'Collaborative filtering recommendations',
    enabledVersions: ['v2'],
    rolloutPercentage: 10,
    dependencies: ['analytics_tracking'],
    experimental: true
  }
};

/**
 * Feature flag evaluation context
 */
class FeatureFlagContext {
  constructor(req) {
    this.userId = req.user?.id;
    this.apiVersion = req.apiVersion;
    this.userAgent = req.get('User-Agent');
    this.ipAddress = req.ip;
    this.timestamp = new Date();
    this.sessionId = req.sessionID;
  }

  /**
   * Generate user hash for consistent rollout
   */
  getUserHash() {
    if (!this.userId) {
      return Math.random(); // Anonymous users get random assignment
    }

    // Simple hash function for consistent user assignment
    let hash = 0;
    const str = `${this.userId}`;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash) / 2147483647; // Normalize to 0-1
  }
}

/**
 * Evaluate if a feature flag is enabled for the given context
 */
function evaluateFeatureFlag(flagName, context) {
  const flag = FEATURE_FLAGS[flagName];
  
  if (!flag) {
    return {
      enabled: false,
      reason: 'Flag not found'
    };
  }

  // Check if feature is globally disabled
  if (!flag.enabled) {
    return {
      enabled: false,
      reason: 'Feature globally disabled'
    };
  }

  // Check API version compatibility
  if (flag.enabledVersions && !flag.enabledVersions.includes(context.apiVersion)) {
    return {
      enabled: false,
      reason: `Not enabled for API version ${context.apiVersion}`
    };
  }

  // Check dependencies
  if (flag.dependencies && flag.dependencies.length > 0) {
    for (const dependency of flag.dependencies) {
      const depResult = evaluateFeatureFlag(dependency, context);
      if (!depResult.enabled) {
        return {
          enabled: false,
          reason: `Dependency '${dependency}' not enabled: ${depResult.reason}`
        };
      }
    }
  }

  // Check rollout percentage
  if (flag.rolloutPercentage < 100) {
    const userHash = context.getUserHash();
    const threshold = flag.rolloutPercentage / 100;
    
    if (userHash > threshold) {
      return {
        enabled: false,
        reason: `User not in rollout (${Math.round(userHash * 100)}% > ${flag.rolloutPercentage}%)`
      };
    }
  }

  return {
    enabled: true,
    reason: 'All conditions met'
  };
}

/**
 * Feature flag middleware
 */
function featureFlags(options = {}) {
  const { 
    exposeFlags = false,
    logEvaluations = false 
  } = options;

  return (req, res, next) => {
    const context = new FeatureFlagContext(req);
    
    // Evaluate all feature flags
    req.features = {};
    req.featureEvaluations = {};

    Object.keys(FEATURE_FLAGS).forEach(flagName => {
      const evaluation = evaluateFeatureFlag(flagName, context);
      req.features[flagName] = evaluation.enabled;
      
      if (logEvaluations || exposeFlags) {
        req.featureEvaluations[flagName] = evaluation;
      }
    });

    // Add helper methods
    req.isFeatureEnabled = (flagName) => {
      return req.features[flagName] === true;
    };

    req.requireFeature = (flagName) => {
      if (!req.isFeatureEnabled(flagName)) {
        const flag = FEATURE_FLAGS[flagName];
        const message = flag?.experimental 
          ? `Experimental feature '${flagName}' is not available`
          : `Feature '${flagName}' is not available`;
          
        return res.status(501).json({
          success: false,
          error: 'Feature Not Available',
          message,
          feature: flagName
        });
      }
    };

    // Expose feature flags in response headers if requested
    if (exposeFlags) {
      const enabledFlags = Object.entries(req.features)
        .filter(([_, enabled]) => enabled)
        .map(([name, _]) => name);
      
      res.set('X-Feature-Flags', enabledFlags.join(','));
    }

    next();
  };
}

/**
 * Conditional middleware based on feature flag
 */
function conditionalMiddleware(flagName, middleware, fallbackMiddleware = null) {
  return (req, res, next) => {
    if (req.isFeatureEnabled && req.isFeatureEnabled(flagName)) {
      return middleware(req, res, next);
    } else if (fallbackMiddleware) {
      return fallbackMiddleware(req, res, next);
    } else {
      next();
    }
  };
}

/**
 * Feature-gated route handler
 */
function featureGate(flagName, options = {}) {
  const { 
    fallbackHandler = null,
    errorMessage = null 
  } = options;

  return (req, res, next) => {
    if (!req.isFeatureEnabled || !req.isFeatureEnabled(flagName)) {
      if (fallbackHandler) {
        return fallbackHandler(req, res, next);
      }

      const flag = FEATURE_FLAGS[flagName];
      const message = errorMessage || 
        (flag?.experimental 
          ? `Experimental feature '${flagName}' is not available`
          : `Feature '${flagName}' is not available in your current plan`);

      return res.status(501).json({
        success: false,
        error: 'Feature Not Available',
        message,
        feature: flagName
      });
    }

    next();
  };
}

/**
 * A/B test middleware
 */
function abTest(testName, variants, options = {}) {
  const { 
    defaultVariant = 'control',
    trafficSplit = null 
  } = options;

  return (req, res, next) => {
    const context = new FeatureFlagContext(req);
    const userHash = context.getUserHash();
    
    let selectedVariant = defaultVariant;

    if (trafficSplit) {
      // Use custom traffic split
      let cumulativePercentage = 0;
      for (const [variant, percentage] of Object.entries(trafficSplit)) {
        cumulativePercentage += percentage;
        if (userHash * 100 <= cumulativePercentage) {
          selectedVariant = variant;
          break;
        }
      }
    } else {
      // Equal split among variants
      const variantIndex = Math.floor(userHash * variants.length);
      selectedVariant = variants[variantIndex];
    }

    req.abTests = req.abTests || {};
    req.abTests[testName] = selectedVariant;

    // Add to response headers for debugging
    res.set(`X-AB-Test-${testName}`, selectedVariant);

    next();
  };
}

/**
 * Gradual rollout middleware
 */
function gradualRollout(flagName, percentage, options = {}) {
  const { 
    enabledHandler = null,
    disabledHandler = null 
  } = options;

  return (req, res, next) => {
    const context = new FeatureFlagContext(req);
    const userHash = context.getUserHash();
    const isEnabled = (userHash * 100) <= percentage;

    req.rollouts = req.rollouts || {};
    req.rollouts[flagName] = isEnabled;

    if (isEnabled && enabledHandler) {
      return enabledHandler(req, res, next);
    } else if (!isEnabled && disabledHandler) {
      return disabledHandler(req, res, next);
    }

    next();
  };
}

/**
 * Feature flag admin endpoints
 */
function createFeatureFlagRoutes(router) {
  // Get all feature flags
  router.get('/admin/feature-flags', (req, res) => {
    const context = new FeatureFlagContext(req);
    const evaluations = {};

    Object.keys(FEATURE_FLAGS).forEach(flagName => {
      evaluations[flagName] = {
        ...FEATURE_FLAGS[flagName],
        evaluation: evaluateFeatureFlag(flagName, context)
      };
    });

    res.json({
      success: true,
      data: evaluations,
      context: {
        apiVersion: context.apiVersion,
        userId: context.userId,
        userHash: context.getUserHash()
      }
    });
  });

  // Update feature flag
  router.patch('/admin/feature-flags/:flagName', (req, res) => {
    const { flagName } = req.params;
    const { enabled, rolloutPercentage } = req.body;

    if (!FEATURE_FLAGS[flagName]) {
      return res.status(404).json({
        success: false,
        error: 'Feature flag not found'
      });
    }

    if (enabled !== undefined) {
      FEATURE_FLAGS[flagName].enabled = enabled;
    }

    if (rolloutPercentage !== undefined) {
      FEATURE_FLAGS[flagName].rolloutPercentage = Math.max(0, Math.min(100, rolloutPercentage));
    }

    res.json({
      success: true,
      data: FEATURE_FLAGS[flagName]
    });
  });

  return router;
}

/**
 * Migration compatibility helper
 */
function migrationCompatibility() {
  return (req, res, next) => {
    // Enable legacy features for v1 API
    if (req.apiVersion === 'v1') {
      req.features = req.features || {};
      req.features.legacy_api_support = true;
      req.features.legacy_response_format = true;
    }

    // Disable experimental features in production
    if (process.env.NODE_ENV === 'production') {
      Object.keys(FEATURE_FLAGS).forEach(flagName => {
        const flag = FEATURE_FLAGS[flagName];
        if (flag.experimental && req.features) {
          req.features[flagName] = false;
        }
      });
    }

    next();
  };
}

module.exports = {
  featureFlags,
  conditionalMiddleware,
  featureGate,
  abTest,
  gradualRollout,
  createFeatureFlagRoutes,
  migrationCompatibility,
  evaluateFeatureFlag,
  FeatureFlagContext,
  FEATURE_FLAGS
};