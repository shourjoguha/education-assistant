const express = require('express');
const { syncTopicsToNeo4j, createSemanticRelationships, getTopicStats } = require('../services/admin/TopicSyncService');
const { TopicMappingService } = require('../services/admin/TopicMappingService');

const router = express.Router();

// Sync topics from PostgreSQL to Neo4j
router.post('/sync-topics', async (req, res) => {
  try {
    console.log('📡 Admin: Starting topic sync...');
    const result = await syncTopicsToNeo4j();
    
    res.json({
      success: true,
      message: 'Topics synced successfully',
      data: result
    });
  } catch (error) {
    console.error('❌ Admin: Topic sync failed:', error);
    res.status(500).json({
      success: false,
      error: 'Topic sync failed',
      message: error.message
    });
  }
});

// Create semantic relationships between topics
router.post('/create-relationships', async (req, res) => {
  try {
    console.log('🧠 Admin: Creating semantic relationships...');
    const count = await createSemanticRelationships();
    
    res.json({
      success: true,
      message: 'Semantic relationships created',
      data: { relationshipsCreated: count }
    });
  } catch (error) {
    console.error('❌ Admin: Relationship creation failed:', error);
    res.status(500).json({
      success: false,
      error: 'Relationship creation failed',
      message: error.message
    });
  }
});

// Get knowledge graph statistics
router.get('/stats', async (req, res) => {
  try {
    const stats = await getTopicStats();
    
    res.json({
      success: true,
      message: 'Knowledge graph statistics',
      data: stats
    });
  } catch (error) {
    console.error('❌ Admin: Stats retrieval failed:', error);
    res.status(500).json({
      success: false,
      error: 'Stats retrieval failed',
      message: error.message
    });
  }
});

// Initialize knowledge graph (sync topics + create relationships)
router.post('/initialize-graph', async (req, res) => {
  try {
    console.log('🚀 Admin: Initializing knowledge graph...');
    
    // Step 1: Sync topics
    const syncResult = await syncTopicsToNeo4j();
    console.log('✅ Topics synced');
    
    // Step 2: Create semantic relationships
    const relationshipsCount = await createSemanticRelationships();
    console.log('✅ Relationships created');
    
    // Step 3: Get final stats
    const stats = await getTopicStats();
    
    res.json({
      success: true,
      message: 'Knowledge graph initialized successfully',
      data: {
        sync: syncResult,
        relationships: relationshipsCount,
        finalStats: stats
      }
    });
  } catch (error) {
    console.error('❌ Admin: Graph initialization failed:', error);
    res.status(500).json({
      success: false,
      error: 'Graph initialization failed',
      message: error.message
    });
  }
});

// Intelligent topic mapping from scraped content
router.post('/map-topics', async (req, res) => {
  try {
    console.log('🧠 Admin: Starting intelligent topic mapping...');
    
    const mappingService = new TopicMappingService();
    const result = await mappingService.analyzeAndMapContent();
    
    // Also create topic relationships
    const relationshipsCreated = await mappingService.createTopicRelationships();
    
    res.json({
      success: true,
      message: 'Intelligent topic mapping completed',
      data: {
        ...result,
        relationshipsCreated
      }
    });
    
  } catch (error) {
    console.error('❌ Admin: Topic mapping failed:', error);
    res.status(500).json({
      success: false,
      error: 'Topic mapping failed',
      message: error.message
    });
  }
});

// Debug Neo4j queries
router.post('/debug-neo4j', async (req, res) => {
  try {
    const { query } = req.body;
    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }
    
    const { executeNeo4jQuery } = require('../config/database');
    const results = await executeNeo4jQuery(query);
    
    res.json({
      success: true,
      results: results,
      count: results.length
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Health check with detailed system status
router.get('/health', async (req, res) => {
  try {
    const stats = await getTopicStats();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        contentDiscovery: 'operational',
        knowledgeGraph: 'operational',
        nlpProcessing: 'operational'
      },
      stats,
      version: '1.0.0'
    });
  } catch (error) {
    res.status(503).json({
      status: 'degraded',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

module.exports = router;
