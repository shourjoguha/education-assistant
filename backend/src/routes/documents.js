const express = require('express');
const router = express.Router();

/**
 * Document Routes
 * Handles all document-related API endpoints
 * 
 * @param {Object} container - DI container with services and controllers
 * @returns {Router} Express router
 */
module.exports = (container) => {
  const documentController = container.resolve('documentController');

  // Document CRUD operations
  router.get('/', documentController.getDocuments.bind(documentController));
  router.get('/:id', documentController.getDocumentById.bind(documentController));
  router.post('/upload', documentController.uploadDocuments.bind(documentController));
  router.put('/:id', documentController.updateDocument.bind(documentController));
  router.delete('/:id', documentController.deleteDocument.bind(documentController));

  // Document processing
  router.post('/:id/reprocess', documentController.reprocessDocument.bind(documentController));
  router.get('/:id/status', documentController.getProcessingStatus.bind(documentController));

  // Document chunks
  router.get('/:id/chunks', documentController.getDocumentChunks.bind(documentController));

  // Document search
  router.get('/:id/search', documentController.searchInDocument.bind(documentController));
  router.post('/search/advanced', documentController.advancedSearch.bind(documentController));

  // Document structure and content
  router.get('/:id/structure', documentController.getDocumentStructure.bind(documentController));
  router.get('/:id/tables', documentController.getDocumentTables.bind(documentController));
  router.get('/:id/tables/:tableId', documentController.getTable.bind(documentController));
  router.get('/:id/images', documentController.getDocumentImages.bind(documentController));
  router.get('/:id/images/:imageId', documentController.getImage.bind(documentController));
  router.get('/:id/entities', documentController.getDocumentEntities.bind(documentController));

  // Document quality and analytics
  router.get('/:id/quality', documentController.getDocumentQuality.bind(documentController));
  router.get('/analytics', documentController.getDocumentAnalytics.bind(documentController));

  // Batch processing
  router.post('/batch', documentController.createBatch.bind(documentController));
  router.post('/batch/schedule', documentController.scheduleBatch.bind(documentController));
  router.get('/batch', documentController.getAllBatches.bind(documentController));
  router.get('/batch/stats', documentController.getBatchStatistics.bind(documentController));
  router.get('/batch/:batchId', documentController.getBatchStatus.bind(documentController));
  router.post('/batch/:batchId/cancel', documentController.cancelBatch.bind(documentController));
  router.post('/batch/:batchId/pause', documentController.pauseBatch.bind(documentController));
  router.post('/batch/:batchId/resume', documentController.resumeBatch.bind(documentController));

  // Bulk operations
  router.post('/bulk', documentController.bulkOperations.bind(documentController));

  return router;
};