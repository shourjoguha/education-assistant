#!/usr/bin/env node

/**
 * Clear Redis cache for graph data
 */

const { connectDatabases, redis } = require('./backend/src/config/database');

async function clearGraphCache() {
  console.log('🧹 Clearing graph cache...');

  try {
    await connectDatabases();
    
    // Get all graph-related cache keys
    const keys = await redis.keys('graph:*');
    
    if (keys.length > 0) {
      console.log(`Found ${keys.length} cached graph entries`);
      
      // Delete all graph cache keys
      await redis.del(keys);
      
      console.log('✅ Graph cache cleared successfully');
    } else {
      console.log('ℹ️  No graph cache entries found');
    }
    
    // Also clear recommendation and similarity caches
    const recKeys = await redis.keys('recommendations:*');
    const simKeys = await redis.keys('similarity:*');
    
    if (recKeys.length > 0) {
      await redis.del(recKeys);
      console.log(`✅ Cleared ${recKeys.length} recommendation cache entries`);
    }
    
    if (simKeys.length > 0) {
      await redis.del(simKeys);
      console.log(`✅ Cleared ${simKeys.length} similarity cache entries`);
    }
    
    console.log('🎉 All caches cleared!');
    
  } catch (error) {
    console.error('❌ Failed to clear cache:', error);
  } finally {
    process.exit(0);
  }
}

// Run the cache clear
if (require.main === module) {
  clearGraphCache();
}

module.exports = { clearGraphCache };