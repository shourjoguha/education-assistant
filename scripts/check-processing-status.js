#!/usr/bin/env node

/**
 * Check Document Processing Status
 * Monitors the status of document processing
 */

const axios = require('axios');

async function checkProcessingStatus() {
  try {
    console.log('📊 Checking document processing status...\n');
    
    // Check backend health
    try {
      const healthResponse = await axios.get('http://localhost:3001/api/health');
      console.log('✅ Backend Status:', healthResponse.data.status);
    } catch (error) {
      console.log('❌ Backend not responding');
      return;
    }
    
    // Check PDF service health
    try {
      const pdfHealthResponse = await axios.get('http://localhost:8000/health');
      console.log('✅ PDF Service Status:', pdfHealthResponse.data.status);
      console.log('📊 PDF Service Memory:', `${pdfHealthResponse.data.resource_usage.memory_mb.toFixed(1)} MB`);
    } catch (error) {
      console.log('❌ PDF Service not responding');
    }
    
    // Try to get documents from the API
    try {
      const documentsResponse = await axios.get('http://localhost:3001/api/documents');
      console.log('\n📄 Documents in database:');
      
      if (documentsResponse.data && documentsResponse.data.length > 0) {
        documentsResponse.data.forEach((doc, index) => {
          console.log(`${index + 1}. ${doc.title || doc.filename}`);
          console.log(`   Status: ${doc.status || 'unknown'}`);
          console.log(`   Processed: ${doc.processed_at ? new Date(doc.processed_at).toLocaleString() : 'Not processed'}`);
          console.log(`   Chunks: ${doc.chunk_count || 0}`);
          console.log('');
        });
      } else {
        console.log('   No documents found in database');
      }
    } catch (error) {
      console.log('❌ Could not fetch documents:', error.response?.data?.message || error.message);
    }
    
    // Check topics
    try {
      const topicsResponse = await axios.get('http://localhost:3001/api/topics');
      console.log(`📚 Topics in knowledge base: ${topicsResponse.data?.length || 0}`);
      
      if (topicsResponse.data && topicsResponse.data.length > 0) {
        console.log('   Recent topics:');
        topicsResponse.data.slice(0, 5).forEach(topic => {
          console.log(`   - ${topic.name || topic.title}`);
        });
      }
    } catch (error) {
      console.log('❌ Could not fetch topics:', error.response?.data?.message || error.message);
    }
    
  } catch (error) {
    console.error('❌ Error checking status:', error.message);
  }
}

// Run the script
checkProcessingStatus();