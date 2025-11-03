#!/usr/bin/env node

/**
 * Manual Document Processing Script
 * Triggers processing of documents in the document repository
 */

const path = require('path');
const fs = require('fs').promises;

async function processDocuments() {
  try {
    console.log('🔄 Starting document processing...');
    
    // Trigger processing by making API calls to the backend
    const documentRepoPath = path.resolve(__dirname, '../document repo');
    
    // Check if document repo exists
    try {
      await fs.access(documentRepoPath);
      console.log(`📁 Document repository found: ${documentRepoPath}`);
    } catch (error) {
      console.error('❌ Document repository not found:', documentRepoPath);
      return;
    }
    
    // List supported files
    const files = await fs.readdir(documentRepoPath);
    const supportedFiles = files.filter(file => {
      const ext = file.toLowerCase();
      return ext.endsWith('.pdf') || ext.endsWith('.txt') || ext.endsWith('.md') || ext.endsWith('.doc') || ext.endsWith('.docx');
    });
    
    console.log(`📄 Found ${supportedFiles.length} supported files:`, supportedFiles);
    
    if (supportedFiles.length === 0) {
      console.log('ℹ️  No supported files to process');
      return;
    }
    
    // Trigger processing by touching each file (simulating file change)
    for (const file of supportedFiles) {
      const filePath = path.join(documentRepoPath, file);
      console.log(`🔄 Triggering processing for: ${file}`);
      
      try {
        // Touch the file to trigger the file watcher
        const stats = await fs.stat(filePath);
        await fs.utimes(filePath, new Date(), stats.mtime);
        console.log(`✅ Triggered processing for: ${file}`);
        
        // Wait a bit between files to avoid overwhelming the system
        await new Promise(resolve => setTimeout(resolve, 2000));
      } catch (error) {
        console.error(`❌ Failed to trigger processing for ${file}:`, error.message);
      }
    }
    
    console.log('🎉 Document processing triggered for all files');
    console.log('📊 Check the backend logs to monitor processing progress');
    
  } catch (error) {
    console.error('❌ Error processing documents:', error);
  }
}

// Run the script
processDocuments();