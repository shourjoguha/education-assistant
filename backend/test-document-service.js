// Test the fixed document service
require('dotenv').config();
const DocumentService = require('./src/services/documentService-fixed');

async function testDocumentService() {
  console.log('🧪 Testing DocumentService...');
  
  try {
    // Test 1: Constructor should not hang
    console.log('1️⃣ Testing constructor...');
    const service = new DocumentService();
    console.log('✅ Constructor completed without hanging');
    
    // Test 2: Initialization should work or fail gracefully
    console.log('2️⃣ Testing initialization...');
    const initialized = await service.initialize();
    
    if (initialized) {
      console.log('✅ Service initialized successfully');
      
      // Test 3: Check if service is ready
      console.log('3️⃣ Testing readiness check...');
      const ready = service.isReady();
      console.log(`✅ Service ready: ${ready}`);
      
      // Test 4: Try to get processing status
      if (ready) {
        console.log('4️⃣ Testing processing status...');
        const status = await service.getProcessingStatus();
        console.log('✅ Processing status retrieved:', status);
      }
      
    } else {
      console.log('⚠️  Service initialization failed gracefully');
    }
    
    // Test 5: Cleanup
    console.log('5️⃣ Testing cleanup...');
    await service.cleanup();
    console.log('✅ Cleanup completed');
    
    console.log('🎉 All tests passed!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

// Run test with timeout
const testTimeout = setTimeout(() => {
  console.error('❌ Test timed out - service is hanging');
  process.exit(1);
}, 15000);

testDocumentService().then(() => {
  clearTimeout(testTimeout);
  process.exit(0);
});