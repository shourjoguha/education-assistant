const BaseService = require('../base/BaseService');
const { Transform, Readable, Writable } = require('stream');
const { pipeline } = require('stream/promises');

/**
 * Resource Manager Service
 * Handles memory management, streaming, and resource cleanup
 */
class ResourceManagerService extends BaseService {
  constructor(config, logger) {
    super(logger, config);
    this.memoryThreshold = config.get('memory.threshold', 0.8); // 80% of available memory
    this.gcInterval = config.get('memory.gcInterval', 60000); // 1 minute
    this.streamChunkSize = config.get('streaming.chunkSize', 64 * 1024); // 64KB
    this.maxConcurrentStreams = config.get('streaming.maxConcurrent', 10);
    
    // Resource tracking
    this.activeStreams = new Set();
    this.activeProcesses = new Map();
    this.memoryUsage = {
      rss: 0,
      heapUsed: 0,
      heapTotal: 0,
      external: 0,
      arrayBuffers: 0
    };
    
    // Batch processing configuration
    this.batchSizes = {
      small: config.get('batch.small', 100),
      medium: config.get('batch.medium', 500),
      large: config.get('batch.large', 1000)
    };
    
    this.gcTimer = null;
    this.memoryMonitorTimer = null;
  }

  /**
   * Initialize resource manager
   */
  async onInitialize() {
    this.startMemoryMonitoring();
    this.startGarbageCollection();
    this.setupProcessHandlers();
    this.logger.info('Resource manager initialized');
  }

  /**
   * Start memory monitoring
   */
  startMemoryMonitoring() {
    this.memoryMonitorTimer = setInterval(() => {
      this.updateMemoryUsage();
      this.checkMemoryThreshold();
    }, 10000); // Check every 10 seconds
  }

  /**
   * Start periodic garbage collection
   */
  startGarbageCollection() {
    this.gcTimer = setInterval(() => {
      if (global.gc) {
        const before = process.memoryUsage();
        global.gc();
        const after = process.memoryUsage();
        
        const freed = before.heapUsed - after.heapUsed;
        if (freed > 1024 * 1024) { // Only log if freed > 1MB
          this.logger.debug(`Garbage collection freed ${this.formatBytes(freed)}`);
        }
      }
    }, this.gcInterval);
  }

  /**
   * Setup process event handlers
   */
  setupProcessHandlers() {
    process.on('warning', (warning) => {
      this.logger.warn('Process warning:', {
        name: warning.name,
        message: warning.message,
        stack: warning.stack
      });
    });

    process.on('uncaughtException', (error) => {
      this.logger.error('Uncaught exception:', error);
      this.cleanup();
    });

    process.on('unhandledRejection', (reason, promise) => {
      this.logger.error('Unhandled rejection:', { reason, promise });
    });
  }

  /**
   * Update memory usage metrics
   */
  updateMemoryUsage() {
    this.memoryUsage = process.memoryUsage();
  }

  /**
   * Check if memory usage exceeds threshold
   */
  checkMemoryThreshold() {
    const totalMemory = require('os').totalmem();
    const usedMemory = this.memoryUsage.rss;
    const memoryPercent = usedMemory / totalMemory;

    if (memoryPercent > this.memoryThreshold) {
      this.logger.warn(`High memory usage detected: ${(memoryPercent * 100).toFixed(2)}%`, {
        used: this.formatBytes(usedMemory),
        total: this.formatBytes(totalMemory),
        heap: this.formatBytes(this.memoryUsage.heapUsed),
        external: this.formatBytes(this.memoryUsage.external)
      });

      // Trigger aggressive cleanup
      this.performMemoryCleanup();
    }
  }

  /**
   * Perform memory cleanup
   */
  performMemoryCleanup() {
    // Force garbage collection if available
    if (global.gc) {
      global.gc();
    }

    // Clean up inactive streams
    this.cleanupInactiveStreams();

    // Clean up completed processes
    this.cleanupCompletedProcesses();

    this.logger.info('Memory cleanup performed');
  }

  /**
   * Create a memory-efficient readable stream
   */
  createReadableStream(source, options = {}) {
    const chunkSize = options.chunkSize || this.streamChunkSize;
    let position = 0;

    const stream = new Readable({
      highWaterMark: chunkSize,
      read() {
        // Implementation depends on source type
        if (typeof source === 'string') {
          // File path
          this.readFromFile(source, position, chunkSize);
        } else if (Array.isArray(source)) {
          // Array data
          this.readFromArray(source, position, chunkSize);
        } else if (typeof source === 'function') {
          // Generator function
          this.readFromGenerator(source);
        }
        position += chunkSize;
      }
    });

    this.trackStream(stream, 'readable');
    return stream;
  }

  /**
   * Create a memory-efficient transform stream
   */
  createTransformStream(transformFn, options = {}) {
    const stream = new Transform({
      objectMode: options.objectMode || false,
      highWaterMark: options.highWaterMark || this.streamChunkSize,
      transform(chunk, encoding, callback) {
        try {
          const result = transformFn(chunk, encoding);
          callback(null, result);
        } catch (error) {
          callback(error);
        }
      }
    });

    this.trackStream(stream, 'transform');
    return stream;
  }

  /**
   * Create a batch processing stream
   */
  createBatchStream(batchSize = this.batchSizes.medium, processFn) {
    let batch = [];

    const stream = new Transform({
      objectMode: true,
      transform(chunk, encoding, callback) {
        batch.push(chunk);
        
        if (batch.length >= batchSize) {
          const currentBatch = batch;
          batch = [];
          
          // Process batch asynchronously
          Promise.resolve(processFn(currentBatch))
            .then(result => callback(null, result))
            .catch(error => callback(error));
        } else {
          callback();
        }
      },
      flush(callback) {
        if (batch.length > 0) {
          Promise.resolve(processFn(batch))
            .then(result => callback(null, result))
            .catch(error => callback(error));
        } else {
          callback();
        }
      }
    });

    this.trackStream(stream, 'batch');
    return stream;
  }

  /**
   * Process large dataset with memory management
   */
  async processLargeDataset(data, processFn, options = {}) {
    const batchSize = this.determineBatchSize(data.length, options.memoryLimit);
    const results = [];
    
    this.logger.info(`Processing ${data.length} items in batches of ${batchSize}`);

    for (let i = 0; i < data.length; i += batchSize) {
      const batch = data.slice(i, i + batchSize);
      
      try {
        // Check memory before processing batch
        this.updateMemoryUsage();
        if (this.isMemoryPressure()) {
          await this.waitForMemoryRelief();
        }

        const batchResults = await processFn(batch);
        results.push(...batchResults);

        // Log progress
        const progress = Math.min(i + batchSize, data.length);
        this.logger.debug(`Processed ${progress}/${data.length} items`);

        // Allow event loop to process other tasks
        await this.yield();

      } catch (error) {
        this.logger.error(`Batch processing failed at index ${i}:`, error);
        throw error;
      }
    }

    return results;
  }

  /**
   * Determine optimal batch size based on available memory
   */
  determineBatchSize(totalItems, memoryLimit) {
    const availableMemory = this.getAvailableMemory();
    const estimatedItemSize = memoryLimit ? memoryLimit / totalItems : 1024; // 1KB default
    
    let batchSize = Math.floor(availableMemory * 0.1 / estimatedItemSize); // Use 10% of available memory
    
    // Clamp to predefined sizes
    if (batchSize < this.batchSizes.small) {
      return this.batchSizes.small;
    } else if (batchSize > this.batchSizes.large) {
      return this.batchSizes.large;
    }
    
    return batchSize;
  }

  /**
   * Get available memory
   */
  getAvailableMemory() {
    const totalMemory = require('os').totalmem();
    const freeMemory = require('os').freemem();
    return freeMemory;
  }

  /**
   * Check if system is under memory pressure
   */
  isMemoryPressure() {
    const totalMemory = require('os').totalmem();
    const usedMemory = this.memoryUsage.rss;
    return (usedMemory / totalMemory) > this.memoryThreshold;
  }

  /**
   * Wait for memory pressure to decrease
   */
  async waitForMemoryRelief() {
    this.logger.warn('Memory pressure detected, waiting for relief...');
    
    return new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        this.updateMemoryUsage();
        if (!this.isMemoryPressure()) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 1000);
    });
  }

  /**
   * Yield control to event loop
   */
  async yield() {
    return new Promise(resolve => setImmediate(resolve));
  }

  /**
   * Track active stream
   */
  trackStream(stream, type) {
    const streamInfo = {
      stream,
      type,
      created: Date.now(),
      active: true
    };

    this.activeStreams.add(streamInfo);

    stream.on('end', () => {
      streamInfo.active = false;
      streamInfo.ended = Date.now();
    });

    stream.on('error', (error) => {
      this.logger.error(`Stream error (${type}):`, error);
      streamInfo.active = false;
      streamInfo.error = error;
    });

    stream.on('close', () => {
      this.activeStreams.delete(streamInfo);
    });
  }

  /**
   * Clean up inactive streams
   */
  cleanupInactiveStreams() {
    const now = Date.now();
    let cleaned = 0;

    for (const streamInfo of this.activeStreams) {
      if (!streamInfo.active && (now - streamInfo.ended > 30000)) { // 30 seconds
        try {
          if (!streamInfo.stream.destroyed) {
            streamInfo.stream.destroy();
          }
          this.activeStreams.delete(streamInfo);
          cleaned++;
        } catch (error) {
          this.logger.warn('Error cleaning up stream:', error);
        }
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`Cleaned up ${cleaned} inactive streams`);
    }
  }

  /**
   * Track background process
   */
  trackProcess(processId, processInfo) {
    this.activeProcesses.set(processId, {
      ...processInfo,
      started: Date.now(),
      active: true
    });
  }

  /**
   * Mark process as completed
   */
  completeProcess(processId, result = null, error = null) {
    const processInfo = this.activeProcesses.get(processId);
    if (processInfo) {
      processInfo.active = false;
      processInfo.completed = Date.now();
      processInfo.duration = processInfo.completed - processInfo.started;
      processInfo.result = result;
      processInfo.error = error;
    }
  }

  /**
   * Clean up completed processes
   */
  cleanupCompletedProcesses() {
    const now = Date.now();
    let cleaned = 0;

    for (const [processId, processInfo] of this.activeProcesses.entries()) {
      if (!processInfo.active && (now - processInfo.completed > 300000)) { // 5 minutes
        this.activeProcesses.delete(processId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`Cleaned up ${cleaned} completed processes`);
    }
  }

  /**
   * Create streaming file processor
   */
  async processFileStream(inputPath, outputPath, transformFn) {
    const fs = require('fs');
    
    const readStream = fs.createReadStream(inputPath, {
      highWaterMark: this.streamChunkSize
    });
    
    const transformStream = this.createTransformStream(transformFn);
    
    const writeStream = fs.createWriteStream(outputPath, {
      highWaterMark: this.streamChunkSize
    });

    try {
      await pipeline(readStream, transformStream, writeStream);
      this.logger.info(`File processed successfully: ${inputPath} -> ${outputPath}`);
    } catch (error) {
      this.logger.error('File processing failed:', error);
      throw error;
    }
  }

  /**
   * Get resource usage statistics
   */
  getResourceStats() {
    this.updateMemoryUsage();
    
    return {
      memory: {
        ...this.memoryUsage,
        formatted: {
          rss: this.formatBytes(this.memoryUsage.rss),
          heapUsed: this.formatBytes(this.memoryUsage.heapUsed),
          heapTotal: this.formatBytes(this.memoryUsage.heapTotal),
          external: this.formatBytes(this.memoryUsage.external)
        },
        percentage: (this.memoryUsage.rss / require('os').totalmem() * 100).toFixed(2)
      },
      streams: {
        active: Array.from(this.activeStreams).filter(s => s.active).length,
        total: this.activeStreams.size
      },
      processes: {
        active: Array.from(this.activeProcesses.values()).filter(p => p.active).length,
        total: this.activeProcesses.size
      },
      system: {
        totalMemory: this.formatBytes(require('os').totalmem()),
        freeMemory: this.formatBytes(require('os').freemem()),
        cpuUsage: process.cpuUsage(),
        uptime: process.uptime()
      }
    };
  }

  /**
   * Format bytes to human readable string
   */
  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Perform comprehensive cleanup
   */
  async cleanup() {
    this.logger.info('Performing resource cleanup...');
    
    // Clean up timers
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
    
    if (this.memoryMonitorTimer) {
      clearInterval(this.memoryMonitorTimer);
      this.memoryMonitorTimer = null;
    }
    
    // Clean up streams
    this.cleanupInactiveStreams();
    
    // Destroy remaining active streams
    for (const streamInfo of this.activeStreams) {
      try {
        if (!streamInfo.stream.destroyed) {
          streamInfo.stream.destroy();
        }
      } catch (error) {
        this.logger.warn('Error destroying stream during cleanup:', error);
      }
    }
    
    // Clean up processes
    this.cleanupCompletedProcesses();
    
    // Force garbage collection
    if (global.gc) {
      global.gc();
    }
    
    this.logger.info('Resource cleanup completed');
  }

  /**
   * Dispose of resource manager
   */
  async onDispose() {
    await this.cleanup();
  }
}

module.exports = ResourceManagerService;