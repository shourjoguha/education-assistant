const Joi = require('joi');
const fs = require('fs');
const path = require('path');

/**
 * Configuration Management Service
 * Provides centralized, type-safe configuration with validation and hot-reloading
 */
class ConfigurationService {
  constructor() {
    this.config = {};
    this.watchers = new Map();
    this.listeners = new Set();
    this.loadConfiguration();
    this.validateConfiguration();
    this.setupHotReloading();
  }

  /**
   * Load configuration from environment variables
   */
  loadConfiguration() {
    this.config = {
      server: this.getServerConfig(),
      database: this.getDatabaseConfig(),
      cache: this.getCacheConfig(),
      api: this.getApiConfig(),
      content: this.getContentConfig(),
      document: this.getDocumentConfig(),
      vector: this.getVectorConfig(),
      external: this.getExternalConfig()
    };
  }

  /**
   * Get server configuration
   */
  getServerConfig() {
    return {
      port: parseInt(process.env.PORT) || 3001,
      nodeEnv: process.env.NODE_ENV || 'development',
      isDevelopment: process.env.NODE_ENV === 'development',
      isProduction: process.env.NODE_ENV === 'production',
      isTest: process.env.NODE_ENV === 'test'
    };
  }

  /**
   * Get database configuration
   */
  getDatabaseConfig() {
    return {
      postgres: {
        host: process.env.POSTGRES_HOST || 'localhost',
        port: parseInt(process.env.POSTGRES_PORT) || 5432,
        database: process.env.POSTGRES_DB || 'education_db',
        user: process.env.POSTGRES_USER || 'education_user',
        password: process.env.POSTGRES_PASSWORD || 'education_pass',
        max: parseInt(process.env.POSTGRES_MAX_CONNECTIONS) || 20,
        min: parseInt(process.env.POSTGRES_MIN_CONNECTIONS) || 2,
        idleTimeoutMillis: parseInt(process.env.POSTGRES_IDLE_TIMEOUT) || 30000,
        connectionTimeoutMillis: parseInt(process.env.POSTGRES_CONNECTION_TIMEOUT) || 2000,
        acquireTimeoutMillis: parseInt(process.env.POSTGRES_ACQUIRE_TIMEOUT) || 60000,
        createTimeoutMillis: parseInt(process.env.POSTGRES_CREATE_TIMEOUT) || 30000,
        destroyTimeoutMillis: parseInt(process.env.POSTGRES_DESTROY_TIMEOUT) || 5000,
        reapIntervalMillis: parseInt(process.env.POSTGRES_REAP_INTERVAL) || 1000,
        createRetryIntervalMillis: parseInt(process.env.POSTGRES_CREATE_RETRY_INTERVAL) || 200
      },
      neo4j: {
        uri: process.env.NEO4J_URI || 'bolt://localhost:7687',
        user: process.env.NEO4J_USER || 'neo4j',
        password: process.env.NEO4J_PASSWORD || 'education123',
        maxConnectionLifetime: parseInt(process.env.NEO4J_MAX_CONNECTION_LIFETIME) || 3 * 60 * 60 * 1000,
        maxConnectionPoolSize: parseInt(process.env.NEO4J_MAX_POOL_SIZE) || 50,
        connectionAcquisitionTimeout: parseInt(process.env.NEO4J_ACQUISITION_TIMEOUT) || 2 * 60 * 1000
      },
      monitoringInterval: parseInt(process.env.DB_MONITORING_INTERVAL) || 30000,
      connectionThresholds: {
        postgres: {
          warning: parseInt(process.env.POSTGRES_WARNING_THRESHOLD) || 15,
          critical: parseInt(process.env.POSTGRES_CRITICAL_THRESHOLD) || 18
        },
        redis: {
          warning: parseInt(process.env.REDIS_WARNING_THRESHOLD) || 80,
          critical: parseInt(process.env.REDIS_CRITICAL_THRESHOLD) || 90
        }
      },
      leakDetection: process.env.DB_LEAK_DETECTION !== 'false',
      leakThreshold: parseInt(process.env.DB_LEAK_THRESHOLD) || 60000
    };
  }

  /**
   * Get cache configuration
   */
  getCacheConfig() {
    return {
      redis: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT) || 6379,
        password: process.env.REDIS_PASSWORD || null,
        db: parseInt(process.env.REDIS_DB) || 0,
        maxRetriesPerRequest: parseInt(process.env.REDIS_MAX_RETRIES) || 3,
        retryDelayOnFailover: parseInt(process.env.REDIS_RETRY_DELAY) || 100,
        enableReadyCheck: process.env.REDIS_READY_CHECK !== 'false',
        maxReconnectAttempts: parseInt(process.env.REDIS_MAX_RECONNECT) || 10
      },
      defaultTtl: parseInt(process.env.CACHE_DEFAULT_TTL) || 3600,
      keyPrefix: process.env.CACHE_KEY_PREFIX || 'edu_assistant:',
      memoryCacheMaxSize: parseInt(process.env.MEMORY_CACHE_MAX_SIZE) || 1000,
      memoryCacheTtl: parseInt(process.env.MEMORY_CACHE_TTL) || 300,
      maxRetries: parseInt(process.env.CACHE_MAX_RETRIES) || 3,
      retryDelay: parseInt(process.env.CACHE_RETRY_DELAY) || 1000,
      warmupKeys: (process.env.CACHE_WARMUP_KEYS || '').split(',').filter(Boolean)
    };
  }

  /**
   * Get API configuration
   */
  getApiConfig() {
    return {
      rateLimit: {
        windowMs: parseInt(process.env.API_WINDOW_MS) || 900000, // 15 minutes
        max: parseInt(process.env.API_RATE_LIMIT) || 100,
        standardHeaders: process.env.API_RATE_LIMIT_HEADERS !== 'false',
        legacyHeaders: process.env.API_RATE_LIMIT_LEGACY !== 'true'
      },
      cors: {
        origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : ['http://localhost:3000'],
        credentials: process.env.CORS_CREDENTIALS !== 'false',
        optionsSuccessStatus: 200
      },
      security: {
        helmet: process.env.SECURITY_HELMET !== 'false',
        contentSecurityPolicy: process.env.CSP_ENABLED !== 'false'
      }
    };
  }

  /**
   * Get content scraping configuration
   */
  getContentConfig() {
    return {
      maxContentSize: parseInt(process.env.MAX_CONTENT_SIZE) || 1048576, // 1MB
      scrapingTimeout: parseInt(process.env.SCRAPING_TIMEOUT) || 30000,
      userAgent: process.env.USER_AGENT || 'Education Assistant Bot 1.0',
      maxRetries: parseInt(process.env.SCRAPING_MAX_RETRIES) || 3,
      retryDelay: parseInt(process.env.SCRAPING_RETRY_DELAY) || 1000,
      concurrentRequests: parseInt(process.env.SCRAPING_CONCURRENT) || 5
    };
  }

  /**
   * Get document processing configuration
   */
  getDocumentConfig() {
    return {
      repoPath: process.env.DOCUMENT_REPO_PATH || '../document repo',
      blobStoragePath: process.env.BLOB_STORAGE_PATH || './storage/blobs',
      maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 104857600, // 100MB
      allowedExtensions: process.env.ALLOWED_EXTENSIONS ? 
        process.env.ALLOWED_EXTENSIONS.split(',') : 
        ['.pdf', '.doc', '.docx', '.txt', '.md'],
      processingTimeout: parseInt(process.env.PROCESSING_TIMEOUT) || 60000
    };
  }

  /**
   * Get vector database configuration
   */
  getVectorConfig() {
    return {
      dimension: parseInt(process.env.VECTOR_DIMENSION) || 1536,
      chunkSize: parseInt(process.env.CHUNK_SIZE) || 1000,
      chunkOverlap: parseInt(process.env.CHUNK_OVERLAP) || 200,
      similarityThreshold: parseFloat(process.env.SIMILARITY_THRESHOLD) || 0.7,
      maxResults: parseInt(process.env.MAX_SEARCH_RESULTS) || 50
    };
  }

  /**
   * Get external API configuration
   */
  getExternalConfig() {
    return {
      openai: {
        apiKey: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_MODEL || 'text-embedding-ada-002',
        maxTokens: parseInt(process.env.OPENAI_MAX_TOKENS) || 4000,
        temperature: parseFloat(process.env.OPENAI_TEMPERATURE) || 0.7,
        timeout: parseInt(process.env.OPENAI_TIMEOUT) || 30000
      },
      google: {
        apiKey: process.env.GOOGLE_API_KEY || null,
        searchEngineId: process.env.GOOGLE_SEARCH_ENGINE_ID || null,
        docsApiKey: process.env.GOOGLE_DOCS_API_KEY || null
      }
    };
  }

  /**
   * Configuration validation schema
   */
  getValidationSchema() {
    return Joi.object({
      server: Joi.object({
        port: Joi.number().port().required(),
        nodeEnv: Joi.string().valid('development', 'production', 'test').required(),
        isDevelopment: Joi.boolean().required(),
        isProduction: Joi.boolean().required(),
        isTest: Joi.boolean().required()
      }).required(),

      database: Joi.object({
        postgres: Joi.object({
          host: Joi.string().required(),
          port: Joi.number().port().required(),
          database: Joi.string().required(),
          user: Joi.string().required(),
          password: Joi.string().required(),
          max: Joi.number().min(1).max(100).required(),
          idleTimeoutMillis: Joi.number().min(1000).required(),
          connectionTimeoutMillis: Joi.number().min(1000).required()
        }).required(),
        neo4j: Joi.object({
          uri: Joi.string().uri().required(),
          user: Joi.string().required(),
          password: Joi.string().required(),
          maxConnectionLifetime: Joi.number().min(60000).required(),
          maxConnectionPoolSize: Joi.number().min(1).max(200).required(),
          connectionAcquisitionTimeout: Joi.number().min(1000).required()
        }).required()
      }).required(),

      cache: Joi.object({
        redis: Joi.object({
          host: Joi.string().required(),
          port: Joi.number().port().required(),
          password: Joi.string().allow(null),
          db: Joi.number().min(0).max(15).required(),
          maxRetriesPerRequest: Joi.number().min(0).required(),
          retryDelayOnFailover: Joi.number().min(50).required(),
          enableReadyCheck: Joi.boolean().required(),
          maxReconnectAttempts: Joi.number().min(1).required()
        }).required(),
        defaultTtl: Joi.number().min(60).required(),
        keyPrefix: Joi.string().required()
      }).required(),

      api: Joi.object({
        rateLimit: Joi.object({
          windowMs: Joi.number().min(60000).required(),
          max: Joi.number().min(1).required(),
          standardHeaders: Joi.boolean().required(),
          legacyHeaders: Joi.boolean().required()
        }).required(),
        cors: Joi.object({
          origin: Joi.array().items(Joi.string()).required(),
          credentials: Joi.boolean().required(),
          optionsSuccessStatus: Joi.number().required()
        }).required(),
        security: Joi.object({
          helmet: Joi.boolean().required(),
          contentSecurityPolicy: Joi.boolean().required()
        }).required()
      }).required(),

      content: Joi.object({
        maxContentSize: Joi.number().min(1024).required(),
        scrapingTimeout: Joi.number().min(5000).required(),
        userAgent: Joi.string().required(),
        maxRetries: Joi.number().min(0).max(10).required(),
        retryDelay: Joi.number().min(100).required(),
        concurrentRequests: Joi.number().min(1).max(20).required()
      }).required(),

      document: Joi.object({
        repoPath: Joi.string().required(),
        blobStoragePath: Joi.string().required(),
        maxFileSize: Joi.number().min(1024).required(),
        allowedExtensions: Joi.array().items(Joi.string()).required(),
        processingTimeout: Joi.number().min(10000).required()
      }).required(),

      vector: Joi.object({
        dimension: Joi.number().min(1).required(),
        chunkSize: Joi.number().min(100).required(),
        chunkOverlap: Joi.number().min(0).required(),
        similarityThreshold: Joi.number().min(0).max(1).required(),
        maxResults: Joi.number().min(1).max(1000).required()
      }).required(),

      external: Joi.object({
        openai: Joi.object({
          apiKey: Joi.string().allow(null),
          model: Joi.string().required(),
          maxTokens: Joi.number().min(1).required(),
          temperature: Joi.number().min(0).max(2).required(),
          timeout: Joi.number().min(5000).required()
        }).required(),
        google: Joi.object({
          apiKey: Joi.string().allow(null),
          searchEngineId: Joi.string().allow(null),
          docsApiKey: Joi.string().allow(null)
        }).required()
      }).required()
    });
  }

  /**
   * Validate configuration against schema
   */
  validateConfiguration() {
    const schema = this.getValidationSchema();
    const { error, value } = schema.validate(this.config, { 
      abortEarly: false,
      allowUnknown: true 
    });

    if (error) {
      const errorMessages = error.details.map(detail => detail.message);
      throw new Error(`Configuration validation failed:\n${errorMessages.join('\n')}`);
    }

    this.config = value;
  }

  /**
   * Setup hot-reloading for development environment
   */
  setupHotReloading() {
    if (!this.config.server.isDevelopment) {
      return;
    }

    const envPath = path.join(process.cwd(), '.env');
    
    if (fs.existsSync(envPath)) {
      const watcher = fs.watchFile(envPath, { interval: 1000 }, () => {
        try {
          // Clear require cache for dotenv
          delete require.cache[require.resolve('dotenv')];
          
          // Reload environment variables
          require('dotenv').config();
          
          // Reload and validate configuration
          const oldConfig = { ...this.config };
          this.loadConfiguration();
          this.validateConfiguration();
          
          // Notify listeners of configuration change
          this.notifyConfigurationChange(oldConfig, this.config);
          
          console.log('🔄 Configuration reloaded successfully');
        } catch (error) {
          console.error('❌ Failed to reload configuration:', error.message);
        }
      });

      this.watchers.set(envPath, watcher);
    }
  }

  /**
   * Add configuration change listener
   */
  addChangeListener(listener) {
    this.listeners.add(listener);
  }

  /**
   * Remove configuration change listener
   */
  removeChangeListener(listener) {
    this.listeners.delete(listener);
  }

  /**
   * Notify listeners of configuration changes
   */
  notifyConfigurationChange(oldConfig, newConfig) {
    for (const listener of this.listeners) {
      try {
        listener(oldConfig, newConfig);
      } catch (error) {
        console.error('Configuration change listener error:', error);
      }
    }
  }

  /**
   * Get configuration value by key path
   */
  get(keyPath, defaultValue = null) {
    const keys = keyPath.split('.');
    let value = this.config;

    for (const key of keys) {
      if (value && typeof value === 'object' && key in value) {
        value = value[key];
      } else {
        return defaultValue;
      }
    }

    return value;
  }

  /**
   * Get server configuration
   */
  getServer() {
    return this.config.server;
  }

  /**
   * Get database configuration
   */
  getDatabase() {
    return this.config.database;
  }

  /**
   * Get cache configuration
   */
  getCache() {
    return this.config.cache;
  }

  /**
   * Get API configuration
   */
  getApi() {
    return this.config.api;
  }

  /**
   * Get content configuration
   */
  getContent() {
    return this.config.content;
  }

  /**
   * Get document configuration
   */
  getDocument() {
    return this.config.document;
  }

  /**
   * Get vector configuration
   */
  getVector() {
    return this.config.vector;
  }

  /**
   * Get external APIs configuration
   */
  getExternal() {
    return this.config.external;
  }

  /**
   * Get full configuration object
   */
  getAll() {
    return { ...this.config };
  }

  /**
   * Check if running in development mode
   */
  isDevelopment() {
    return this.config.server.isDevelopment;
  }

  /**
   * Check if running in production mode
   */
  isProduction() {
    return this.config.server.isProduction;
  }

  /**
   * Check if running in test mode
   */
  isTest() {
    return this.config.server.isTest;
  }

  /**
   * Cleanup watchers and listeners
   */
  destroy() {
    // Clear file watchers
    for (const [path, watcher] of this.watchers) {
      fs.unwatchFile(path);
    }
    this.watchers.clear();

    // Clear listeners
    this.listeners.clear();
  }
}

// Export singleton instance
module.exports = new ConfigurationService();