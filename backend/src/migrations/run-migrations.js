#!/usr/bin/env node

/**
 * Migration Runner Script
 * Executes database migrations for the Education Assistant
 * 
 * Usage:
 *   node run-migrations.js                    # Run all pending migrations
 *   node run-migrations.js --dry-run          # Show pending migrations without executing
 *   node run-migrations.js --target 005       # Run up to specific migration
 *   node run-migrations.js --rollback 005     # Rollback specific migration
 *   node run-migrations.js --status           # Show migration status
 *   node run-migrations.js --validate         # Validate migration integrity
 */

const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

// Simple logger
const logger = {
  info: (msg, ...args) => console.log(`[INFO] ${msg}`, ...args),
  error: (msg, ...args) => console.error(`[ERROR] ${msg}`, ...args),
  warn: (msg, ...args) => console.warn(`[WARN] ${msg}`, ...args)
};

// Parse command line arguments
const args = process.argv.slice(2);
const options = {
  dryRun: args.includes('--dry-run'),
  status: args.includes('--status'),
  validate: args.includes('--validate'),
  target: null,
  rollback: null
};

// Get target migration if specified
const targetIndex = args.indexOf('--target');
if (targetIndex !== -1 && args[targetIndex + 1]) {
  options.target = args[targetIndex + 1];
}

// Get rollback migration if specified
const rollbackIndex = args.indexOf('--rollback');
if (rollbackIndex !== -1 && args[rollbackIndex + 1]) {
  options.rollback = args[rollbackIndex + 1];
}

// Database configuration
const dbConfig = {
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'education_assistant',
  user: process.env.POSTGRES_USER || 'postgres',
  password: process.env.POSTGRES_PASSWORD || 'postgres',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

async function main() {
  const pool = new Pool(dbConfig);
  
  try {
    // Test database connection
    logger.info('Connecting to database...');
    await pool.query('SELECT NOW()');
    logger.info('Database connection successful');

    // Import MigrationService
    const MigrationService = require('../services/infrastructure/MigrationService');
    const migrationService = new MigrationService(pool, logger, {});

    // Initialize migration system
    await migrationService.initialize();

    // Handle different commands
    if (options.status) {
      await showStatus(migrationService);
    } else if (options.validate) {
      await validateMigrations(migrationService);
    } else if (options.rollback) {
      await rollbackMigration(migrationService, options.rollback);
    } else {
      await runMigrations(migrationService, options);
    }

    logger.info('Migration operation completed successfully');
    process.exit(0);

  } catch (error) {
    logger.error('Migration operation failed:', error.message);
    if (error.stack) {
      logger.error(error.stack);
    }
    process.exit(1);
  } finally {
    await pool.end();
  }
}

async function showStatus(migrationService) {
  logger.info('Fetching migration status...');
  const status = await migrationService.getStatus();

  console.log('\n=== Migration Status ===');
  console.log(`Total migrations: ${status.total_migrations}`);
  console.log(`Applied: ${status.applied_migrations}`);
  console.log(`Pending: ${status.pending_migrations}`);
  console.log(`Failed: ${status.failed_migrations}`);
  console.log(`Rolled back: ${status.rolled_back_migrations}`);
  
  if (status.last_migration) {
    console.log(`\nLast migration: ${status.last_migration.migration_name}`);
    console.log(`Applied at: ${status.last_migration.applied_at}`);
    console.log(`Status: ${status.last_migration.status}`);
  }
  
  if (status.next_migration) {
    console.log(`\nNext migration: ${status.next_migration}`);
  }

  if (!status.validation.valid) {
    console.log('\n⚠️  Validation Issues:');
    status.validation.issues.forEach(issue => {
      console.log(`  - [${issue.type}] ${issue.migration}: ${issue.message}`);
    });
  } else {
    console.log('\n✓ All migrations validated successfully');
  }

  // Show pending migrations
  if (status.pending_migrations > 0) {
    const pending = await migrationService.getPendingMigrations();
    console.log('\nPending migrations:');
    pending.forEach((migration, index) => {
      console.log(`  ${index + 1}. ${migration.name}`);
    });
  }
}

async function validateMigrations(migrationService) {
  logger.info('Validating migrations...');
  const validation = await migrationService.validateMigrations();

  if (validation.valid) {
    console.log('\n✓ All migrations are valid');
  } else {
    console.log('\n⚠️  Validation failed with the following issues:');
    validation.issues.forEach(issue => {
      console.log(`\n[${issue.type}] ${issue.migration}`);
      console.log(`  ${issue.message}`);
      if (issue.expected && issue.actual) {
        console.log(`  Expected checksum: ${issue.expected}`);
        console.log(`  Actual checksum: ${issue.actual}`);
      }
    });
    process.exit(1);
  }
}

async function rollbackMigration(migrationService, migrationName) {
  logger.info(`Rolling back migration: ${migrationName}`);
  
  console.log('\n⚠️  WARNING: This will rollback the migration and may result in data loss!');
  console.log('Make sure you have a database backup before proceeding.\n');

  // In a real scenario, you might want to add a confirmation prompt here
  // For now, we'll proceed with the rollback

  const result = await migrationService.rollbackMigration(migrationName);
  
  if (result.alreadyRolledBack) {
    console.log(`\n✓ Migration ${migrationName} was already rolled back`);
  } else {
    console.log(`\n✓ Migration ${migrationName} rolled back successfully`);
    console.log(`Execution time: ${result.executionTime}ms`);
  }
}

async function runMigrations(migrationService, options) {
  const pending = await migrationService.getPendingMigrations();

  if (pending.length === 0) {
    console.log('\n✓ No pending migrations found');
    return;
  }

  console.log(`\nFound ${pending.length} pending migration(s):`);
  pending.forEach((migration, index) => {
    console.log(`  ${index + 1}. ${migration.name}`);
  });

  if (options.target) {
    console.log(`\nTarget migration: ${options.target}`);
  }

  if (options.dryRun) {
    console.log('\n[DRY RUN] Migrations will not be executed');
    return;
  }

  console.log('\nExecuting migrations...\n');

  const result = await migrationService.runMigrations({
    target: options.target,
    dryRun: false
  });

  console.log(`\n✓ Successfully executed ${result.migrationsRun.length} migration(s)`);
  
  result.migrationsRun.forEach(migration => {
    console.log(`  ✓ ${migration.migration} (${migration.executionTime}ms)`);
  });
}

// Run the script
main();
