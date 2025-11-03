-- Migration 005: Enhanced PDF Processing Schema
-- Task 13.1: Update document and chunk tables for advanced PDF features

-- ============================================================================
-- PART 1: Update document_chunks table for new embedding dimensions
-- ============================================================================

-- Add support for different embedding dimensions (384, 768, 1536)
-- We'll keep the existing embedding column and add new ones for flexibility
ALTER TABLE document_chunks 
ADD COLUMN IF NOT EXISTS embedding_384 vector(384),
ADD COLUMN IF NOT EXISTS embedding_768 vector(768),
ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(100) DEFAULT 'openai-ada-002',
ADD COLUMN IF NOT EXISTS embedding_version INTEGER DEFAULT 1;

-- Add document structure metadata columns
ALTER TABLE document_chunks
ADD COLUMN IF NOT EXISTS section_title VARCHAR(500),
ADD COLUMN IF NOT EXISTS section_level INTEGER,
ADD COLUMN IF NOT EXISTS is_heading BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_table BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_code BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_equation BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS reading_order INTEGER;

-- Add OCR quality and extraction method tracking
ALTER TABLE document_chunks
ADD COLUMN IF NOT EXISTS extraction_method VARCHAR(50) DEFAULT 'text', -- text, ocr, hybrid
ADD COLUMN IF NOT EXISTS ocr_confidence FLOAT,
ADD COLUMN IF NOT EXISTS text_quality_score FLOAT,
ADD COLUMN IF NOT EXISTS requires_ocr BOOLEAN DEFAULT FALSE;

-- Update documents table with processing status tracking
ALTER TABLE documents
ADD COLUMN IF NOT EXISTS extraction_method VARCHAR(50) DEFAULT 'pymupdf', -- pymupdf, pdfplumber, ocr
ADD COLUMN IF NOT EXISTS has_ocr BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS ocr_language VARCHAR(10) DEFAULT 'eng',
ADD COLUMN IF NOT EXISTS page_count INTEGER,
ADD COLUMN IF NOT EXISTS word_count INTEGER,
ADD COLUMN IF NOT EXISTS has_tables BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS has_images BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS has_equations BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS document_type VARCHAR(50), -- academic, textbook, presentation, technical
ADD COLUMN IF NOT EXISTS quality_score FLOAT,
ADD COLUMN IF NOT EXISTS processing_time_ms INTEGER,
ADD COLUMN IF NOT EXISTS python_service_version VARCHAR(20);

-- ============================================================================
-- PART 2: Create document sections and hierarchy table
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_sections (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    parent_section_id INTEGER REFERENCES document_sections(id) ON DELETE CASCADE,
    section_title VARCHAR(500) NOT NULL,
    section_level INTEGER NOT NULL, -- 1 for top-level, 2 for subsection, etc.
    section_type VARCHAR(50) DEFAULT 'section', -- section, chapter, appendix, abstract
    page_start INTEGER,
    page_end INTEGER,
    content_preview TEXT, -- First 500 chars
    word_count INTEGER,
    reading_order INTEGER NOT NULL,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT valid_section_level CHECK (section_level > 0 AND section_level <= 10)
);

-- Create indexes for document sections
CREATE INDEX IF NOT EXISTS idx_sections_document ON document_sections(document_id);
CREATE INDEX IF NOT EXISTS idx_sections_parent ON document_sections(parent_section_id);
CREATE INDEX IF NOT EXISTS idx_sections_level ON document_sections(section_level);
CREATE INDEX IF NOT EXISTS idx_sections_order ON document_sections(document_id, reading_order);

-- ============================================================================
-- PART 3: Create document processing status tracking table
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_processing_log (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    processing_stage VARCHAR(50) NOT NULL, -- extraction, ocr, embedding, structure_analysis
    status VARCHAR(20) NOT NULL, -- started, completed, failed
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    duration_ms INTEGER,
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_processing_log_document ON document_processing_log(document_id);
CREATE INDEX IF NOT EXISTS idx_processing_log_stage ON document_processing_log(processing_stage);
CREATE INDEX IF NOT EXISTS idx_processing_log_status ON document_processing_log(status);

-- ============================================================================
-- PART 4: Add indexes for new query patterns
-- ============================================================================

-- Indexes for embedding model queries
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_model ON document_chunks(embedding_model);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_version ON document_chunks(embedding_version);

-- Indexes for structure-based queries
CREATE INDEX IF NOT EXISTS idx_chunks_section_title ON document_chunks(section_title);
CREATE INDEX IF NOT EXISTS idx_chunks_is_heading ON document_chunks(is_heading) WHERE is_heading = TRUE;
CREATE INDEX IF NOT EXISTS idx_chunks_is_table ON document_chunks(is_table) WHERE is_table = TRUE;
CREATE INDEX IF NOT EXISTS idx_chunks_is_code ON document_chunks(is_code) WHERE is_code = TRUE;
CREATE INDEX IF NOT EXISTS idx_chunks_reading_order ON document_chunks(document_id, reading_order);

-- Indexes for OCR and extraction method queries
CREATE INDEX IF NOT EXISTS idx_chunks_extraction_method ON document_chunks(extraction_method);
CREATE INDEX IF NOT EXISTS idx_chunks_requires_ocr ON document_chunks(requires_ocr) WHERE requires_ocr = TRUE;
CREATE INDEX IF NOT EXISTS idx_documents_extraction_method ON documents(extraction_method);
CREATE INDEX IF NOT EXISTS idx_documents_has_ocr ON documents(has_ocr) WHERE has_ocr = TRUE;

-- Indexes for document type and quality
CREATE INDEX IF NOT EXISTS idx_documents_type_classification ON documents(document_type);
CREATE INDEX IF NOT EXISTS idx_documents_quality ON documents(quality_score) WHERE quality_score IS NOT NULL;

-- Composite indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_chunks_document_page ON document_chunks(document_id, page_number);
CREATE INDEX IF NOT EXISTS idx_chunks_document_type ON document_chunks(document_id, content_type);

-- Vector indexes for new embedding dimensions
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_384 ON document_chunks 
    USING ivfflat (embedding_384 vector_cosine_ops) WITH (lists = 100);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_768 ON document_chunks 
    USING ivfflat (embedding_768 vector_cosine_ops) WITH (lists = 100);

-- ============================================================================
-- PART 5: Add helpful comments
-- ============================================================================

COMMENT ON COLUMN document_chunks.embedding_384 IS 'Embedding vector for all-MiniLM-L6-v2 model (384 dimensions)';
COMMENT ON COLUMN document_chunks.embedding_768 IS 'Embedding vector for all-mpnet-base-v2 model (768 dimensions)';
COMMENT ON COLUMN document_chunks.embedding IS 'Embedding vector for OpenAI ada-002 model (1536 dimensions)';
COMMENT ON COLUMN document_chunks.embedding_model IS 'Name of the embedding model used';
COMMENT ON COLUMN document_chunks.extraction_method IS 'Method used to extract text: text (native), ocr (Tesseract), hybrid (both)';
COMMENT ON COLUMN document_chunks.ocr_confidence IS 'OCR confidence score (0-1) if OCR was used';
COMMENT ON COLUMN document_chunks.text_quality_score IS 'Overall text quality score (0-1)';
COMMENT ON COLUMN documents.extraction_method IS 'Primary extraction method: pymupdf, pdfplumber, or ocr';
COMMENT ON COLUMN documents.document_type IS 'Classified document type: academic, textbook, presentation, technical, etc.';
COMMENT ON COLUMN documents.python_service_version IS 'Version of Python PDF service used for processing';
COMMENT ON TABLE document_sections IS 'Hierarchical document structure with sections and subsections';
COMMENT ON TABLE document_processing_log IS 'Detailed log of document processing stages for debugging and monitoring';
