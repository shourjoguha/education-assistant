const configService = require('./ConfigurationService');

// Export the configuration service instance and convenience methods
module.exports = {
  // Configuration service instance
  configService,
  
  // Convenience getters for common configurations
  get server() {
    return configService.getServer();
  },
  
  get database() {
    return configService.getDatabase();
  },
  
  get cache() {
    return configService.getCache();
  },
  
  get api() {
    return configService.getApi();
  },
  
  get content() {
    return configService.getContent();
  },
  
  get document() {
    return configService.getDocument();
  },
  
  get vector() {
    return configService.getVector();
  },
  
  get external() {
    return configService.getExternal();
  },
  
  // Utility methods
  get: (keyPath, defaultValue) => configService.get(keyPath, defaultValue),
  isDevelopment: () => configService.isDevelopment(),
  isProduction: () => configService.isProduction(),
  isTest: () => configService.isTest()
};