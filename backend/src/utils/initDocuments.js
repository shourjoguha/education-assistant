const serviceRegistry = require('../core/ServiceRegistry');

let documentService = null;

const initializeDocumentProcessing = async () => {
  try {
    console.log('🚀 Initializing document processing system...');
    
    // Initialize service registry first
    await serviceRegistry.initialize();
    
    // Resolve document service with all dependencies
    documentService = serviceRegistry.resolve('DocumentService');
    
    // Initialize the service
    await documentService.onInitialize();
    
    // Start watching the document repository
    await documentService.startWatching();
    
    console.log('✅ Document processing system initialized successfully');
    console.log(`📁 Repository path: ${documentService.documentRepoPath}`);
    console.log(`💾 Blob storage: ${documentService.blobStoragePath}`);
    
    return documentService;
  } catch (error) {
    console.error('❌ Failed to initialize document processing:', error);
    // Don't throw - let the server continue without document processing
    return null;
  }
};

const getDocumentService = () => {
  return documentService;
};

const shutdownDocumentProcessing = async () => {
  if (documentService) {
    await documentService.cleanup();
    documentService = null;
    console.log('🛑 Document processing system shut down');
  }
};

module.exports = {
  initializeDocumentProcessing,
  getDocumentService,
  shutdownDocumentProcessing
};