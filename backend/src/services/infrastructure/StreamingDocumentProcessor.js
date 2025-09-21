const BaseService = require('../base/BaseService');
const { Transform, Readable } = require('stream');
const { pipeline } = require('stream/promises');

/**
 * Streaming Document Processor
 * Processes large documents using streaming to minimize memory usage
 */
class StreamingDocumentProcessor extends BaseService {
  constructor(config, logger, resourceManager) {
    super(logger, config);
    this.resourceManager = resourceManager;
    this.chunkSize = config.getDocument().chunkSize || 1000;
    this.chunkOverlap = config.getDocument().chunkOverlap || 200;
    this.maxConcurrentProcessing = config.getDocument().maxConcurrent || 5;
    
    // Processing queue
    this.processingQueue = [];
    this.activeProcessing = new Set();
  }

  /**
   * Initialize streaming processor
   */
  async onInitialize() {
    this.logger.info('Streaming document processor initialized');
  }

  /**
   * Process document using streaming approach
   */
  async processDocument(document, options = {}) {
    const processId = `doc_${document.id}_${Date.now()}`;
    
    try {
      this.resourceManager.trackProcess(processId, {
        type: 'document_processing',
        documentId: document.id,
        size: document.size || 0
      });

      const result = await this.streamProcessDocument(document, options);
      
      this.resourceManager.completeProcess(processId, result);
      return result;
      
    } catch (error) {
      this.resourceManager.completeProcess(processId, null, error);
      throw error;
    }
  }

  /**
   * Stream process a document
   */
  async streamProcessDocument(document, options) {
    const chunks = [];
    let chunkIndex = 0;

    // Create document content stream
    const contentStream = this.createDocumentContentStream(document);
    
    // Create chunking transform stream
    const chunkingStream = this.createChunkingStream(options);
    
    // Create processing transform stream
    const processingStream = this.createProcessingStream(document, options);
    
    // Create collection stream
    const collectionStream = this.createCollectionStream(chunks);

    try {
      await pipeline(
        contentStream,
        chunkingStream,
        processingStream,
        collectionStream
      );

      return {
        documentId: document.id,
        chunks: chunks,
        totalChunks: chunks.length,
        processedAt: new Date()
      };

    } catch (error) {
      this.logger.error(`Document streaming failed for ${document.id}:`, error);
      throw error;
    }
  }

  /**
   * Create document content stream
   */
  createDocumentContentStream(document) {
    if (document.filePath) {
      return this.createFileContentStream(document.filePath);
    } else if (document.content) {
      return this.createTextContentStream(document.content);
    } else if (document.url) {
      return this.createUrlContentStream(document.url);
    } else {
      throw new Error('Document has no processable content source');
    }
  }

  /**
   * Create file content stream
   */
  createFileContentStream(filePath) {
    const fs = require('fs');
    const path = require('path');
    
    const ext = path.extname(filePath).toLowerCase();
    
    if (ext === '.pdf') {
      return this.createPdfStream(filePath);
    } else if (['.txt', '.md'].includes(ext)) {
      return fs.createReadStream(filePath, { encoding: 'utf8' });
    } else if (['.doc', '.docx'].includes(ext)) {
      return this.createDocxStream(filePath);
    } else {
      throw new Error(`Unsupported file type: ${ext}`);
    }
  }

  /**
   * Create text content stream
   */
  createTextContentStream(content) {
    return Readable.from([content], { encoding: 'utf8' });
  }

  /**
   * Create URL content stream
   */
  createUrlContentStream(url) {
    const axios = require('axios');
    
    return new Readable({
      async read() {
        try {
          const response = await axios.get(url, {
            responseType: 'stream',
            timeout: 30000
          });
          
          response.data.on('data', (chunk) => {
            this.push(chunk);
          });
          
          response.data.on('end', () => {
            this.push(null);
          });
          
          response.data.on('error', (error) => {
            this.destroy(error);
          });
          
        } catch (error) {
          this.destroy(error);
        }
      }
    });
  }

  /**
   * Create PDF content stream
   */
  createPdfStream(filePath) {
    // This would require a PDF parsing library like pdf-parse
    // For now, return a placeholder implementation
    return new Readable({
      read() {
        this.push('PDF content extraction not implemented in streaming mode');
        this.push(null);
      }
    });
  }

  /**
   * Create DOCX content stream
   */
  createDocxStream(filePath) {
    // This would require a DOCX parsing library
    // For now, return a placeholder implementation
    return new Readable({
      read() {
        this.push('DOCX content extraction not implemented in streaming mode');
        this.push(null);
      }
    });
  }

  /**
   * Create chunking transform stream
   */
  createChunkingStream(options = {}) {
    const chunkSize = options.chunkSize || this.chunkSize;
    const overlap = options.chunkOverlap || this.chunkOverlap;
    
    let buffer = '';
    let chunkIndex = 0;

    return new Transform({
      objectMode: true,
      transform(chunk, encoding, callback) {
        buffer += chunk.toString();
        
        // Process complete chunks
        while (buffer.length >= chunkSize) {
          const chunkText = buffer.substring(0, chunkSize);
          const nextChunk = {
            index: chunkIndex++,
            content: chunkText,
            length: chunkText.length,
            overlap: overlap
          };
          
          this.push(nextChunk);
          
          // Move buffer forward with overlap
          buffer = buffer.substring(chunkSize - overlap);
        }
        
        callback();
      },
      
      flush(callback) {
        // Process remaining buffer
        if (buffer.length > 0) {
          const nextChunk = {
            index: chunkIndex++,
            content: buffer,
            length: buffer.length,
            overlap: 0
          };
          
          this.push(nextChunk);
        }
        
        callback();
      }
    });
  }

  /**
   * Create processing transform stream
   */
  createProcessingStream(document, options = {}) {
    return new Transform({
      objectMode: true,
      async transform(chunk, encoding, callback) {
        try {
          // Check memory pressure before processing
          if (this.resourceManager.isMemoryPressure()) {
            await this.resourceManager.waitForMemoryRelief();
          }

          const processedChunk = await this.processChunk(chunk, document, options);
          callback(null, processedChunk);
          
        } catch (error) {
          callback(error);
        }
      }
    });
  }

  /**
   * Create collection stream
   */
  createCollectionStream(chunks) {
    return new Transform({
      objectMode: true,
      transform(chunk, encoding, callback) {
        chunks.push(chunk);
        callback();
      }
    });
  }

  /**
   * Process individual chunk
   */
  async processChunk(chunk, document, options) {
    // Clean and normalize text
    const cleanedContent = this.cleanText(chunk.content);
    
    // Generate embeddings if requested
    let embedding = null;
    if (options.generateEmbeddings) {
      embedding = await this.generateEmbedding(cleanedContent);
    }
    
    // Extract metadata
    const metadata = this.extractChunkMetadata(cleanedContent, chunk, document);
    
    return {
      ...chunk,
      content: cleanedContent,
      embedding,
      metadata,
      documentId: document.id,
      processedAt: new Date()
    };
  }

  /**
   * Clean and normalize text
   */
  cleanText(text) {
    return text
      .replace(/\s+/g, ' ')  // Normalize whitespace
      .replace(/[^\w\s\.\,\!\?\;\:]/g, '')  // Remove special characters
      .trim();
  }

  /**
   * Generate embedding for text chunk
   */
  async generateEmbedding(text) {
    // This would integrate with OpenAI or other embedding service
    // For now, return a placeholder
    return new Array(1536).fill(0).map(() => Math.random());
  }

  /**
   * Extract metadata from chunk
   */
  extractChunkMetadata(content, chunk, document) {
    return {
      wordCount: content.split(/\s+/).length,
      characterCount: content.length,
      language: this.detectLanguage(content),
      topics: this.extractTopics(content),
      sentiment: this.analyzeSentiment(content),
      readabilityScore: this.calculateReadability(content)
    };
  }

  /**
   * Detect text language
   */
  detectLanguage(text) {
    // Simple language detection - in production use a proper library
    const englishWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of'];
    const words = text.toLowerCase().split(/\s+/);
    const englishCount = words.filter(word => englishWords.includes(word)).length;
    
    return englishCount > words.length * 0.1 ? 'en' : 'unknown';
  }

  /**
   * Extract topics from text
   */
  extractTopics(text) {
    // Simple keyword extraction - in production use NLP libraries
    const words = text.toLowerCase().split(/\s+/);
    const stopWords = new Set(['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'a', 'an']);
    
    const wordFreq = {};
    words.forEach(word => {
      if (word.length > 3 && !stopWords.has(word)) {
        wordFreq[word] = (wordFreq[word] || 0) + 1;
      }
    });
    
    return Object.entries(wordFreq)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([word]) => word);
  }

  /**
   * Analyze sentiment
   */
  analyzeSentiment(text) {
    // Simple sentiment analysis - in production use proper NLP
    const positiveWords = ['good', 'great', 'excellent', 'amazing', 'wonderful', 'fantastic'];
    const negativeWords = ['bad', 'terrible', 'awful', 'horrible', 'disappointing', 'poor'];
    
    const words = text.toLowerCase().split(/\s+/);
    const positive = words.filter(word => positiveWords.includes(word)).length;
    const negative = words.filter(word => negativeWords.includes(word)).length;
    
    if (positive > negative) return 'positive';
    if (negative > positive) return 'negative';
    return 'neutral';
  }

  /**
   * Calculate readability score
   */
  calculateReadability(text) {
    const sentences = text.split(/[.!?]+/).length;
    const words = text.split(/\s+/).length;
    const syllables = this.countSyllables(text);
    
    // Simplified Flesch Reading Ease score
    if (sentences === 0 || words === 0) return 0;
    
    const score = 206.835 - (1.015 * (words / sentences)) - (84.6 * (syllables / words));
    return Math.max(0, Math.min(100, score));
  }

  /**
   * Count syllables in text
   */
  countSyllables(text) {
    const words = text.toLowerCase().split(/\s+/);
    let totalSyllables = 0;
    
    words.forEach(word => {
      const syllables = word.match(/[aeiouy]+/g);
      totalSyllables += syllables ? syllables.length : 1;
    });
    
    return totalSyllables;
  }

  /**
   * Process multiple documents concurrently with memory management
   */
  async processDocumentsBatch(documents, options = {}) {
    const results = [];
    const batchSize = Math.min(documents.length, this.maxConcurrentProcessing);
    
    this.logger.info(`Processing ${documents.length} documents in batches of ${batchSize}`);
    
    for (let i = 0; i < documents.length; i += batchSize) {
      const batch = documents.slice(i, i + batchSize);
      
      // Check memory before processing batch
      if (this.resourceManager.isMemoryPressure()) {
        await this.resourceManager.waitForMemoryRelief();
      }
      
      const batchPromises = batch.map(doc => this.processDocument(doc, options));
      const batchResults = await Promise.allSettled(batchPromises);
      
      batchResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          this.logger.error(`Document processing failed for ${batch[index].id}:`, result.reason);
          results.push({ error: result.reason, documentId: batch[index].id });
        }
      });
      
      // Allow event loop to process other tasks
      await this.resourceManager.yield();
      
      this.logger.debug(`Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(documents.length / batchSize)}`);
    }
    
    return results;
  }

  /**
   * Get processing statistics
   */
  getProcessingStats() {
    return {
      activeProcessing: this.activeProcessing.size,
      queueLength: this.processingQueue.length,
      maxConcurrent: this.maxConcurrentProcessing,
      chunkSize: this.chunkSize,
      chunkOverlap: this.chunkOverlap
    };
  }
}

module.exports = StreamingDocumentProcessor;