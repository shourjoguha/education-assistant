#!/usr/bin/env node

/**
 * Diagnostic script to identify why the backend is crashing
 */

console.log('🔍 Backend Crash Diagnostics');
console.log('============================\n');

async function runDiagnostics() {
  try {
    console.log('1. Checking Node.js version...');
    console.log(`   Node.js: ${process.version}`);

    console.log('\n2. Checking if we can load the main server file...');

    // Try to require the main server file to see what fails
    try {
      console.log('   Loading server.js...');
      require('./backend/src/server.js');
      console.log('   ✅ Server loaded successfully');
    } catch (error) {
      console.log('   ❌ Server failed to load:');
      console.log(`   Error: ${error.message}`);
      console.log(`   Stack: ${error.stack}`);

      // Check for common issues
      if (error.message.includes('Cannot find module')) {
        console.log('\n   🔧 Possible fix: Missing dependency');
        console.log('   Run: cd backend && npm install');
      }

      if (error.message.includes('openai')) {
        console.log('\n   🔧 Possible fix: OpenAI dependency issue');
        console.log('   The openai package was removed but may still be referenced');
      }

      if (error.message.includes('config') || error.message.includes('environment')) {
        console.log('\n   🔧 Possible fix: Configuration issue');
        console.log('   Check backend/.env file exists and has correct values');
      }
    }

    console.log('\n3. Checking environment configuration...');

    // Check if .env file exists
    const fs = require('fs');
    const path = require('path');

    const envPath = path.join(__dirname, 'backend', '.env');
    if (fs.existsSync(envPath)) {
      console.log('   ✅ backend/.env file exists');

      const envContent = fs.readFileSync(envPath, 'utf8');

      // Check for required variables
      const requiredVars = [
        'POSTGRES_HOST',
        'POSTGRES_PORT',
        'POSTGRES_DB',
        'NEO4J_URI',
        'REDIS_HOST'
      ];

      const missingVars = requiredVars.filter(varName =>
        !envContent.includes(`${varName}=`)
      );

      if (missingVars.length > 0) {
        console.log('   ⚠️  Missing environment variables:');
        missingVars.forEach(varName => console.log(`      - ${varName}`));
      } else {
        console.log('   ✅ All required environment variables present');
      }

      // Check if OpenAI key is still present
      if (envContent.includes('OPENAI_API_KEY=') && !envContent.includes('# OPENAI_API_KEY=')) {
        console.log('   ⚠️  OpenAI API key still active (should be commented out)');
      }

    } else {
      console.log('   ❌ backend/.env file missing');
      console.log('   🔧 Fix: Copy backend/.env.example to backend/.env');
    }

    console.log('\n4. Checking database connections...');

    // Test database connections
    try {
      const { execSync } = require('child_process');

      // Test PostgreSQL
      try {
        execSync('docker-compose exec -T postgres pg_isready -U education_user -d education_db', { stdio: 'pipe' });
        console.log('   ✅ PostgreSQL is ready');
      } catch (error) {
        console.log('   ❌ PostgreSQL connection failed');
        console.log('   🔧 Fix: Ensure PostgreSQL is running: docker-compose up -d postgres');
      }

      // Test Redis
      try {
        execSync('docker-compose exec -T redis redis-cli ping', { stdio: 'pipe' });
        console.log('   ✅ Redis is ready');
      } catch (error) {
        console.log('   ❌ Redis connection failed');
        console.log('   🔧 Fix: Ensure Redis is running: docker-compose up -d redis');
      }

    } catch (error) {
      console.log('   ⚠️  Could not test database connections (docker-compose may not be available)');
    }

    console.log('\n5. Checking PDF service integration...');

    try {
      const axios = require('axios');
      const response = await axios.get('http://localhost:8000/health', { timeout: 2000 });
      console.log('   ✅ PDF service is healthy');
    } catch (error) {
      console.log('   ⚠️  PDF service not accessible (this may be OK if not fully integrated yet)');
    }

  } catch (error) {
    console.log('❌ Diagnostic script failed:', error.message);
  }
}

runDiagnostics().then(() => {
  console.log('\n📋 Diagnostic Summary:');
  console.log('1. Check the errors above');
  console.log('2. Apply the suggested fixes');
  console.log('3. Try starting the backend again: cd backend && npm run dev');
  console.log('4. If issues persist, check the full error log');
}).catch(console.error);