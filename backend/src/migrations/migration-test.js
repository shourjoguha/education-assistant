#!/usr/bin/env node

/**
 * Migration Testing Script
 * Tests migration execution and rollback procedures
 */

const { Pool } = require('pg');
const path = require('path');
const fs = require('fs').promises;

// Test database configuration
const testDbConfig = {
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_TEST_DB || 'education_test_db',
  user: process.env.POSTGRES_USER || 'education_user',
  password: process.env.POSTGRES_PASSWORD || 'education_pass',
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

class MigrationTester {
  constructor() {
    this.pool = new Pool(testDbConfig);
    this.testResults = [];
  }

  async initialize() {
    try {
      // Test database connection
      const client = await this.pool.connect();
      console.log('✅ Connected to test database');
      client.release();
    } catch (error) {
      console.error('❌ Failed to connect to test database:', error.message);
      throw error;
    }
  }

  async cleanup() {
    await this.pool.end();
  }

  async executeQuery(sql, params = []) {
    const client = await this.pool.connect();
    try {
      return await client.query(sql, params);
    } finally {
      client.release();
    }
  }

  async createTestDatabase() {
    console.log('🔧 Setting up test database...');
    
    try {
      // Drop existing test tables
      await this.executeQuery(`
        DROP TABLE IF EXISTS analytics CASCADE;
        DROP TABLE IF EXISTS learning_paths CASCADE;
        DROP TABLE IF EXISTS content_topic_mappings CASCADE;
        DROP TABLE IF EXISTS topic_relationships CASCADE;
        DROP TABLE IF EXISTS document_chunks CASCADE;
        DROP TABLE IF EXISTS documents CASCADE;
        DROP TABLE IF EXISTS content_sources CASCADE;
        DROP TABLE IF EXISTS topics CASCADE;
        DROP TABLE IF EXISTS users CASCADE;
        DROP TABLE IF EXISTS migration_history CASCADE;
      `);

      console.log('✅ Test database cleaned');
    } catch (error) {
      console.error('❌ Failed to clean test database:', error.message);
      throw error;
    }
  }

  async testMigration(migrationFile) {
    const migrationName = path.basename(migrationFile, '.sql');
    console.log(`\n🧪 Testing migration: ${migrationName}`);

    try {
      // Read migration content
      const migrationPath = path.join(__dirname, migrationFile);
      const migrationSQL = await fs.readFile(migrationPath, 'utf8');

      // Execute migration
      const startTime = Date.now();
      await this.executeQuery(migrationSQL);
      const executionTime = Date.now() - startTime;

      console.log(`✅ Migration executed successfully in ${executionTime}ms`);

      // Validate migration results
      await this.validateMigrationResults(migrationName);

      this.testResults.push({
        migration: migrationName,
        status: 'success',
        executionTime,
        timestamp: new Date()
      });

    } catch (error) {
      console.error(`❌ Migration failed: ${error.message}`);
      this.testResults.push({
        migration: migrationName,
        status: 'failed',
        error: error.message,
        timestamp: new Date()
      });
      throw error;
    }
  }

  async validateMigrationResults(migrationName) {
    console.log(`🔍 Validating migration results for ${migrationName}...`);

    try {
      // Check if migration_history table exists and has records
      const historyResult = await this.executeQuery(`
        SELECT COUNT(*) as count FROM information_schema.tables 
        WHERE table_name = 'migration_history'
      `);

      if (historyResult.rows[0].count > 0) {
        const migrationRecord = await this.executeQuery(`
          SELECT * FROM migration_history WHERE migration_name = $1
        `, [migrationName]);

        if (migrationRecord.rows.length > 0) {
          console.log('✅ Migration recorded in history');
        }
      }

      // Validate specific migration results
      if (migrationName.includes('003_refactored_schema')) {
        await this.validateSchemaStructure();
      } else if (migrationName.includes('004_data_transformation')) {
        await this.validateDataTransformation();
      }

    } catch (error) {
      console.error(`❌ Validation failed: ${error.message}`);
      throw error;
    }
  }

  async validateSchemaStructure() {
    console.log('🔍 Validating schema structure...');

    const expectedTables = [
      'users', 'topics', 'content_sources', 'documents', 'document_chunks',
      'topic_relationships', 'content_topic_mappings', 'learning_paths', 'analytics'
    ];

    for (const tableName of expectedTables) {
      const result = await this.executeQuery(`
        SELECT COUNT(*) as count FROM information_schema.tables 
        WHERE table_name = $1
      `, [tableName]);

      if (result.rows[0].count === 0) {
        throw new Error(`Expected table '${tableName}' not found`);
      }
    }

    // Check for required indexes
    const indexResult = await this.executeQuery(`
      SELECT indexname FROM pg_indexes 
      WHERE tablename IN ('users', 'topics', 'content_sources', 'documents')
    `);

    if (indexResult.rows.length < 10) {
      console.warn('⚠️  Fewer indexes found than expected');
    }

    // Check for required extensions
    const extensionResult = await this.executeQuery(`
      SELECT extname FROM pg_extension 
      WHERE extname IN ('pg_trgm', 'vector', 'uuid-ossp')
    `);

    const extensions = extensionResult.rows.map(row => row.extname);
    const requiredExtensions = ['pg_trgm', 'vector', 'uuid-ossp'];
    
    for (const ext of requiredExtensions) {
      if (!extensions.includes(ext)) {
        console.warn(`⚠️  Extension '${ext}' not found`);
      }
    }

    console.log('✅ Schema structure validation passed');
  }

  async validateDataTransformation() {
    console.log('🔍 Validating data transformation...');

    // Check if sample data was created
    const userCount = await this.executeQuery('SELECT COUNT(*) as count FROM users');
    const topicCount = await this.executeQuery('SELECT COUNT(*) as count FROM topics');
    const learningPathCount = await this.executeQuery('SELECT COUNT(*) as count FROM learning_paths');
    const analyticsCount = await this.executeQuery('SELECT COUNT(*) as count FROM analytics');

    console.log(`📊 Data counts after transformation:`);
    console.log(`   Users: ${userCount.rows[0].count}`);
    console.log(`   Topics: ${topicCount.rows[0].count}`);
    console.log(`   Learning Paths: ${learningPathCount.rows[0].count}`);
    console.log(`   Analytics Events: ${analyticsCount.rows[0].count}`);

    // Validate JSONB fields are properly structured
    if (userCount.rows[0].count > 0) {
      const userSample = await this.executeQuery(`
        SELECT preferences, learning_goals, skill_levels 
        FROM users 
        WHERE preferences IS NOT NULL 
        LIMIT 1
      `);

      if (userSample.rows.length > 0) {
        const user = userSample.rows[0];
        
        if (typeof user.preferences !== 'object') {
          throw new Error('User preferences not properly structured as JSONB');
        }
        
        if (!Array.isArray(user.learning_goals)) {
          throw new Error('User learning_goals not properly structured as JSONB array');
        }
      }
    }

    console.log('✅ Data transformation validation passed');
  }

  async testRollback(migrationName) {
    console.log(`\n🔄 Testing rollback for: ${migrationName}`);

    try {
      const rollbackFile = path.join(__dirname, 'rollback', `${migrationName}_rollback.sql`);
      
      // Check if rollback file exists
      try {
        await fs.access(rollbackFile);
      } catch (error) {
        console.log(`⚠️  No rollback file found for ${migrationName}`);
        return;
      }

      // Read and execute rollback
      const rollbackSQL = await fs.readFile(rollbackFile, 'utf8');
      const startTime = Date.now();
      await this.executeQuery(rollbackSQL);
      const executionTime = Date.now() - startTime;

      console.log(`✅ Rollback executed successfully in ${executionTime}ms`);

      // Validate rollback results
      await this.validateRollbackResults(migrationName);

    } catch (error) {
      console.error(`❌ Rollback failed: ${error.message}`);
      throw error;
    }
  }

  async validateRollbackResults(migrationName) {
    console.log(`🔍 Validating rollback results for ${migrationName}...`);

    if (migrationName.includes('003_refactored_schema')) {
      // Check that tables were dropped
      const tableResult = await this.executeQuery(`
        SELECT COUNT(*) as count FROM information_schema.tables 
        WHERE table_name IN ('users', 'topics', 'content_sources', 'documents')
      `);

      if (tableResult.rows[0].count > 0) {
        console.warn('⚠️  Some tables still exist after rollback');
      } else {
        console.log('✅ All tables properly removed');
      }
    }

    console.log('✅ Rollback validation passed');
  }

  async runPerformanceTest() {
    console.log('\n⚡ Running performance tests...');

    try {
      // Test large data insertion
      const startTime = Date.now();
      
      // Insert test data
      await this.executeQuery(`
        INSERT INTO topics (name, slug, category, difficulty_level, description)
        SELECT 
          'Test Topic ' || generate_series,
          'test-topic-' || generate_series,
          'programming',
          (generate_series % 5) + 1,
          'Test description for topic ' || generate_series
        FROM generate_series(1, 1000);
      `);

      const insertTime = Date.now() - startTime;
      console.log(`✅ Inserted 1000 test topics in ${insertTime}ms`);

      // Test query performance
      const queryStartTime = Date.now();
      await this.executeQuery(`
        SELECT t.*, COUNT(tr.id) as relationship_count
        FROM topics t
        LEFT JOIN topic_relationships tr ON t.id = tr.source_topic_id
        WHERE t.category = 'programming'
        GROUP BY t.id
        ORDER BY t.name
        LIMIT 100;
      `);
      const queryTime = Date.now() - queryStartTime;
      console.log(`✅ Complex query executed in ${queryTime}ms`);

      // Test text search performance
      const searchStartTime = Date.now();
      await this.executeQuery(`
        SELECT * FROM topics 
        WHERE name % 'Test Topic'
        ORDER BY similarity(name, 'Test Topic') DESC
        LIMIT 20;
      `);
      const searchTime = Date.now() - searchStartTime;
      console.log(`✅ Text search query executed in ${searchTime}ms`);

    } catch (error) {
      console.error(`❌ Performance test failed: ${error.message}`);
      throw error;
    }
  }

  async generateReport() {
    console.log('\n📊 Migration Test Report');
    console.log('========================');

    const successCount = this.testResults.filter(r => r.status === 'success').length;
    const failureCount = this.testResults.filter(r => r.status === 'failed').length;

    console.log(`Total migrations tested: ${this.testResults.length}`);
    console.log(`Successful: ${successCount}`);
    console.log(`Failed: ${failureCount}`);

    if (this.testResults.length > 0) {
      const avgExecutionTime = this.testResults
        .filter(r => r.executionTime)
        .reduce((sum, r) => sum + r.executionTime, 0) / successCount;
      
      console.log(`Average execution time: ${Math.round(avgExecutionTime)}ms`);
    }

    console.log('\nDetailed Results:');
    this.testResults.forEach(result => {
      const status = result.status === 'success' ? '✅' : '❌';
      const time = result.executionTime ? ` (${result.executionTime}ms)` : '';
      console.log(`  ${status} ${result.migration}${time}`);
      
      if (result.error) {
        console.log(`      Error: ${result.error}`);
      }
    });
  }
}

// Main test execution
async function runTests() {
  const tester = new MigrationTester();

  try {
    console.log('🚀 Starting Migration Tests');
    console.log('===========================');

    await tester.initialize();
    await tester.createTestDatabase();

    // Test migrations in order
    const migrations = [
      '003_refactored_schema.sql',
      '004_data_transformation.sql'
    ];

    for (const migration of migrations) {
      await tester.testMigration(migration);
    }

    // Test rollbacks in reverse order
    for (const migration of migrations.reverse()) {
      const migrationName = path.basename(migration, '.sql');
      await tester.testRollback(migrationName);
    }

    // Re-run migrations for performance test
    await tester.createTestDatabase();
    for (const migration of migrations.reverse()) {
      await tester.testMigration(migration);
    }

    await tester.runPerformanceTest();
    await tester.generateReport();

    console.log('\n🎉 All tests completed successfully!');

  } catch (error) {
    console.error('\n💥 Test suite failed:', error.message);
    process.exit(1);
  } finally {
    await tester.cleanup();
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = MigrationTester;