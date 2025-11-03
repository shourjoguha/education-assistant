#!/usr/bin/env node

/**
 * Schema Verification Script
 * Verifies that all Task 13 migrations have been applied correctly
 * 
 * Usage: node verify-schema.js
 */

const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../../.env') });

const dbConfig = {
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'education_assistant',
  user: process.env.POSTGRES_USER || 'postgres',
  password: process.env.POSTGRES_PASSWORD || 'postgres',
};

const EXPECTED_TABLES = [
  'document_sections',
  'document_processing_log',
  'document_tables',
  'document_table_cells',
  'document_images',
  'image_processing_log',
  'image_chunk_relationships',
  'document_entities',
  'document_citations',
  'document_equations',
  'document_layout',
  'entity_relationships'
];

const EXPECTED_COLUMNS = {
  documents: [
    'extraction_method', 'has_ocr', 'ocr_language', 'page_count', 'word_count',
    'has_tables', 'has_images', 'has_equations', 'document_type', 'quality_score',
    'processing_time_ms', 'python_service_version'
  ],
  document_chunks: [
    'embedding_384', 'embedding_768', 'embedding_model', 'embedding_version',
    'section_title', 'section_level', 'is_heading', 'is_table', 'is_code',
    'is_equation', 'reading_order', 'extraction_method', 'ocr_confidence',
    'text_quality_score', 'requires_ocr'
  ]
};

const EXPECTED_FUNCTIONS = [
  'table_data_to_text',
  'get_table_dimensions',
  'search_tables',
  'get_image_storage_path',
  'get_image_aspect_ratio',
  'search_images_by_text',
  'find_similar_images',
  'search_entities',
  'get_entity_cooccurrences',
  'find_documents_by_citation_author'
];

async function verifyTables(pool) {
  console.log('\n=== Verifying Tables ===');
  
  const query = `
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `;
  
  const result = await pool.query(query);
  const existingTables = result.rows.map(row => row.table_name);
  
  let allFound = true;
  for (const table of EXPECTED_TABLES) {
    if (existingTables.includes(table)) {
      console.log(`✓ ${table}`);
    } else {
      console.log(`✗ ${table} - MISSING`);
      allFound = false;
    }
  }
  
  return allFound;
}

async function verifyColumns(pool) {
  console.log('\n=== Verifying Enhanced Columns ===');
  
  let allFound = true;
  
  for (const [tableName, columns] of Object.entries(EXPECTED_COLUMNS)) {
    console.log(`\nTable: ${tableName}`);
    
    const query = `
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = $1
      ORDER BY column_name;
    `;
    
    const result = await pool.query(query, [tableName]);
    const existingColumns = result.rows.map(row => row.column_name);
    
    for (const column of columns) {
      if (existingColumns.includes(column)) {
        console.log(`  ✓ ${column}`);
      } else {
        console.log(`  ✗ ${column} - MISSING`);
        allFound = false;
      }
    }
  }
  
  return allFound;
}

async function verifyIndexes(pool) {
  console.log('\n=== Verifying Key Indexes ===');
  
  const query = `
    SELECT 
      tablename,
      indexname,
      indexdef
    FROM pg_indexes 
    WHERE schemaname = 'public'
    AND (
      indexname LIKE '%embedding%'
      OR indexname LIKE '%entities%'
      OR indexname LIKE '%tables%'
      OR indexname LIKE '%images%'
      OR indexname LIKE '%citations%'
      OR indexname LIKE '%equations%'
      OR indexname LIKE '%layout%'
    )
    ORDER BY tablename, indexname;
  `;
  
  const result = await pool.query(query);
  
  console.log(`Found ${result.rows.length} relevant indexes:`);
  
  const indexesByTable = {};
  for (const row of result.rows) {
    if (!indexesByTable[row.tablename]) {
      indexesByTable[row.tablename] = [];
    }
    indexesByTable[row.tablename].push(row.indexname);
  }
  
  for (const [table, indexes] of Object.entries(indexesByTable)) {
    console.log(`\n${table}:`);
    indexes.forEach(idx => console.log(`  ✓ ${idx}`));
  }
  
  return result.rows.length > 0;
}

async function verifyFunctions(pool) {
  console.log('\n=== Verifying Helper Functions ===');
  
  const query = `
    SELECT routine_name 
    FROM information_schema.routines 
    WHERE routine_schema = 'public'
    AND routine_type = 'FUNCTION'
    ORDER BY routine_name;
  `;
  
  const result = await pool.query(query);
  const existingFunctions = result.rows.map(row => row.routine_name);
  
  let allFound = true;
  for (const func of EXPECTED_FUNCTIONS) {
    if (existingFunctions.includes(func)) {
      console.log(`✓ ${func}()`);
    } else {
      console.log(`✗ ${func}() - MISSING`);
      allFound = false;
    }
  }
  
  return allFound;
}

async function verifyTriggers(pool) {
  console.log('\n=== Verifying Triggers ===');
  
  const query = `
    SELECT 
      trigger_name,
      event_object_table,
      action_statement
    FROM information_schema.triggers 
    WHERE trigger_schema = 'public'
    AND (
      trigger_name LIKE '%update%timestamp%'
      OR trigger_name LIKE '%table_text%'
      OR trigger_name LIKE '%storage_path%'
    )
    ORDER BY event_object_table, trigger_name;
  `;
  
  const result = await pool.query(query);
  
  console.log(`Found ${result.rows.length} relevant triggers:`);
  
  for (const row of result.rows) {
    console.log(`✓ ${row.trigger_name} on ${row.event_object_table}`);
  }
  
  return result.rows.length > 0;
}

async function verifyVectorExtension(pool) {
  console.log('\n=== Verifying pgvector Extension ===');
  
  const query = `
    SELECT extname, extversion 
    FROM pg_extension 
    WHERE extname = 'vector';
  `;
  
  const result = await pool.query(query);
  
  if (result.rows.length > 0) {
    console.log(`✓ pgvector extension installed (version ${result.rows[0].extversion})`);
    return true;
  } else {
    console.log('✗ pgvector extension NOT installed');
    return false;
  }
}

async function getTableSizes(pool) {
  console.log('\n=== Table Sizes ===');
  
  const query = `
    SELECT 
      schemaname,
      tablename,
      pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size,
      pg_total_relation_size(schemaname||'.'||tablename) AS size_bytes
    FROM pg_tables
    WHERE schemaname = 'public'
    AND (
      tablename LIKE 'document%'
      OR tablename LIKE 'image%'
      OR tablename LIKE 'entity%'
    )
    ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC
    LIMIT 20;
  `;
  
  const result = await pool.query(query);
  
  for (const row of result.rows) {
    console.log(`${row.tablename.padEnd(30)} ${row.size}`);
  }
}

async function getMigrationHistory(pool) {
  console.log('\n=== Migration History ===');
  
  const query = `
    SELECT 
      migration_name,
      applied_at,
      status,
      execution_time_ms
    FROM migration_history
    WHERE migration_name LIKE '00%'
    ORDER BY applied_at DESC
    LIMIT 10;
  `;
  
  try {
    const result = await pool.query(query);
    
    if (result.rows.length > 0) {
      console.log('\nRecent migrations:');
      for (const row of result.rows) {
        const status = row.status === 'completed' ? '✓' : '✗';
        console.log(`${status} ${row.migration_name} (${row.execution_time_ms}ms) - ${row.applied_at}`);
      }
    } else {
      console.log('No migration history found');
    }
  } catch (error) {
    console.log('Migration history table not found (run migrations first)');
  }
}

async function main() {
  const pool = new Pool(dbConfig);
  
  try {
    console.log('Connecting to database...');
    await pool.query('SELECT NOW()');
    console.log('✓ Database connection successful\n');
    
    const results = {
      vectorExtension: await verifyVectorExtension(pool),
      tables: await verifyTables(pool),
      columns: await verifyColumns(pool),
      indexes: await verifyIndexes(pool),
      functions: await verifyFunctions(pool),
      triggers: await verifyTriggers(pool)
    };
    
    await getTableSizes(pool);
    await getMigrationHistory(pool);
    
    console.log('\n=== Verification Summary ===');
    console.log(`pgvector Extension: ${results.vectorExtension ? '✓ PASS' : '✗ FAIL'}`);
    console.log(`Tables: ${results.tables ? '✓ PASS' : '✗ FAIL'}`);
    console.log(`Columns: ${results.columns ? '✓ PASS' : '✗ FAIL'}`);
    console.log(`Indexes: ${results.indexes ? '✓ PASS' : '✗ FAIL'}`);
    console.log(`Functions: ${results.functions ? '✓ PASS' : '✗ FAIL'}`);
    console.log(`Triggers: ${results.triggers ? '✓ PASS' : '✗ FAIL'}`);
    
    const allPassed = Object.values(results).every(r => r === true);
    
    if (allPassed) {
      console.log('\n✓ All verifications passed! Schema is ready.');
      process.exit(0);
    } else {
      console.log('\n✗ Some verifications failed. Please run migrations.');
      process.exit(1);
    }
    
  } catch (error) {
    console.error('\n✗ Verification failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
