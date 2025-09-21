const Joi = require('joi');
const crypto = require('crypto');
const BaseModel = require('./base/BaseModel');

/**
 * Document Model
 * Represents documents with processing status and chunk management
 */
class Document extends BaseModel {
  constructor(data = {}) {
    super(data);
    this.chunks = [];
    this.embeddings = new Map();
  }

  /**
   * Define validation schema for Document
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      title: Joi.string()
        .trim()
        .min(1)
        .max(500)
        .required()
        .messages({
          'string.empty': 'Document title is required',
          'string.min': 'Title must be at least 1 character',
          'string.max': 'Title cannot exceed 500 characters'
        }),
      
      content: Joi.string()
        .allow('')
        .optional(),
      
      content_type: Joi.string()
        .valid('text/plain', 'text/html', 'text/markdown', 'application/pdf', 'application/json')
        .default('text/plain')
        .optional(),
      
      file_path: Joi.string()
        .max(1000)
        .allow(null)
        .optional()
        .messages({
          'string.max': 'File path cannot exceed 1000 characters'
        }),
      
      file_size: Joi.number()
        .integer()
        .min(0)
        .allow(null)
        .optional()
        .messages({
          'number.min': 'File size must be non-negative'
        }),
      
      file_hash: Joi.string()
        .length(64)
        .pattern(/^[a-f0-9]{64}$/)
        .allow(null)
        .optional()
        .messages({
          'string.length': 'File hash must be 64 characters',
          'string.pattern.base': 'File hash must be a valid SHA-256 hash'
        }),
      
      processing_status: Joi.string()
        .valid('pending', 'processing', 'completed', 'failed', 'chunked', 'embedded')
        .default('pending')
        .optional(),
      
      processing_error: Joi.string()
        .max(2000)
        .allow(null)
        .optional(),
      
      processed_at: Joi.date()
        .allow(null)
        .optional(),
      
      chunk_count: Joi.number()
        .integer()
        .min(0)
        .default(0)
        .optional(),
      
      chunk_size: Joi.number()
        .integer()
        .min(100)
        .max(10000)
        .default(1000)
        .optional()
        .messages({
          'number.min': 'Chunk size must be at least 100 characters',
          'number.max': 'Chunk size cannot exceed 10000 characters'
        }),
      
      chunk_overlap: Joi.number()
        .integer()
        .min(0)
        .max(500)
        .default(100)
        .optional()
        .messages({
          'number.min': 'Chunk overlap must be non-negative',
          'number.max': 'Chunk overlap cannot exceed 500 characters'
        }),
      
      metadata: Joi.object({
        author: Joi.string().max(255).optional(),
        source_url: Joi.string().uri().optional(),
        language: Joi.string().length(2).optional(),
        word_count: Joi.number().integer().min(0).optional(),
        page_count: Joi.number().integer().min(0).optional(),
        extraction_method: Joi.string().max(100).optional(),
        quality_score: Joi.number().min(0).max(1).optional(),
        topic_ids: Joi.array().items(Joi.number().integer().positive()).optional(),
        tags: Joi.array().items(Joi.string().max(50)).optional(),
        created_date: Joi.date().optional(),
        modified_date: Joi.date().optional()
      })
        .default({})
        .optional(),
      
      embedding_model: Joi.string()
        .max(100)
        .allow(null)
        .optional(),
      
      embedding_dimensions: Joi.number()
        .integer()
        .min(1)
        .allow(null)
        .optional(),
      
      vector_similarity_threshold: Joi.number()
        .min(0)
        .max(1)
        .default(0.7)
        .optional(),
      
      content_source_id: Joi.number()
        .integer()
        .positive()
        .allow(null)
        .optional(),
      
      created_by: Joi.number()
        .integer()
        .positive()
        .optional(),
      
      status: Joi.string()
        .valid('active', 'inactive', 'archived', 'deleted')
        .default('active')
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'title', 'content', 'content_type', 'file_path', 'chunk_size',
      'chunk_overlap', 'metadata', 'embedding_model', 'vector_similarity_threshold',
      'content_source_id', 'status'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'title', 'content_type', 'file_path', 'file_size', 'file_hash',
      'processing_status', 'processing_error', 'processed_at', 'chunk_count',
      'chunk_size', 'chunk_overlap', 'metadata', 'embedding_model',
      'embedding_dimensions', 'vector_similarity_threshold', 'content_source_id',
      'created_by', 'status', 'created_at', 'updated_at'
    ];
  }

  /**
   * Define hidden fields (content is hidden by default due to size)
   */
  getHiddenFields() {
    return ['content', 'deleted_at'];
  }

  /**
   * Generate file hash from content
   */
  generateFileHash(content = null) {
    const documentContent = content || this.get('content');
    
    if (!documentContent) {
      throw new Error('Content is required to generate file hash');
    }

    const hash = crypto.createHash('sha256').update(documentContent, 'utf8').digest('hex');
    this.set('file_hash', hash);
    
    // Update file size
    this.set('file_size', Buffer.byteLength(documentContent, 'utf8'));
    
    return hash;
  }

  /**
   * Check for duplicate documents based on hash
   */
  static async checkForDuplicate(fileHash, existingDocuments = []) {
    return existingDocuments.find(doc => doc.file_hash === fileHash);
  }

  /**
   * Split document content into chunks
   */
  createChunks(content = null) {
    const documentContent = content || this.get('content');
    
    if (!documentContent) {
      throw new Error('Content is required to create chunks');
    }

    const chunkSize = this.get('chunk_size') || 1000;
    const chunkOverlap = this.get('chunk_overlap') || 100;
    
    this.chunks = [];
    
    // Simple text chunking strategy
    const sentences = this.splitIntoSentences(documentContent);
    let currentChunk = '';
    let chunkIndex = 0;
    
    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const potentialChunk = currentChunk + (currentChunk ? ' ' : '') + sentence;
      
      if (potentialChunk.length <= chunkSize) {
        currentChunk = potentialChunk;
      } else {
        // Save current chunk if it has content
        if (currentChunk) {
          this.chunks.push({
            index: chunkIndex++,
            content: currentChunk.trim(),
            start_position: this.findPosition(documentContent, currentChunk),
            end_position: this.findPosition(documentContent, currentChunk) + currentChunk.length,
            word_count: this.countWords(currentChunk),
            metadata: {
              document_id: this.get('id'),
              chunk_method: 'sentence_based'
            }
          });
        }
        
        // Start new chunk with overlap
        if (chunkOverlap > 0 && currentChunk.length > chunkOverlap) {
          const overlapText = currentChunk.slice(-chunkOverlap);
          currentChunk = overlapText + ' ' + sentence;
        } else {
          currentChunk = sentence;
        }
      }
    }
    
    // Add final chunk
    if (currentChunk) {
      this.chunks.push({
        index: chunkIndex,
        content: currentChunk.trim(),
        start_position: this.findPosition(documentContent, currentChunk),
        end_position: this.findPosition(documentContent, currentChunk) + currentChunk.length,
        word_count: this.countWords(currentChunk),
        metadata: {
          document_id: this.get('id'),
          chunk_method: 'sentence_based'
        }
      });
    }
    
    this.set('chunk_count', this.chunks.length);
    this.set('processing_status', 'chunked');
    this.emit('chunks.created', { chunkCount: this.chunks.length });
    
    return this.chunks;
  }

  /**
   * Split text into sentences
   */
  splitIntoSentences(text) {
    // Simple sentence splitting - can be enhanced with NLP libraries
    return text
      .split(/[.!?]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
  }

  /**
   * Find position of text in document
   */
  findPosition(document, text) {
    const index = document.indexOf(text.trim());
    return index >= 0 ? index : 0;
  }

  /**
   * Count words in text
   */
  countWords(text) {
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  }

  /**
   * Get chunk by index
   */
  getChunk(index) {
    return this.chunks.find(chunk => chunk.index === index);
  }

  /**
   * Get all chunks
   */
  getChunks() {
    return [...this.chunks];
  }

  /**
   * Add embedding for a chunk
   */
  addEmbedding(chunkIndex, embedding, model = null) {
    if (!Array.isArray(embedding) || embedding.length === 0) {
      throw new Error('Embedding must be a non-empty array');
    }

    this.embeddings.set(chunkIndex, {
      vector: embedding,
      model: model || this.get('embedding_model'),
      created_at: new Date(),
      dimensions: embedding.length
    });

    // Update document metadata
    if (!this.get('embedding_dimensions')) {
      this.set('embedding_dimensions', embedding.length);
    }
    
    if (model && !this.get('embedding_model')) {
      this.set('embedding_model', model);
    }

    this.emit('embedding.added', { chunkIndex, dimensions: embedding.length });
    
    return this;
  }

  /**
   * Get embedding for a chunk
   */
  getEmbedding(chunkIndex) {
    return this.embeddings.get(chunkIndex);
  }

  /**
   * Get all embeddings
   */
  getAllEmbeddings() {
    return Array.from(this.embeddings.entries()).map(([index, embedding]) => ({
      chunkIndex: index,
      ...embedding
    }));
  }

  /**
   * Calculate vector similarity between chunks
   */
  calculateSimilarity(chunkIndex1, chunkIndex2) {
    const embedding1 = this.embeddings.get(chunkIndex1);
    const embedding2 = this.embeddings.get(chunkIndex2);
    
    if (!embedding1 || !embedding2) {
      throw new Error('Both chunks must have embeddings to calculate similarity');
    }
    
    return this.cosineSimilarity(embedding1.vector, embedding2.vector);
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  cosineSimilarity(vectorA, vectorB) {
    if (vectorA.length !== vectorB.length) {
      throw new Error('Vectors must have the same dimensions');
    }
    
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    
    for (let i = 0; i < vectorA.length; i++) {
      dotProduct += vectorA[i] * vectorB[i];
      normA += vectorA[i] * vectorA[i];
      normB += vectorB[i] * vectorB[i];
    }
    
    if (normA === 0 || normB === 0) {
      return 0;
    }
    
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  /**
   * Find similar chunks within the document
   */
  findSimilarChunks(chunkIndex, threshold = null) {
    const similarityThreshold = threshold || this.get('vector_similarity_threshold') || 0.7;
    const targetEmbedding = this.embeddings.get(chunkIndex);
    
    if (!targetEmbedding) {
      throw new Error('Target chunk must have an embedding');
    }
    
    const similarChunks = [];
    
    for (const [index, embedding] of this.embeddings.entries()) {
      if (index !== chunkIndex) {
        const similarity = this.cosineSimilarity(targetEmbedding.vector, embedding.vector);
        
        if (similarity >= similarityThreshold) {
          similarChunks.push({
            chunkIndex: index,
            similarity: Math.round(similarity * 1000) / 1000, // Round to 3 decimal places
            chunk: this.getChunk(index)
          });
        }
      }
    }
    
    // Sort by similarity (highest first)
    return similarChunks.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Update processing status
   */
  updateProcessingStatus(status, error = null) {
    const validStatuses = ['pending', 'processing', 'completed', 'failed', 'chunked', 'embedded'];
    
    if (!validStatuses.includes(status)) {
      throw new Error(`Invalid processing status: ${status}`);
    }
    
    this.set('processing_status', status);
    
    if (error) {
      this.set('processing_error', error);
    } else {
      this.set('processing_error', null);
    }
    
    if (status === 'completed' || status === 'failed') {
      this.set('processed_at', new Date());
    }
    
    this.emit('processing_status.updated', { status, error });
    
    return this;
  }

  /**
   * Calculate document quality score
   */
  calculateQualityScore() {
    let score = 0.5; // Base score
    const metadata = this.get('metadata') || {};
    const content = this.get('content') || '';
    
    // Factor 1: Content length
    const wordCount = metadata.word_count || this.countWords(content);
    if (wordCount >= 1000) score += 0.2;
    else if (wordCount >= 500) score += 0.1;
    else if (wordCount < 100) score -= 0.2;
    
    // Factor 2: Metadata completeness
    const metadataFields = ['author', 'language', 'created_date'];
    const completedFields = metadataFields.filter(field => metadata[field]).length;
    score += (completedFields / metadataFields.length) * 0.15;
    
    // Factor 3: Processing success
    const processingStatus = this.get('processing_status');
    if (processingStatus === 'completed' || processingStatus === 'embedded') {
      score += 0.1;
    } else if (processingStatus === 'failed') {
      score -= 0.2;
    }
    
    // Factor 4: Chunk quality
    if (this.chunks.length > 0) {
      const avgChunkSize = this.chunks.reduce((sum, chunk) => sum + chunk.content.length, 0) / this.chunks.length;
      const optimalChunkSize = this.get('chunk_size') || 1000;
      
      if (Math.abs(avgChunkSize - optimalChunkSize) / optimalChunkSize < 0.2) {
        score += 0.05; // Good chunk sizing
      }
    }
    
    // Ensure score is within bounds
    score = Math.max(0, Math.min(1, score));
    score = Math.round(score * 100) / 100;
    
    // Update metadata
    const updatedMetadata = { ...metadata, quality_score: score };
    this.set('metadata', updatedMetadata);
    
    this.emit('quality_score.calculated', { score });
    
    return score;
  }

  /**
   * Get document statistics
   */
  getStatistics() {
    const content = this.get('content') || '';
    const metadata = this.get('metadata') || {};
    
    return {
      word_count: metadata.word_count || this.countWords(content),
      character_count: content.length,
      chunk_count: this.chunks.length,
      embedding_count: this.embeddings.size,
      processing_status: this.get('processing_status'),
      quality_score: metadata.quality_score,
      file_size: this.get('file_size'),
      content_type: this.get('content_type')
    };
  }

  /**
   * Override toJSON to include computed fields and statistics
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.statistics = this.getStatistics();
    json.has_embeddings = this.embeddings.size > 0;
    json.embedding_coverage = this.chunks.length > 0 ? 
      (this.embeddings.size / this.chunks.length) : 0;
    
    // Include chunks if requested
    if (options.includeChunks) {
      json.chunks = this.getChunks();
    }
    
    // Include embeddings if requested
    if (options.includeEmbeddings) {
      json.embeddings = this.getAllEmbeddings();
    }
    
    return json;
  }

  /**
   * Create document with automatic processing
   */
  static create(data, autoProcess = false) {
    const document = new Document(data);
    
    // Generate file hash if content is provided
    if (document.get('content') && !document.get('file_hash')) {
      document.generateFileHash();
    }
    
    // Auto-process if requested
    if (autoProcess && document.get('content')) {
      document.createChunks();
      document.calculateQualityScore();
    }
    
    return document;
  }

  /**
   * Get available content types
   */
  static getAvailableContentTypes() {
    return [
      { type: 'text/plain', description: 'Plain text document' },
      { type: 'text/html', description: 'HTML document' },
      { type: 'text/markdown', description: 'Markdown document' },
      { type: 'application/pdf', description: 'PDF document' },
      { type: 'application/json', description: 'JSON document' }
    ];
  }

  /**
   * Get processing statuses
   */
  static getProcessingStatuses() {
    return [
      { status: 'pending', description: 'Waiting to be processed' },
      { status: 'processing', description: 'Currently being processed' },
      { status: 'completed', description: 'Processing completed successfully' },
      { status: 'failed', description: 'Processing failed' },
      { status: 'chunked', description: 'Document has been chunked' },
      { status: 'embedded', description: 'Embeddings have been generated' }
    ];
  }
}

module.exports = Document;