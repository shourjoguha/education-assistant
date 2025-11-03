-- Rollback Migration: Local embeddings migration
-- Date: 2025-10-14
-- Description: Rollback changes for local embedding migration

-- Start transaction
BEGIN;

-- Drop new indexes
DROP INDEX IF EXISTS document_chunks_embedding_384_idx;
DROP INDEX IF EXISTS idx_documents_processing_status;
DROP INDEX IF EXISTS idx_documents_processing_method;

-- Remove new columns
ALTER TABLE document_chunks 
DROP COLUMN IF EXISTS embedding_384;

ALTER TABLE document_chunks 
DROP COLUMN IF EXISTS embedding_model;

ALTER TABLE documents 
DROP COLUMN IF EXISTS processing_method;

ALTER TABLE documents 
DROP COLUMN IF EXISTS embedding_model;

-- Drop configuration table
DROP TABLE IF EXISTS embedding_config;

-- Drop migration function
DROP FUNCTION IF EXISTS migrate_embeddings_to_local();

-- Recreate original embedding index (assuming 1536 dimensions)
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx 
ON document_chunks 
USING ivfflat (embedding vector_cosine_ops) 
WITH (lists = 100);

-- Commit transaction
COMMIT;

-- Log rollback completion
DO $$
BEGIN
    RAISE NOTICE 'Rollback 009: Local embeddings migration rolled back successfully';
    RAISE NOTICE 'System restored to OpenAI embedding configuration';
END $$;