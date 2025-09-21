/**
 * Dependency Injection Container
 * Manages service registration, resolution, and lifecycle
 */
class DIContainer {
  constructor() {
    this.services = new Map();
    this.singletons = new Map();
    this.scopes = new Map();
    this.resolutionStack = new Set();
  }

  /**
   * Service lifecycle types
   */
  static get LIFECYCLE() {
    return {
      SINGLETON: 'singleton',
      TRANSIENT: 'transient',
      SCOPED: 'scoped'
    };
  }

  /**
   * Register a service with the container
   * @param {string} name - Service name
   * @param {Function|Object} factory - Factory function or instance
   * @param {Object} options - Registration options
   */
  register(name, factory, options = {}) {
    const registration = {
      name,
      factory: typeof factory === 'function' ? factory : () => factory,
      lifecycle: options.lifecycle || DIContainer.LIFECYCLE.SINGLETON,
      dependencies: options.dependencies || [],
      interfaces: options.interfaces || [],
      tags: options.tags || [],
      metadata: options.metadata || {}
    };

    // Validate registration
    this.validateRegistration(registration);

    this.services.set(name, registration);
    return this;
  }

  /**
   * Register a singleton service
   */
  registerSingleton(name, factory, options = {}) {
    return this.register(name, factory, {
      ...options,
      lifecycle: DIContainer.LIFECYCLE.SINGLETON
    });
  }

  /**
   * Register a transient service
   */
  registerTransient(name, factory, options = {}) {
    return this.register(name, factory, {
      ...options,
      lifecycle: DIContainer.LIFECYCLE.TRANSIENT
    });
  }

  /**
   * Register a scoped service
   */
  registerScoped(name, factory, options = {}) {
    return this.register(name, factory, {
      ...options,
      lifecycle: DIContainer.LIFECYCLE.SCOPED
    });
  }

  /**
   * Register multiple services from an object
   */
  registerBatch(services) {
    for (const [name, config] of Object.entries(services)) {
      if (typeof config === 'function') {
        this.register(name, config);
      } else {
        this.register(name, config.factory, config.options);
      }
    }
    return this;
  }

  /**
   * Resolve a service by name
   * @param {string} name - Service name
   * @param {string} scopeId - Scope identifier for scoped services
   * @returns {*} Service instance
   */
  resolve(name, scopeId = null) {
    // Check for circular dependencies
    if (this.resolutionStack.has(name)) {
      const stack = Array.from(this.resolutionStack).join(' -> ');
      throw new Error(`Circular dependency detected: ${stack} -> ${name}`);
    }

    const registration = this.services.get(name);
    if (!registration) {
      throw new Error(`Service '${name}' is not registered`);
    }

    try {
      this.resolutionStack.add(name);
      return this.createInstance(registration, scopeId);
    } finally {
      this.resolutionStack.delete(name);
    }
  }

  /**
   * Create service instance based on lifecycle
   */
  createInstance(registration, scopeId) {
    const { name, lifecycle } = registration;

    switch (lifecycle) {
      case DIContainer.LIFECYCLE.SINGLETON:
        return this.getSingleton(registration);
      
      case DIContainer.LIFECYCLE.SCOPED:
        return this.getScoped(registration, scopeId);
      
      case DIContainer.LIFECYCLE.TRANSIENT:
        return this.createTransient(registration);
      
      default:
        throw new Error(`Unknown lifecycle: ${lifecycle}`);
    }
  }

  /**
   * Get or create singleton instance
   */
  getSingleton(registration) {
    const { name } = registration;
    
    if (!this.singletons.has(name)) {
      const instance = this.createTransient(registration);
      this.singletons.set(name, instance);
    }
    
    return this.singletons.get(name);
  }

  /**
   * Get or create scoped instance
   */
  getScoped(registration, scopeId) {
    if (!scopeId) {
      throw new Error(`Scope ID required for scoped service '${registration.name}'`);
    }

    const scopeKey = `${scopeId}:${registration.name}`;
    
    if (!this.scopes.has(scopeKey)) {
      const instance = this.createTransient(registration);
      this.scopes.set(scopeKey, instance);
    }
    
    return this.scopes.get(scopeKey);
  }

  /**
   * Create transient instance
   */
  createTransient(registration) {
    const { factory, dependencies } = registration;
    
    // Resolve dependencies
    const resolvedDependencies = dependencies.map(dep => {
      if (typeof dep === 'string') {
        return this.resolve(dep);
      } else if (typeof dep === 'object' && dep.name) {
        return this.resolve(dep.name, dep.scopeId);
      } else {
        throw new Error(`Invalid dependency format: ${JSON.stringify(dep)}`);
      }
    });

    // Create instance with dependencies
    return factory(...resolvedDependencies);
  }

  /**
   * Check if service is registered
   */
  isRegistered(name) {
    return this.services.has(name);
  }

  /**
   * Get service registration info
   */
  getRegistration(name) {
    return this.services.get(name);
  }

  /**
   * Get all registered service names
   */
  getRegisteredServices() {
    return Array.from(this.services.keys());
  }

  /**
   * Get services by interface
   */
  getServicesByInterface(interfaceName) {
    const services = [];
    for (const [name, registration] of this.services) {
      if (registration.interfaces.includes(interfaceName)) {
        services.push({ name, registration });
      }
    }
    return services;
  }

  /**
   * Get services by tag
   */
  getServicesByTag(tag) {
    const services = [];
    for (const [name, registration] of this.services) {
      if (registration.tags.includes(tag)) {
        services.push({ name, registration });
      }
    }
    return services;
  }

  /**
   * Create a new scope
   */
  createScope(scopeId = null) {
    const id = scopeId || `scope_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    return {
      id,
      resolve: (name) => this.resolve(name, id),
      dispose: () => this.disposeScope(id)
    };
  }

  /**
   * Dispose a scope and cleanup scoped instances
   */
  disposeScope(scopeId) {
    const keysToDelete = [];
    
    for (const key of this.scopes.keys()) {
      if (key.startsWith(`${scopeId}:`)) {
        const instance = this.scopes.get(key);
        
        // Call dispose method if available
        if (instance && typeof instance.dispose === 'function') {
          try {
            instance.dispose();
          } catch (error) {
            console.error(`Error disposing scoped service ${key}:`, error);
          }
        }
        
        keysToDelete.push(key);
      }
    }
    
    keysToDelete.forEach(key => this.scopes.delete(key));
  }

  /**
   * Auto-discover and register services from directory
   */
  async autoRegister(directory, options = {}) {
    const fs = require('fs').promises;
    const path = require('path');
    
    try {
      const files = await fs.readdir(directory);
      
      for (const file of files) {
        if (file.endsWith('.js') && !file.endsWith('.test.js')) {
          const filePath = path.join(directory, file);
          const serviceName = path.basename(file, '.js');
          
          try {
            const ServiceClass = require(filePath);
            
            // Skip if already registered
            if (this.isRegistered(serviceName)) {
              continue;
            }
            
            // Auto-register based on naming conventions
            if (typeof ServiceClass === 'function') {
              const dependencies = this.extractDependencies(ServiceClass);
              
              this.register(serviceName, (...deps) => new ServiceClass(...deps), {
                dependencies,
                ...options
              });
            }
          } catch (error) {
            console.warn(`Failed to auto-register service ${serviceName}:`, error.message);
          }
        }
      }
    } catch (error) {
      console.error(`Auto-registration failed for directory ${directory}:`, error);
    }
  }

  /**
   * Extract dependencies from constructor (basic implementation)
   */
  extractDependencies(ServiceClass) {
    // This is a simplified implementation
    // In a real-world scenario, you might use reflection or decorators
    const constructorStr = ServiceClass.toString();
    const match = constructorStr.match(/constructor\s*\(([^)]*)\)/);
    
    if (match && match[1]) {
      return match[1]
        .split(',')
        .map(param => param.trim())
        .filter(param => param.length > 0);
    }
    
    return [];
  }

  /**
   * Validate service registration
   */
  validateRegistration(registration) {
    const { name, factory, lifecycle, dependencies } = registration;
    
    if (!name || typeof name !== 'string') {
      throw new Error('Service name must be a non-empty string');
    }
    
    if (!factory || typeof factory !== 'function') {
      throw new Error('Service factory must be a function');
    }
    
    if (!Object.values(DIContainer.LIFECYCLE).includes(lifecycle)) {
      throw new Error(`Invalid lifecycle: ${lifecycle}`);
    }
    
    if (!Array.isArray(dependencies)) {
      throw new Error('Dependencies must be an array');
    }
  }

  /**
   * Get container statistics
   */
  getStats() {
    return {
      totalServices: this.services.size,
      singletonInstances: this.singletons.size,
      scopedInstances: this.scopes.size,
      servicesByLifecycle: {
        singleton: Array.from(this.services.values()).filter(s => s.lifecycle === DIContainer.LIFECYCLE.SINGLETON).length,
        transient: Array.from(this.services.values()).filter(s => s.lifecycle === DIContainer.LIFECYCLE.TRANSIENT).length,
        scoped: Array.from(this.services.values()).filter(s => s.lifecycle === DIContainer.LIFECYCLE.SCOPED).length
      }
    };
  }

  /**
   * Clear all registrations and instances
   */
  clear() {
    // Dispose all scoped instances
    for (const scopeId of new Set(Array.from(this.scopes.keys()).map(key => key.split(':')[0]))) {
      this.disposeScope(scopeId);
    }
    
    // Dispose singletons
    for (const [name, instance] of this.singletons) {
      if (instance && typeof instance.dispose === 'function') {
        try {
          instance.dispose();
        } catch (error) {
          console.error(`Error disposing singleton ${name}:`, error);
        }
      }
    }
    
    this.services.clear();
    this.singletons.clear();
    this.scopes.clear();
    this.resolutionStack.clear();
  }

  /**
   * Create a child container with inherited registrations
   */
  createChild() {
    const child = new DIContainer();
    
    // Copy service registrations (not instances)
    for (const [name, registration] of this.services) {
      child.services.set(name, { ...registration });
    }
    
    return child;
  }
}

module.exports = DIContainer;