-- Rollback Migration 006: Table Storage Schema
-- This script reverses all changes made in 006_table_storage_schema.sql

-- ============================================================================
-- PART 1: Drop triggers
-- ============================================================================

DROP TRIGGER IF EXISTS trigger_update_table_text ON document_tables;

-- ============================================================================
-- PART 2: Drop functions
-- ============================================================================

DROP FUNCTION IF EXISTS update_table_text();
DROP FUNCTION IF EXISTS search_tables(TEXT, INTEGER);
DROP FUNCTION IF EXISTS get_table_dimensions(JSONB);
DROP FUNCTION IF EXISTS table_data_to_text(JSONB);

-- ============================================================================
-- PART 3: Drop indexes
-- ============================================================================

-- Cell-level indexes
DROP INDEX IF EXISTS idx_table_cells_value_search;
DROP INDEX IF EXISTS idx_table_cells_header;
DROP INDEX IF EXISTS idx_table_cells_type;
DROP INDEX IF EXISTS idx_table_cells_position;
DROP INDEX IF EXISTS idx_table_cells_table;

-- Table-level indexes
DROP INDEX IF EXISTS idx_tables_metadata;
DROP INDEX IF EXISTS idx_tables_headers;
DROP INDEX IF EXISTS idx_tables_data;
DROP INDEX IF EXISTS idx_tables_text_search;
DROP INDEX IF EXISTS idx_tables_has_header;
DROP INDEX IF EXISTS idx_tables_dimensions;
DROP INDEX IF EXISTS idx_tables_extraction_method;
DROP INDEX IF EXISTS idx_tables_quality;
DROP INDEX IF EXISTS idx_tables_document_page;
DROP INDEX IF EXISTS idx_tables_page;
DROP INDEX IF EXISTS idx_tables_document;

-- ============================================================================
-- PART 4: Drop tables
-- ============================================================================

DROP TABLE IF EXISTS document_table_cells;
DROP TABLE IF EXISTS document_tables;
