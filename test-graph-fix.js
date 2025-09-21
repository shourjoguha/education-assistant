#!/usr/bin/env node

/**
 * Test the fixed graph route
 */

const axios = require('axios');

async function testGraphFix() {
  console.log('🧪 Testing Knowledge Graph Fix...\n');

  try {
    // Test the graph API endpoint
    const testTopic = 'Machine Learning';
    const apiUrl = 'http://localhost:3001/api/graph/' + encodeURIComponent(testTopic);
    
    console.log(`📡 Testing API: ${apiUrl}`);
    
    const response = await axios.get(apiUrl);
    const graphData = response.data;
    
    console.log('✅ API Response received');
    console.log(`📊 Graph Stats:`);
    console.log(`  - Nodes: ${graphData.nodes?.length || 0}`);
    console.log(`  - Links: ${graphData.links?.length || 0}`);
    console.log(`  - Topic: ${graphData.topic}`);
    
    // Analyze the nodes
    console.log('\n🔍 Node Analysis:');
    if (graphData.nodes && graphData.nodes.length > 0) {
      graphData.nodes.forEach((node, i) => {
        console.log(`  ${i + 1}. ${node.label} (${node.type})`);
        console.log(`     ID: ${node.id}`);
        console.log(`     Category: ${node.category || 'none'}`);
        console.log(`     Difficulty: ${node.difficulty || 'none'}`);
        console.log('');
      });
    } else {
      console.log('  ❌ No nodes found');
    }
    
    // Analyze the links
    console.log('🔗 Link Analysis:');
    if (graphData.links && graphData.links.length > 0) {
      graphData.links.forEach((link, i) => {
        console.log(`  ${i + 1}. ${link.source} → ${link.target} (${link.type})`);
        console.log(`     Strength: ${link.strength}`);
        console.log(`     Label: ${link.label}`);
        console.log('');
      });
    } else {
      console.log('  ❌ No links found');
    }
    
    // Check for frontend compatibility
    console.log('🎨 Frontend Compatibility Check:');
    const issues = [];
    
    // Check nodes
    graphData.nodes?.forEach((node, i) => {
      if (!node.id) issues.push(`Node ${i + 1} missing ID`);
      if (!node.label) issues.push(`Node ${i + 1} missing label`);
      if (typeof node.x !== 'number') issues.push(`Node ${i + 1} missing x coordinate`);
      if (typeof node.y !== 'number') issues.push(`Node ${i + 1} missing y coordinate`);
    });
    
    // Check links
    const nodeIds = new Set(graphData.nodes?.map(n => n.id) || []);
    graphData.links?.forEach((link, i) => {
      if (!nodeIds.has(link.source)) issues.push(`Link ${i + 1} references non-existent source: ${link.source}`);
      if (!nodeIds.has(link.target)) issues.push(`Link ${i + 1} references non-existent target: ${link.target}`);
    });
    
    if (issues.length > 0) {
      console.log('❌ Issues found:');
      issues.forEach(issue => console.log(`  - ${issue}`));
    } else {
      console.log('✅ All compatibility checks passed!');
    }
    
    // Test with different topics
    console.log('\n🔄 Testing other topics...');
    const otherTopics = ['Python Programming', 'Data Structures', 'Linear Algebra'];
    
    for (const topic of otherTopics) {
      try {
        const topicUrl = 'http://localhost:3001/api/graph/' + encodeURIComponent(topic);
        const topicResponse = await axios.get(topicUrl);
        const topicData = topicResponse.data;
        
        console.log(`  ✅ ${topic}: ${topicData.nodes?.length || 0} nodes, ${topicData.links?.length || 0} links`);
      } catch (error) {
        console.log(`  ❌ ${topic}: ${error.message}`);
      }
    }
    
    console.log('\n🎉 Graph fix test completed!');
    
    if (graphData.nodes?.length > 1 && graphData.links?.length > 0) {
      console.log('\n✅ SUCCESS: Knowledge graph should now render properly!');
      console.log('💡 Next steps:');
      console.log('  1. Restart your backend server');
      console.log('  2. Clear browser cache');
      console.log('  3. Navigate to a topic page');
      console.log('  4. Check the Knowledge Graph tab');
    } else {
      console.log('\n⚠️  WARNING: Graph data is minimal');
      console.log('💡 Consider adding more relationships between topics in Neo4j');
    }

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    
    if (error.code === 'ECONNREFUSED') {
      console.log('\n💡 Make sure your backend server is running:');
      console.log('  npm run backend:dev');
    } else if (error.response?.status === 500) {
      console.log('\n💡 Backend error - check server logs');
    }
  }
}

// Run the test
if (require.main === module) {
  testGraphFix()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Fatal error:', error);
      process.exit(1);
    });
}

module.exports = { testGraphFix };