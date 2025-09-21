const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const BaseService = require('../base/BaseService');

/**
 * Migration Service
 * Handles database schema migrations and data transformations
 */
class MigrationService extends BaseService {
  constructor(db, logger, config) {
    super(logger, config);
    this.db = db;
    this.migrationsPath = path.join(__dirname, '../../migrations');
    this.rollbackPath = path.join(this.migrationsPath, 'rollback');
  }

  /**
   * Initialize migration system
   */
  async initialize() {
    try {
      await this.ensureMigrationTable();
      this.logger.info('Migration service initialized');
    } catch (error) {
      this.logger.error('Failed to initialize migration service:', error);
      throw error;
    }
  }

  /**
   * Ensure migration history table exists
   */
  async ensureMigrationTable() {
    const createTableSQL = `
      CREATE TABLE IF NOT EXISTS migration_history (
        id SERIAL PRIMARY KEY,
        migration_name VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        rollback_sql TEXT,
        checksum VARCHAR(64),
        execution_time_ms INTEGER,
        status VARCHAR(20) DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'rolled_back'))
      );
      
      CREATE INDEX IF NOT EXISTS idx_migration_history_name ON migration_history(migration_name);
      CREATE INDEX IF NOT EXISTS idx_migration_history_applied_at ON migration_history(applied_at);
    `;

    await this.executeQuery(createTableSQL);
  }

  /**
   * Get list of available migrations
   */
  async getAvailableMigrations() {
    try {
      const files = await fs.readdir(this.migrationsPath);
      const migrations = files
        .filter(file => file.endsWith('.sql') && !file.includes('rollback'))
        .sort()
        .map(file => ({
          name: path.basename(file, '.sql'),
          filename: file,
          path: path.join(this.migrationsPath, file)
        }));

      return migrations;
    } catch (error) {
      this.logger.error('Failed to read migrations directory:', error);
      throw error;
    }
  }

  /**
   * Get list of applied migrations
   */
  async getAppliedMigrations() {
    const query = `
      SELECT migration_name, applied_at, status, execution_time_ms, checksum
      FROM migration_history 
      ORDER BY applied_at ASC
    `;

    const result = await this.executeQuery(query);
    return result.rows || [];
  }

  /**
   * Get pending migrations
   */
  async getPendingMigrations() {
    const available = await this.getAvailableMigrations();
    const applied = await this.getAppliedMigrations();
    const appliedNames = new Set(applied.map(m => m.migration_name));

    return available.filter(migration => !appliedNames.has(migration.name));
  }

  /**
   * Calculate file checksum
   */
  async calculateChecksum(filePath) {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      return crypto.createHash('sha256').update(content).digest('hex');
    } catch (error) {
      this.logger.error(`Failed to calculate checksum for ${filePath}:`, error);
      throw error;
    }
  }

  /**
   * Read migration file content
   */
  async readMigrationFile(filePath) {
    try {
      return await fs.readFile(filePath, 'utf8');
    } catch (error) {
      this.logger.error(`Failed to read migration file ${filePath}:`, error);
      throw error;
    }
  }

  /**
   * Execute SQL query with error handling
   */
  async executeQuery(sql, params = []) {
    const client = await this.db.connect();
    try {
      const result = await client.query(sql, params);
      return result;
    } finally {
      client.release();
    }
  }

  /**
   * Execute migration in transaction
   */
  async executeMigration(migration) {
    const client = await this.db.connect();
    const startTime = Date.now();

    try {
      await client.query('BEGIN');

      // Read migration content
      const migrationSQL = await this.readMigrationFile(migration.path);
      const checksum = await this.calculateChecksum(migration.path);

      this.logger.info(`Executing migration: ${migration.name}`);

      // Execute migration SQL
      await client.query(migrationSQL);

      const executionTime = Date.now() - startTime;

      // Record migration in history
      await client.query(`
        INSERT INTO migration_history (migration_name, checksum, execution_time_ms, status)
        VALUES ($1, $2, $3, 'completed')
        ON CONFLICT (migration_name) 
        DO UPDATE SET 
          applied_at = CURRENT_TIMESTAMP,
          checksum = EXCLUDED.checksum,
          execution_time_ms = EXCLUDED.execution_time_ms,
          status = 'completed'
      `, [migration.name, checksum, executionTime]);

      await client.query('COMMIT');

      this.logger.info(`Migration ${migration.name} completed in ${executionTime}ms`);
      this.emit('migration.completed', { migration: migration.name, executionTime });

      return {
        success: true,
        migration: migration.name,
        executionTime,
        checksum
      };

    } catch (error) {
      await client.query('ROLLBACK');

      const executionTime = Date.now() - startTime;

      // Record failed migration
      try {
        await client.query(`
          INSERT INTO migration_history (migration_name, execution_time_ms, status)
          VALUES ($1, $2, 'failed')
          ON CONFLICT (migration_name) 
          DO UPDATE SET 
            applied_at = CURRENT_TIMESTAMP,
            execution_time_ms = EXCLUDED.execution_time_ms,
            status = 'failed'
        `, [migration.name, executionTime]);
      } catch (recordError) {
        this.logger.error('Failed to record migration failure:', recordError);
      }

      this.logger.error(`Migration ${migration.name} failed:`, error);
      this.emit('migration.failed', { migration: migration.name, error: error.message });

      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Run all pending migrations
   */
  async runMigrations(options = {}) {
    const { dryRun = false, target = null } = options;

    try {
      const pending = await this.getPendingMigrations();

      if (pending.length === 0) {
        this.logger.info('No pending migrations found');
        return { success: true, migrationsRun: [] };
      }

      let migrationsToRun = pending;

      // Filter to target migration if specified
      if (target) {
        const targetIndex = pending.findIndex(m => m.name === target);
        if (targetIndex === -1) {
          throw new Error(`Target migration '${target}' not found in pending migrations`);
        }
        migrationsToRun = pending.slice(0, targetIndex + 1);
      }

      this.logger.info(`Found ${migrationsToRun.length} pending migrations`);

      if (dryRun) {
        this.logger.info('Dry run mode - migrations will not be executed');
        return {
          success: true,
          dryRun: true,
          migrationsToRun: migrationsToRun.map(m => m.name)
        };
      }

      const results = [];

      for (const migration of migrationsToRun) {
        try {
          const result = await this.executeMigration(migration);
          results.push(result);
        } catch (error) {
          // Stop on first failure
          this.logger.error(`Migration sequence stopped due to failure in ${migration.name}`);
          throw error;
        }
      }

      this.logger.info(`Successfully executed ${results.length} migrations`);
      this.emit('migrations.completed', { count: results.length, results });

      return {
        success: true,
        migrationsRun: results
      };

    } catch (error) {
      this.logger.error('Migration execution failed:', error);
      this.emit('migrations.failed', { error: error.message });
      throw error;
    }
  }

  /**
   * Rollback a specific migration
   */
  async rollbackMigration(migrationName) {
    const client = await this.db.connect();
    const startTime = Date.now();

    try {
      // Check if migration was applied
      const applied = await this.getAppliedMigrations();
      const migration = applied.find(m => m.migration_name === migrationName);

      if (!migration) {
        throw new Error(`Migration '${migrationName}' was not found in applied migrations`);
      }

      if (migration.status === 'rolled_back') {
        this.logger.warn(`Migration '${migrationName}' is already rolled back`);
        return { success: true, alreadyRolledBack: true };
      }

      // Look for rollback script
      const rollbackFile = path.join(this.rollbackPath, `${migrationName}_rollback.sql`);
      
      let rollbackSQL;
      try {
        rollbackSQL = await this.readMigrationFile(rollbackFile);
      } catch (error) {
        // Try to get rollback SQL from migration history
        const historyQuery = `
          SELECT rollback_sql FROM migration_history 
          WHERE migration_name = $1 AND rollback_sql IS NOT NULL
        `;
        const historyResult = await client.query(historyQuery, [migrationName]);
        
        if (historyResult.rows.length === 0 || !historyResult.rows[0].rollback_sql) {
          throw new Error(`No rollback script found for migration '${migrationName}'`);
        }
        
        rollbackSQL = historyResult.rows[0].rollback_sql;
      }

      await client.query('BEGIN');

      this.logger.info(`Rolling back migration: ${migrationName}`);

      // Execute rollback SQL
      await client.query(rollbackSQL);

      const executionTime = Date.now() - startTime;

      // Update migration status
      await client.query(`
        UPDATE migration_history 
        SET status = 'rolled_back', execution_time_ms = $2
        WHERE migration_name = $1
      `, [migrationName, executionTime]);

      await client.query('COMMIT');

      this.logger.info(`Migration ${migrationName} rolled back successfully in ${executionTime}ms`);
      this.emit('migration.rolled_back', { migration: migrationName, executionTime });

      return {
        success: true,
        migration: migrationName,
        executionTime
      };

    } catch (error) {
      await client.query('ROLLBACK');
      this.logger.error(`Rollback of ${migrationName} failed:`, error);
      this.emit('migration.rollback_failed', { migration: migrationName, error: error.message });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Validate migration integrity
   */
  async validateMigrations() {
    try {
      const applied = await this.getAppliedMigrations();
      const available = await this.getAvailableMigrations();
      const issues = [];

      // Check for missing migration files
      for (const appliedMigration of applied) {
        const migrationFile = available.find(m => m.name === appliedMigration.migration_name);
        
        if (!migrationFile) {
          issues.push({
            type: 'missing_file',
            migration: appliedMigration.migration_name,
            message: 'Migration file not found'
          });
          continue;
        }

        // Check checksum if available
        if (appliedMigration.checksum) {
          const currentChecksum = await this.calculateChecksum(migrationFile.path);
          if (currentChecksum !== appliedMigration.checksum) {
            issues.push({
              type: 'checksum_mismatch',
              migration: appliedMigration.migration_name,
              message: 'Migration file has been modified since application',
              expected: appliedMigration.checksum,
              actual: currentChecksum
            });
          }
        }
      }

      // Check for out-of-order migrations
      const appliedNames = applied.map(m => m.migration_name).sort();
      const availableNames = available.map(m => m.name).sort();
      
      for (let i = 0; i < appliedNames.length - 1; i++) {
        const currentIndex = availableNames.indexOf(appliedNames[i]);
        const nextIndex = availableNames.indexOf(appliedNames[i + 1]);
        
        if (currentIndex > nextIndex) {
          issues.push({
            type: 'out_of_order',
            migration: appliedNames[i + 1],
            message: 'Migration applied out of order'
          });
        }
      }

      return {
        valid: issues.length === 0,
        issues
      };

    } catch (error) {
      this.logger.error('Migration validation failed:', error);
      throw error;
    }
  }

  /**
   * Get migration status summary
   */
  async getStatus() {
    try {
      const available = await this.getAvailableMigrations();
      const applied = await this.getAppliedMigrations();
      const pending = await this.getPendingMigrations();
      const validation = await this.validateMigrations();

      return {
        total_migrations: available.length,
        applied_migrations: applied.length,
        pending_migrations: pending.length,
        failed_migrations: applied.filter(m => m.status === 'failed').length,
        rolled_back_migrations: applied.filter(m => m.status === 'rolled_back').length,
        validation: validation,
        last_migration: applied.length > 0 ? applied[applied.length - 1] : null,
        next_migration: pending.length > 0 ? pending[0].name : null
      };

    } catch (error) {
      this.logger.error('Failed to get migration status:', error);
      throw error;
    }
  }

  /**
   * Create new migration file template
   */
  async createMigration(name, options = {}) {
    const { type = 'schema', description = '' } = options;
    
    try {
      // Generate migration filename with timestamp
      const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
      const filename = `${timestamp}_${name.toLowerCase().replace(/\s+/g, '_')}.sql`;
      const filePath = path.join(this.migrationsPath, filename);

      // Generate migration template
      const template = this.generateMigrationTemplate(name, type, description);

      await fs.writeFile(filePath, template, 'utf8');

      this.logger.info(`Created migration file: ${filename}`);

      return {
        success: true,
        filename,
        path: filePath
      };

    } catch (error) {
      this.logger.error('Failed to create migration file:', error);
      throw error;
    }
  }

  /**
   * Generate migration template
   */
  generateMigrationTemplate(name, type, description) {
    const timestamp = new Date().toISOString();
    
    return `-- ${name}
-- ${description}
-- Created: ${timestamp}
-- Type: ${type}

-- Migration SQL goes here
-- Example:
-- CREATE TABLE example_table (
--     id SERIAL PRIMARY KEY,
--     name VARCHAR(255) NOT NULL,
--     created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
-- );

-- Create indexes
-- CREATE INDEX IF NOT EXISTS idx_example_table_name ON example_table(name);

-- Insert migration record
INSERT INTO migration_history (migration_name, rollback_sql, checksum) 
VALUES (
    '${path.basename(name, '.sql')}',
    'DROP TABLE IF EXISTS example_table CASCADE;', -- Rollback SQL
    '${name}_v1'
) ON CONFLICT (migration_name) DO NOTHING;
`;
  }
}

module.exports = MigrationService;