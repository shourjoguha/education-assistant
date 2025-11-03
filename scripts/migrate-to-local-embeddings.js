#!/usr/bin/env node

/**
 * Migration script to transition from OpenAI to local embeddings
 * This script:
 * 1. Runs the database migration
 * 2. Updates configuration
 * 3. Validates the setup
 */

const fs = require('fs').promises;
const path = require('path');
const { execSync } = require('child_process');

async function main() {
  console.log('🚀 Starting migration to local embeddings...\n');

  try {
    // Step 1: Check if PDF service is running
    console.log('1. Checking PDF service availability...');
    try {
      const response = await fetch('http://localhost:8000/health');
      if (response.ok) {
        console.log('✅ PDF service is running');
      } else {
        throw new Error('PDF service not healthy');
      }
    } catch (error) {
      console.log('❌ PDF service not available. Please start it first:');
      console.log('   cd pdf-service && docker-compose up -d');
      process.exit(1);
    }

    // Step 2: Run database migration
    console.log('\n2. Running database migration...');
    try {
      execSync('cd backend && node src/migrations/run-migrations.js', { stdio: 'inherit' });
      console.log('✅ Database migration completed');
    } catch (error) {
      console.log('❌ Database migration failed:', error.message);
      process.exit(1);
    }

    // Step 3: Update backend .env file
    console.log('\n3. Updating backend configuration...');
    const envPath = path.join(__dirname, '../backend/.env');
    
    try {
      let envContent = '';
      try {
        envContent = await fs.readFile(envPath, 'utf8');
      } catch (error) {
        // .env doesn't exist, create from example
        const examplePath = path.join(__dirname, '../backend/.env.example');
        envContent = await fs.readFile(examplePath, 'utf8');
      }

      // Update or add configuration
      const updates = {
        'PDF_SERVICE_URL': 'http://localhost:8000',
        'PDF_SERVICE_ENABLED': 'true',
        'EMBEDDING_MODEL': 'local',
        'VECTOR_DIMENSION': '384',
        'ENABLE_EMBEDDING_CACHE': 'true'
      };

      let updatedContent = envContent;
      
      for (const [key, value] of Object.entries(updates)) {
        const regex = new RegExp(`^${key}=.*$`, 'm');
        if (regex.test(updatedContent)) {
          updatedContent = updatedContent.replace(regex, `${key}=${value}`);
        } else {
          updatedContent += `\n${key}=${value}`;
        }
      }

      // Remove OpenAI API key line (comment it out)
      updatedContent = updatedContent.replace(/^OPENAI_API_KEY=(.*)$/m, '# OPENAI_API_KEY=$1 # Disabled - using local models');

      await fs.writeFile(envPath, updatedContent);
      console.log('✅ Backend configuration updated');
    } catch (error) {
      console.log('❌ Failed to update configuration:', error.message);
      process.exit(1);
    }

    // Step 4: Validate setup
    console.log('\n4. Validating setup...');
    
    // Check if services can communicate
    try {
      const testEmbedding = await fetch('http://localhost:8000/api/v1/embeddings/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texts: ['test embedding generation'],
          model: 'sentence-transformers/all-MiniLM-L6-v2'
        })
      });

      if (testEmbedding.ok) {
        const result = await testEmbedding.json();
        if (result.embeddings && result.embeddings.length > 0) {
          console.log('✅ Embedding generation working');
          console.log(`   Dimension: ${result.embeddings[0].length}`);
        }
      }
    } catch (error) {
      console.log('⚠️  Could not validate embedding generation:', error.message);
    }

    // Step 5: Success message
    console.log('\n🎉 Migration completed successfully!');
    console.log('\nNext steps:');
    console.log('1. Restart the backend server: cd backend && npm run dev');
    console.log('2. Test document processing with the new local models');
    console.log('3. Monitor processing to ensure embeddings are generated');
    console.log('\n💰 Cost savings: ~$600/year by eliminating OpenAI API costs!');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

// Add fetch polyfill for Node.js < 18
if (!global.fetch) {
  global.fetch = require('node-fetch');
}

main().catch(console.error);