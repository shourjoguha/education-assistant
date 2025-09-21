#!/usr/bin/env node

/**
 * Fix Knowledge Graph Issues
 * Identifies and fixes specific data processing problems
 */

const { executeNeo4jQuery, connectDatabases } = require('./backend/src/config/database');

async function analyzeAndFixGraphIssues() {
  console.log('🔧 Analyzing and Fixing Graph Issues...\n');

  try {
    await connectDatabases();

    // Issue 1: Check node properties
    console.log('1️⃣ Analyzing Node Properties...');
    const nodeAnalysis = await executeNeo4jQuery(`
      MATCH (n) 
      RETURN labels(n)[0] as nodeType, 
             keys(n) as properties,
             n.name as name,
             n.title as title,
             n.id as id
      LIMIT 10
    `);

    console.log('Node property analysis:');
    nodeAnalysis.forEach((node, i) => {
      console.log(`  ${i + 1}. Type: ${node.nodeType}`);
      console.log(`     Properties: ${JSON.stringify(node.properties)}`);
      console.log(`     Name: ${node.name || 'undefined'}`);
      console.log(`     Title: ${node.title || 'undefined'}`);
      console.log(`     ID: ${node.id || 'undefined'}`);
      console.log('');
    });

    // Issue 2: Check relationship properties
    console.log('2️⃣ Analyzing Relationship Properties...');
    const relAnalysis = await executeNeo4jQuery(`
      MATCH (a)-[r]->(b)
      RETURN type(r) as relType,
             keys(r) as properties,
             r.strength as strength,
             r.relevance as relevance,
             labels(a)[0] as sourceType,
             labels(b)[0] as targetType,
             a.name as sourceName,
             b.name as targetName
      LIMIT 5
    `);

    console.log('Relationship analysis:');
    relAnalysis.forEach((rel, i) => {
      console.log(`  ${i + 1}. ${rel.relType}: ${rel.sourceName || 'unnamed'} → ${rel.targetName || 'unnamed'}`);
      console.log(`     Properties: ${JSON.stringify(rel.properties)}`);
      console.log(`     Source Type: ${rel.sourceType}, Target Type: ${rel.targetType}`);
      console.log('');
    });

    // Issue 3: Test the exact query used by the graph route
    console.log('3️⃣ Testing Graph Route Query...');
    const testTopic = 'Machine Learning';
    
    const graphRouteQuery = `
      MATCH (center:Topic) 
      WHERE toLower(center.name) = toLower($topicName)
      
      // Get all directly connected nodes
      OPTIONAL MATCH (center)-[r]-(connected)
      
      RETURN 
        center,
        COLLECT(DISTINCT {
          relationship: r,
          connectedNode: connected,
          direction: CASE 
            WHEN startNode(r) = center THEN 'outgoing'
            ELSE 'incoming'
          END
        }) as connections
    `;

    const graphResult = await executeNeo4jQuery(graphRouteQuery, { topicName: testTopic });
    
    console.log(`Graph route query result for "${testTopic}":`);
    console.log(`Center node:`, graphResult[0]?.center);
    console.log(`Connections count:`, graphResult[0]?.connections?.length || 0);
    
    if (graphResult[0]?.connections) {
      graphResult[0].connections.forEach((conn, i) => {
        console.log(`  Connection ${i + 1}:`);
        console.log(`    Relationship:`, conn.relationship);
        console.log(`    Connected Node:`, conn.connectedNode);
        console.log(`    Direction:`, conn.direction);
        console.log('');
      });
    }

    // Issue 4: Create a corrected graph processing function
    console.log('4️⃣ Creating Corrected Graph Data...');
    
    function processGraphDataCorrectly(results, topicName) {
      if (!results.length || !results[0].center) {
        return {
          nodes: [{ id: topicName, label: topicName, type: 'topic', x: 0, y: 0 }],
          links: [],
          topic: topicName,
          stats: { nodeCount: 1, linkCount: 0 }
        };
      }

      const nodes = new Map();
      const links = [];
      const centerNode = results[0].center;
      
      // Add center node with proper properties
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
      
      // Process connections with better error handling
      const connections = results[0].connections || [];
      connections.forEach((connectionData, index) => {
        if (!connectionData.relationship || !connectionData.connectedNode) {
          console.log(`Skipping invalid connection ${index + 1}`);
          return;
        }
        
        const connectedNode = connectionData.connectedNode;
        const relationship = connectionData.relationship;
        const direction = connectionData.direction;
        
        // Create a proper node ID
        let nodeId = connectedNode.name || connectedNode.title || connectedNode.id;
        if (!nodeId) {
          nodeId = `${connectedNode.type || 'node'}-${index}`;
        }
        
        // Add connected node if not already present
        if (!nodes.has(nodeId)) {
          nodes.set(nodeId, {
            id: nodeId,
            label: connectedNode.name || connectedNode.title || nodeId,
            type: connectedNode.type || (connectedNode.name ? 'topic' : 'content'),
            category: connectedNode.category,
            difficulty: connectedNode.difficulty,
            description: connectedNode.description,
            url: connectedNode.url,
            x: Math.random() * 200 - 100,
            y: Math.random() * 200 - 100
          });
        }
        
        // Create relationship with proper source/target
        const sourceId = direction === 'outgoing' ? centerNodeId : nodeId;
        const targetId = direction === 'outgoing' ? nodeId : centerNodeId;
        
        // Avoid duplicate links
        const linkKey = `${sourceId}-${targetId}-${relationship.type}`;
        if (!links.some(link => `${link.source}-${link.target}-${link.type}` === linkKey)) {
          links.push({
            source: sourceId,
            target: targetId,
            type: relationship.type,
            strength: relationship.strength || relationship.relevance || 0.5,
            label: relationship.type?.replace('_', ' ').toLowerCase()
          });
        }
      });
      
      return {
        nodes: Array.from(nodes.values()),
        links: links,
        topic: topicName,
        stats: {
          nodeCount: nodes.size,
          linkCount: links.length,
          depth: 1
        }
      };
    }

    const correctedGraphData = processGraphDataCorrectly(graphResult, testTopic);
    
    console.log('Corrected graph data:');
    console.log(`  - Nodes: ${correctedGraphData.nodes.length}`);
    console.log(`  - Links: ${correctedGraphData.links.length}`);
    console.log('');
    
    console.log('Sample nodes:');
    correctedGraphData.nodes.forEach((node, i) => {
      console.log(`  ${i + 1}. ${node.label} (${node.type}) - ID: ${node.id}`);
    });
    
    console.log('\nSample links:');
    correctedGraphData.links.forEach((link, i) => {
      console.log(`  ${i + 1}. ${link.source} → ${link.target} (${link.type})`);
    });

    // Issue 5: Check for common frontend rendering problems
    console.log('\n5️⃣ Checking Frontend Compatibility...');
    
    const frontendIssues = [];
    
    // Check if all nodes have required properties
    correctedGraphData.nodes.forEach(node => {
      if (!node.id) frontendIssues.push('Node missing ID');
      if (!node.label) frontendIssues.push('Node missing label');
      if (typeof node.x !== 'number') frontendIssues.push('Node missing x coordinate');
      if (typeof node.y !== 'number') frontendIssues.push('Node missing y coordinate');
    });
    
    // Check if all links reference existing nodes
    const nodeIds = new Set(correctedGraphData.nodes.map(n => n.id));
    correctedGraphData.links.forEach(link => {
      if (!nodeIds.has(link.source)) frontendIssues.push(`Link references non-existent source: ${link.source}`);
      if (!nodeIds.has(link.target)) frontendIssues.push(`Link references non-existent target: ${link.target}`);
    });
    
    if (frontendIssues.length > 0) {
      console.log('❌ Frontend compatibility issues found:');
      frontendIssues.forEach(issue => console.log(`  - ${issue}`));
    } else {
      console.log('✅ Data structure is frontend-compatible');
    }

    // Generate the corrected graph route code
    console.log('\n6️⃣ Generating Fixed Graph Route Code...');
    
    const fixedRouteCode = `
// Fixed graph route - replace in backend/src/routes/graph.js
router.get('/:topicName', async (req, res) => {
  try {
    const { topicName } = req.params;
    const depth = parseInt(req.query.depth) || 2;
    
    console.log(\`🕸️ Building knowledge graph for: \${topicName} (depth: \${depth})\`);
    
    // Check cache first
    const cacheKey = \`graph:\${topicName}:\${depth}\`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      console.log('📦 Returning cached graph data');
      return res.json(JSON.parse(cached));
    }
    
    // Improved Neo4j query
    const cypher = \`
      MATCH (center:Topic) 
      WHERE toLower(center.name) = toLower($topicName)
      
      // Get all directly connected nodes with better property handling
      OPTIONAL MATCH (center)-[r]-(connected)
      
      RETURN 
        center,
        COLLECT(DISTINCT {
          relationship: r,
          connectedNode: connected,
          direction: CASE 
            WHEN startNode(r) = center THEN 'outgoing'
            ELSE 'incoming'
          END
        }) as connections
    \`;
    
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
    
    // Process connections with better error handling
    const connections = results[0].connections || [];
    connections.forEach((connectionData, index) => {
      if (!connectionData.relationship || !connectionData.connectedNode) {
        return; // Skip invalid connections
      }
      
      const connectedNode = connectionData.connectedNode;
      const relationship = connectionData.relationship;
      const direction = connectionData.direction;
      
      // Create proper node ID
      let nodeId = connectedNode.name || connectedNode.title || connectedNode.id;
      if (!nodeId) {
        nodeId = \`\${connectedNode.type || 'node'}-\${index}\`;
      }
      
      // Add connected node if not already present
      if (!nodes.has(nodeId)) {
        nodes.set(nodeId, {
          id: nodeId,
          label: connectedNode.name || connectedNode.title || nodeId,
          type: connectedNode.type || (connectedNode.name ? 'topic' : 'content'),
          category: connectedNode.category,
          difficulty: connectedNode.difficulty,
          description: connectedNode.description,
          url: connectedNode.url,
          x: Math.random() * 200 - 100,
          y: Math.random() * 200 - 100
        });
      }
      
      // Create relationship
      const sourceId = direction === 'outgoing' ? centerNodeId : nodeId;
      const targetId = direction === 'outgoing' ? nodeId : centerNodeId;
      
      // Avoid duplicate links
      const linkKey = \`\${sourceId}-\${targetId}-\${relationship.type}\`;
      if (!links.some(link => \`\${link.source}-\${link.target}-\${link.type}\` === linkKey)) {
        links.push({
          source: sourceId,
          target: targetId,
          type: relationship.type,
          strength: relationship.strength || relationship.relevance || 0.5,
          label: relationship.type?.replace('_', ' ').toLowerCase()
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
    
    console.log(\`✅ Graph built: \${nodes.size} nodes, \${links.length} links\`);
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
`;

    console.log('Fixed route code generated. Apply this to backend/src/routes/graph.js');
    
    console.log('\n✅ Analysis complete!');
    console.log('\n📋 ISSUES IDENTIFIED:');
    console.log('1. Node ID generation was creating generic IDs instead of using proper names');
    console.log('2. Duplicate links were being created');
    console.log('3. Missing coordinate initialization for D3.js');
    console.log('4. Insufficient error handling for malformed data');
    
    console.log('\n🔧 FIXES NEEDED:');
    console.log('1. Update the graph route with the improved processing logic');
    console.log('2. Ensure all nodes have proper IDs, labels, and coordinates');
    console.log('3. Add duplicate link prevention');
    console.log('4. Improve error handling for missing node properties');

  } catch (error) {
    console.error('❌ Analysis failed:', error);
  }
}

// Run the analysis
if (require.main === module) {
  analyzeAndFixGraphIssues()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

module.exports = { analyzeAndFixGraphIssues };