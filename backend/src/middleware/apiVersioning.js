/**
 * API Versioning Middleware
 * Handles API versioning and backward compatibility
 */

const semver = require('semver');

/**
 * API Version Configuration
 */
const API_VERSIONS = {
  'v1': {
    version: '1.0.0',
    deprecated: false,
    sunset_date: null,
    description: 'Legacy API version'
  },
  'v2': {
    version: '2.0.0',
    deprecated: false,
    sunset_date: null,
    description: 'Refactored API version with enhanced features'
  }
};

const DEFAULT_VERSION = 'v2';
const SUPPORTED_VERSIONS = Object.keys(API_VERSIONS);

/**
 * Extract API version from request
 */
function extractVersion(req) {
  // Check Accept header first (preferred method)
  const acceptHeader = req.get('Accept');
  if (acceptHeader) {
    const versionMatch = acceptHeader.match(/application\/vnd\.education-assistant\.([^+]+)/);
    if (versionMatch) {
      return versionMatch[1];
    }
  }

  // Check custom header
  const versionHeader = req.get('API-Version') || req.get('X-API-Version');
  if (versionHeader) {
    return versionHeader;
  }

  // Check query parameter
  if (req.query.version) {
    return req.query.version;
  }

  // Check URL path prefix
  const pathMatch = req.path.match(/^\/api\/v(\d+)/);
  if (pathMatch) {
    return `v${pathMatch[1]}`;
  }

  return DEFAULT_VERSION;
}

/**
 * Validate API version
 */
function validateVersion(version) {
  if (!version) {
    return { valid: false, error: 'API version is required' };
  }

  if (!SUPPORTED_VERSIONS.includes(version)) {
    return {
      valid: false,
      error: `Unsupported API version '${version}'. Supported versions: ${SUPPORTED_VERSIONS.join(', ')}`
    };
  }

  const versionConfig = API_VERSIONS[version];
  
  if (versionConfig.deprecated) {
    return {
      valid: true,
      warning: `API version '${version}' is deprecated`,
      sunset_date: versionConfig.sunset_date
    };
  }

  return { valid: true };
}

/**
 * API Versioning Middleware
 */
function apiVersioning(options = {}) {
  const {
    defaultVersion = DEFAULT_VERSION,
    strict = false,
    headerName = 'API-Version'
  } = options;

  return (req, res, next) => {
    // Extract version from request
    const requestedVersion = extractVersion(req);
    const version = requestedVersion || defaultVersion;

    // Validate version
    const validation = validateVersion(version);

    if (!validation.valid) {
      if (strict) {
        return res.status(400).json({
          success: false,
          error: 'Invalid API Version',
          message: validation.error,
          supported_versions: SUPPORTED_VERSIONS
        });
      } else {
        // Fall back to default version in non-strict mode
        req.apiVersion = defaultVersion;
      }
    } else {
      req.apiVersion = version;
    }

    // Set response headers
    res.set(headerName, req.apiVersion);
    res.set('Supported-Versions', SUPPORTED_VERSIONS.join(', '));

    // Add deprecation warning if applicable
    if (validation.warning) {
      res.set('Deprecation', 'true');
      res.set('Sunset', validation.sunset_date || 'TBD');
      res.set('Warning', `299 - "${validation.warning}"`);
    }

    // Add version info to request context
    req.versionInfo = API_VERSIONS[req.apiVersion];

    next();
  };
}

/**
 * Version-specific route handler
 */
function versionedRoute(handlers) {
  return (req, res, next) => {
    const version = req.apiVersion || DEFAULT_VERSION;
    const handler = handlers[version] || handlers.default;

    if (!handler) {
      return res.status(501).json({
        success: false,
        error: 'Not Implemented',
        message: `Handler not implemented for API version ${version}`
      });
    }

    handler(req, res, next);
  };
}

/**
 * Response transformation middleware for backward compatibility
 */
function transformResponse(transformers = {}) {
  return (req, res, next) => {
    const version = req.apiVersion || DEFAULT_VERSION;
    const transformer = transformers[version];

    if (transformer) {
      // Override res.json to transform response
      const originalJson = res.json.bind(res);
      res.json = function(data) {
        const transformedData = transformer(data, req);
        return originalJson(transformedData);
      };
    }

    next();
  };
}

/**
 * Legacy API compatibility transformers
 */
const RESPONSE_TRANSFORMERS = {
  'v1': (data, req) => {
    // Transform v2 response format to v1 format
    if (data && typeof data === 'object') {
      // Handle paginated responses
      if (data.data && data.pagination) {
        return {
          success: true,
          results: data.data,
          total: data.pagination.total,
          page: data.pagination.page,
          per_page: data.pagination.limit
        };
      }

      // Handle single resource responses
      if (data.success !== undefined) {
        return data; // Already in v1 format
      }

      // Transform new field names to legacy names
      if (Array.isArray(data)) {
        return {
          success: true,
          results: data.map(transformSingleResource)
        };
      } else {
        return {
          success: true,
          result: transformSingleResource(data)
        };
      }
    }

    return data;
  },

  'v2': (data, req) => {
    // v2 is the current format, no transformation needed
    return data;
  }
};

/**
 * Transform single resource for v1 compatibility
 */
function transformSingleResource(resource) {
  if (!resource || typeof resource !== 'object') {
    return resource;
  }

  const transformed = { ...resource };

  // Map new field names to legacy names
  const fieldMappings = {
    'difficulty_level': 'difficulty',
    'content_type': 'type',
    'created_at': 'createdAt',
    'updated_at': 'updatedAt',
    'processing_status': 'status',
    'quality_score': 'quality',
    'relevance_score': 'relevance'
  };

  Object.entries(fieldMappings).forEach(([newField, oldField]) => {
    if (transformed[newField] !== undefined) {
      transformed[oldField] = transformed[newField];
      // Keep both for compatibility
    }
  });

  // Transform nested objects
  if (transformed.metadata && typeof transformed.metadata === 'object') {
    // Flatten some metadata fields for v1
    Object.assign(transformed, transformed.metadata);
  }

  return transformed;
}

/**
 * Request transformation middleware for backward compatibility
 */
function transformRequest(transformers = {}) {
  return (req, res, next) => {
    const version = req.apiVersion || DEFAULT_VERSION;
    const transformer = transformers[version];

    if (transformer && req.body) {
      req.body = transformer(req.body, req);
    }

    next();
  };
}

/**
 * Legacy API request transformers
 */
const REQUEST_TRANSFORMERS = {
  'v1': (body, req) => {
    // Transform v1 request format to v2 format
    if (body && typeof body === 'object') {
      const transformed = { ...body };

      // Map legacy field names to new names
      const fieldMappings = {
        'difficulty': 'difficulty_level',
        'type': 'content_type',
        'createdAt': 'created_at',
        'updatedAt': 'updated_at',
        'status': 'processing_status',
        'quality': 'quality_score',
        'relevance': 'relevance_score'
      };

      Object.entries(fieldMappings).forEach(([oldField, newField]) => {
        if (transformed[oldField] !== undefined) {
          transformed[newField] = transformed[oldField];
          delete transformed[oldField];
        }
      });

      return transformed;
    }

    return body;
  },

  'v2': (body, req) => {
    // v2 is the current format, no transformation needed
    return body;
  }
};

/**
 * Feature flag middleware
 */
function featureFlag(flagName, options = {}) {
  const { enabledVersions = ['v2'], defaultEnabled = false } = options;

  return (req, res, next) => {
    const version = req.apiVersion || DEFAULT_VERSION;
    const isEnabled = enabledVersions.includes(version) || defaultEnabled;

    req.features = req.features || {};
    req.features[flagName] = isEnabled;

    if (!isEnabled && options.blockRequest) {
      return res.status(501).json({
        success: false,
        error: 'Feature Not Available',
        message: `Feature '${flagName}' is not available in API version ${version}`
      });
    }

    next();
  };
}

/**
 * Deprecation notice middleware
 */
function deprecationNotice(message, options = {}) {
  const { 
    versions = ['v1'], 
    sunsetDate = null,
    alternativeEndpoint = null 
  } = options;

  return (req, res, next) => {
    const version = req.apiVersion || DEFAULT_VERSION;

    if (versions.includes(version)) {
      res.set('Deprecation', 'true');
      if (sunsetDate) {
        res.set('Sunset', sunsetDate);
      }
      
      let warningMessage = `299 - "${message}"`;
      if (alternativeEndpoint) {
        warningMessage += ` Use ${alternativeEndpoint} instead.`;
      }
      
      res.set('Warning', warningMessage);
    }

    next();
  };
}

/**
 * Create versioned middleware stack
 */
function createVersionedMiddleware(options = {}) {
  return [
    apiVersioning(options),
    transformRequest(REQUEST_TRANSFORMERS),
    transformResponse(RESPONSE_TRANSFORMERS)
  ];
}

module.exports = {
  apiVersioning,
  versionedRoute,
  transformResponse,
  transformRequest,
  featureFlag,
  deprecationNotice,
  createVersionedMiddleware,
  API_VERSIONS,
  SUPPORTED_VERSIONS,
  DEFAULT_VERSION,
  RESPONSE_TRANSFORMERS,
  REQUEST_TRANSFORMERS
};