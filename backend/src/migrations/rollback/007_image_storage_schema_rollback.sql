-- Rollback Migration 007: Image Storage Schema
-- This script reverses all changes made in 007_image_storage_schema.sql

-- ============================================================================
-- PART 1: Drop triggers
-- ============================================================================

DROP TRIGGER IF EXISTS trigger_set_image_storage_path ON document_images;
DROP TRIGGER IF EXISTS trigger_update_image_timestamp ON document_images;

-- ============================================================================
-- PART 2: Drop functions
-- ============================================================================

DROP FUNCTION IF EXISTS set_image_storage_path();
DROP FUNCTION IF EXISTS update_image_timestamp();
DROP FUNCTION IF EXISTS find_similar_images(vector(512), FLOAT, INTEGER);
DROP FUNCTION IF EXISTS search_images_by_text(TEXT, INTEGER);
DROP FUNCTION IF EXISTS get_image_aspect_ratio(INTEGER, INTEGER);
DROP FUNCTION IF EXISTS get_image_storage_path(INTEGER, INTEGER, VARCHAR);

-- ============================================================================
-- PART 3: Drop indexes
-- ============================================================================

-- Image-chunk relationship indexes
DROP INDEX IF EXISTS idx_image_chunk_type;
DROP INDEX IF EXISTS idx_image_chunk_chunk;
DROP INDEX IF EXISTS idx_image_chunk_image;

-- Image processing log indexes
DROP INDEX IF EXISTS idx_image_processing_status;
DROP INDEX IF EXISTS idx_image_processing_stage;
DROP INDEX IF EXISTS idx_image_processing_image;

-- Image table indexes
DROP INDEX IF EXISTS idx_images_document_type;
DROP INDEX IF EXISTS idx_images_document_page;
DROP INDEX IF EXISTS idx_images_embedding;
DROP INDEX IF EXISTS idx_images_storage_type;
DROP INDEX IF EXISTS idx_images_has_text;
DROP INDEX IF EXISTS idx_images_ocr_search;
DROP INDEX IF EXISTS idx_images_format;
DROP INDEX IF EXISTS idx_images_dimensions;
DROP INDEX IF EXISTS idx_images_is_chart;
DROP INDEX IF EXISTS idx_images_is_diagram;
DROP INDEX IF EXISTS idx_images_is_photo;
DROP INDEX IF EXISTS idx_images_quality;
DROP INDEX IF EXISTS idx_images_extraction_method;
DROP INDEX IF EXISTS idx_images_status;
DROP INDEX IF EXISTS idx_images_type;
DROP INDEX IF EXISTS idx_images_hash;
DROP INDEX IF EXISTS idx_images_page;
DROP INDEX IF EXISTS idx_images_document;

-- ============================================================================
-- PART 4: Drop tables
-- ============================================================================

DROP TABLE IF EXISTS image_chunk_relationships;
DROP TABLE IF EXISTS image_processing_log;

-- ============================================================================
-- PART 5: Revert document_images table changes
-- ============================================================================

-- Remove new columns
ALTER TABLE document_images
DROP COLUMN IF EXISTS updated_at,
DROP COLUMN IF EXISTS embedding_model,
DROP COLUMN IF EXISTS image_embedding,
DROP COLUMN IF EXISTS thumbnail_blob,
DROP COLUMN IF EXISTS thumbnail_path,
DROP COLUMN IF EXISTS blob_data,
DROP COLUMN IF EXISTS storage_type,
DROP COLUMN IF EXISTS surrounding_text,
DROP COLUMN IF EXISTS is_inline,
DROP COLUMN IF EXISTS figure_number,
DROP COLUMN IF EXISTS section_title,
DROP COLUMN IF EXISTS ocr_language,
DROP COLUMN IF EXISTS ocr_confidence,
DROP COLUMN IF EXISTS ocr_text,
DROP COLUMN IF EXISTS has_text,
DROP COLUMN IF EXISTS is_screenshot,
DROP COLUMN IF EXISTS is_chart,
DROP COLUMN IF EXISTS is_diagram,
DROP COLUMN IF EXISTS is_photo,
DROP COLUMN IF EXISTS contrast_score,
DROP COLUMN IF EXISTS sharpness_score,
DROP COLUMN IF EXISTS quality_score,
DROP COLUMN IF EXISTS extraction_method,
DROP COLUMN IF EXISTS processing_status,
DROP COLUMN IF EXISTS file_size_bytes,
DROP COLUMN IF EXISTS dpi,
DROP COLUMN IF EXISTS color_mode,
DROP COLUMN IF EXISTS format,
DROP COLUMN IF EXISTS height,
DROP COLUMN IF EXISTS width,
DROP COLUMN IF EXISTS image_hash;

-- Restore original column name
ALTER TABLE document_images RENAME COLUMN file_size_legacy TO file_size;

-- Rename table back to original name
ALTER TABLE document_images RENAME TO document_assets;
