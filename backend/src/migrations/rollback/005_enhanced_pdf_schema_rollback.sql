-- Rollback Migration 005: Enhanced PDF Processing Schema
-- This script reverses all changes made in 005_enhanced_pdf_schema.sql

-- ============================================================================
-- PART 1: Drop new indexes
-- ============================================================================

-- Drop vector indexes for new embedding dimensions
DROP INDEX IF EXISTS idx_chunks_embedding_768;
DROP INDEX IF EXISTS idx_chunks_embedding_384;

-- Drop composite indexes
DROP INDEX IF EXISTS idx_chunks_document_type;
DROP INDEX IF EXISTS idx_chunks_document_page;

-- Drop document type and quality indexes
DROP INDEX IF EXISTS idx_documents_quality;
DROP INDEX IF EXISTS idx_documents_type_classification;

-- Drop OCR and extraction method indexes
DROP INDEX IF EXISTS idx_documents_has_ocr;
DROP INDEX IF EXISTS idx_documents_extraction_method;
DROP INDEX IF EXISTS idx_chunks_requires_ocr;
DROP INDEX IF EXISTS idx_chunks_extraction_method;

-- Drop structure-based indexes
DROP INDEX IF EXISTS idx_chunks_reading_order;
DROP INDEX IF EXISTS idx_chunks_is_code;
DROP INDEX IF EXISTS idx_chunks_is_table;
DROP INDEX IF EXISTS idx_chunks_is_heading;
DROP INDEX IF EXISTS idx_chunks_section_title;

-- Drop embedding model indexes
DROP INDEX IF EXISTS idx_chunks_embedding_version;
DROP INDEX IF EXISTS idx_chunks_embedding_model;

-- Drop processing log indexes
DROP INDEX IF EXISTS idx_processing_log_status;
DROP INDEX IF EXISTS idx_processing_log_stage;
DROP INDEX IF EXISTS idx_processing_log_document;

-- Drop document sections indexes
DROP INDEX IF EXISTS idx_sections_order;
DROP INDEX IF EXISTS idx_sections_level;
DROP INDEX IF EXISTS idx_sections_parent;
DROP INDEX IF EXISTS idx_sections_document;

-- ============================================================================
-- PART 2: Drop new tables
-- ============================================================================

DROP TABLE IF EXISTS document_processing_log;
DROP TABLE IF EXISTS document_sections;

-- ============================================================================
-- PART 3: Remove columns from documents table
-- ============================================================================

ALTER TABLE documents
DROP COLUMN IF EXISTS python_service_version,
DROP COLUMN IF EXISTS processing_time_ms,
DROP COLUMN IF EXISTS quality_score,
DROP COLUMN IF EXISTS document_type,
DROP COLUMN IF EXISTS has_equations,
DROP COLUMN IF EXISTS has_images,
DROP COLUMN IF EXISTS has_tables,
DROP COLUMN IF EXISTS word_count,
DROP COLUMN IF EXISTS page_count,
DROP COLUMN IF EXISTS ocr_language,
DROP COLUMN IF EXISTS has_ocr,
DROP COLUMN IF EXISTS extraction_method;

-- ============================================================================
-- PART 4: Remove columns from document_chunks table
-- ============================================================================

-- Remove OCR and extraction tracking columns
ALTER TABLE document_chunks
DROP COLUMN IF EXISTS requires_ocr,
DROP COLUMN IF EXISTS text_quality_score,
DROP COLUMN IF EXISTS ocr_confidence,
DROP COLUMN IF EXISTS extraction_method;

-- Remove document structure metadata columns
ALTER TABLE document_chunks
DROP COLUMN IF EXISTS reading_order,
DROP COLUMN IF EXISTS is_equation,
DROP COLUMN IF EXISTS is_code,
DROP COLUMN IF EXISTS is_table,
DROP COLUMN IF EXISTS is_heading,
DROP COLUMN IF EXISTS section_level,
DROP COLUMN IF EXISTS section_title;

-- Remove embedding model tracking columns
ALTER TABLE document_chunks
DROP COLUMN IF EXISTS embedding_version,
DROP COLUMN IF EXISTS embedding_model,
DROP COLUMN IF EXISTS embedding_768,
DROP COLUMN IF EXISTS embedding_384;

-- ============================================================================
-- Note: Original embedding column and indexes are preserved
-- ============================================================================
