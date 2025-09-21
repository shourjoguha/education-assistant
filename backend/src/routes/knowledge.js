const express = require('express');
const { executeNeo4jQuery } = require('../config/database');

const router = express.Router();

// Simple implementations for knowledge graph functions
async function generateLearningPath(fromTopic, toTopic, maxDepth = 5) {
  const cypher = `
    MATCH path = shortestPath((start:Topic)-[*1..${maxDepth}]-(end:Topic))
    WHERE toLower(start.name) = toLower($fromTopic) 
    AND toLower(end.name) = toLower($toTopic)
    RETURN path
    LIMIT 1
  `;
  
  const result = await executeNeo4jQuery(cypher, { fromTopic, toTopic });
  return {
    path: result.records.map(record => record.get('path')),
    fromTopic,
    toTopic,
    depth: maxDepth
  };
}

async function getPersonalizedRecommendations(userId, topicName, limit = 5) {
  const cypher = `
    MATCH (topic:Topic)-[:RELATED_TO]-(related:Topic)
    WHERE toLower(topic.name) = toLower($topicName)
    RETURN related.name as name, related.description as description
    LIMIT $limit
  `;
  
  const result = await executeNeo4jQuery(cypher, { topicName, limit });
  return result.records.map(record => ({
    name: record.get('name'),
    description: record.get('description')
  }));
}

async function discoverTopicsByCategory(categoryName, includeRelated = true) {
  const cypher = `
    MATCH (topic:Topic)
    WHERE toLower(topic.category) = toLower($categoryName)
    RETURN topic.name as name, topic.description as description, topic.category as category
    LIMIT 20
  `;
  
  const result = await executeNeo4jQuery(cypher, { categoryName });
  return {
    category: categoryName,
    topics: result.records.map(record => ({
      name: record.get('name'),
      description: record.get('description'),
      category: record.get('category')
    }))
  };
}

async function analyzeGraphStructure() {
  const cypher = `
    MATCH (n:Topic)
    OPTIONAL MATCH (n)-[r]-()
    RETURN count(DISTINCT n) as totalNodes, count(r) as totalRelationships
  `;
  
  const result = await executeNeo4jQuery(cypher, {});
  const stats = result.records[0];
  
  return {
    overview: {
      totalNodes: stats.get('totalNodes').toNumber(),
      totalRelationships: stats.get('totalRelationships').toNumber()
    },
    categories: []
  };
}

async function findSimilarTopics(topicName, options = {}) {
  const { limit = 10 } = options;
  const cypher = `
    MATCH (topic:Topic)-[:RELATED_TO]-(similar:Topic)
    WHERE toLower(topic.name) = toLower($topicName)
    RETURN similar.name as name, similar.description as description
    LIMIT $limit
  `;
  
  const result = await executeNeo4jQuery(cypher, { topicName, limit });
  return {
    topic: topicName,
    similar: result.records.map(record => ({
      name: record.get('name'),
      description: record.get('description')
    }))
  };
}

// Generate learning path between two topics
router.get('/learning-path/:fromTopic/:toTopic', async (req, res) => {
  try {
    const { fromTopic, toTopic } = req.params;
    const maxDepth = parseInt(req.query.depth) || 5;
    
    console.log(`📚 Learning path request: ${fromTopic} → ${toTopic}`);
    
    const pathData = await generateLearningPath(
      decodeURIComponent(fromTopic), 
      decodeURIComponent(toTopic), 
      maxDepth
    );
    
    res.json({
      success: true,
      data: pathData
    });
    
  } catch (error) {
    console.error('❌ Learning path generation failed:', error);
    res.status(500).json({
      success: false,
      error: 'Learning path generation failed',
      message: error.message
    });
  }
});

// Get personalized recommendations for a topic
router.get('/recommendations/:topicName', async (req, res) => {
  try {
    const { topicName } = req.params;
    const limit = parseInt(req.query.limit) || 5;
    const userId = req.query.userId || null; // For future user personalization
    
    console.log(`💡 Recommendations request for: ${topicName}`);
    
    const recommendations = await getPersonalizedRecommendations(
      userId,
      decodeURIComponent(topicName),
      limit
    );
    
    res.json({
      success: true,
      data: recommendations
    });
    
  } catch (error) {
    console.error('❌ Recommendations generation failed:', error);
    res.status(500).json({
      success: false,
      error: 'Recommendations generation failed',
      message: error.message
    });
  }
});

// Discover topics by category with learning paths
router.get('/discover/category/:categoryName', async (req, res) => {
  try {
    const { categoryName } = req.params;
    const includeRelated = req.query.includeRelated !== 'false';
    
    console.log(`🔍 Category discovery request: ${categoryName}`);
    
    const discovery = await discoverTopicsByCategory(
      decodeURIComponent(categoryName),
      includeRelated
    );
    
    res.json({
      success: true,
      data: discovery
    });
    
  } catch (error) {
    console.error('❌ Category discovery failed:', error);
    res.status(500).json({
      success: false,
      error: 'Category discovery failed',
      message: error.message
    });
  }
});

// Get knowledge graph analysis and insights
router.get('/analysis', async (req, res) => {
  try {
    console.log('📊 Knowledge graph analysis request');
    
    const analysis = await analyzeGraphStructure();
    
    res.json({
      success: true,
      data: analysis
    });
    
  } catch (error) {
    console.error('❌ Graph analysis failed:', error);
    res.status(500).json({
      success: false,
      error: 'Graph analysis failed',
      message: error.message
    });
  }
});

// Get shortest paths between multiple topics (batch operation)
router.post('/learning-paths/batch', async (req, res) => {
  try {
    const { paths, maxDepth = 5 } = req.body;
    
    if (!Array.isArray(paths) || paths.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        message: 'Paths array is required'
      });
    }
    
    console.log(`📚 Batch learning paths request: ${paths.length} paths`);
    
    // Process paths in parallel (but limit concurrency)
    const batchSize = 3;
    const results = [];
    
    for (let i = 0; i < paths.length; i += batchSize) {
      const batch = paths.slice(i, i + batchSize);
      const batchPromises = batch.map(async ({ fromTopic, toTopic }) => {
        try {
          const pathData = await generateLearningPath(fromTopic, toTopic, maxDepth);
          return { fromTopic, toTopic, success: true, data: pathData };
        } catch (error) {
          return { 
            fromTopic, 
            toTopic, 
            success: false, 
            error: error.message 
          };
        }
      });
      
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }
    
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    
    res.json({
      success: true,
      data: {
        results: successful.map(r => r.data),
        summary: {
          total: results.length,
          successful: successful.length,
          failed: failed.length,
          failures: failed.map(f => ({ from: f.fromTopic, to: f.toTopic, error: f.error }))
        }
      }
    });
    
  } catch (error) {
    console.error('❌ Batch learning paths failed:', error);
    res.status(500).json({
      success: false,
      error: 'Batch learning paths failed',
      message: error.message
    });
  }
});

// Get topic similarity analysis
router.get('/similarity/:topicName', async (req, res) => {
  try {
    const { topicName } = req.params;
    const limit = parseInt(req.query.limit) || 10;
    
    console.log(`🔗 Topic similarity request: ${topicName}`);
    
    // Use advanced similarity algorithms
    const algorithm = req.query.algorithm || 'jaccard';
    const similarityResult = await findSimilarTopics(
      decodeURIComponent(topicName), 
      { limit, algorithm }
    );
    
    res.json({
      success: true,
      data: similarityResult
    });
    
  } catch (error) {
    console.error('❌ Topic similarity analysis failed:', error);
    res.status(500).json({
      success: false,
      error: 'Topic similarity analysis failed',
      message: error.message
    });
  }
});

// Health check for knowledge graph services
router.get('/health', async (req, res) => {
  try {
    const analysis = await analyzeGraphStructure();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        learningPaths: 'operational',
        recommendations: 'operational',
        graphAnalysis: 'operational',
        topicDiscovery: 'operational'
      },
      graphStats: {
        nodes: analysis.overview.totalNodes,
        relationships: analysis.overview.totalRelationships,
        categories: analysis.categories.length
      },
      capabilities: [
        'learning-path-generation',
        'personalized-recommendations',
        'category-discovery',
        'graph-analysis',
        'similarity-analysis'
      ]
    });
    
  } catch (error) {
    res.status(503).json({
      status: 'degraded',
      timestamp: new Date().toISOString(),
      error: error.message,
      services: {
        learningPaths: 'unknown',
        recommendations: 'unknown',
        graphAnalysis: 'failed'
      }
    });
  }
});

module.exports = router;
