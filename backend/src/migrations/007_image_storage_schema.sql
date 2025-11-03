-- Migration 007: Image Storage Schema
-- Task 13.3: Design image storage strategy with hybrid approach

-- ============================================================================
-- PART 1: Update existing document_assets table (rename to document_images)
-- ============================================================================

-- First, check if we should migrate from document_assets to document_images
-- We'll enhance the existing document_assets table with new columns

ALTER TABLE document_assets RENAME TO document_images;

-- Add new columns for enhanced image processing
ALTER TABLE document_images
ADD COLUMN IF NOT EXISTS image_hash VARCHAR(64), -- SHA-256 hash for deduplication
ADD COLUMN IF NOT EXISTS width INTEGER,
ADD COLUMN IF NOT EXISTS height INTEGER,
ADD COLUMN IF NOT EXISTS format VARCHAR(20), -- png, jpg, svg, etc.
ADD COLUMN IF NOT EXISTS color_mode VARCHAR(20), -- rgb, grayscale, cmyk
ADD COLUMN IF NOT EXISTS dpi INTEGER,
ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT,

-- Processing status
ADD COLUMN IF NOT EXISTS processing_status VARCHAR(20) DEFAULT 'pending', -- pending, processed, failed
ADD COLUMN IF NOT EXISTS extraction_method VARCHAR(50) DEFAULT 'pymupdf', -- pymupdf, pdfplumber, pil

-- Quality metrics
ADD COLUMN IF NOT EXISTS quality_score FLOAT, -- 0-1 overall quality score
ADD COLUMN IF NOT EXISTS sharpness_score FLOAT, -- 0-1 image sharpness
ADD COLUMN IF NOT EXISTS contrast_score FLOAT, -- 0-1 contrast quality
ADD COLUMN IF NOT EXISTS is_photo BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_diagram BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_chart BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_screenshot BOOLEAN DEFAULT FALSE,

-- OCR and text extraction
ADD COLUMN IF NOT EXISTS has_text BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS ocr_text TEXT,
ADD COLUMN IF NOT EXISTS ocr_confidence FLOAT,
ADD COLUMN IF NOT EXISTS ocr_language VARCHAR(10) DEFAULT 'eng',

-- Context and relationships
ADD COLUMN IF NOT EXISTS section_title VARCHAR(500),
ADD COLUMN IF NOT EXISTS figure_number VARCHAR(50), -- e.g., "Figure 3.2"
ADD COLUMN IF NOT EXISTS is_inline BOOLEAN DEFAULT FALSE, -- inline vs block image
ADD COLUMN IF NOT EXISTS surrounding_text TEXT, -- Text around the image for context

-- Storage strategy (hybrid approach)
ADD COLUMN IF NOT EXISTS storage_type VARCHAR(20) DEFAULT 'filesystem', -- filesystem, blob, url
ADD COLUMN IF NOT EXISTS blob_data BYTEA, -- Optional: store small images as blobs
ADD COLUMN IF NOT EXISTS thumbnail_path VARCHAR(1024), -- Path to thumbnail
ADD COLUMN IF NOT EXISTS thumbnail_blob BYTEA, -- Optional: thumbnail as blob

-- Embedding for visual search (future feature)
ADD COLUMN IF NOT EXISTS image_embedding vector(512), -- CLIP or similar model
ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(100),

-- Update timestamp
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

-- Update file_size column name for consistency
ALTER TABLE document_images RENAME COLUMN file_size TO file_size_legacy;
-- Note: file_size_bytes is the new column

-- ============================================================================
-- PART 2: Create indexes for image queries
-- ============================================================================

-- Basic lookup indexes
CREATE INDEX IF NOT EXISTS idx_images_document ON document_images(document_id);
CREATE INDEX IF NOT EXISTS idx_images_page ON document_images(page_number);
CREATE INDEX IF NOT EXISTS idx_images_hash ON document_images(image_hash);
CREATE INDEX IF NOT EXISTS idx_images_type ON document_images(asset_type);

-- Processing status indexes
CREATE INDEX IF NOT EXISTS idx_images_status ON document_images(processing_status);
CREATE INDEX IF NOT EXISTS idx_images_extraction_method ON document_images(extraction_method);

-- Quality and classification indexes
CREATE INDEX IF NOT EXISTS idx_images_quality ON document_images(quality_score) WHERE quality_score IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_images_is_photo ON document_images(is_photo) WHERE is_photo = TRUE;
CREATE INDEX IF NOT EXISTS idx_images_is_diagram ON document_images(is_diagram) WHERE is_diagram = TRUE;
CREATE INDEX IF NOT EXISTS idx_images_is_chart ON document_images(is_chart) WHERE is_chart = TRUE;

-- Dimension indexes for filtering
CREATE INDEX IF NOT EXISTS idx_images_dimensions ON document_images(width, height);
CREATE INDEX IF NOT EXISTS idx_images_format ON document_images(format);

-- OCR text search
CREATE INDEX IF NOT EXISTS idx_images_ocr_search ON document_images USING gin(to_tsvector('english', ocr_text));
CREATE INDEX IF NOT EXISTS idx_images_has_text ON document_images(has_text) WHERE has_text = TRUE;

-- Storage type index
CREATE INDEX IF NOT EXISTS idx_images_storage_type ON document_images(storage_type);

-- Vector index for image embeddings (when implemented)
CREATE INDEX IF NOT EXISTS idx_images_embedding ON document_images 
    USING ivfflat (image_embedding vector_cosine_ops) WITH (lists = 100);

-- Composite indexes for common queries
CREATE INDEX IF NOT EXISTS idx_images_document_page ON document_images(document_id, page_number);
CREATE INDEX IF NOT EXISTS idx_images_document_type ON document_images(document_id, asset_type);

-- ============================================================================
-- PART 3: Create image processing log table
-- ============================================================================

CREATE TABLE IF NOT EXISTS image_processing_log (
    id SERIAL PRIMARY KEY,
    image_id INTEGER NOT NULL REFERENCES document_images(id) ON DELETE CASCADE,
    processing_stage VARCHAR(50) NOT NULL, -- extraction, ocr, classification, embedding
    status VARCHAR(20) NOT NULL, -- started, completed, failed
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    duration_ms INTEGER,
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_image_processing_image ON image_processing_log(image_id);
CREATE INDEX IF NOT EXISTS idx_image_processing_stage ON image_processing_log(processing_stage);
CREATE INDEX IF NOT EXISTS idx_image_processing_status ON image_processing_log(status);

-- ============================================================================
-- PART 4: Create image-to-chunk relationships table
-- ============================================================================

CREATE TABLE IF NOT EXISTS image_chunk_relationships (
    id SERIAL PRIMARY KEY,
    image_id INTEGER NOT NULL REFERENCES document_images(id) ON DELETE CASCADE,
    chunk_id INTEGER NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) DEFAULT 'referenced_in', -- referenced_in, illustrates, supports
    confidence FLOAT DEFAULT 1.0,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(image_id, chunk_id, relationship_type),
    CONSTRAINT valid_confidence CHECK (confidence >= 0 AND confidence <= 1)
);

CREATE INDEX IF NOT EXISTS idx_image_chunk_image ON image_chunk_relationships(image_id);
CREATE INDEX IF NOT EXISTS idx_image_chunk_chunk ON image_chunk_relationships(chunk_id);
CREATE INDEX IF NOT EXISTS idx_image_chunk_type ON image_chunk_relationships(relationship_type);

-- ============================================================================
-- PART 5: Create helper functions for image operations
-- ============================================================================

-- Function to get image storage path based on strategy
CREATE OR REPLACE FUNCTION get_image_storage_path(
    doc_id INTEGER,
    img_id INTEGER,
    img_format VARCHAR
)
RETURNS VARCHAR AS $$
BEGIN
    RETURN format('storage/blobs/images/%s/%s.%s', doc_id, img_id, img_format);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to calculate image aspect ratio
CREATE OR REPLACE FUNCTION get_image_aspect_ratio(img_width INTEGER, img_height INTEGER)
RETURNS FLOAT AS $$
BEGIN
    IF img_height = 0 THEN
        RETURN NULL;
    END IF;
    RETURN img_width::FLOAT / img_height::FLOAT;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to search images by OCR text
CREATE OR REPLACE FUNCTION search_images_by_text(search_query TEXT, doc_id INTEGER DEFAULT NULL)
RETURNS TABLE(
    image_id INTEGER,
    document_id INTEGER,
    page_number INTEGER,
    relevance FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        di.id,
        di.document_id,
        di.page_number,
        ts_rank(to_tsvector('english', di.ocr_text), plainto_tsquery('english', search_query)) as relevance
    FROM document_images di
    WHERE 
        di.has_text = TRUE
        AND to_tsvector('english', di.ocr_text) @@ plainto_tsquery('english', search_query)
        AND (doc_id IS NULL OR di.document_id = doc_id)
    ORDER BY relevance DESC;
END;
$$ LANGUAGE plpgsql;

-- Function to find similar images by embedding (for future use)
CREATE OR REPLACE FUNCTION find_similar_images(
    query_embedding vector(512),
    similarity_threshold FLOAT DEFAULT 0.7,
    max_results INTEGER DEFAULT 10
)
RETURNS TABLE(
    image_id INTEGER,
    document_id INTEGER,
    similarity FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        di.id,
        di.document_id,
        1 - (di.image_embedding <=> query_embedding) as similarity
    FROM document_images di
    WHERE 
        di.image_embedding IS NOT NULL
        AND 1 - (di.image_embedding <=> query_embedding) >= similarity_threshold
    ORDER BY di.image_embedding <=> query_embedding
    LIMIT max_results;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- PART 6: Create triggers for automatic updates
-- ============================================================================

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_image_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_image_timestamp
    BEFORE UPDATE ON document_images
    FOR EACH ROW
    EXECUTE FUNCTION update_image_timestamp();

-- Trigger to automatically set storage path if not provided
CREATE OR REPLACE FUNCTION set_image_storage_path()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.file_path IS NULL OR NEW.file_path = '' THEN
        NEW.file_path := get_image_storage_path(NEW.document_id, NEW.id, COALESCE(NEW.format, 'png'));
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_set_image_storage_path
    BEFORE INSERT ON document_images
    FOR EACH ROW
    EXECUTE FUNCTION set_image_storage_path();

-- ============================================================================
-- PART 7: Add helpful comments
-- ============================================================================

COMMENT ON TABLE document_images IS 'Stores extracted images from documents with hybrid storage strategy (metadata in DB, files on disk)';
COMMENT ON COLUMN document_images.storage_type IS 'Storage strategy: filesystem (default), blob (for small images), url (for external)';
COMMENT ON COLUMN document_images.blob_data IS 'Optional: store small images (<100KB) as binary blobs';
COMMENT ON COLUMN document_images.thumbnail_blob IS 'Optional: store thumbnails as blobs for quick preview';
COMMENT ON COLUMN document_images.image_hash IS 'SHA-256 hash for deduplication across documents';
COMMENT ON COLUMN document_images.quality_score IS 'Overall image quality score (0-1) based on sharpness, contrast, resolution';
COMMENT ON COLUMN document_images.image_embedding IS 'Vector embedding for visual similarity search (CLIP or similar model)';
COMMENT ON COLUMN document_images.ocr_text IS 'Text extracted from image via OCR (for diagrams with text)';
COMMENT ON TABLE image_chunk_relationships IS 'Links images to text chunks that reference or describe them';
COMMENT ON FUNCTION get_image_storage_path IS 'Generates consistent file path for image storage';
COMMENT ON FUNCTION search_images_by_text IS 'Full-text search across image OCR text';
COMMENT ON FUNCTION find_similar_images IS 'Find visually similar images using vector embeddings';
