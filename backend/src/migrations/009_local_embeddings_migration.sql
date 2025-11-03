-- Migration: Update embedding dimensions for local models
-- Date: 2025-10-14
-- Description: Change vector dimensions from 1536 (OpenAI) to 384 (all-MiniLM-L6-v2)

-- Start transaction
BEGIN;

-- Drop existing vector indexes
DROP INDEX IF EXISTS document_chunks_embedding_idx;

-- Add new column for 384-dimension embeddings
ALTER TABLE document_chunks 
ADD COLUMN embedding_384 vector(384);

-- Update metadata to track embedding model
ALTER TABLE document_chunks 
ADD COLUMN embedding_model VARCHAR(100) DEFAULT 'sentence-transformers/all-MiniLM-L6-v2';

-- Add index for new embedding column
CREATE INDEX document_chunks_embedding_384_idx 
ON document_chunks 
USING ivfflat (embedding_384 vector_cosine_ops) 
WITH (lists = 100);

-- Update documents table to track processing method
ALTER TABLE documents 
ADD COLUMN processing_method VARCHAR(50) DEFAULT 'local';

ALTER TABLE documents 
ADD COLUMN embedding_model VARCHAR(100) DEFAULT 'sentence-transformers/all-MiniLM-L6-v2';

-- Create function to migrate existing embeddings (placeholder for future use)
CREATE OR REPLACE FUNCTION migrate_embeddings_to_local()
RETURNS void AS $$
BEGIN
    -- This function will be used to regenerate embeddings with local models
    -- For now, we'll mark existing documents for reprocessing
    UPDATE documents 
    SET processing_status = 'pending_reprocessing'
    WHERE processing_status = 'completed' 
    AND processing_method IS NULL;
END;
$$ LANGUAGE plpgsql;

-- Add configuration table for embedding settings
CREATE TABLE IF NOT EXISTS embedding_config (
    id SERIAL PRIMARY KEY,
    model_name VARCHAR(200) NOT NULL,
    dimensions INTEGER NOT NULL,
    is_active BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default configuration
INSERT INTO embedding_config (model_name, dimensions, is_active) 
VALUES ('sentence-transformers/all-MiniLM-L6-v2', 384, true)
ON CONFLICT DO NOTHING;

-- Create index on documents for reprocessing queries
CREATE INDEX IF NOT EXISTS idx_documents_processing_status 
ON documents(processing_status);

CREATE INDEX IF NOT EXISTS idx_documents_processing_method 
ON documents(processing_method);

-- Commit transaction
COMMIT;

-- Log migration completion
DO $$
BEGIN
    RAISE NOTICE 'Migration 009: Local embeddings schema updated successfully';
    RAISE NOTICE 'Next steps:';
    RAISE NOTICE '1. Update DocumentService to use PDF service for embeddings';
    RAISE NOTICE '2. Reprocess existing documents with local models';
    RAISE NOTICE '3. Remove old embedding column after verification';
END $$;