#!/usr/bin/env node

/**
 * Debug the exact Neo4j query to see what's being returned
 */

const { executeNeo4jQuery, connectDatabases } = require('./backend/src/config/database');

async function debugNeo4jQuery() {
  console.log('🔍 Debugging Neo4j Query...\n');

  try {
    await connectDatabases();

    const testTopic = 'Machine Learning';
    
    // Test the exact query from the graph route
    const cypher = `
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
    `;
    
    console.log('🔍 Executing query for:', testTopic);
    const results = await executeNeo4jQuery(cypher, { topicName: testTopic });
    
    console.log('📊 Raw query results:');
    console.log('Center node:', results[0]?.center);
    console.log('Connections count:', results[0]?.connections?.length || 0);
    
    if (results[0]?.connections) {
      console.log('\n🔗 Connection details:');
      results[0].connections.forEach((conn, i) => {
        console.log(`\nConnection ${i + 1}:`);
        console.log('  Connected Node Properties:');
        console.log('    name:', conn.connectedNode?.name);
        console.log('    title:', conn.connectedNode?.title);
        console.log('    id:', conn.connectedNode?.id);
        console.log('    type:', conn.connectedNode?.type);
        console.log('    labels:', conn.connectedNode?.labels);
        console.log('  Relationship:', conn.relationship?.type);
        console.log('  Direction:', conn.direction);
      });
    }
    
    // Let's also check what types of nodes are connected
    console.log('\n🏷️  Checking connected node types:');
    const nodeTypeQuery = `
      MATCH (center:Topic)-[r]-(connected)
      WHERE toLower(center.name) = toLower($topicName)
      RETURN 
        labels(connected) as nodeLabels,
        connected.name as name,
        connected.title as title,
        connected.id as id,
        connected.type as type,
        type(r) as relationshipType
    `;
    
    const nodeTypes = await executeNeo4jQuery(nodeTypeQuery, { topicName: testTopic });
    
    nodeTypes.forEach((node, i) => {
      console.log(`  ${i + 1}. Labels: ${JSON.stringify(node.nodeLabels)}`);
      console.log(`     Name: ${node.name || 'undefined'}`);
      console.log(`     Title: ${node.title || 'undefined'}`);
      console.log(`     ID: ${node.id || 'undefined'}`);
      console.log(`     Type: ${node.type || 'undefined'}`);
      console.log(`     Relationship: ${node.relationshipType}`);
      console.log('');
    });
    
    // Check if the issue is that all connected nodes are the same node
    console.log('🔍 Checking for duplicate connections:');
    const uniqueConnected = new Set();
    results[0]?.connections?.forEach(conn => {
      const nodeKey = `${conn.connectedNode?.name}-${conn.connectedNode?.id}`;
      uniqueConnected.add(nodeKey);
    });
    
    console.log(`Total connections: ${results[0]?.connections?.length || 0}`);
    console.log(`Unique connected nodes: ${uniqueConnected.size}`);
    
    if (uniqueConnected.size < (results[0]?.connections?.length || 0)) {
      console.log('⚠️  WARNING: Some connections point to the same node!');
      console.log('This explains why we see multiple relationships to the same connected node.');
    }

  } catch (error) {
    console.error('❌ Debug failed:', error);
  }
}

// Run the debug
if (require.main === module) {
  debugNeo4jQuery()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

module.exports = { debugNeo4jQuery };