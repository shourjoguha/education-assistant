# Database Migrations

This directory contains SQL migration scripts for the Education Assistant database schema.

## Migration Overview

### Phase 1: Core Refactoring (Migrations 001-004)
- **001_performance_indexes.sql**: Performance optimization indexes
- **002_query_optimization.sql**: Query optimization improvements
- **003_refactored_schema.sql**: Core schema refactoring
- **004_data_transformation.sql**: Data transformation for refactored schema

### Phase 2: Advanced PDF Processing (Migrations 005-008)
- **005_enhanced_pdf_schema.sql**: Enhanced document and chunk tables for PDF processing
- **006_table_storage_schema.sql**: Table extraction and storage
- **007_image_storage_schema.sql**: Image storage with hybrid approach
- **008_entity_structure_schema.sql**: Entity, citation, equation, and layout tables

## Migration Details

### Migration 005: Enhanced PDF Schema
**Purpose**: Update document and chunk tables for advanced PDF features

**Changes**:
- Add support for multiple embedding dimensions (384, 768, 1536)
- Add document structure metadata (sections, headings, reading order)
- Add OCR quality and extraction method tracking
- Create `document_sections` table for hierarchical structure
- Create `document_processing_log` table for detailed tracking
- Add indexes for new query patterns

**Requirements**: PDF.6.1.1, PDF.6.1.2, PDF.6.1.3

### Migration 006: Table Storage Schema
**Purpose**: Implement storage for extracted PDF tables

**Changes**:
- Create `document_tables` table with JSONB data storage
- Create `document_table_cells` table for granular cell access
- Add full-text search on table content
- Implement helper functions for table operations
- Add automatic text conversion triggers

**Key Features**:
- Structured JSONB storage for table data
- Quality scoring and confidence metrics
- Multiple output formats (text, markdown, HTML)
- Context preservation (captions, surrounding text)

**Requirements**: PDF.6.2.1, PDF.6.2.2, PDF.6.2.3

### Migration 007: Image Storage Schema
**Purpose**: Design hybrid image storage strategy

**Changes**:
- Rename and enhance `document_assets` to `document_images`
- Add image processing metadata (dimensions, format, quality)
- Implement hybrid storage (metadata in DB, files on disk)
- Add OCR text extraction for images
- Support for image embeddings (visual search)
- Create `image_processing_log` table
- Create `image_chunk_relationships` table

**Storage Strategy**:
- **Metadata**: Always in database
- **Files**: On filesystem by default
- **Blobs**: Optional for small images (<100KB)
- **Thumbnails**: Can be stored as blobs for quick preview

**Requirements**: PDF.6.3.1, PDF.6.3.2, PDF.6.3.3, PDF.6.3.4

### Migration 008: Entity and Structure Schema
**Purpose**: Add tables for extracted entities, citations, equations, and layout

**Changes**:
- Create `document_entities` table for concepts and terms
- Create `document_citations` table for references
- Create `document_equations` table for mathematical content
- Create `document_layout` table for page structure
- Create `entity_relationships` table for entity connections
- Add search and analysis functions

**Key Features**:
- **Entities**: Concepts, terms, definitions with NLP extraction
- **Citations**: Parsed references with author, year, DOI
- **Equations**: LaTeX/MathML with variable tracking
- **Layout**: Column detection, reading order, region mapping

**Requirements**: PDF.6.4.1, PDF.6.4.2, PDF.6.4.3

## Running Migrations

### Using MigrationService (Recommended)

```javascript
const { MigrationService } = require('./services/infrastructure/MigrationService');

// Run all pending migrations
await MigrationService.runMigrations();

// Run specific migration
await MigrationService.runMigration('005_enhanced_pdf_schema.sql');

// Check migration status
const status = await MigrationService.getMigrationStatus();
```

### Manual Execution

```bash
# Run migration
psql -U postgres -d education_assistant -f backend/src/migrations/005_enhanced_pdf_schema.sql

# Rollback migration
psql -U postgres -d education_assistant -f backend/src/migrations/rollback/005_enhanced_pdf_schema_rollback.sql
```

## Rollback Strategy

Each migration has a corresponding rollback script in the `rollback/` directory. Rollback scripts:
- Drop all new tables
- Remove all new columns
- Drop all new indexes
- Remove all new functions and triggers
- Restore original state

**Important**: Always test rollbacks in a development environment first!

## Migration Dependencies

```
001 → 002 → 003 → 004 (Core refactoring)
                    ↓
005 (Enhanced PDF schema)
 ↓
006 (Table storage)
 ↓
007 (Image storage)
 ↓
008 (Entity & structure)
```

## Testing Migrations

### Pre-Migration Checklist
- [ ] Backup database
- [ ] Review migration SQL
- [ ] Check for conflicts with existing schema
- [ ] Verify rollback script exists
- [ ] Test in development environment

### Post-Migration Verification
- [ ] Check all tables created successfully
- [ ] Verify indexes are built
- [ ] Test new functions
- [ ] Verify triggers are active
- [ ] Run application tests
- [ ] Check query performance

## Common Issues and Solutions

### Issue: Vector extension not available
**Solution**: Ensure pgvector extension is installed
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Issue: Migration already applied
**Solution**: Check migration history table
```sql
SELECT * FROM schema_migrations ORDER BY applied_at DESC;
```

### Issue: Index creation timeout
**Solution**: Create indexes concurrently
```sql
CREATE INDEX CONCURRENTLY idx_name ON table(column);
```

## Performance Considerations

### Index Building
- Large tables may take time to index
- Consider using `CONCURRENTLY` for production
- Monitor disk space during index creation

### Vector Indexes
- IVFFlat indexes require tuning `lists` parameter
- Recommended: `lists = sqrt(row_count)`
- Rebuild indexes after significant data changes

### JSONB Indexes
- GIN indexes on JSONB can be large
- Consider partial indexes for specific queries
- Use `jsonb_path_ops` for simple containment queries

## Monitoring

### Check Migration Status
```sql
SELECT 
    migration_name,
    applied_at,
    execution_time_ms
FROM schema_migrations
ORDER BY applied_at DESC;
```

### Check Table Sizes
```sql
SELECT 
    schemaname,
    tablename,
    pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

### Check Index Usage
```sql
SELECT 
    schemaname,
    tablename,
    indexname,
    idx_scan,
    idx_tup_read,
    idx_tup_fetch
FROM pg_stat_user_indexes
WHERE schemaname = 'public'
ORDER BY idx_scan DESC;
```

## Best Practices

1. **Always backup before migration**
2. **Test in development first**
3. **Run migrations during low-traffic periods**
4. **Monitor application logs during migration**
5. **Keep rollback scripts up to date**
6. **Document any manual steps required**
7. **Version control all migration scripts**
8. **Use transactions where possible**

## Support

For issues or questions about migrations:
1. Check this README
2. Review migration SQL comments
3. Check application logs
4. Consult database documentation
5. Contact development team
