/**
 * Base Repository Class
 * Provides consistent CRUD operations and caching for all repositories
 */
class BaseRepository {
  constructor(database, cache, logger) {
    this.db = database;
    this.cache = cache;
    this.logger = logger;
    this.tableName = this.getTableName();
    this.cachePrefix = this.getCachePrefix();
    this.cacheTtl = this.getCacheTtl();
  }

  /**
   * Override in derived classes to specify table name
   */
  getTableName() {
    throw new Error('getTableName() must be implemented in derived class');
  }

  /**
   * Override in derived classes to specify cache prefix
   */
  getCachePrefix() {
    return `${this.tableName}:`;
  }

  /**
   * Override in derived classes to specify cache TTL
   */
  getCacheTtl() {
    return 3600; // 1 hour default
  }

  /**
   * Find record by ID with caching
   */
  async findById(id, options = {}) {
    const { useCache = true, fields = '*' } = options;
    const cacheKey = `${this.cachePrefix}id:${id}`;

    try {
      // Try cache first
      if (useCache) {
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          this.logger.debug(`Cache hit for ${this.tableName} ID: ${id}`);
          return cached;
        }
      }

      // Query database
      const query = `SELECT ${fields} FROM ${this.tableName} WHERE id = $1`;
      const result = await this.executeQuery(query, [id]);
      
      const record = result.length > 0 ? result[0] : null;
      
      // Cache the result
      if (record && useCache) {
        await this.setCache(cacheKey, record, this.cacheTtl);
      }
      
      return record;
      
    } catch (error) {
      this.logger.error(`Error finding ${this.tableName} by ID ${id}:`, error);
      throw this.wrapDatabaseError(error, 'findById', { id });
    }
  }

  /**
   * Find records by criteria
   */
  async findBy(criteria = {}, options = {}) {
    const {
      fields = '*',
      orderBy = 'id',
      orderDirection = 'ASC',
      limit = null,
      offset = 0,
      useCache = false
    } = options;

    try {
      const { whereClause, values } = this.buildWhereClause(criteria);
      
      let query = `SELECT ${fields} FROM ${this.tableName}`;
      if (whereClause) {
        query += ` WHERE ${whereClause}`;
      }
      
      query += ` ORDER BY ${orderBy} ${orderDirection}`;
      
      if (limit) {
        query += ` LIMIT ${limit}`;
      }
      
      if (offset > 0) {
        query += ` OFFSET ${offset}`;
      }

      // Check cache for complex queries if enabled
      let cacheKey = null;
      if (useCache) {
        cacheKey = this.generateCacheKey('findBy', { criteria, options });
        const cached = await this.getFromCache(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const result = await this.executeQuery(query, values);
      
      // Cache result if enabled
      if (useCache && cacheKey) {
        await this.setCache(cacheKey, result, this.cacheTtl);
      }
      
      return result;
      
    } catch (error) {
      this.logger.error(`Error finding ${this.tableName} by criteria:`, error);
      throw this.wrapDatabaseError(error, 'findBy', { criteria, options });
    }
  }

  /**
   * Find all records with pagination
   */
  async findAll(options = {}) {
    const {
      page = 1,
      limit = 20,
      orderBy = 'id',
      orderDirection = 'ASC',
      fields = '*',
      useCache = false
    } = options;

    const offset = (page - 1) * limit;
    
    try {
      // Get total count
      const countQuery = `SELECT COUNT(*) as total FROM ${this.tableName}`;
      const countResult = await this.executeQuery(countQuery);
      const totalCount = parseInt(countResult[0].total);

      // Get records
      const records = await this.findBy({}, {
        fields,
        orderBy,
        orderDirection,
        limit,
        offset,
        useCache
      });

      return {
        data: records,
        pagination: {
          page,
          limit,
          totalCount,
          totalPages: Math.ceil(totalCount / limit),
          hasNext: page * limit < totalCount,
          hasPrev: page > 1
        }
      };
      
    } catch (error) {
      this.logger.error(`Error finding all ${this.tableName}:`, error);
      throw this.wrapDatabaseError(error, 'findAll', { options });
    }
  }

  /**
   * Create new record
   */
  async create(data, options = {}) {
    const { returning = '*' } = options;
    
    try {
      const { fields, placeholders, values } = this.buildInsertClause(data);
      
      const query = `
        INSERT INTO ${this.tableName} (${fields})
        VALUES (${placeholders})
        RETURNING ${returning}
      `;
      
      const result = await this.executeQuery(query, values);
      const created = result[0];
      
      // Invalidate related cache
      await this.invalidateCache(created.id);
      
      this.logger.debug(`Created ${this.tableName} with ID: ${created.id}`);
      
      return created;
      
    } catch (error) {
      this.logger.error(`Error creating ${this.tableName}:`, error);
      throw this.wrapDatabaseError(error, 'create', { data });
    }
  }

  /**
   * Update record by ID
   */
  async update(id, data, options = {}) {
    const { returning = '*' } = options;
    
    try {
      const { setClause, values } = this.buildUpdateClause(data);
      values.push(id);
      
      const query = `
        UPDATE ${this.tableName}
        SET ${setClause}, updated_at = CURRENT_TIMESTAMP
        WHERE id = $${values.length}
        RETURNING ${returning}
      `;
      
      const result = await this.executeQuery(query, values);
      
      if (result.length === 0) {
        const NotFoundError = require('../../utils/errors/NotFoundError');
        throw new NotFoundError(this.tableName, id);
      }
      
      const updated = result[0];
      
      // Invalidate cache
      await this.invalidateCache(id);
      
      this.logger.debug(`Updated ${this.tableName} with ID: ${id}`);
      
      return updated;
      
    } catch (error) {
      this.logger.error(`Error updating ${this.tableName} ID ${id}:`, error);
      throw this.wrapDatabaseError(error, 'update', { id, data });
    }
  }

  /**
   * Delete record by ID
   */
  async delete(id, options = {}) {
    const { soft = false } = options;
    
    try {
      let query;
      let values = [id];
      
      if (soft) {
        query = `
          UPDATE ${this.tableName}
          SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1 AND deleted_at IS NULL
          RETURNING id
        `;
      } else {
        query = `DELETE FROM ${this.tableName} WHERE id = $1 RETURNING id`;
      }
      
      const result = await this.executeQuery(query, values);
      
      if (result.length === 0) {
        const NotFoundError = require('../../utils/errors/NotFoundError');
        throw new NotFoundError(this.tableName, id);
      }
      
      // Invalidate cache
      await this.invalidateCache(id);
      
      this.logger.debug(`${soft ? 'Soft deleted' : 'Deleted'} ${this.tableName} with ID: ${id}`);
      
      return { id, deleted: true, soft };
      
    } catch (error) {
      this.logger.error(`Error deleting ${this.tableName} ID ${id}:`, error);
      throw this.wrapDatabaseError(error, 'delete', { id, options });
    }
  }

  /**
   * Execute query within transaction
   */
  async transaction(callback) {
    const client = await this.db.connect();
    
    try {
      await client.query('BEGIN');
      
      // Create transaction context
      const txContext = {
        query: (text, params) => client.query(text, params),
        executeQuery: (text, params) => this.executeQueryWithClient(client, text, params)
      };
      
      const result = await callback(txContext);
      
      await client.query('COMMIT');
      return result;
      
    } catch (error) {
      await client.query('ROLLBACK');
      this.logger.error(`Transaction failed for ${this.tableName}:`, error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Execute raw query with performance monitoring
   */
  async executeQuery(query, params = []) {
    const startTime = Date.now();
    const queryId = this.generateQueryId();
    
    try {
      this.logger.debug(`Executing query ${queryId}:`, { query, params });
      
      const client = await this.db.connect();
      try {
        const result = await client.query(query, params);
        const duration = Date.now() - startTime;
        
        // Log performance metrics
        this.logQueryPerformance(queryId, query, params, duration, result.rows.length);
        
        return result.rows;
      } finally {
        client.release();
      }
    } catch (error) {
      const duration = Date.now() - startTime;
      this.logger.error(`Database query error ${queryId}:`, { 
        query, 
        params, 
        duration,
        error: error.message 
      });
      throw error;
    }
  }

  /**
   * Execute query with existing client (for transactions)
   */
  async executeQueryWithClient(client, query, params = []) {
    try {
      const result = await client.query(query, params);
      return result.rows;
    } catch (error) {
      this.logger.error('Database query error (transaction):', { query, params, error: error.message });
      throw error;
    }
  }

  /**
   * Build WHERE clause from criteria object
   */
  buildWhereClause(criteria) {
    const conditions = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(criteria)) {
      if (value === null) {
        conditions.push(`${key} IS NULL`);
      } else if (Array.isArray(value)) {
        const placeholders = value.map(() => `$${paramIndex++}`).join(', ');
        conditions.push(`${key} IN (${placeholders})`);
        values.push(...value);
      } else if (typeof value === 'object' && value.operator) {
        conditions.push(`${key} ${value.operator} $${paramIndex++}`);
        values.push(value.value);
      } else {
        conditions.push(`${key} = $${paramIndex++}`);
        values.push(value);
      }
    }

    return {
      whereClause: conditions.length > 0 ? conditions.join(' AND ') : null,
      values
    };
  }

  /**
   * Build INSERT clause from data object
   */
  buildInsertClause(data) {
    const fields = Object.keys(data).join(', ');
    const placeholders = Object.keys(data).map((_, index) => `$${index + 1}`).join(', ');
    const values = Object.values(data);

    return { fields, placeholders, values };
  }

  /**
   * Build UPDATE SET clause from data object
   */
  buildUpdateClause(data) {
    const setClauses = [];
    const values = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      setClauses.push(`${key} = $${paramIndex++}`);
      values.push(value);
    }

    return {
      setClause: setClauses.join(', '),
      values
    };
  }

  /**
   * Generate cache key
   */
  generateCacheKey(operation, params = {}) {
    const paramsStr = JSON.stringify(params);
    const hash = require('crypto').createHash('md5').update(paramsStr).digest('hex');
    return `${this.cachePrefix}${operation}:${hash}`;
  }

  /**
   * Get data from cache
   */
  async getFromCache(key) {
    try {
      const cached = await this.cache.get(key);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      this.logger.warn(`Cache get error for key ${key}:`, error);
      return null;
    }
  }

  /**
   * Set data in cache
   */
  async setCache(key, data, ttl = null) {
    try {
      await this.cache.set(key, JSON.stringify(data), ttl || this.cacheTtl);
    } catch (error) {
      this.logger.warn(`Cache set error for key ${key}:`, error);
    }
  }

  /**
   * Invalidate cache for record
   */
  async invalidateCache(id) {
    try {
      const patterns = [
        `${this.cachePrefix}id:${id}`,
        `${this.cachePrefix}findBy:*`,
        `${this.cachePrefix}findAll:*`
      ];
      
      for (const pattern of patterns) {
        await this.cache.del(pattern);
      }
    } catch (error) {
      this.logger.warn(`Cache invalidation error for ${this.tableName} ID ${id}:`, error);
    }
  }

  /**
   * Wrap database errors with context
   */
  wrapDatabaseError(error, operation, context = {}) {
    const DatabaseError = require('../../utils/errors/DatabaseError');
    
    return new DatabaseError(
      `Database operation failed: ${operation}`,
      error,
      {
        table: this.tableName,
        operation,
        ...context
      }
    );
  }

  /**
   * Generate unique query ID for tracking
   */
  generateQueryId() {
    return `${this.tableName}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Log query performance metrics
   */
  logQueryPerformance(queryId, query, params, duration, rowCount) {
    const logLevel = duration > 1000 ? 'warn' : 'debug';
    
    this.logger[logLevel](`Query performance ${queryId}:`, {
      table: this.tableName,
      duration: `${duration}ms`,
      rowCount,
      query: query.substring(0, 100) + (query.length > 100 ? '...' : ''),
      paramCount: params.length
    });

    // Log slow queries separately for monitoring
    if (duration > 1000) {
      this.logger.warn(`Slow query detected in ${this.tableName}:`, {
        queryId,
        duration: `${duration}ms`,
        query,
        params
      });
    }
  }

  /**
   * Query builder for complex operations
   */
  createQueryBuilder() {
    return new QueryBuilder(this.tableName);
  }

  /**
   * Batch operations for better performance
   */
  async batchInsert(records, options = {}) {
    const { batchSize = 100, returning = 'id' } = options;
    
    if (!records || records.length === 0) {
      return [];
    }

    const results = [];
    
    try {
      // Process in batches
      for (let i = 0; i < records.length; i += batchSize) {
        const batch = records.slice(i, i + batchSize);
        
        await this.transaction(async (tx) => {
          for (const record of batch) {
            const result = await this.createWithTransaction(tx, record, { returning });
            results.push(result);
          }
        });
      }
      
      this.logger.debug(`Batch inserted ${records.length} records into ${this.tableName}`);
      return results;
      
    } catch (error) {
      this.logger.error(`Batch insert failed for ${this.tableName}:`, error);
      throw this.wrapDatabaseError(error, 'batchInsert', { recordCount: records.length });
    }
  }

  /**
   * Create record within transaction
   */
  async createWithTransaction(tx, data, options = {}) {
    const { returning = '*' } = options;
    
    const { fields, placeholders, values } = this.buildInsertClause(data);
    
    const query = `
      INSERT INTO ${this.tableName} (${fields})
      VALUES (${placeholders})
      RETURNING ${returning}
    `;
    
    const result = await tx.executeQuery(query, values);
    return result[0];
  }

  /**
   * Bulk update operations
   */
  async batchUpdate(updates, options = {}) {
    const { batchSize = 50 } = options;
    
    if (!updates || updates.length === 0) {
      return [];
    }

    const results = [];
    
    try {
      await this.transaction(async (tx) => {
        for (let i = 0; i < updates.length; i += batchSize) {
          const batch = updates.slice(i, i + batchSize);
          
          for (const { id, data } of batch) {
            const result = await this.updateWithTransaction(tx, id, data);
            results.push(result);
          }
        }
      });
      
      // Invalidate cache for all updated records
      for (const { id } of updates) {
        await this.invalidateCache(id);
      }
      
      this.logger.debug(`Batch updated ${updates.length} records in ${this.tableName}`);
      return results;
      
    } catch (error) {
      this.logger.error(`Batch update failed for ${this.tableName}:`, error);
      throw this.wrapDatabaseError(error, 'batchUpdate', { updateCount: updates.length });
    }
  }

  /**
   * Update record within transaction
   */
  async updateWithTransaction(tx, id, data, options = {}) {
    const { returning = '*' } = options;
    
    const { setClause, values } = this.buildUpdateClause(data);
    values.push(id);
    
    const query = `
      UPDATE ${this.tableName}
      SET ${setClause}, updated_at = CURRENT_TIMESTAMP
      WHERE id = $${values.length}
      RETURNING ${returning}
    `;
    
    const result = await tx.executeQuery(query, values);
    
    if (result.length === 0) {
      const NotFoundError = require('../../utils/errors/NotFoundError');
      throw new NotFoundError(this.tableName, id);
    }
    
    return result[0];
  }

  /**
   * Advanced cache invalidation with patterns
   */
  async invalidateCachePattern(pattern) {
    try {
      // For Redis pattern matching
      const keys = await this.cache.keys(`${this.cachePrefix}${pattern}`);
      if (keys.length > 0) {
        await this.cache.del(keys);
        this.logger.debug(`Invalidated ${keys.length} cache keys for pattern: ${pattern}`);
      }
    } catch (error) {
      this.logger.warn(`Cache pattern invalidation error for ${pattern}:`, error);
    }
  }

  /**
   * Get repository health status
   */
  async getHealthStatus() {
    try {
      const startTime = Date.now();
      await this.executeQuery('SELECT 1');
      const responseTime = Date.now() - startTime;
      
      return {
        status: 'healthy',
        table: this.tableName,
        responseTime: `${responseTime}ms`,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        table: this.tableName,
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }
}

/**
 * Query Builder for complex database operations
 */
class QueryBuilder {
  constructor(tableName) {
    this.tableName = tableName;
    this.selectFields = ['*'];
    this.whereConditions = [];
    this.joinClauses = [];
    this.orderByClauses = [];
    this.limitValue = null;
    this.offsetValue = null;
    this.parameters = [];
    this.parameterIndex = 1;
  }

  select(fields) {
    this.selectFields = Array.isArray(fields) ? fields : [fields];
    return this;
  }

  where(field, operator, value) {
    if (arguments.length === 2) {
      value = operator;
      operator = '=';
    }
    
    this.whereConditions.push(`${field} ${operator} $${this.parameterIndex++}`);
    this.parameters.push(value);
    return this;
  }

  whereIn(field, values) {
    if (!Array.isArray(values) || values.length === 0) {
      return this;
    }
    
    const placeholders = values.map(() => `$${this.parameterIndex++}`).join(', ');
    this.whereConditions.push(`${field} IN (${placeholders})`);
    this.parameters.push(...values);
    return this;
  }

  whereNull(field) {
    this.whereConditions.push(`${field} IS NULL`);
    return this;
  }

  whereNotNull(field) {
    this.whereConditions.push(`${field} IS NOT NULL`);
    return this;
  }

  join(table, condition) {
    this.joinClauses.push(`JOIN ${table} ON ${condition}`);
    return this;
  }

  leftJoin(table, condition) {
    this.joinClauses.push(`LEFT JOIN ${table} ON ${condition}`);
    return this;
  }

  orderBy(field, direction = 'ASC') {
    this.orderByClauses.push(`${field} ${direction.toUpperCase()}`);
    return this;
  }

  limit(count) {
    this.limitValue = count;
    return this;
  }

  offset(count) {
    this.offsetValue = count;
    return this;
  }

  build() {
    let query = `SELECT ${this.selectFields.join(', ')} FROM ${this.tableName}`;
    
    if (this.joinClauses.length > 0) {
      query += ` ${this.joinClauses.join(' ')}`;
    }
    
    if (this.whereConditions.length > 0) {
      query += ` WHERE ${this.whereConditions.join(' AND ')}`;
    }
    
    if (this.orderByClauses.length > 0) {
      query += ` ORDER BY ${this.orderByClauses.join(', ')}`;
    }
    
    if (this.limitValue !== null) {
      query += ` LIMIT ${this.limitValue}`;
    }
    
    if (this.offsetValue !== null) {
      query += ` OFFSET ${this.offsetValue}`;
    }
    
    return {
      query,
      parameters: this.parameters
    };
  }
}

module.exports = BaseRepository;