const BaseRepository = require('./base/BaseRepository');

/**
 * Document Repository
 * Handles document processing, chunks, embeddings, and vector similarity search
 */
class DocumentRepository extends BaseRepository {
  constructor(database, cache, logger) {
    super(database, cache, logger);
  }

  /**
   * Override base methods
   */
  getTableName() {
    return 'documents';
  }

  getCachePrefix() {
    return 'document:';
  }

  getCacheTtl() {
    return 1800; // 30 minutes for documents
  }

  /**
   * Create document with processing status tracking
   */
  async createWithProcessing(documentData, options = {}) {
    const { 
      autoProcess = true,
      chunkSize = 1000,
      chunkOverlap = 200 
    } = options;

    try {
      return await this.transaction(async (tx) => {
        // Set initial processing status
        const docData = {
          ...documentData,
          processing_status: 'pending',
          processing_started_at: new Date(),
          chunk_count: 0,
          embedding_status: 'pending'
        };

        const document = await this.createWithTransaction(tx, docData);

        // Start processing if auto-process is enabled
        if (autoProcess) {
          // This would typically be handled by a background job
          // For now, we'll just update the status
          await this.updateProcessingStatus(document.id, 'processing');
        }

        this.logger.debug(`Created document for processing: ${document.filename}`);
        return document;
      });

    } catch (error) {
      this.logger.error('Error creating document with processing:', error);
      throw this.wrapDatabaseError(error, 'createWithProcessing', { documentData });
    }
  }

  /**
   * Update document processing status
   */
  async updateProcessingStatus(documentId, status, options = {}) {
    const { 
      error = null, 
      chunkCount = null,
      embeddingStatus = null 
    } = options;

    try {
      const updateData = {
        processing_status: status,
        processing_updated_at: new Date()
      };

      if (status === 'completed') {
        updateData.processing_completed_at = new Date();
      }

      if (status === 'failed' && error) {
        updateData.processing_error = error;
      }

      if (chunkCount !== null) {
        updateData.chunk_count = chunkCount;
      }

      if (embeddingStatus) {
        updateData.embedding_status = embeddingStatus;
      }

      const updated = await this.update(documentId, updateData);
      
      this.logger.debug(`Updated processing status for document ${documentId}: ${status}`);
      return updated;

    } catch (error) {
      this.logger.error(`Error updating processing status for document ${documentId}:`, error);
      throw this.wrapDatabaseError(error, 'updateProcessingStatus', { documentId, status });
    }
  }

  /**
   * Create document chunks with embeddings
   */
  async createChunks(documentId, chunks, options = {}) {
    const { batchSize = 50 } = options;

    try {
      return await this.transaction(async (tx) => {
        const createdChunks = [];

        // Process chunks in batches
        for (let i = 0; i < chunks.length; i += batchSize) {
          const batch = chunks.slice(i, i + batchSize);
          
          for (const chunk of batch) {
            const chunkData = {
              document_id: documentId,
              chunk_index: chunk.index,
              content: chunk.content,
              start_position: chunk.start_position,
              end_position: chunk.end_position,
              token_count: chunk.token_count || this.estimateTokenCount(chunk.content),
              embedding: chunk.embedding ? JSON.stringify(chunk.embedding) : null,
              embedding_model: chunk.embedding_model || null,
              created_at: new Date()
            };

            const query = `
              INSERT INTO document_chunks 
              (document_id, chunk_index, content, start_position, end_position, 
               token_count, embedding, embedding_model, created_at)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
              RETURNING id, chunk_index
            `;

            const result = await tx.executeQuery(query, [
              chunkData.document_id,
              chunkData.chunk_index,
              chunkData.content,
              chunkData.start_position,
              chunkData.end_position,
              chunkData.token_count,
              chunkData.embedding,
              chunkData.embedding_model,
              chunkData.created_at
            ]);

            createdChunks.push(result[0]);
          }
        }

        // Update document with chunk count
        await this.updateProcessingStatus(documentId, 'completed', {
          chunkCount: chunks.length,
          embeddingStatus: chunks.some(c => c.embedding) ? 'completed' : 'pending'
        });

        this.logger.debug(`Created ${chunks.length} chunks for document ${documentId}`);
        return createdChunks;
      });

    } catch (error) {
      this.logger.error(`Error creating chunks for document ${documentId}:`, error);
      throw this.wrapDatabaseError(error, 'createChunks', { documentId, chunkCount: chunks.length });
    }
  }

  /**
   * Vector similarity search using pgvector
   */
  async vectorSimilaritySearch(queryEmbedding, options = {}) {
    const { 
      limit = 10,
      similarityThreshold = 0.7,
      documentIds = null,
      contentTypes = null,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('vectorSearch', { 
      embedding: queryEmbedding.slice(0, 5), // Use first 5 values for cache key
      limit, 
      similarityThreshold,
      documentIds,
      contentTypes 
    });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug('Cache hit for vector similarity search');
          return cached;
        }
      }

      let query = `
        SELECT 
          dc.id,
          dc.document_id,
          dc.chunk_index,
          dc.content,
          dc.start_position,
          dc.end_position,
          d.filename,
          d.content_type,
          d.title,
          1 - (dc.embedding <=> $1::vector) as similarity_score
        FROM document_chunks dc
        JOIN documents d ON dc.document_id = d.id
        WHERE dc.embedding IS NOT NULL
          AND 1 - (dc.embedding <=> $1::vector) >= $2
      `;

      const params = [JSON.stringify(queryEmbedding), similarityThreshold];
      let paramIndex = 3;

      // Add document ID filter if specified
      if (documentIds && documentIds.length > 0) {
        const placeholders = documentIds.map(() => `$${paramIndex++}`).join(', ');
        query += ` AND dc.document_id IN (${placeholders})`;
        params.push(...documentIds);
      }

      // Add content type filter if specified
      if (contentTypes && contentTypes.length > 0) {
        const placeholders = contentTypes.map(() => `$${paramIndex++}`).join(', ');
        query += ` AND d.content_type IN (${placeholders})`;
        params.push(...contentTypes);
      }

      query += `
        ORDER BY similarity_score DESC
        LIMIT $${paramIndex}
      `;
      params.push(limit);

      const result = await this.executeQuery(query, params);

      // Cache results for 15 minutes
      if (useCache) {
        await this.setCache(cacheKey, result, 900);
      }

      return result;

    } catch (error) {
      this.logger.error('Error performing vector similarity search:', error);
      throw this.wrapDatabaseError(error, 'vectorSimilaritySearch', { options });
    }
  }

  /**
   * Hybrid search combining vector similarity and text search
   */
  async hybridSearch(query, queryEmbedding, options = {}) {
    const {
      limit = 10,
      vectorWeight = 0.7,
      textWeight = 0.3,
      similarityThreshold = 0.5,
      useCache = true
    } = options;

    const cacheKey = this.generateCacheKey('hybridSearch', { 
      query, 
      embedding: queryEmbedding?.slice(0, 5),
      limit, 
      vectorWeight, 
      textWeight 
    });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      // Perform vector search
      const vectorResults = queryEmbedding ? 
        await this.vectorSimilaritySearch(queryEmbedding, { 
          limit: limit * 2, 
          similarityThreshold,
          useCache: false 
        }) : [];

      // Perform text search
      const textResults = await this.textSearch(query, { 
        limit: limit * 2, 
        useCache: false 
      });

      // Combine and rank results
      const combinedResults = this.combineSearchResults(
        vectorResults, 
        textResults, 
        vectorWeight, 
        textWeight
      );

      // Take top results
      const finalResults = combinedResults.slice(0, limit);

      if (useCache) {
        await this.setCache(cacheKey, finalResults, 900);
      }

      return finalResults;

    } catch (error) {
      this.logger.error('Error performing hybrid search:', error);
      throw this.wrapDatabaseError(error, 'hybridSearch', { query, options });
    }
  }

  /**
   * Full-text search in document chunks
   */
  async textSearch(query, options = {}) {
    const { 
      limit = 20,
      documentIds = null,
      contentTypes = null,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('textSearch', { query, limit, documentIds, contentTypes });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      let searchQuery = `
        SELECT 
          dc.id,
          dc.document_id,
          dc.chunk_index,
          dc.content,
          dc.start_position,
          dc.end_position,
          d.filename,
          d.content_type,
          d.title,
          ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', $1)) as text_score,
          ts_headline('english', dc.content, plainto_tsquery('english', $1)) as highlighted_content
        FROM document_chunks dc
        JOIN documents d ON dc.document_id = d.id
        WHERE to_tsvector('english', dc.content) @@ plainto_tsquery('english', $1)
      `;

      const params = [query];
      let paramIndex = 2;

      // Add filters
      if (documentIds && documentIds.length > 0) {
        const placeholders = documentIds.map(() => `$${paramIndex++}`).join(', ');
        searchQuery += ` AND dc.document_id IN (${placeholders})`;
        params.push(...documentIds);
      }

      if (contentTypes && contentTypes.length > 0) {
        const placeholders = contentTypes.map(() => `$${paramIndex++}`).join(', ');
        searchQuery += ` AND d.content_type IN (${placeholders})`;
        params.push(...contentTypes);
      }

      searchQuery += `
        ORDER BY text_score DESC
        LIMIT $${paramIndex}
      `;
      params.push(limit);

      const result = await this.executeQuery(searchQuery, params);

      if (useCache) {
        await this.setCache(cacheKey, result, 900);
      }

      return result;

    } catch (error) {
      this.logger.error('Error performing text search:', error);
      throw this.wrapDatabaseError(error, 'textSearch', { query, options });
    }
  }

  /**
   * Get document chunks with pagination
   */
  async getDocumentChunks(documentId, options = {}) {
    const { 
      page = 1, 
      limit = 20, 
      includeEmbeddings = false,
      useCache = true 
    } = options;

    const cacheKey = this.generateCacheKey('getDocumentChunks', { documentId, page, limit, includeEmbeddings });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const offset = (page - 1) * limit;
      
      let fields = 'id, chunk_index, content, start_position, end_position, token_count, created_at';
      if (includeEmbeddings) {
        fields += ', embedding, embedding_model';
      }

      const query = `
        SELECT ${fields}
        FROM document_chunks
        WHERE document_id = $1
        ORDER BY chunk_index ASC
        LIMIT $2 OFFSET $3
      `;

      const chunks = await this.executeQuery(query, [documentId, limit, offset]);

      // Get total count
      const countQuery = 'SELECT COUNT(*) as total FROM document_chunks WHERE document_id = $1';
      const countResult = await this.executeQuery(countQuery, [documentId]);
      const totalCount = parseInt(countResult[0].total);

      const result = {
        chunks,
        pagination: {
          page,
          limit,
          totalCount,
          totalPages: Math.ceil(totalCount / limit),
          hasNext: page * limit < totalCount,
          hasPrev: page > 1
        }
      };

      if (useCache) {
        await this.setCache(cacheKey, result, this.cacheTtl);
      }

      return result;

    } catch (error) {
      this.logger.error(`Error getting chunks for document ${documentId}:`, error);
      throw this.wrapDatabaseError(error, 'getDocumentChunks', { documentId, options });
    }
  }

  /**
   * Update chunk embeddings in batch
   */
  async updateChunkEmbeddings(chunkEmbeddings, options = {}) {
    const { embeddingModel = 'text-embedding-ada-002', batchSize = 100 } = options;

    try {
      let updatedCount = 0;

      // Process in batches
      for (let i = 0; i < chunkEmbeddings.length; i += batchSize) {
        const batch = chunkEmbeddings.slice(i, i + batchSize);
        
        await this.transaction(async (tx) => {
          for (const { chunkId, embedding } of batch) {
            const query = `
              UPDATE document_chunks 
              SET embedding = $1::vector,
                  embedding_model = $2,
                  updated_at = CURRENT_TIMESTAMP
              WHERE id = $3
            `;

            await tx.executeQuery(query, [
              JSON.stringify(embedding),
              embeddingModel,
              chunkId
            ]);

            updatedCount++;
          }
        });
      }

      // Update document embedding status
      if (updatedCount > 0) {
        const documentIds = [...new Set(chunkEmbeddings.map(ce => ce.documentId))].filter(Boolean);
        
        for (const docId of documentIds) {
          await this.updateProcessingStatus(docId, null, { embeddingStatus: 'completed' });
        }
      }

      this.logger.info(`Updated embeddings for ${updatedCount} chunks`);
      return updatedCount;

    } catch (error) {
      this.logger.error('Error updating chunk embeddings:', error);
      throw this.wrapDatabaseError(error, 'updateChunkEmbeddings', { count: chunkEmbeddings.length });
    }
  }

  /**
   * Find documents by processing status
   */
  async findByProcessingStatus(status, options = {}) {
    const { limit = 50, contentTypes = null, useCache = true } = options;

    const cacheKey = this.generateCacheKey('findByProcessingStatus', { status, limit, contentTypes });

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const qb = this.createQueryBuilder()
        .where('processing_status', status)
        .orderBy('created_at', 'ASC')
        .limit(limit);

      if (contentTypes && contentTypes.length > 0) {
        qb.whereIn('content_type', contentTypes);
      }

      const { query, parameters } = qb.build();
      const result = await this.executeQuery(query, parameters);

      if (useCache) {
        await this.setCache(cacheKey, result, 300); // 5 minutes for processing status
      }

      return result;

    } catch (error) {
      this.logger.error(`Error finding documents by processing status ${status}:`, error);
      throw this.wrapDatabaseError(error, 'findByProcessingStatus', { status, options });
    }
  }

  /**
   * Get document processing statistics
   */
  async getProcessingStats(options = {}) {
    const { useCache = true } = options;

    const cacheKey = 'document:processing_stats';

    try {
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const query = `
        SELECT 
          processing_status,
          COUNT(*) as count,
          AVG(chunk_count) as avg_chunks,
          AVG(EXTRACT(EPOCH FROM (processing_completed_at - processing_started_at))) as avg_processing_time
        FROM documents
        GROUP BY processing_status
      `;

      const result = await this.executeQuery(query);
      
      const stats = {
        by_status: result.reduce((acc, row) => {
          acc[row.processing_status] = {
            count: parseInt(row.count),
            avg_chunks: parseFloat(row.avg_chunks) || 0,
            avg_processing_time: parseFloat(row.avg_processing_time) || 0
          };
          return acc;
        }, {}),
        generated_at: new Date().toISOString()
      };

      if (useCache) {
        await this.setCache(cacheKey, stats, 600); // 10 minutes
      }

      return stats;

    } catch (error) {
      this.logger.error('Error getting processing statistics:', error);
      throw this.wrapDatabaseError(error, 'getProcessingStats');
    }
  }

  /**
   * Helper method to estimate token count
   */
  estimateTokenCount(text) {
    // Rough estimation: ~4 characters per token
    return Math.ceil(text.length / 4);
  }

  /**
   * Helper method to combine search results
   */
  combineSearchResults(vectorResults, textResults, vectorWeight, textWeight) {
    const combinedMap = new Map();

    // Add vector results
    vectorResults.forEach(result => {
      const key = `${result.document_id}_${result.chunk_index}`;
      combinedMap.set(key, {
        ...result,
        vector_score: result.similarity_score || 0,
        text_score: 0,
        combined_score: (result.similarity_score || 0) * vectorWeight
      });
    });

    // Add text results
    textResults.forEach(result => {
      const key = `${result.document_id}_${result.chunk_index}`;
      const existing = combinedMap.get(key);
      
      if (existing) {
        existing.text_score = result.text_score || 0;
        existing.combined_score = 
          (existing.vector_score * vectorWeight) + 
          ((result.text_score || 0) * textWeight);
        if (result.highlighted_content) {
          existing.highlighted_content = result.highlighted_content;
        }
      } else {
        combinedMap.set(key, {
          ...result,
          vector_score: 0,
          text_score: result.text_score || 0,
          combined_score: (result.text_score || 0) * textWeight
        });
      }
    });

    // Convert to array and sort by combined score
    return Array.from(combinedMap.values())
      .sort((a, b) => b.combined_score - a.combined_score);
  }
}

module.exports = DocumentRepository;