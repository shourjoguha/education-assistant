const BaseService = require('../base/BaseService');
const { PerformanceObserver, performance } = require('perf_hooks');

/**
 * Garbage Collection Monitor
 * Monitors GC performance and memory patterns
 */
class GarbageCollectionMonitor extends BaseService {
  constructor(config, logger) {
    super(logger, config);
    this.gcStats = {
      collections: [],
      totalCollections: 0,
      totalPauseTime: 0,
      averagePauseTime: 0,
      maxPauseTime: 0,
      memoryFreed: 0
    };
    
    this.gcTypes = {
      1: 'Scavenge (Minor GC)',
      2: 'Mark-Sweep (Major GC)',
      4: 'Incremental Marking',
      8: 'Weak Callback Processing',
      15: 'All'
    };
    
    this.performanceObserver = null;
    this.monitoringEnabled = config.get('gc.monitoring', true);
    this.maxHistorySize = config.get('gc.maxHistory', 100);
    this.alertThreshold = config.get('gc.alertThreshold', 100); // ms
  }

  /**
   * Initialize GC monitoring
   */
  async onInitialize() {
    if (!this.monitoringEnabled) {
      this.logger.info('GC monitoring disabled');
      return;
    }

    this.setupGCMonitoring();
    this.setupMemoryMonitoring();
    this.logger.info('Garbage collection monitoring initialized');
  }

  /**
   * Setup GC performance monitoring
   */
  setupGCMonitoring() {
    try {
      this.performanceObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        entries.forEach(entry => this.processGCEntry(entry));
      });

      this.performanceObserver.observe({ entryTypes: ['gc'] });
      
    } catch (error) {
      this.logger.warn('Failed to setup GC monitoring:', error.message);
    }
  }

  /**
   * Setup memory monitoring
   */
  setupMemoryMonitoring() {
    // Monitor memory usage every 30 seconds
    setInterval(() => {
      this.recordMemorySnapshot();
    }, 30000);
  }

  /**
   * Process GC performance entry
   */
  processGCEntry(entry) {
    const gcInfo = {
      timestamp: entry.startTime,
      duration: entry.duration,
      type: this.gcTypes[entry.detail?.kind] || 'Unknown',
      kind: entry.detail?.kind,
      flags: entry.detail?.flags,
      memoryBefore: null,
      memoryAfter: null,
      memoryFreed: 0
    };

    // Record memory usage before and after if available
    if (entry.detail) {
      gcInfo.memoryBefore = entry.detail.usedJSHeapSizeBefore;
      gcInfo.memoryAfter = entry.detail.usedJSHeapSizeAfter;
      gcInfo.memoryFreed = gcInfo.memoryBefore - gcInfo.memoryAfter;
    }

    this.recordGCEvent(gcInfo);
  }

  /**
   * Record GC event
   */
  recordGCEvent(gcInfo) {
    // Add to collections history
    this.gcStats.collections.push(gcInfo);
    
    // Maintain history size limit
    if (this.gcStats.collections.length > this.maxHistorySize) {
      this.gcStats.collections = this.gcStats.collections.slice(-this.maxHistorySize);
    }

    // Update statistics
    this.gcStats.totalCollections++;
    this.gcStats.totalPauseTime += gcInfo.duration;
    this.gcStats.averagePauseTime = this.gcStats.totalPauseTime / this.gcStats.totalCollections;
    this.gcStats.maxPauseTime = Math.max(this.gcStats.maxPauseTime, gcInfo.duration);
    
    if (gcInfo.memoryFreed > 0) {
      this.gcStats.memoryFreed += gcInfo.memoryFreed;
    }

    // Log significant GC events
    if (gcInfo.duration > this.alertThreshold) {
      this.logger.warn(`Long GC pause detected: ${gcInfo.duration.toFixed(2)}ms (${gcInfo.type})`, {
        duration: gcInfo.duration,
        type: gcInfo.type,
        memoryFreed: this.formatBytes(gcInfo.memoryFreed)
      });
    }

    // Log detailed info for debugging
    this.logger.debug('GC event recorded:', {
      type: gcInfo.type,
      duration: `${gcInfo.duration.toFixed(2)}ms`,
      memoryFreed: this.formatBytes(gcInfo.memoryFreed)
    });
  }

  /**
   * Record memory snapshot
   */
  recordMemorySnapshot() {
    const memUsage = process.memoryUsage();
    const timestamp = Date.now();

    // Store memory snapshots for trend analysis
    if (!this.memorySnapshots) {
      this.memorySnapshots = [];
    }

    this.memorySnapshots.push({
      timestamp,
      ...memUsage
    });

    // Keep only last 100 snapshots
    if (this.memorySnapshots.length > 100) {
      this.memorySnapshots = this.memorySnapshots.slice(-100);
    }

    // Detect memory leaks
    this.detectMemoryLeaks();
  }

  /**
   * Detect potential memory leaks
   */
  detectMemoryLeaks() {
    if (this.memorySnapshots.length < 10) {
      return; // Need more data points
    }

    const recent = this.memorySnapshots.slice(-10);
    const older = this.memorySnapshots.slice(-20, -10);

    if (older.length === 0) return;

    const recentAvg = recent.reduce((sum, snap) => sum + snap.heapUsed, 0) / recent.length;
    const olderAvg = older.reduce((sum, snap) => sum + snap.heapUsed, 0) / older.length;

    const growthRate = (recentAvg - olderAvg) / olderAvg;

    // Alert if heap usage grew by more than 20% consistently
    if (growthRate > 0.2) {
      this.logger.warn('Potential memory leak detected:', {
        growthRate: `${(growthRate * 100).toFixed(2)}%`,
        recentAverage: this.formatBytes(recentAvg),
        olderAverage: this.formatBytes(olderAvg),
        recommendation: 'Consider investigating memory usage patterns'
      });
    }
  }

  /**
   * Force garbage collection if available
   */
  forceGC() {
    if (global.gc) {
      const before = process.memoryUsage();
      const startTime = performance.now();
      
      global.gc();
      
      const after = process.memoryUsage();
      const duration = performance.now() - startTime;
      const freed = before.heapUsed - after.heapUsed;

      this.logger.info('Manual GC completed:', {
        duration: `${duration.toFixed(2)}ms`,
        memoryFreed: this.formatBytes(freed),
        heapBefore: this.formatBytes(before.heapUsed),
        heapAfter: this.formatBytes(after.heapUsed)
      });

      return {
        duration,
        memoryFreed: freed,
        heapBefore: before.heapUsed,
        heapAfter: after.heapUsed
      };
    } else {
      this.logger.warn('Manual GC not available. Start Node.js with --expose-gc flag');
      return null;
    }
  }

  /**
   * Get GC statistics
   */
  getGCStats() {
    const recentCollections = this.gcStats.collections.slice(-10);
    const gcByType = {};

    // Group by GC type
    this.gcStats.collections.forEach(gc => {
      if (!gcByType[gc.type]) {
        gcByType[gc.type] = {
          count: 0,
          totalDuration: 0,
          averageDuration: 0,
          maxDuration: 0,
          totalMemoryFreed: 0
        };
      }

      const typeStats = gcByType[gc.type];
      typeStats.count++;
      typeStats.totalDuration += gc.duration;
      typeStats.averageDuration = typeStats.totalDuration / typeStats.count;
      typeStats.maxDuration = Math.max(typeStats.maxDuration, gc.duration);
      typeStats.totalMemoryFreed += gc.memoryFreed || 0;
    });

    return {
      summary: {
        totalCollections: this.gcStats.totalCollections,
        averagePauseTime: `${this.gcStats.averagePauseTime.toFixed(2)}ms`,
        maxPauseTime: `${this.gcStats.maxPauseTime.toFixed(2)}ms`,
        totalMemoryFreed: this.formatBytes(this.gcStats.memoryFreed)
      },
      byType: gcByType,
      recentCollections: recentCollections.map(gc => ({
        timestamp: new Date(gc.timestamp).toISOString(),
        type: gc.type,
        duration: `${gc.duration.toFixed(2)}ms`,
        memoryFreed: this.formatBytes(gc.memoryFreed || 0)
      })),
      memoryTrend: this.getMemoryTrend()
    };
  }

  /**
   * Get memory usage trend
   */
  getMemoryTrend() {
    if (!this.memorySnapshots || this.memorySnapshots.length < 2) {
      return { trend: 'insufficient_data' };
    }

    const recent = this.memorySnapshots.slice(-5);
    const older = this.memorySnapshots.slice(-10, -5);

    if (older.length === 0) {
      return { trend: 'insufficient_data' };
    }

    const recentAvg = recent.reduce((sum, snap) => sum + snap.heapUsed, 0) / recent.length;
    const olderAvg = older.reduce((sum, snap) => sum + snap.heapUsed, 0) / older.length;

    const change = recentAvg - olderAvg;
    const changePercent = (change / olderAvg) * 100;

    let trend = 'stable';
    if (changePercent > 10) {
      trend = 'increasing';
    } else if (changePercent < -10) {
      trend = 'decreasing';
    }

    return {
      trend,
      change: this.formatBytes(Math.abs(change)),
      changePercent: `${changePercent.toFixed(2)}%`,
      recentAverage: this.formatBytes(recentAvg),
      olderAverage: this.formatBytes(olderAvg)
    };
  }

  /**
   * Get GC recommendations
   */
  getRecommendations() {
    const recommendations = [];
    const stats = this.getGCStats();

    // Check for frequent GC
    if (this.gcStats.totalCollections > 0) {
      const gcFrequency = this.gcStats.totalCollections / (process.uptime() / 60); // per minute
      
      if (gcFrequency > 10) {
        recommendations.push({
          type: 'performance',
          priority: 'high',
          issue: 'High GC frequency',
          description: `${gcFrequency.toFixed(2)} collections per minute`,
          suggestion: 'Consider increasing heap size or optimizing memory allocation patterns'
        });
      }
    }

    // Check for long GC pauses
    if (this.gcStats.maxPauseTime > 100) {
      recommendations.push({
        type: 'performance',
        priority: 'medium',
        issue: 'Long GC pauses',
        description: `Maximum pause time: ${this.gcStats.maxPauseTime.toFixed(2)}ms`,
        suggestion: 'Consider using incremental GC or optimizing large object allocations'
      });
    }

    // Check memory trend
    const memoryTrend = this.getMemoryTrend();
    if (memoryTrend.trend === 'increasing') {
      recommendations.push({
        type: 'memory',
        priority: 'high',
        issue: 'Increasing memory usage',
        description: `Memory usage increased by ${memoryTrend.changePercent}`,
        suggestion: 'Investigate potential memory leaks or optimize memory usage'
      });
    }

    return recommendations;
  }

  /**
   * Format bytes to human readable string
   */
  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Reset GC statistics
   */
  resetStats() {
    this.gcStats = {
      collections: [],
      totalCollections: 0,
      totalPauseTime: 0,
      averagePauseTime: 0,
      maxPauseTime: 0,
      memoryFreed: 0
    };
    
    this.memorySnapshots = [];
    this.logger.info('GC statistics reset');
  }

  /**
   * Dispose of GC monitor
   */
  async onDispose() {
    if (this.performanceObserver) {
      this.performanceObserver.disconnect();
      this.performanceObserver = null;
    }
    
    this.logger.info('Garbage collection monitoring stopped');
  }
}

module.exports = GarbageCollectionMonitor;