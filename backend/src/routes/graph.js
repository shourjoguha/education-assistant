const express = require('express');
const { executeNeo4jQuery, cacheGet, cacheSet } = require('../config/database');

const router = express.Router();

// GET /api/graph/:topicName - Get knowledge graph for a topic
router.get('/:topicName', async (req, res) => {
  try {
    const { topicName } = req.params;
    const depth = parseInt(req.query.depth) || 2;

    console.log(`🕸️ Building knowledge graph for: ${topicName} (depth: ${depth})`);

    // Check cache first
    const cacheKey = `graph:${topicName}:${depth}`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      console.log('📦 Returning cached graph data');
      return res.json(JSON.parse(cached));
    }

    // Fixed Neo4j query - avoid nested object issues with COLLECT
    const cypher = `
      MATCH (center:Topic) 
      WHERE toLower(center.name) = toLower($topicName)
      
      // Get center node first
      WITH center
      
      // Get all directly connected nodes with explicit property extraction
      OPTIONAL MATCH (center)-[r]-(connected)
      
      RETURN 
        center,
        COLLECT(DISTINCT {
          relationshipType: type(r),
          relationshipStrength: coalesce(r.strength, r.relevance, 0.5),
          connectedNodeName: connected.name,
          connectedNodeTitle: connected.title,
          connectedNodeId: connected.id,
          connectedNodeType: connected.type,
          connectedNodeCategory: connected.category,
          connectedNodeDifficulty: connected.difficulty,
          connectedNodeDescription: connected.description,
          connectedNodeUrl: connected.url,
          direction: CASE 
            WHEN startNode(r) = center THEN 'outgoing'
            ELSE 'incoming'
          END
        }) as connections
    `;

    const results = await executeNeo4jQuery(cypher, { topicName });

    if (!results.length || !results[0].center) {
      // Return basic structure if topic not found
      const basicGraph = {
        nodes: [{
          id: topicName,
          label: topicName,
          type: 'topic',
          x: 0,
          y: 0
        }],
        links: [],
        topic: topicName,
        stats: { nodeCount: 1, linkCount: 0 }
      };
      return res.json(basicGraph);
    }

    // Process the graph data with improved logic
    const nodes = new Map();
    const links = [];
    const centerNode = results[0].center;

    // Add center node with all properties
    const centerNodeId = centerNode.name || centerNode.id || topicName;
    nodes.set(centerNodeId, {
      id: centerNodeId,
      label: centerNodeId,
      type: 'topic',
      category: centerNode.category,
      difficulty: centerNode.difficulty,
      description: centerNode.description,
      x: 0,
      y: 0
    });

    // Process connections with the flattened structure
    const connections = results[0].connections || [];
    connections.forEach((connectionData, index) => {
      // Skip invalid connections
      if (!connectionData.relationshipType || !connectionData.connectedNodeName) {
        return;
      }

      const direction = connectionData.direction;

      // Create proper node ID using the extracted properties
      const nodeId = connectionData.connectedNodeName || connectionData.connectedNodeTitle || connectionData.connectedNodeId || `node-${index}`;

      // Add connected node if not already present
      if (!nodes.has(nodeId)) {
        nodes.set(nodeId, {
          id: nodeId,
          label: connectionData.connectedNodeName || connectionData.connectedNodeTitle || nodeId,
          type: connectionData.connectedNodeType || (connectionData.connectedNodeName ? 'topic' : 'content'),
          category: connectionData.connectedNodeCategory,
          difficulty: connectionData.connectedNodeDifficulty,
          description: connectionData.connectedNodeDescription,
          url: connectionData.connectedNodeUrl,
          x: Math.random() * 200 - 100,
          y: Math.random() * 200 - 100
        });
      }

      // Create relationship
      const sourceId = direction === 'outgoing' ? centerNodeId : nodeId;
      const targetId = direction === 'outgoing' ? nodeId : centerNodeId;

      // Avoid duplicate links
      const linkKey = `${sourceId}-${targetId}-${connectionData.relationshipType}`;
      if (!links.some(link => `${link.source}-${link.target}-${link.type}` === linkKey)) {
        links.push({
          source: sourceId,
          target: targetId,
          type: connectionData.relationshipType,
          strength: connectionData.relationshipStrength || 0.5,
          label: connectionData.relationshipType?.replace('_', ' ').toLowerCase()
        });
      }
    });

    const graphData = {
      nodes: Array.from(nodes.values()),
      links: links,
      topic: topicName,
      stats: {
        nodeCount: nodes.size,
        linkCount: links.length,
        depth: depth
      }
    };

    // Cache the result for 1 hour
    await cacheSet(cacheKey, graphData, 3600);

    console.log(`✅ Graph built: ${nodes.size} nodes, ${links.length} links`);
    res.json(graphData);

  } catch (error) {
    console.error('❌ Graph query error:', error);
    res.status(500).json({
      error: 'Graph Query Failed',
      message: error.message,
      topic: req.params.topicName
    });
  }
});

module.exports = router;
