#!/usr/bin/env node

/**
 * Knowledge Graph Debug Script
 * Tests the entire data flow from Neo4j to frontend rendering
 */

const { executeNeo4jQuery, connectDatabases } = require('./backend/src/config/database');

async function debugKnowledgeGraph() {
  console.log('🔍 Starting Knowledge Graph Debug Analysis...\n');

  try {
    // 1. Test database connections
    console.log('1️⃣ Testing Database Connections...');
    await connectDatabases();
    console.log('✅ All databases connected successfully\n');

    // 2. Check if Neo4j has any data
    console.log('2️⃣ Checking Neo4j Data...');
    const nodeCount = await executeNeo4jQuery('MATCH (n) RETURN count(n) as total');
    const relationshipCount = await executeNeo4jQuery('MATCH ()-[r]->() RETURN count(r) as total');
    
    console.log(`📊 Total nodes: ${nodeCount[0]?.total || 0}`);
    console.log(`🔗 Total relationships: ${relationshipCount[0]?.total || 0}`);

    if (nodeCount[0]?.total === 0) {
      console.log('❌ ISSUE FOUND: Neo4j database is empty!');
      console.log('💡 Solution: You need to populate the database with topics and content\n');
      return;
    }

    // 3. Check node types
    console.log('\n3️⃣ Analyzing Node Types...');
    const nodeTypes = await executeNeo4jQuery(`
      MATCH (n) 
      RETURN labels(n)[0] as nodeType, count(n) as count 
      ORDER BY count DESC
    `);
    
    nodeTypes.forEach(type => {
      console.log(`  ${type.nodeType}: ${type.count} nodes`);
    });

    // 4. Check if we have Topic nodes specifically
    const topicNodes = await executeNeo4jQuery(`
      MATCH (t:Topic) 
      RETURN t.name as name, t.category as category 
      LIMIT 5
    `);
    
    console.log('\n4️⃣ Sample Topics:');
    if (topicNodes.length === 0) {
      console.log('❌ ISSUE FOUND: No Topic nodes found!');
      console.log('💡 Solution: Create Topic nodes in Neo4j\n');
      return;
    }
    
    topicNodes.forEach(topic => {
      console.log(`  - ${topic.name} (${topic.category || 'no category'})`);
    });

    // 5. Test graph query for a specific topic
    console.log('\n5️⃣ Testing Graph Query...');
    const testTopic = topicNodes[0].name;
    console.log(`Testing with topic: "${testTopic}"`);
    
    const graphQuery = `
      MATCH (center:Topic) 
      WHERE toLower(center.name) = toLower($topicName)
      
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
    
    const graphResult = await executeNeo4jQuery(graphQuery, { topicName: testTopic });
    
    if (graphResult.length === 0) {
      console.log('❌ ISSUE FOUND: Graph query returned no results!');
      console.log('💡 Check if topic names match exactly (case-insensitive)\n');
      return;
    }

    const centerNode = graphResult[0].center;
    const connections = graphResult[0].connections || [];
    
    console.log(`✅ Found center node: ${centerNode.name}`);
    console.log(`🔗 Found ${connections.length} connections`);
    
    // 6. Simulate the graph data structure that frontend expects
    console.log('\n6️⃣ Simulating Frontend Data Structure...');
    
    const nodes = new Map();
    const links = [];
    
    // Add center node
    const centerNodeId = centerNode.name || testTopic;
    nodes.set(centerNodeId, {
      id: centerNodeId,
      label: centerNodeId,
      type: 'topic',
      category: centerNode.category,
      difficulty: centerNode.difficulty,
      description: centerNode.description
    });
    
    // Process connections
    connections.forEach(connectionData => {
      if (!connectionData.relationship || !connectionData.connectedNode) return;
      
      const connectedNode = connectionData.connectedNode;
      const relationship = connectionData.relationship;
      const direction = connectionData.direction;
      
      const nodeId = connectedNode.name || connectedNode.title || connectedNode.id || `node-${Date.now()}`;
      if (!nodes.has(nodeId)) {
        nodes.set(nodeId, {
          id: nodeId,
          label: nodeId,
          type: connectedNode.type || (connectedNode.name ? 'topic' : 'content'),
          category: connectedNode.category,
          difficulty: connectedNode.difficulty,
          description: connectedNode.description,
          url: connectedNode.url
        });
      }
      
      const sourceId = direction === 'outgoing' ? centerNodeId : nodeId;
      const targetId = direction === 'outgoing' ? nodeId : centerNodeId;
      
      links.push({
        source: sourceId,
        target: targetId,
        type: relationship.type,
        strength: relationship.strength || relationship.relevance || 0.5,
        label: relationship.type?.replace('_', ' ').toLowerCase()
      });
    });
    
    const finalGraphData = {
      nodes: Array.from(nodes.values()),
      links: links,
      topic: testTopic,
      stats: {
        nodeCount: nodes.size,
        linkCount: links.length
      }
    };
    
    console.log(`📊 Generated graph data:`);
    console.log(`  - Nodes: ${finalGraphData.nodes.length}`);
    console.log(`  - Links: ${finalGraphData.links.length}`);
    
    if (finalGraphData.nodes.length === 1 && finalGraphData.links.length === 0) {
      console.log('⚠️  WARNING: Only center node found, no connections!');
      console.log('💡 This means the topic exists but has no relationships');
      console.log('💡 Solution: Add relationships between topics/content in Neo4j\n');
    }
    
    // 7. Check relationship types
    console.log('\n7️⃣ Checking Relationship Types...');
    const relationshipTypes = await executeNeo4jQuery(`
      MATCH ()-[r]->() 
      RETURN type(r) as relType, count(r) as count 
      ORDER BY count DESC
    `);
    
    if (relationshipTypes.length === 0) {
      console.log('❌ ISSUE FOUND: No relationships exist in the database!');
      console.log('💡 Solution: Create relationships between nodes\n');
    } else {
      relationshipTypes.forEach(rel => {
        console.log(`  ${rel.relType}: ${rel.count} relationships`);
      });
    }

    // 8. Sample the actual graph data structure
    console.log('\n8️⃣ Sample Graph Data Structure:');
    console.log(JSON.stringify(finalGraphData, null, 2));

    console.log('\n✅ Debug analysis complete!');
    
    // Summary and recommendations
    console.log('\n📋 SUMMARY & RECOMMENDATIONS:');
    if (nodeCount[0]?.total === 0) {
      console.log('❌ Database is empty - populate with topics and content');
    } else if (relationshipTypes.length === 0) {
      console.log('❌ No relationships exist - create connections between nodes');
    } else if (finalGraphData.links.length === 0) {
      console.log('⚠️  Topics exist but are isolated - add more relationships');
    } else {
      console.log('✅ Data structure looks good - issue might be in frontend rendering');
    }

  } catch (error) {
    console.error('❌ Debug failed:', error);
    console.log('\n💡 Common issues:');
    console.log('  - Neo4j not running (docker-compose up)');
    console.log('  - Wrong connection credentials');
    console.log('  - Database not populated with data');
  }
}

// Run the debug script
if (require.main === module) {
  debugKnowledgeGraph()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

module.exports = { debugKnowledgeGraph };