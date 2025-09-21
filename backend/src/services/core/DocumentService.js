const BaseService = require('../base/BaseService');
const Joi = require('joi');
const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

/**
 * Consolidated Document Service
 * Handles document processing, streaming, and batch operations with proper memory management
 */
class DocumentService extends BaseService {
  constructor(documentRepository, cacheService, logger, config, eventEmitter) {
    super(logger, config, eventEmitter);
    
    this.documentRepo = documentRepository;
    this.cache = cacheService;
    
    // Configuration
    this.documentRepoPath = path.resolve(config.get('document.repoPath', '../document repo'));
    this.blobStoragePath = path.resolve(config.get('document.blobStoragePath', './storage/blobs'));
    this.chunkSize = config.get('document.chunkSize', 1000);
    this.chunkOverlap = config.get('document.chunkOverlap', 200);
    this.maxFileSize = config.get('document.maxFileSize', 50 * 1024 * 1024); // 50MB
    this.batchSize = config.get('document.batchSize', 5);
    this.processingTimeout = config.get('document.processingTimeout', 300000); // 5 minutes
    
    this.supportedExtensions = ['.pdf', '.doc', '.docx', '.md', '.txt'];
    
    // Processing state
    this.processingQueue = new Map();
    this.activeProcesses = new Set();
    this.watcher = null;
    
    // OpenAI client (initialized lazily)
    this.openai = null;
  }

  /**
   * Initialize the service
   */
  async onInitialize() {
    // Initialize blob storage
    await this.initializeBlobStorage();
    
    // Initialize OpenAI if configured
    await this.initializeOpenAI();
    
    // Verify document repository exists
    await this.verifyDocumentRepository();
    
    this.logger.info('DocumentService initialized successfully');
  }

  /**
   * Initialize blob storage directories
   */
  async initializeBlobStorage() {
    try {
      await fs.mkdir(this.blobStoragePath, { recursive: true });
      await fs.mkdir(path.join(this.blobStoragePath, 'images'), { recursive: true });
      await fs.mkdir(path.join(this.blobStoragePath, 'temp'), { recursive: true });
      this.logger.debug('Blob storage initialized');
    } catch (error) {
      throw new Error(`Failed to initialize blob storage: ${error.message}`);
    }
  }

  /**
   * Initialize OpenAI client if API key is available
   */
  async initializeOpenAI() {
    const apiKey = this.config.get('openai.apiKey');
    
    if (apiKey && apiKey !== 'your_openai_api_key_here' && apiKey.startsWith('sk-')) {
      try {
        const { default: OpenAI } = await import('openai');
        this.openai = new OpenAI({ apiKey });
        this.logger.info('OpenAI client initialized for embeddings');
      } catch (error) {
        this.logger.warn('Failed to initialize OpenAI client:', error.message);
      }
    } else {
      this.logger.info('OpenAI not configured - embeddings disabled');
    }
  }

  /**
   * Verify document repository exists
   */
  async verifyDocumentRepository() {
    try {
      await fs.access(this.documentRepoPath);
      this.logger.debug(`Document repository verified: ${this.documentRepoPath}`);
    } catch (error) {
      this.logger.warn(`Document repository not accessible: ${this.documentRepoPath}`);
    }
  }

  /**
   * Start watching document repository for changes
   */
  async startWatching() {
    if (this.watcher) {
      await this.stopWatching();
    }

    return this.execute('startWatching', async () => {
      const chokidar = require('chokidar');
      
      this.watcher = chokidar.watch(this.documentRepoPath, {
        ignored: /(^|[\/\\])\../, // ignore dotfiles
        persistent: true,
        ignoreInitial: false,
        awaitWriteFinish: {
          stabilityThreshold: 2000,
          pollInterval: 100
        }
      });

      this.watcher
        .on('add', (filePath) => this.handleFileChange(filePath, 'added'))
        .on('change', (filePath) => this.handleFileChange(filePath, 'changed'))
        .on('unlink', (filePath) => this.handleFileDelete(filePath))
        .on('error', (error) => {
          this.logger.error('File watcher error:', error);
          this.emitEvent('watcher.error', { error: error.message });
        });

      this.logger.info(`Document watcher started on: ${this.documentRepoPath}`);
      this.emitEvent('watcher.started', { path: this.documentRepoPath });
      
      return this.watcher;
    });
  }

  /**
   * Stop watching document repository
   */
  async stopWatching() {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
      this.logger.info('Document watcher stopped');
      this.emitEvent('watcher.stopped');
    }
  }

  /**
   * Handle file changes with proper error handling and memory management
   */
  async handleFileChange(filePath, changeType) {
    const ext = path.extname(filePath).toLowerCase();
    
    if (!this.supportedExtensions.includes(ext)) {
      return; // Skip unsupported files
    }

    // Check file size before processing
    try {
      const stats = await fs.stat(filePath);
      if (stats.size > this.maxFileSize) {
        this.logger.warn(`File too large, skipping: ${filePath} (${stats.size} bytes)`);
        return;
      }
    } catch (error) {
      this.logger.error(`Error checking file stats: ${filePath}`, error);
      return;
    }

    const processId = `${filePath}_${Date.now()}`;
    
    // Prevent duplicate processing
    if (this.processingQueue.has(filePath) || this.activeProcesses.has(filePath)) {
      this.logger.debug(`File already being processed: ${path.basename(filePath)}`);
      return;
    }

    this.logger.info(`Document ${changeType}: ${path.basename(filePath)}`);
    
    // Add to processing queue
    this.processingQueue.set(filePath, {
      processId,
      changeType,
      timestamp: Date.now()
    });

    // Process with timeout and memory management
    const timeoutId = setTimeout(() => {
      this.logger.error(`Processing timeout for: ${filePath}`);
      this.activeProcesses.delete(filePath);
      this.processingQueue.delete(filePath);
    }, this.processingTimeout);

    try {
      this.activeProcesses.add(filePath);
      await this.processDocumentSafely(filePath, changeType);
    } catch (error) {
      this.logger.error(`Error processing document ${filePath}:`, error);
      this.emitEvent('document.processing.failed', { 
        filePath, 
        error: error.message,
        changeType 
      });
    } finally {
      clearTimeout(timeoutId);
      this.activeProcesses.delete(filePath);
      this.processingQueue.delete(filePath);
      
      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }
    }
  }

  /**
   * Process document with proper memory management and streaming
   */
  async processDocumentSafely(filePath, changeType) {
    const fileName = path.basename(filePath);
    
    return this.execute('processDocument', async () => {
      // Calculate file hash for change detection
      const fileHash = await this.calculateFileHash(filePath);
      const existingDoc = await this.documentRepo.findByPath(filePath);
      
      // Check if document needs processing
      if (existingDoc && existingDoc.file_hash === fileHash) {
        this.logger.debug(`Document unchanged, skipping: ${fileName}`);
        return;
      }

      // Create or update document record
      const documentId = await this.upsertDocument(filePath, fileHash, existingDoc?.id);
      
      // Update processing status
      await this.updateDocumentStatus(documentId, 'processing');
      
      try {
        // Extract content using streaming where possible
        const extractedContent = await this.extractContentStreaming(filePath);
        
        // Process content in chunks to manage memory
        await this.processContentInBatches(documentId, extractedContent);
        
        // Extract and link topics
        await this.extractTopics(documentId, extractedContent.text);
        
        // Update processing status
        await this.updateDocumentStatus(documentId, 'completed');
        
        this.logger.info(`Document processed successfully: ${fileName}`);
        this.emitEvent('document.processing.completed', { 
          documentId, 
          filePath, 
          fileName 
        });
        
      } catch (error) {
        await this.updateDocumentStatus(documentId, 'failed', error.message);
        throw error;
      }
    }, { filePath, changeType });
  }

  /**
   * Calculate file hash using streaming to handle large files
   */
  async calculateFileHash(filePath) {
    const hash = crypto.createHash('sha256');
    const stream = require('fs').createReadStream(filePath);
    
    await pipeline(stream, hash);
    return hash.digest('hex');
  }

  /**
   * Extract content using streaming for better memory management
   */
  async extractContentStreaming(filePath) {
    const fileExt = path.extname(filePath).toLowerCase();
    const stats = await fs.stat(filePath);
    
    // For small files, use regular extraction
    if (stats.size < 1024 * 1024) { // 1MB
      return this.extractContentRegular(filePath, fileExt);
    }
    
    // For large files, use streaming extraction
    return this.extractContentLarge(filePath, fileExt);
  }

  /**
   * Extract content from regular-sized files
   */
  async extractContentRegular(filePath, fileExt) {
    const fileBuffer = await fs.readFile(filePath);
    
    switch (fileExt) {
      case '.pdf':
        return await this.extractPdfContent(fileBuffer);
      case '.doc':
      case '.docx':
        return await this.extractDocContent(fileBuffer);
      case '.md':
        return await this.extractMarkdownContent(fileBuffer);
      case '.txt':
        return await this.extractTextContent(fileBuffer);
      default:
        throw new Error(`Unsupported file type: ${fileExt}`);
    }
  }

  /**
   * Extract content from large files using streaming
   */
  async extractContentLarge(filePath, fileExt) {
    // For now, implement basic streaming for text files
    // PDF and DOC streaming would require more sophisticated libraries
    
    if (fileExt === '.txt' || fileExt === '.md') {
      return this.extractTextContentStreaming(filePath, fileExt);
    }
    
    // Fallback to regular extraction with warning
    this.logger.warn(`Large file processing fallback for: ${filePath}`);
    return this.extractContentRegular(filePath, fileExt);
  }

  /**
   * Extract text content using streaming
   */
  async extractTextContentStreaming(filePath, fileExt) {
    const chunks = [];
    const stream = require('fs').createReadStream(filePath, { encoding: 'utf8' });
    
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    
    const text = chunks.join('');
    
    return {
      text,
      metadata: {
        format: fileExt === '.md' ? 'markdown' : 'plain-text',
        size: text.length,
        extractionMethod: 'streaming'
      },
      images: []
    };
  }

  /**
   * Process content in batches to manage memory usage
   */
  async processContentInBatches(documentId, extractedContent) {
    const chunks = this.chunkContent(extractedContent.text);
    
    // Process chunks in batches
    for (let i = 0; i < chunks.length; i += this.batchSize) {
      const batch = chunks.slice(i, i + this.batchSize);
      
      await this.batchProcess(batch, async (chunk) => {
        return this.processChunk(documentId, chunk, extractedContent.metadata);
      }, {
        batchSize: this.batchSize,
        concurrency: 2, // Limit concurrency to manage memory
        onProgress: (processed, total) => {
          this.logger.debug(`Processing chunks: ${processed}/${chunks.length}`);
        },
        onError: (errorInfo) => {
          this.logger.error(`Chunk processing error:`, errorInfo.error);
        }
      });
      
      // Small delay between batches to allow garbage collection
      await this.sleep(100);
    }
    
    // Process images if any
    if (extractedContent.images && extractedContent.images.length > 0) {
      await this.processImages(documentId, extractedContent.images, extractedContent.filePath);
    }
  }

  /**
   * Process individual chunk with embedding generation
   */
  async processChunk(documentId, chunk, metadata) {
    try {
      let embedding = null;
      
      // Generate embedding if OpenAI is available
      if (this.openai && chunk.content.length > 50) {
        embedding = await this.generateEmbeddingWithRetry(chunk.content);
      }
      
      // Store chunk in repository
      await this.documentRepo.createChunk({
        documentId,
        chunkIndex: chunk.index,
        content: chunk.content,
        contentType: chunk.type,
        embedding: embedding ? `[${embedding.join(',')}]` : null,
        metadata: { 
          ...metadata, 
          length: chunk.content.length,
          hasEmbedding: !!embedding
        }
      });
      
      return { success: true, chunkIndex: chunk.index };
      
    } catch (error) {
      this.logger.error(`Error processing chunk ${chunk.index}:`, error);
      throw error;
    }
  }

  /**
   * Generate embedding with retry logic and rate limiting
   */
  async generateEmbeddingWithRetry(text, maxRetries = 3) {
    if (!this.openai) {
      throw new Error('OpenAI client not initialized');
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // Limit text length to prevent API errors
        const truncatedText = text.substring(0, 8000);
        
        const response = await this.openai.embeddings.create({
          model: 'text-embedding-ada-002',
          input: truncatedText,
        });
        
        return response.data[0].embedding;
        
      } catch (error) {
        this.logger.warn(`Embedding generation attempt ${attempt}/${maxRetries} failed:`, error.message);
        
        if (attempt === maxRetries) {
          throw error;
        }
        
        // Exponential backoff with jitter
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
        await this.sleep(delay);
      }
    }
  }

  /**
   * Chunk content for processing
   */
  chunkContent(text) {
    const chunks = [];
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
    
    let currentChunk = '';
    let chunkIndex = 0;
    
    for (const sentence of sentences) {
      const trimmedSentence = sentence.trim();
      
      if (currentChunk.length + trimmedSentence.length > this.chunkSize) {
        if (currentChunk.length > 0) {
          chunks.push({
            index: chunkIndex++,
            content: currentChunk.trim(),
            type: 'text'
          });
          
          // Add overlap for context continuity
          const words = currentChunk.split(' ');
          const overlapWords = words.slice(-Math.floor(this.chunkOverlap / 10));
          currentChunk = overlapWords.join(' ') + ' ' + trimmedSentence;
        } else {
          currentChunk = trimmedSentence;
        }
      } else {
        currentChunk += (currentChunk ? '. ' : '') + trimmedSentence;
      }
    }
    
    if (currentChunk.trim().length > 0) {
      chunks.push({
        index: chunkIndex,
        content: currentChunk.trim(),
        type: 'text'
      });
    }
    
    return chunks;
  }

  /**
   * Extract topics from document content
   */
  async extractTopics(documentId, text) {
    try {
      // Get existing topics from repository
      const topics = await this.documentRepo.getAllTopics();
      
      // Simple keyword matching - could be enhanced with NLP
      const textLower = text.toLowerCase();
      const relevantTopics = [];
      
      for (const topic of topics) {
        const topicKeywords = topic.name.toLowerCase().split(' ');
        let relevanceScore = 0;
        
        for (const keyword of topicKeywords) {
          const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
          const matches = textLower.match(regex);
          if (matches) {
            relevanceScore += matches.length / textLower.split(' ').length;
          }
        }
        
        if (relevanceScore > 0.001) { // Threshold for relevance
          relevantTopics.push({
            topicId: topic.id,
            relevanceScore: Math.min(relevanceScore, 1.0)
          });
        }
      }
      
      // Store topic relationships
      for (const topicRel of relevantTopics) {
        await this.documentRepo.createDocumentTopic({
          documentId,
          topicId: topicRel.topicId,
          relevanceScore: topicRel.relevanceScore,
          extractionMethod: 'auto'
        });
      }
      
      this.logger.debug(`Extracted ${relevantTopics.length} topic relationships`);
      
    } catch (error) {
      this.logger.error('Error extracting topics:', error);
    }
  }

  /**
   * Handle file deletion
   */
  async handleFileDelete(filePath) {
    try {
      const deletedDoc = await this.documentRepo.deleteByPath(filePath);
      
      if (deletedDoc) {
        this.logger.info(`Document deleted: ${path.basename(filePath)}`);
        this.emitEvent('document.deleted', { filePath, documentId: deletedDoc.id });
      }
    } catch (error) {
      this.logger.error(`Error deleting document ${filePath}:`, error);
    }
  }

  /**
   * Get processing status
   */
  async getProcessingStatus() {
    return this.execute('getProcessingStatus', async () => {
      const status = await this.documentRepo.getProcessingStatus();
      
      return {
        ...status,
        activeProcesses: this.activeProcesses.size,
        queuedProcesses: this.processingQueue.size,
        watcherActive: !!this.watcher,
        openaiAvailable: !!this.openai
      };
    });
  }

  /**
   * Search documents by vector similarity
   */
  async searchDocuments(query, options = {}) {
    const schema = Joi.object({
      query: Joi.string().required(),
      options: Joi.object({
        limit: Joi.number().integer().min(1).max(50).default(10),
        minSimilarity: Joi.number().min(0).max(1).default(0.7)
      }).default({})
    });

    const { query: validQuery, options: validOptions } = 
      this.validateInput({ query, options }, schema);

    return this.execute('searchDocuments', async () => {
      if (!this.openai) {
        throw new Error('Vector search requires OpenAI embeddings');
      }
      
      // Generate query embedding
      const queryEmbedding = await this.generateEmbeddingWithRetry(validQuery);
      
      // Search using repository
      return await this.documentRepo.searchByEmbedding(queryEmbedding, validOptions);
    }, { query: validQuery });
  }

  // Content extraction methods (simplified versions)
  async extractPdfContent(buffer) {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return {
      text: data.text,
      metadata: {
        pages: data.numpages,
        info: data.info,
        extractionMethod: 'pdf-parse'
      },
      images: []
    };
  }

  async extractDocContent(buffer) {
    const mammoth = require('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: result.value,
      metadata: {
        extractionMethod: 'mammoth'
      },
      images: []
    };
  }

  async extractMarkdownContent(buffer) {
    const text = buffer.toString('utf-8');
    return {
      text: text,
      metadata: {
        format: 'markdown',
        extractionMethod: 'native'
      },
      images: []
    };
  }

  async extractTextContent(buffer) {
    return {
      text: buffer.toString('utf-8'),
      metadata: {
        format: 'plain-text',
        extractionMethod: 'native'
      },
      images: []
    };
  }

  async processImages(documentId, images, originalFilePath) {
    // Simplified image processing
    for (let i = 0; i < images.length; i++) {
      try {
        const image = images[i];
        const imageFileName = `${path.basename(originalFilePath, path.extname(originalFilePath))}_image_${i}.png`;
        const imagePath = path.join(this.blobStoragePath, 'images', imageFileName);
        
        await fs.writeFile(imagePath, image.buffer);
        
        await this.documentRepo.createAsset({
          documentId,
          assetType: 'image',
          filePath: imagePath,
          fileName: imageFileName,
          mimeType: 'image/png',
          fileSize: image.buffer.length,
          pageNumber: image.page || null,
          metadata: {
            originalFormat: image.format,
            extractedAt: new Date().toISOString()
          }
        });
        
      } catch (error) {
        this.logger.error(`Error processing image ${i}:`, error);
      }
    }
  }

  async upsertDocument(filePath, fileHash, existingDocId) {
    const stats = await fs.stat(filePath);
    const fileName = path.basename(filePath);
    const fileExt = path.extname(filePath).toLowerCase();
    
    const documentData = {
      filePath,
      fileName,
      fileType: fileExt.substring(1),
      fileSize: stats.size,
      fileHash,
      createdDate: stats.birthtime,
      modifiedDate: stats.mtime,
      processingStatus: 'pending'
    };

    if (existingDocId) {
      await this.documentRepo.update(existingDocId, documentData);
      await this.documentRepo.clearChunks(existingDocId);
      await this.documentRepo.clearAssets(existingDocId);
      return existingDocId;
    } else {
      const result = await this.documentRepo.create(documentData);
      return result.id;
    }
  }

  async updateDocumentStatus(documentId, status, errorMessage = null) {
    await this.documentRepo.updateStatus(documentId, status, errorMessage);
  }

  /**
   * Health check
   */
  async checkHealth() {
    try {
      const status = await this.getProcessingStatus();
      
      return {
        status: 'healthy',
        processingStatus: status,
        blobStorageAccessible: await this.checkBlobStorageAccess(),
        documentRepoAccessible: await this.checkDocumentRepoAccess()
      };
    } catch (error) {
      throw new Error(`Health check failed: ${error.message}`);
    }
  }

  async checkBlobStorageAccess() {
    try {
      await fs.access(this.blobStoragePath);
      return true;
    } catch {
      return false;
    }
  }

  async checkDocumentRepoAccess() {
    try {
      await fs.access(this.documentRepoPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Cleanup resources
   */
  async onDispose() {
    await this.stopWatching();
    
    // Cancel any active processes
    this.activeProcesses.clear();
    this.processingQueue.clear();
    
    this.logger.info('DocumentService disposed');
  }
}

module.exports = DocumentService;