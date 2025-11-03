#!/usr/bin/env node

/**
 * Test script for local embedding integration
 * Validates that the Node.js backend can communicate with the PDF service
 * and generate embeddings using local models
 */

const axios = require('axios');
const path = require('path');

async function testPDFServiceHealth() {
  console.log('Testing PDF service health...');
  
  try {
    const response = await axios.get('http://localhost:8000/health', { timeout: 5000 });
    console.log('✅ PDF service is healthy');
    console.log('   Status:', response.data.status);
    console.log('   Models loaded:', response.data.models_loaded);
    return true;
  } catch (error) {
    console.log('❌ PDF service health check failed:', error.message);
    return false;
  }
}

async function testEmbeddingGeneration() {
  console.log('\nTesting embedding generation...');
  
  try {
    const testTexts = [
      'Machine learning is a subset of artificial intelligence.',
      'Neural networks are inspired by biological neural networks.',
      'Deep learning uses multiple layers to learn representations.'
    ];

    const response = await axios.post('http://localhost:8000/api/v1/embeddings/generate', {
      texts: testTexts,
      model: 'sentence-transformers/all-MiniLM-L6-v2',
      normalize: true
    }, { timeout: 30000 });

    if (response.data.embeddings && response.data.embeddings.length === testTexts.length) {
      console.log('✅ Embedding generation successful');
      console.log('   Model:', response.data.model);
      console.log('   Dimensions:', response.data.dimensions);
      console.log('   Generated embeddings for', response.data.embeddings.length, 'texts');
      
      // Test embedding similarity
      const emb1 = response.data.embeddings[0];
      const emb2 = response.data.embeddings[1];
      const similarity = cosineSimilarity(emb1, emb2);
      console.log('   Similarity between first two embeddings:', similarity.toFixed(4));
      
      return true;
    } else {
      console.log('❌ Invalid embedding response');
      return false;
    }
  } catch (error) {
    console.log('❌ Embedding generation failed:', error.message);
    return false;
  }
}

async function testBackendIntegration() {
  console.log('\nTesting backend integration...');
  
  try {
    // Test backend health
    const healthResponse = await axios.get('http://localhost:3001/api/health', { timeout: 5000 });
    console.log('✅ Backend is healthy');
    
    // Test document processing status
    const statusResponse = await axios.get('http://localhost:3001/api/documents/status', { timeout: 5000 });
    console.log('✅ Document service status retrieved');
    console.log('   PDF service available:', statusResponse.data.pdfServiceAvailable);
    console.log('   Embedding model:', statusResponse.data.embeddingModel);
    console.log('   Vector dimension:', statusResponse.data.vectorDimension);
    
    return true;
  } catch (error) {
    console.log('❌ Backend integration test failed:', error.message);
    console.log('   Make sure the backend is running: cd backend && npm run dev');
    return false;
  }
}

async function testDocumentProcessing() {
  console.log('\nTesting document processing workflow...');
  
  try {
    // Create a test document
    const testContent = `
# Test Document

This is a test document for validating the local embedding system.

## Machine Learning Concepts

Machine learning is a method of data analysis that automates analytical model building. 
It is a branch of artificial intelligence based on the idea that systems can learn from data, 
identify patterns and make decisions with minimal human intervention.

### Key Benefits

1. Automated decision making
2. Pattern recognition
3. Predictive analytics
4. Cost reduction
    `;

    // Test text chunking and embedding via backend
    const response = await axios.post('http://localhost:3001/api/documents/process-text', {
      content: testContent,
      title: 'Test Document',
      contentType: 'markdown'
    }, { timeout: 30000 });

    if (response.data.success) {
      console.log('✅ Document processing successful');
      console.log('   Chunks created:', response.data.chunkCount);
      console.log('   Embeddings generated:', response.data.embeddingsGenerated);
      return true;
    } else {
      console.log('❌ Document processing failed');
      return false;
    }
  } catch (error) {
    console.log('❌ Document processing test failed:', error.message);
    if (error.response?.status === 404) {
      console.log('   Note: This endpoint may not be implemented yet');
    }
    return false;
  }
}

function cosineSimilarity(a, b) {
  const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dotProduct / (magnitudeA * magnitudeB);
}

async function main() {
  console.log('🧪 Testing Local Embedding Integration\n');
  
  const tests = [
    { name: 'PDF Service Health', fn: testPDFServiceHealth },
    { name: 'Embedding Generation', fn: testEmbeddingGeneration },
    { name: 'Backend Integration', fn: testBackendIntegration },
    { name: 'Document Processing', fn: testDocumentProcessing }
  ];

  let passed = 0;
  let total = tests.length;

  for (const test of tests) {
    const result = await test.fn();
    if (result) passed++;
  }

  console.log(`\n📊 Test Results: ${passed}/${total} tests passed`);
  
  if (passed === total) {
    console.log('🎉 All tests passed! Local embedding system is working correctly.');
    console.log('\n💡 You can now:');
    console.log('   - Process documents without OpenAI costs');
    console.log('   - Use semantic search with local models');
    console.log('   - Scale processing without API rate limits');
  } else {
    console.log('⚠️  Some tests failed. Please check the configuration and try again.');
    process.exit(1);
  }
}

main().catch(console.error);