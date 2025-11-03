const axios = require('axios');
const { EventEmitter } = require('events');

/**
 * Python PDF Service Client
 * Handles communication with the Python microservice for PDF processing
 */
class PythonServiceClient extends EventEmitter {
  constructor(logger, config) {
    super();
    
    this.logger = logger;
    this.config = config;
    
    // Service configuration
    this.serviceUrl = config.get('pdfService.url', 'http://localhost:8000');
    this.timeout = config.get('pdfService.timeout', 300000); // 5 minutes
    this.maxRetries = config.get('pdfService.maxRetries', 3);
    this.retryDelay = config.get('pdfService.retryDelay', 1000);
    this.healthCheckInterval = config.get('pdfService.healthCheckInterval', 30000); // 30 seconds
    
    // Connection pool configuration
    this.maxConnections = config.get('pdfService.maxConnections', 10);
    this.keepAlive = config.get('pdfService.keepAlive', true);
    
    // Service state
    this.isHealthy = false;
    this.lastHealthCheck = null;
    this.healthCheckTimer = null;
    this.activeRequests = new Set();
    
    // Create axios instance with connection pooling
    this.client = axios.create({
      baseURL: this.serviceUrl,
      timeout: this.timeout,
      maxRedirects: 0,
      httpAgent: new (require('http').Agent)({
        keepAlive: this.keepAlive,
        maxSockets: this.maxConnections
      }),
      httpsAgent: new (require('https').Agent)({
        keepAlive: this.keepAlive,
        maxSockets: this.maxConnections
      })
    });
    
    // Add request/response interceptors
    this.setupInterceptors();
  }

  /**
   * Setup axios interceptors for logging and error handling
   */
  setupInterceptors() {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        config.headers['X-Request-ID'] = requestId;
        
        this.logger.debug('Python service request', {
          requestId,
          method: config.method,
          url: config.url,
          timeout: config.timeout
        });
        
        return config;
      },
      (error) => {
        this.logger.error('Request interceptor error', error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        const requestId = response.config.headers['X-Request-ID'];
        
        this.logger.debug('Python service response', {
          requestId,
          status: response.status,
          duration: response.headers['x-process-time']
        });
        
        return response;
      },
      (error) => {
        const requestId = error.config?.headers?.['X-Request-ID'];
        
        this.logger.error('Python service error', {
          requestId,
          message: error.message,
          status: error.response?.status,
          data: error.response?.data
        });
        
        return Promise.reject(error);
      }
    );
  }

  /**
   * Start periodic health checks
   */
  startHealthChecks() {
    if (this.healthCheckTimer) {
      return;
    }

    // Initial health check
    this.checkHealth().catch(() => {});

    // Periodic health checks
    this.healthCheckTimer = setInterval(() => {
      this.checkHealth().catch(() => {});
    }, this.healthCheckInterval);

    this.logger.info('Python service health checks started');
  }

  /**
   * Stop health checks
   */
  stopHealthChecks() {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
      this.logger.info('Python service health checks stopped');
    }
  }

  /**
   * Check service health
   */
  async checkHealth() {
    try {
      const response = await this.client.get('/health', {
        timeout: 5000 // Short timeout for health checks
      });
      
      const wasHealthy = this.isHealthy;
      this.isHealthy = response.data.status === 'healthy';
      this.lastHealthCheck = new Date();
      
      if (!wasHealthy && this.isHealthy) {
        this.logger.info('Python service is now healthy');
        this.emit('service.healthy');
      } else if (wasHealthy && !this.isHealthy) {
        this.logger.warn('Python service is now unhealthy');
        this.emit('service.unhealthy');
      }
      
      return {
        healthy: this.isHealthy,
        details: response.data,
        lastCheck: this.lastHealthCheck
      };
    } catch (error) {
      const wasHealthy = this.isHealthy;
      this.isHealthy = false;
      this.lastHealthCheck = new Date();
      
      if (wasHealthy) {
        this.logger.error('Python service health check failed', error.message);
        this.emit('service.unhealthy', { error: error.message });
      }
      
      return {
        healthy: false,
        error: error.message,
        lastCheck: this.lastHealthCheck
      };
    }
  }

  /**
   * Process PDF document
   */
  async processPdf(filePath, options = {}) {
    const requestId = this.generateRequestId();
    this.activeRequests.add(requestId);

    try {
      const FormData = require('form-data');
      const fs = require('fs');
      const form = new FormData();
      
      form.append('file', fs.createReadStream(filePath));
      form.append('options', JSON.stringify(options));
      
      const response = await this.requestWithRetry(
        'POST',
        '/api/v1/pdf/process',
        form,
        {
          headers: form.getHeaders(),
          maxBodyLength: Infinity,
          maxContentLength: Infinity
        }
      );
      
      return response.data;
    } finally {
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Process PDF with batch processing
   */
  async processPdfBatch(filePaths, options = {}) {
    const requestId = this.generateRequestId();
    this.activeRequests.add(requestId);

    try {
      const response = await this.requestWithRetry(
        'POST',
        '/api/v1/batch/process',
        {
          file_paths: filePaths,
          options
        }
      );
      
      return response.data;
    } finally {
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Get batch processing status
   */
  async getBatchStatus(batchId) {
    try {
      const response = await this.client.get(`/api/v1/batch/${batchId}/status`);
      return response.data;
    } catch (error) {
      this.logger.error(`Failed to get batch status for ${batchId}`, error);
      throw error;
    }
  }

  /**
   * Cancel batch processing
   */
  async cancelBatch(batchId) {
    try {
      const response = await this.client.post(`/api/v1/batch/${batchId}/cancel`);
      return response.data;
    } catch (error) {
      this.logger.error(`Failed to cancel batch ${batchId}`, error);
      throw error;
    }
  }

  /**
   * Generate embeddings for text chunks
   */
  async generateEmbeddings(texts, options = {}) {
    const requestId = this.generateRequestId();
    this.activeRequests.add(requestId);

    try {
      const response = await this.requestWithRetry(
        'POST',
        '/api/v1/embeddings/generate',
        {
          texts,
          options
        }
      );
      
      return response.data;
    } finally {
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Extract document structure
   */
  async extractStructure(filePath, options = {}) {
    const requestId = this.generateRequestId();
    this.activeRequests.add(requestId);

    try {
      const FormData = require('form-data');
      const fs = require('fs');
      const form = new FormData();
      
      form.append('file', fs.createReadStream(filePath));
      form.append('options', JSON.stringify(options));
      
      const response = await this.requestWithRetry(
        'POST',
        '/api/v1/pdf/extract-structure',
        form,
        {
          headers: form.getHeaders()
        }
      );
      
      return response.data;
    } finally {
      this.activeRequests.delete(requestId);
    }
  }

  /**
   * Make request with retry logic
   */
  async requestWithRetry(method, url, data, config = {}) {
    let lastError;
    
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const response = await this.client.request({
          method,
          url,
          data,
          ...config
        });
        
        return response;
      } catch (error) {
        lastError = error;
        
        // Don't retry on client errors (4xx)
        if (error.response && error.response.status >= 400 && error.response.status < 500) {
          throw error;
        }
        
        // Don't retry if service is explicitly unavailable
        if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
          this.isHealthy = false;
          this.emit('service.unhealthy', { error: error.message });
        }
        
        if (attempt < this.maxRetries) {
          const delay = this.retryDelay * Math.pow(2, attempt - 1);
          this.logger.warn(`Request failed, retrying in ${delay}ms (attempt ${attempt}/${this.maxRetries})`, {
            error: error.message,
            url
          });
          
          await this.sleep(delay);
        }
      }
    }
    
    throw lastError;
  }

  /**
   * Get service status
   */
  getStatus() {
    return {
      healthy: this.isHealthy,
      lastHealthCheck: this.lastHealthCheck,
      activeRequests: this.activeRequests.size,
      serviceUrl: this.serviceUrl,
      maxConnections: this.maxConnections
    };
  }

  /**
   * Wait for service to be healthy
   */
  async waitForHealthy(timeout = 30000) {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const health = await this.checkHealth();
      
      if (health.healthy) {
        return true;
      }
      
      await this.sleep(1000);
    }
    
    throw new Error('Python service did not become healthy within timeout');
  }

  /**
   * Generate unique request ID
   */
  generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Sleep utility
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Cleanup resources
   */
  async dispose() {
    this.stopHealthChecks();
    this.activeRequests.clear();
    this.removeAllListeners();
    this.logger.info('Python service client disposed');
  }
}

module.exports = PythonServiceClient;
