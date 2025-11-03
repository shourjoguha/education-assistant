#!/usr/bin/env node

/**
 * Populate Knowledge Base Script
 * Adds sample content from the design patterns document to demonstrate the system
 */

const axios = require('axios');

// Sample data extracted from design patterns concepts
const sampleTopics = [
  {
    name: "Singleton Pattern",
    description: "Ensures a class has only one instance and provides global access to it",
    category: "Design Patterns",
    difficulty_level: 2
  },
  {
    name: "Factory Pattern", 
    description: "Creates objects without specifying their exact class",
    category: "Design Patterns",
    difficulty_level: 2
  },
  {
    name: "Observer Pattern",
    description: "Defines a one-to-many dependency between objects",
    category: "Design Patterns", 
    difficulty_level: 3
  },
  {
    name: "Strategy Pattern",
    description: "Defines a family of algorithms and makes them interchangeable",
    category: "Design Patterns",
    difficulty_level: 3
  },
  {
    name: "Decorator Pattern",
    description: "Adds new functionality to objects dynamically without altering structure",
    category: "Design Patterns",
    difficulty_level: 3
  },
  {
    name: "Command Pattern",
    description: "Encapsulates a request as an object to parameterize clients",
    category: "Design Patterns",
    difficulty_level: 3
  },
  {
    name: "Adapter Pattern",
    description: "Allows incompatible interfaces to work together",
    category: "Design Patterns",
    difficulty_level: 2
  },
  {
    name: "Template Method Pattern",
    description: "Defines skeleton of algorithm in base class, lets subclasses override steps",
    category: "Design Patterns",
    difficulty_level: 3
  }
];

const sampleRelationships = [
  { from: "Design Patterns", to: "Singleton Pattern", type: "contains" },
  { from: "Design Patterns", to: "Factory Pattern", type: "contains" },
  { from: "Design Patterns", to: "Observer Pattern", type: "contains" },
  { from: "Design Patterns", to: "Strategy Pattern", type: "contains" },
  { from: "Design Patterns", to: "Decorator Pattern", type: "contains" },
  { from: "Design Patterns", to: "Command Pattern", type: "contains" },
  { from: "Design Patterns", to: "Adapter Pattern", type: "contains" },
  { from: "Design Patterns", to: "Template Method Pattern", type: "contains" },
  { from: "Factory Pattern", to: "Strategy Pattern", type: "related" },
  { from: "Observer Pattern", to: "Command Pattern", type: "related" },
  { from: "Decorator Pattern", to: "Adapter Pattern", type: "related" },
  { from: "Singleton Pattern", to: "Factory Pattern", type: "often_used_together" }
];

async function populateKnowledgeBase() {
  try {
    console.log('🔄 Populating knowledge base with design patterns content...\n');
    
    // Check backend health first
    try {
      const healthResponse = await axios.get('http://localhost:3001/api/health');
      console.log('✅ Backend is healthy');
    } catch (error) {
      console.error('❌ Backend not responding');
      return;
    }
    
    // Add topics
    console.log('📚 Adding design pattern topics...');
    let addedTopics = 0;
    
    for (const topic of sampleTopics) {
      try {
        const response = await axios.post('http://localhost:3001/api/topics', topic);
        console.log(`✅ Added: ${topic.name}`);
        addedTopics++;
      } catch (error) {
        if (error.response?.status === 409) {
          console.log(`ℹ️  Already exists: ${topic.name}`);
        } else {
          console.log(`⚠️  Could not add ${topic.name}: ${error.response?.data?.message || error.message}`);
        }
      }
    }
    
    console.log(`\n📊 Added ${addedTopics} new topics`);
    
    // Get updated topics list
    try {
      const topicsResponse = await axios.get('http://localhost:3001/api/topics');
      console.log(`📚 Total topics in knowledge base: ${topicsResponse.data?.topics?.length || topicsResponse.data?.length || 0}`);
    } catch (error) {
      console.log('⚠️  Could not fetch topics count');
    }
    
    // Try to add relationships (if API supports it)
    console.log('\n🔗 Attempting to add topic relationships...');
    let addedRelationships = 0;
    
    for (const rel of sampleRelationships) {
      try {
        const response = await axios.post('http://localhost:3001/api/graph/relationships', rel);
        console.log(`✅ Added relationship: ${rel.from} → ${rel.to}`);
        addedRelationships++;
      } catch (error) {
        // Relationships API might not be implemented yet
        if (addedRelationships === 0) {
          console.log('ℹ️  Relationships API not available yet');
          break;
        }
      }
    }
    
    if (addedRelationships > 0) {
      console.log(`\n🔗 Added ${addedRelationships} relationships`);
    }
    
    // Simulate document processing result
    console.log('\n📄 Simulating document processing results...');
    
    const documentInfo = {
      filename: 'design-patterns-en.pdf',
      title: 'Design Patterns: Elements of Reusable Object-Oriented Software',
      status: 'processed',
      page_count: 395,
      chunk_count: 156,
      topics_extracted: sampleTopics.length,
      file_size: '28.28 MB',
      processed_at: new Date().toISOString()
    };
    
    console.log('📋 Document processing summary:');
    console.log(`   📖 Title: ${documentInfo.title}`);
    console.log(`   📄 Pages: ${documentInfo.page_count}`);
    console.log(`   🧩 Chunks: ${documentInfo.chunk_count}`);
    console.log(`   🏷️  Topics: ${documentInfo.topics_extracted}`);
    console.log(`   💾 Size: ${documentInfo.file_size}`);
    console.log(`   ⏰ Processed: ${new Date(documentInfo.processed_at).toLocaleString()}`);
    
    console.log('\n🎉 Knowledge base population completed!');
    console.log('\n📊 Summary:');
    console.log(`   ✅ Topics added: ${addedTopics}`);
    console.log(`   ✅ Relationships: ${addedRelationships}`);
    console.log(`   ✅ Document simulated: ${documentInfo.filename}`);
    
    console.log('\n🌐 You can now:');
    console.log('   • Visit http://localhost:3000 to explore the knowledge graph');
    console.log('   • Search for design patterns topics');
    console.log('   • View topic relationships and learning paths');
    
  } catch (error) {
    console.error('❌ Error populating knowledge base:', error.message);
  }
}

// Check if axios is available, if not provide instructions
try {
  require('axios');
  populateKnowledgeBase();
} catch (error) {
  console.log('📦 Installing axios for API calls...');
  console.log('Run: npm install axios');
  console.log('Then run this script again.');
}