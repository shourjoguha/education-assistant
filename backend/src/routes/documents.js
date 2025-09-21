const express = require('express');
const router = express.Router();
const DocumentService = require('../services/core/DocumentService');

let documentService = null;

// Initialize document service
const initDocumentService = () => {
  if (!documentService) {
    documentService = new DocumentService();
  }
  return documentService;
};

// Start document watching
router.post('/start-watching', async (req, res) => {
  try {
    const service = initDocumentService();
    service.startWatching();
    
    res.json({
      success: true,
      message: 'Document watching started',
      watchPath: service.documentRepoPath
    });
  } catch (error) {
    console.error('Error starting document watcher:', error);
    res.status(500).json({
      error: 'Failed to start document watching',
      message: error.message
    });
  }
});

// Stop document watching
router.post('/stop-watching', async (req, res) => {
  try {
    if (documentService) {
      documentService.stopWatching();
    }
    
    res.json({
      success: true,
      message: 'Document watching stopped'
    });
  } catch (error) {
    console.error('Error stopping document watcher:', error);
    res.status(500).json({
      error: 'Failed to stop document watching',
      message: error.message
    });
  }
});

// Get all documents
router.get('/', async (req, res) => {
  try {
    const service = initDocumentService();
    
    // Check if service is available
    if (!service || !service.pool) {
      return res.status(503).json({
        error: 'Document service unavailable',
        message: 'Document processing service is not initialized'
      });
    }
    
    const result = await service.pool.query(`
      SELECT 
        d.*,
        COUNT(dc.id) as chunk_count,
        COUNT(da.id) as asset_count,
        COUNT(dt.id) as topic_count
      FROM documents d
      LEFT JOIN document_chunks dc ON d.id = dc.document_id
      LEFT JOIN document_assets da ON d.id = da.document_id  
      LEFT JOIN document_topics dt ON d.id = dt.topic_id
      GROUP BY d.id
      ORDER BY d.created_at DESC
      LIMIT 100
    `);
    
    res.json({
      success: true,
      documents: result.rows || [],
      count: result.rows ? result.rows.length : 0
    });
  } catch (error) {
    console.error('Error fetching documents:', error);
    res.status(500).json({
      error: 'Failed to fetch documents',
      message: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Get document by ID with chunks
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const service = initDocumentService();
    
    // Get document details
    const docResult = await service.pool.query(
      'SELECT * FROM documents WHERE id = $1',
      [id]
    );
    
    if (docResult.rows.length === 0) {
      return res.status(404).json({
        error: 'Document not found'
      });
    }
    
    // Get chunks
    const chunksResult = await service.pool.query(`
      SELECT id, chunk_index, content, content_type, metadata, created_at
      FROM document_chunks 
      WHERE document_id = $1 
      ORDER BY chunk_index
    `, [id]);
    
    // Get assets
    const assetsResult = await service.pool.query(
      'SELECT * FROM document_assets WHERE document_id = $1',
      [id]
    );
    
    // Get topics
    const topicsResult = await service.pool.query(`
      SELECT t.*, dt.relevance_score, dt.confidence_score
      FROM topics t
      JOIN document_topics dt ON t.id = dt.topic_id
      WHERE dt.document_id = $1
      ORDER BY dt.relevance_score DESC
    `, [id]);
    
    res.json({
      success: true,
      document: {
        ...docResult.rows[0],
        chunks: chunksResult.rows,
        assets: assetsResult.rows,
        topics: topicsResult.rows
      }
    });
  } catch (error) {
    console.error('Error fetching document:', error);
    res.status(500).json({
      error: 'Failed to fetch document',
      message: error.message
    });
  }
});

// Search documents
router.post('/search', async (req, res) => {
  try {
    const { query, limit = 10 } = req.body;
    
    if (!query) {
      return res.status(400).json({
        error: 'Query is required'
      });
    }
    
    const service = initDocumentService();
    const results = await service.searchDocuments(query, limit);
    
    res.json({
      success: true,
      query,
      results
    });
  } catch (error) {
    console.error('Error searching documents:', error);
    res.status(500).json({
      error: 'Failed to search documents',
      message: error.message
    });
  }
});

// Reprocess document
router.post('/:id/reprocess', async (req, res) => {
  try {
    const { id } = req.params;
    const service = initDocumentService();
    
    // Get document
    const docResult = await service.pool.query(
      'SELECT * FROM documents WHERE id = $1',
      [id]
    );
    
    if (docResult.rows.length === 0) {
      return res.status(404).json({
        error: 'Document not found'
      });
    }
    
    const document = docResult.rows[0];
    
    // Reprocess the document
    const fileHash = await service.calculateFileHash(document.file_path);
    await service.processDocument(document.file_path, fileHash, document.id);
    
    res.json({
      success: true,
      message: 'Document reprocessing started',
      documentId: id
    });
  } catch (error) {
    console.error('Error reprocessing document:', error);
    res.status(500).json({
      error: 'Failed to reprocess document',
      message: error.message
    });
  }
});

// Get processing status
router.get('/status/processing', async (req, res) => {
  try {
    const service = initDocumentService();
    
    if (!service) {
      return res.status(503).json({
        error: 'Document service unavailable'
      });
    }
    
    const status = await service.getProcessingStatus();
    
    res.json({
      success: true,
      status
    });
  } catch (error) {
    console.error('Error fetching processing status:', error);
    res.status(500).json({
      error: 'Failed to fetch processing status',
      message: error.message
    });
  }
});

// Get system status including memory usage
router.get('/status/system', async (req, res) => {
  try {
    const service = initDocumentService();
    
    const systemStatus = {
      memory: process.memoryUsage(),
      uptime: process.uptime(),
      pid: process.pid,
      nodeVersion: process.version,
      platform: process.platform
    };
    
    if (service) {
      systemStatus.documentService = {
        memory: service.getMemoryUsage(),
        watcherActive: !!service.watcher
      };
    }
    
    res.json({
      success: true,
      system: systemStatus
    });
  } catch (error) {
    console.error('Error fetching system status:', error);
    res.status(500).json({
      error: 'Failed to fetch system status',
      message: error.message
    });
  }
});

// Delete document
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const service = initDocumentService();
    
    const result = await service.pool.query(
      'DELETE FROM documents WHERE id = $1 RETURNING *',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        error: 'Document not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Document deleted successfully',
      document: result.rows[0]
    });
  } catch (error) {
    console.error('Error deleting document:', error);
    res.status(500).json({
      error: 'Failed to delete document',
      message: error.message
    });
  }
});

// Scan document repository manually
router.post('/scan', async (req, res) => {
  try {
    const service = initDocumentService();
    
    // This will trigger the file watcher to process all files
    service.startWatching();
    
    res.json({
      success: true,
      message: 'Document repository scan initiated'
    });
  } catch (error) {
    console.error('Error scanning document repository:', error);
    res.status(500).json({
      error: 'Failed to scan document repository',
      message: error.message
    });
  }
});

module.exports = router;