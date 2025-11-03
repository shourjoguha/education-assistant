-- Rollback Migration 008: Entity and Structure Schema
-- This script reverses all changes made in 008_entity_structure_schema.sql

-- ============================================================================
-- PART 1: Drop triggers
-- ============================================================================

DROP TRIGGER IF EXISTS trigger_update_layout_timestamp ON document_layout;
DROP TRIGGER IF EXISTS trigger_update_equation_timestamp ON document_equations;
DROP TRIGGER IF EXISTS trigger_update_citation_timestamp ON document_citations;
DROP TRIGGER IF EXISTS trigger_update_entity_timestamp ON document_entities;

-- ============================================================================
-- PART 2: Drop functions
-- ============================================================================

DROP FUNCTION IF EXISTS update_entity_timestamp();
DROP FUNCTION IF EXISTS find_documents_by_citation_author(TEXT);
DROP FUNCTION IF EXISTS get_entity_cooccurrences(INTEGER);
DROP FUNCTION IF EXISTS search_entities(TEXT, INTEGER);

-- ============================================================================
-- PART 3: Drop indexes
-- ============================================================================

-- Entity relationship indexes
DROP INDEX IF EXISTS idx_entity_rel_type;
DROP INDEX IF EXISTS idx_entity_rel_target;
DROP INDEX IF EXISTS idx_entity_rel_source;

-- Layout indexes
DROP INDEX IF EXISTS idx_layout_metadata;
DROP INDEX IF EXISTS idx_layout_table_regions;
DROP INDEX IF EXISTS idx_layout_image_regions;
DROP INDEX IF EXISTS idx_layout_text_regions;
DROP INDEX IF EXISTS idx_layout_complex;
DROP INDEX IF EXISTS idx_layout_columns;
DROP INDEX IF EXISTS idx_layout_type;
DROP INDEX IF EXISTS idx_layout_page;
DROP INDEX IF EXISTS idx_layout_document;

-- Equation indexes
DROP INDEX IF EXISTS idx_equations_metadata;
DROP INDEX IF EXISTS idx_equations_variables;
DROP INDEX IF EXISTS idx_equations_text_search;
DROP INDEX IF EXISTS idx_equations_label;
DROP INDEX IF EXISTS idx_equations_image;
DROP INDEX IF EXISTS idx_equations_page;
DROP INDEX IF EXISTS idx_equations_format;
DROP INDEX IF EXISTS idx_equations_type;
DROP INDEX IF EXISTS idx_equations_chunk;
DROP INDEX IF EXISTS idx_equations_document;

-- Citation indexes
DROP INDEX IF EXISTS idx_citations_metadata;
DROP INDEX IF EXISTS idx_citations_authors;
DROP INDEX IF EXISTS idx_citations_text_search;
DROP INDEX IF EXISTS idx_citations_status;
DROP INDEX IF EXISTS idx_citations_page;
DROP INDEX IF EXISTS idx_citations_doi;
DROP INDEX IF EXISTS idx_citations_year;
DROP INDEX IF EXISTS idx_citations_type;
DROP INDEX IF EXISTS idx_citations_chunk;
DROP INDEX IF EXISTS idx_citations_document;

-- Entity indexes
DROP INDEX IF EXISTS idx_entities_metadata;
DROP INDEX IF EXISTS idx_entities_text_search;
DROP INDEX IF EXISTS idx_entities_page;
DROP INDEX IF EXISTS idx_entities_importance;
DROP INDEX IF EXISTS idx_entities_text;
DROP INDEX IF EXISTS idx_entities_category;
DROP INDEX IF EXISTS idx_entities_type;
DROP INDEX IF EXISTS idx_entities_chunk;
DROP INDEX IF EXISTS idx_entities_document;

-- ============================================================================
-- PART 4: Drop tables
-- ============================================================================

DROP TABLE IF EXISTS entity_relationships;
DROP TABLE IF EXISTS document_layout;
DROP TABLE IF EXISTS document_equations;
DROP TABLE IF EXISTS document_citations;
DROP TABLE IF EXISTS document_entities;
