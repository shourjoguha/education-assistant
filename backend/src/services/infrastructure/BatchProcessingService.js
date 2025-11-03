const BaseService = require('../base/BaseService');
const { EventEmitter } = require('events');

/**
 * Batch Processing Service
 * Orchestrates batch document processing with scheduling, progress tracking, and notifications
 */
class BatchProcessingService extends BaseService {
  constructor(documentService, logger, config, eventEmitter) {
    super(logger, config, eventEmitter);
    
    this.documentService = documentService;
    
    // Configuration
    this.maxConcurrentBatches = config.get('batch.maxConcurrent', 3);
    this.defaultBatchSize = config.get('batch.defaultSize', 10);
    this.maxBatchSize = config.get('batch.maxSize', 100);
    this.checkInterval = config.get('batch.checkInterval', 5000); // 5 seconds
    this.retentionDays = config.get('batch.retentionDays', 7);
    
    // Batch state
    this.batches = new Map();
    this.activeBatches = new Set();
    this.scheduledBatches = new Map();
    this.batchQueue = [];
    
    // Processing state
    this.isProcessing = false;
    this.processingTimer = null;
    
    // Statistics
    this.stats = {
      totalBatches: 0,
      completedBatches: 0,
      failedBatches: 0,
      totalDocuments: 0,
      processedDocuments: 0,
      failedDocuments: 0
    };
  }

  /**
   * Initialize the service
   */
  async onInitialize() {
    // Start batch processing loop
    this.startProcessing();
    
    this.logger.info('BatchProcessingService initialized');
  }

  /**
   * Create a new batch job
   */
  async createBatch(filePaths, options = {}) {
    return this.execute('createBatch', async () => {
      // Validate batch size
      if (filePaths.length > this.maxBatchSize) {
        throw new Error(`Batch size ${filePaths.length} exceeds maximum ${this.maxBatchSize}`);
      }
      
      const batchId = this.generateBatchId();
      const batch = {
        id: batchId,
        filePaths,
        options: {
          priority: options.priority || 'normal',
          notifyOnComplete: options.notifyOnComplete || false,
          notificationEmail: options.notificationEmail,
          processingMode: options.processingMode || 'balanced', // fast, balanced, quality
          retryFailed: options.retryFailed !== false,
          maxRetries: options.maxRetries || 3,
          ...options
        },
        status: 'pending',
        createdAt: new Date(),
        startedAt: null,
        completedAt: null,
        progress: {
          total: filePaths.length,
          processed: 0,
          successful: 0,
          failed: 0,
          skipped: 0
        },
        results: [],
        errors: [],
        metadata: {}
      };
      
      this.batches.set(batchId, batch);
      this.stats.totalBatches++;
      this.stats.totalDocuments += filePaths.length;
      
      // Add to queue based on priority
      this.enqueueBatch(batch);
      
      this.logger.info(`Batch created: ${batchId}`, {
        documents: filePaths.length,
        priority: batch.options.priority
      });
      
      this.emitEvent('batch.created', { batchId, batch });
      
      return {
        batchId,
        status: batch.status,
        documentsCount: filePaths.length
      };
    });
  }

  /**
   * Schedule a batch for later processing
   */
  async scheduleBatch(filePaths, scheduledTime, options = {}) {
    return this.execute('scheduleBatch', async () => {
      const scheduledDate = new Date(scheduledTime);
      
      if (scheduledDate <= new Date()) {
        throw new Error('Scheduled time must be in the future');
      }
      
      const batchId = this.generateBatchId();
      const scheduledBatch = {
        batchId,
        filePaths,
        options,
        scheduledTime: scheduledDate,
        createdAt: new Date()
      };
      
      this.scheduledBatches.set(batchId, scheduledBatch);
      
      this.logger.info(`Batch scheduled: ${batchId}`, {
        scheduledTime: scheduledDate.toISOString(),
        documents: filePaths.length
      });
      
      this.emitEvent('batch.scheduled', { batchId, scheduledTime: scheduledDate });
      
      return {
        batchId,
        scheduledTime: scheduledDate,
        documentsCount: filePaths.length
      };
    });
  }

  /**
   * Get batch status
   */
  async getBatchStatus(batchId) {
    return this.execute('getBatchStatus', async () => {
      const batch = this.batches.get(batchId);
      
      if (!batch) {
        throw new Error(`Batch not found: ${batchId}`);
      }
      
      const estimatedTimeRemaining = this.estimateTimeRemaining(batch);
      
      return {
        id: batch.id,
        status: batch.status,
        progress: batch.progress,
        createdAt: batch.createdAt,
        startedAt: batch.startedAt,
        completedAt: batch.completedAt,
        estimatedTimeRemaining,
        options: batch.options,
        results: batch.results,
        errors: batch.errors
      };
    });
  }

  /**
   * Cancel a batch
   */
  async cancelBatch(batchId) {
    return this.execute('cancelBatch', async () => {
      const batch = this.batches.get(batchId);
      
      if (!batch) {
        throw new Error(`Batch not found: ${batchId}`);
      }
      
      if (batch.status === 'completed' || batch.status === 'failed') {
        throw new Error(`Cannot cancel batch in ${batch.status} status`);
      }
      
      batch.status = 'cancelled';
      batch.completedAt = new Date();
      
      // Remove from active batches
      this.activeBatches.delete(batchId);
      
      // Remove from queue
      this.batchQueue = this.batchQueue.filter(b => b.id !== batchId);
      
      this.logger.info(`Batch cancelled: ${batchId}`);
      this.emitEvent('batch.cancelled', { batchId });
      
      return {
        batchId,
        status: batch.status
      };
    });
  }

  /**
   * Pause a batch
   */
  async pauseBatch(batchId) {
    return this.execute('pauseBatch', async () => {
      const batch = this.batches.get(batchId);
      
      if (!batch) {
        throw new Error(`Batch not found: ${batchId}`);
      }
      
      if (batch.status !== 'processing') {
        throw new Error(`Cannot pause batch in ${batch.status} status`);
      }
      
      batch.status = 'paused';
      batch.metadata.pausedAt = new Date();
      
      this.logger.info(`Batch paused: ${batchId}`);
      this.emitEvent('batch.paused', { batchId });
      
      return {
        batchId,
        status: batch.status
      };
    });
  }

  /**
   * Resume a paused batch
   */
  async resumeBatch(batchId) {
    return this.execute('resumeBatch', async () => {
      const batch = this.batches.get(batchId);
      
      if (!batch) {
        throw new Error(`Batch not found: ${batchId}`);
      }
      
      if (batch.status !== 'paused') {
        throw new Error(`Cannot resume batch in ${batch.status} status`);
      }
      
      batch.status = 'pending';
      batch.metadata.resumedAt = new Date();
      
      // Re-add to queue
      this.enqueueBatch(batch);
      
      this.logger.info(`Batch resumed: ${batchId}`);
      this.emitEvent('batch.resumed', { batchId });
      
      return {
        batchId,
        status: batch.status
      };
    });
  }

  /**
   * Start batch processing loop
   */
  startProcessing() {
    if (this.processingTimer) {
      return;
    }

    this.isProcessing = true;
    this.processingTimer = setInterval(() => {
      this.processNextBatch().catch(error => {
        this.logger.error('Error in batch processing loop', error);
      });
      
      this.checkScheduledBatches().catch(error => {
        this.logger.error('Error checking scheduled batches', error);
      });
    }, this.checkInterval);

    this.logger.info('Batch processing started');
  }

  /**
   * Stop batch processing loop
   */
  stopProcessing() {
    if (this.processingTimer) {
      clearInterval(this.processingTimer);
      this.processingTimer = null;
      this.isProcessing = false;
      this.logger.info('Batch processing stopped');
    }
  }

  /**
   * Process next batch in queue
   */
  async processNextBatch() {
    // Check if we can process more batches
    if (this.activeBatches.size >= this.maxConcurrentBatches) {
      return;
    }
    
    // Get next batch from queue
    const batch = this.batchQueue.shift();
    
    if (!batch) {
      return;
    }
    
    // Start processing
    this.activeBatches.add(batch.id);
    batch.status = 'processing';
    batch.startedAt = new Date();
    
    this.logger.info(`Starting batch processing: ${batch.id}`, {
      documents: batch.filePaths.length
    });
    
    this.emitEvent('batch.started', { batchId: batch.id });
    
    // Process batch asynchronously
    this.processBatch(batch).catch(error => {
      this.logger.error(`Batch processing error: ${batch.id}`, error);
    });
  }

  /**
   * Process a batch
   */
  async processBatch(batch) {
    try {
      for (let i = 0; i < batch.filePaths.length; i++) {
        // Check if batch was cancelled or paused
        if (batch.status === 'cancelled' || batch.status === 'paused') {
          break;
        }
        
        const filePath = batch.filePaths[i];
        
        try {
          // Process document
          await this.documentService.handleFileChange(filePath, 'batch-processing');
          
          batch.progress.processed++;
          batch.progress.successful++;
          this.stats.processedDocuments++;
          
          batch.results.push({
            filePath,
            status: 'success',
            processedAt: new Date()
          });
          
          this.logger.debug(`Batch document processed: ${filePath}`, {
            batchId: batch.id,
            progress: `${batch.progress.processed}/${batch.progress.total}`
          });
          
        } catch (error) {
          batch.progress.processed++;
          batch.progress.failed++;
          this.stats.failedDocuments++;
          
          batch.errors.push({
            filePath,
            error: error.message,
            failedAt: new Date()
          });
          
          this.logger.error(`Batch document failed: ${filePath}`, error);
        }
        
        // Emit progress event
        this.emitEvent('batch.progress', {
          batchId: batch.id,
          progress: batch.progress
        });
      }
      
      // Complete batch
      await this.completeBatch(batch);
      
    } catch (error) {
      await this.failBatch(batch, error);
    } finally {
      this.activeBatches.delete(batch.id);
    }
  }

  /**
   * Complete a batch
   */
  async completeBatch(batch) {
    batch.status = 'completed';
    batch.completedAt = new Date();
    
    this.stats.completedBatches++;
    
    this.logger.info(`Batch completed: ${batch.id}`, {
      successful: batch.progress.successful,
      failed: batch.progress.failed,
      duration: batch.completedAt - batch.startedAt
    });
    
    this.emitEvent('batch.completed', {
      batchId: batch.id,
      progress: batch.progress,
      duration: batch.completedAt - batch.startedAt
    });
    
    // Send notification if requested
    if (batch.options.notifyOnComplete) {
      await this.sendNotification(batch);
    }
  }

  /**
   * Fail a batch
   */
  async failBatch(batch, error) {
    batch.status = 'failed';
    batch.completedAt = new Date();
    batch.metadata.failureReason = error.message;
    
    this.stats.failedBatches++;
    
    this.logger.error(`Batch failed: ${batch.id}`, error);
    
    this.emitEvent('batch.failed', {
      batchId: batch.id,
      error: error.message
    });
  }

  /**
   * Check and activate scheduled batches
   */
  async checkScheduledBatches() {
    const now = new Date();
    
    for (const [batchId, scheduledBatch] of this.scheduledBatches.entries()) {
      if (scheduledBatch.scheduledTime <= now) {
        // Create and queue the batch
        await this.createBatch(scheduledBatch.filePaths, scheduledBatch.options);
        
        // Remove from scheduled batches
        this.scheduledBatches.delete(batchId);
        
        this.logger.info(`Scheduled batch activated: ${batchId}`);
      }
    }
  }

  /**
   * Enqueue batch based on priority
   */
  enqueueBatch(batch) {
    const priorityOrder = { high: 0, normal: 1, low: 2 };
    const batchPriority = priorityOrder[batch.options.priority] || 1;
    
    // Find insertion point based on priority
    let insertIndex = this.batchQueue.length;
    
    for (let i = 0; i < this.batchQueue.length; i++) {
      const queuedPriority = priorityOrder[this.batchQueue[i].options.priority] || 1;
      
      if (batchPriority < queuedPriority) {
        insertIndex = i;
        break;
      }
    }
    
    this.batchQueue.splice(insertIndex, 0, batch);
  }

  /**
   * Estimate time remaining for batch
   */
  estimateTimeRemaining(batch) {
    if (batch.status !== 'processing' || batch.progress.processed === 0) {
      return null;
    }
    
    const elapsed = Date.now() - batch.startedAt.getTime();
    const avgTimePerDoc = elapsed / batch.progress.processed;
    const remaining = batch.progress.total - batch.progress.processed;
    
    return Math.round(avgTimePerDoc * remaining);
  }

  /**
   * Send notification for batch completion
   */
  async sendNotification(batch) {
    try {
      // This would integrate with email service or notification system
      this.logger.info(`Notification sent for batch: ${batch.id}`, {
        email: batch.options.notificationEmail
      });
      
      this.emitEvent('batch.notification.sent', {
        batchId: batch.id,
        email: batch.options.notificationEmail
      });
    } catch (error) {
      this.logger.error('Failed to send batch notification', error);
    }
  }

  /**
   * Get all batches with optional filtering
   */
  async getAllBatches(filters = {}) {
    return this.execute('getAllBatches', async () => {
      let batches = Array.from(this.batches.values());
      
      // Apply filters
      if (filters.status) {
        batches = batches.filter(b => b.status === filters.status);
      }
      
      if (filters.priority) {
        batches = batches.filter(b => b.options.priority === filters.priority);
      }
      
      // Sort by creation date (newest first)
      batches.sort((a, b) => b.createdAt - a.createdAt);
      
      // Apply pagination
      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const start = (page - 1) * limit;
      const end = start + limit;
      
      return {
        batches: batches.slice(start, end),
        total: batches.length,
        page,
        limit
      };
    });
  }

  /**
   * Get batch statistics
   */
  getStatistics() {
    return {
      ...this.stats,
      activeBatches: this.activeBatches.size,
      queuedBatches: this.batchQueue.length,
      scheduledBatches: this.scheduledBatches.size,
      successRate: this.stats.processedDocuments > 0
        ? ((this.stats.processedDocuments - this.stats.failedDocuments) / this.stats.processedDocuments * 100).toFixed(2)
        : 0
    };
  }

  /**
   * Clean up old batches
   */
  async cleanupOldBatches() {
    return this.execute('cleanupOldBatches', async () => {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - this.retentionDays);
      
      let cleaned = 0;
      
      for (const [batchId, batch] of this.batches.entries()) {
        if (batch.completedAt && batch.completedAt < cutoffDate) {
          this.batches.delete(batchId);
          cleaned++;
        }
      }
      
      this.logger.info(`Cleaned up ${cleaned} old batches`);
      
      return { cleaned };
    });
  }

  /**
   * Generate unique batch ID
   */
  generateBatchId() {
    return `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup resources
   */
  async onDispose() {
    this.stopProcessing();
    this.batches.clear();
    this.activeBatches.clear();
    this.scheduledBatches.clear();
    this.batchQueue = [];
    
    this.logger.info('BatchProcessingService disposed');
  }
}

module.exports = BatchProcessingService;
