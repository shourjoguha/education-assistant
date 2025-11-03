const DIContainer = require('./DIContainer');

/**
 * Service Registry
 * Provides a centralized way to register and configure services
 */
class ServiceRegistry {
  constructor() {
    this.container = new DIContainer();
    this.initialized = false;
  }

  /**
   * Initialize the service registry with core services
   */
  async initialize() {
    if (this.initialized) {
      return;
    }

    // Register core infrastructure services
    await this.registerCoreServices();
    
    // Register application services
    await this.registerApplicationServices();
    
    this.initialized = true;
  }

  /**
   * Register core infrastructure services
   */
  async registerCoreServices() {
    const config = require('../config');
    
    // Configuration service (singleton)
    this.container.registerSingleton('config', () => config.configService);
    
    // Logger service (singleton)
    this.container.registerSingleton('logger', () => {
      const Logger = require('../utils/Logger');
      return new Logger(config.configService);
    });
    
    // Database connections (singletons)
    this.container.registerSingleton('database', (config, logger) => {
      const DatabaseManager = require('../infrastructure/DatabaseManager');
      return new DatabaseManager(config, logger);
    }, {
      dependencies: ['config', 'logger']
    });
    
    // Cache service (singleton)
    this.container.registerSingleton('cache', (config, logger) => {
      const CacheService = require('../services/infrastructure/CacheService');
      return new CacheService(config, logger);
    }, {
      dependencies: ['config', 'logger']
    });
    
    // Event emitter (singleton)
    this.container.registerSingleton('eventEmitter', () => {
      const EventEmitter = require('events');
      return new EventEmitter();
    });
    
    // Python Service Client (singleton)
    this.container.registerSingleton('PythonServiceClient', (logger, config) => {
      const PythonServiceClient = require('../services/infrastructure/PythonServiceClient');
      return new PythonServiceClient(logger, config);
    }, {
      dependencies: ['logger', 'config']
    });
  }

  /**
   * Register application services
   */
  async registerApplicationServices() {
    // Register repositories
    this.registerRepositories();
    
    // Register business services
    this.registerBusinessServices();
    
    // Register controllers
    this.registerControllers();
  }

  /**
   * Register repository services
   */
  registerRepositories() {
    const repositories = [
      'TopicRepository',
      'ContentRepository', 
      'DocumentRepository',
      'UserRepository'
    ];

    repositories.forEach(repoName => {
      this.container.registerSingleton(repoName, (database, cache, logger) => {
        const Repository = require(`../repositories/${repoName}`);
        return new Repository(database, cache, logger);
      }, {
        dependencies: ['database', 'cache', 'logger'],
        tags: ['repository']
      });
    });
  }

  /**
   * Register business services
   */
  registerBusinessServices() {
    // Knowledge Graph Service (Consolidated)
    this.container.registerSingleton('KnowledgeGraphService', (topicRepo, contentRepo, cache, logger, config, eventEmitter) => {
      const KnowledgeGraphService = require('../services/core/KnowledgeGraphService');
      return new KnowledgeGraphService(topicRepo, contentRepo, cache, logger, config, eventEmitter);
    }, {
      dependencies: ['TopicRepository', 'ContentRepository', 'cache', 'logger', 'config', 'eventEmitter'],
      interfaces: ['IKnowledgeService'],
      tags: ['business-service', 'core-service']
    });

    // Document Service (Consolidated)
    this.container.registerSingleton('DocumentService', (documentRepo, cache, pythonClient, logger, config, eventEmitter) => {
      const DocumentService = require('../services/core/DocumentService');
      return new DocumentService(documentRepo, cache, pythonClient, logger, config, eventEmitter);
    }, {
      dependencies: ['DocumentRepository', 'cache', 'PythonServiceClient', 'logger', 'config', 'eventEmitter'],
      interfaces: ['IDocumentService'],
      tags: ['business-service', 'core-service']
    });

    // Content Service (Unified)
    this.container.registerSingleton('ContentService', (contentRepo, cache, logger, config, eventEmitter) => {
      const ContentService = require('../services/core/ContentService');
      return new ContentService(contentRepo, cache, logger, config, eventEmitter);
    }, {
      dependencies: ['ContentRepository', 'cache', 'logger', 'config', 'eventEmitter'],
      interfaces: ['IContentService'],
      tags: ['business-service', 'core-service']
    });

    // Search Service (Comprehensive)
    this.container.registerSingleton('SearchService', (database, cache, logger, config) => {
      const SearchService = require('../services/core/SearchService');
      return new SearchService(database, cache, logger, config);
    }, {
      dependencies: ['database', 'cache', 'logger', 'config'],
      interfaces: ['ISearchService'],
      tags: ['business-service', 'core-service']
    });
  }

  /**
   * Register controller services
   */
  registerControllers() {
    const controllers = [
      'GraphController',
      'TopicController', 
      'ContentController',
      'DocumentController',
      'AdminController',
      'UserController'
    ];

    controllers.forEach(controllerName => {
      this.container.registerTransient(controllerName, (logger, config) => {
        const Controller = require(`../controllers/${controllerName}`);
        return new Controller(logger, config);
      }, {
        dependencies: ['logger', 'config'],
        tags: ['controller']
      });
    });
  }

  /**
   * Register external services
   */
  registerExternalServices() {
    // OpenAI Service
    this.container.registerSingleton('OpenAIService', (config, logger) => {
      const OpenAIService = require('../services/external/OpenAIService');
      return new OpenAIService(config, logger);
    }, {
      dependencies: ['config', 'logger'],
      tags: ['external-service']
    });

    // Google Docs Service
    this.container.registerSingleton('GoogleDocsService', (config, logger) => {
      const GoogleDocsService = require('../services/external/GoogleDocsService');
      return new GoogleDocsService(config, logger);
    }, {
      dependencies: ['config', 'logger'],
      tags: ['external-service']
    });
  }

  /**
   * Get the DI container
   */
  getContainer() {
    return this.container;
  }

  /**
   * Resolve a service
   */
  resolve(serviceName, scopeId = null) {
    if (!this.initialized) {
      throw new Error('Service registry not initialized. Call initialize() first.');
    }
    return this.container.resolve(serviceName, scopeId);
  }

  /**
   * Create a new scope
   */
  createScope(scopeId = null) {
    return this.container.createScope(scopeId);
  }

  /**
   * Register middleware for Express integration
   */
  createMiddleware() {
    return (req, res, next) => {
      // Create a request scope
      const scope = this.createScope(`request_${req.id || Date.now()}`);
      
      // Attach container and scope to request
      req.container = this.container;
      req.scope = scope;
      
      // Cleanup scope after response
      res.on('finish', () => {
        scope.dispose();
      });
      
      next();
    };
  }

  /**
   * Get service statistics
   */
  getStats() {
    return this.container.getStats();
  }

  /**
   * Shutdown and cleanup
   */
  async shutdown() {
    // Dispose all services
    this.container.clear();
    this.initialized = false;
  }
}

// Export singleton instance
module.exports = new ServiceRegistry();