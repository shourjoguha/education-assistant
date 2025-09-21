#!/usr/bin/env node

/**
 * Document Processing Script
 * Processes documents in the document repo folder
 */

const { initializeDocumentProcessing } = require('./src/utils/initDocuments');

async function processDocuments() {
  console.log('🚀 Starting document processing...');
  
  try {
    // Initialize document processing system
    const documentService = await initializeDocumentProcessing();
    
    if (!documentService) {
      console.error('❌ Failed to initialize document service');
      process.exit(1);
    }
    
    console.log('✅ Document service initialized');
    console.log('📁 Watching for document changes...');
    console.log('💡 The system will automatically process any documents in the "document repo" folder');
    
    // Keep the process running to watch for changes
    process.on('SIGINT', async () => {
      console.log('\n🛑 Shutting down document processing...');
      if (documentService) {
        await documentService.stopWatching();
      }
      process.exit(0);
    });
    
    // Log status every 30 seconds
    setInterval(async () => {
      try {
        const status = await documentService.getProcessingStatus();
        console.log(`📊 Processing status: ${JSON.stringify(status, null, 2)}`);
      } catch (error) {
        console.error('Error getting status:', error.message);
      }
    }, 30000);
    
  } catch (error) {
    console.error('❌ Error processing documents:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  processDocuments();
}

module.exports = { processDocuments };