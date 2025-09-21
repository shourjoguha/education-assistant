/**
 * Controllers Export
 * Centralized export for all controller classes
 */

const BaseController = require('./base/BaseController');
const GraphController = require('./GraphController');
const TopicController = require('./TopicController');
const SearchController = require('./SearchController');
const ContentController = require('./ContentController');
const DocumentController = require('./DocumentController');
const AdminController = require('./AdminController');
const UserController = require('./UserController');
const AuthController = require('./AuthController');

/**
 * Create controller factory with dependencies
 */
function createControllers(dependencies) {
  const {
    logger,
    config,
    knowledgeGraphService,
    topicRepository,
    contentService,
    contentRepository,
    documentService,
    documentRepository,
    searchService,
    userRepository,
    analyticsRepository,
    authService,
    cacheService
  } = dependencies;

  return {
    // Graph and knowledge management
    graph: new GraphController(
      logger,
      config,
      knowledgeGraphService,
      cacheService
    ),

    // Topic management
    topic: new TopicController(
      logger,
      config,
      topicRepository,
      knowledgeGraphService
    ),

    // Search functionality
    search: new SearchController(
      logger,
      config,
      searchService,
      cacheService
    ),

    // Content management
    content: new ContentController(
      logger,
      config,
      contentService,
      contentRepository,
      cacheService
    ),

    // Document management
    document: new DocumentController(
      logger,
      config,
      documentService,
      documentRepository,
      cacheService
    ),

    // Administration
    admin: new AdminController(
      logger,
      config,
      userRepository,
      analyticsRepository,
      cacheService,
      knowledgeGraphService
    ),

    // User management
    user: new UserController(
      logger,
      config,
      userRepository,
      analyticsRepository,
      authService
    ),

    // Authentication
    auth: new AuthController(
      logger,
      config,
      authService,
      userRepository,
      analyticsRepository
    )
  };
}

/**
 * Create route handlers for a controller
 */
function createRouteHandlers(controller) {
  const handlers = {};
  
  // Get all methods from the controller (excluding constructor and private methods)
  const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(controller))
    .filter(method => {
      return method !== 'constructor' && 
             typeof controller[method] === 'function' &&
             !method.startsWith('_') && // Skip private methods
             !method.includes('Schema'); // Skip schema methods
    });

  // Create async handlers for each method
  methods.forEach(method => {
    handlers[method] = controller.asyncHandler(
      controller[method].bind(controller)
    );
  });

  return handlers;
}

/**
 * Create all route handlers
 */
function createAllRouteHandlers(controllers) {
  const routeHandlers = {};
  
  Object.keys(controllers).forEach(controllerName => {
    routeHandlers[controllerName] = createRouteHandlers(controllers[controllerName]);
  });
  
  return routeHandlers;
}

/**
 * Helper function to bind controller methods to routes
 */
function bindControllerToRouter(router, controller, routes) {
  routes.forEach(route => {
    const { method, path, handler, middleware = [] } = route;
    
    // Ensure handler exists on controller
    if (typeof controller[handler] !== 'function') {
      throw new Error(`Handler '${handler}' not found on controller`);
    }

    // Bind the route
    const boundHandler = controller.asyncHandler(
      controller[handler].bind(controller)
    );

    // Apply middleware and handler
    router[method.toLowerCase()](path, ...middleware, boundHandler);
  });

  return router;
}

/**
 * Create standardized CRUD routes for a controller
 */
function createCrudRoutes(basePath, options = {}) {
  const {
    list = 'getAll',
    get = 'getById',
    create = 'create',
    update = 'update',
    remove = 'delete'
  } = options;

  return [
    { method: 'GET', path: basePath, handler: list },
    { method: 'GET', path: `${basePath}/:id`, handler: get },
    { method: 'POST', path: basePath, handler: create },
    { method: 'PUT', path: `${basePath}/:id`, handler: update },
    { method: 'DELETE', path: `${basePath}/:id`, handler: remove }
  ];
}

/**
 * Create search routes for a controller
 */
function createSearchRoutes(basePath, options = {}) {
  const {
    search = 'search',
    suggestions = 'getSuggestions'
  } = options;

  return [
    { method: 'GET', path: `${basePath}/search`, handler: search },
    { method: 'GET', path: `${basePath}/suggestions`, handler: suggestions }
  ];
}

module.exports = {
  // Controller classes
  BaseController,
  GraphController,
  TopicController,
  SearchController,
  ContentController,
  DocumentController,
  AdminController,
  UserController,
  AuthController,

  // Factory functions
  createControllers,
  createRouteHandlers,
  createAllRouteHandlers,
  bindControllerToRouter,
  createCrudRoutes,
  createSearchRoutes
};