-- Performance Optimization Migration
-- Add indexes for frequently queried columns

-- Topics table indexes
CREATE INDEX IF NOT EXISTS idx_topics_category ON topics(category);
CREATE INDEX IF NOT EXISTS idx_topics_difficulty ON topics(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_topics_status ON topics(status);
CREATE INDEX IF NOT EXISTS idx_topics_created_at ON topics(created_at);
CREATE INDEX IF NOT EXISTS idx_topics_updated_at ON topics(updated_at);
CREATE INDEX IF NOT EXISTS idx_topics_name_trgm ON topics USING gin(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_topics_description_trgm ON topics USING gin(description gin_trgm_ops);

-- Content sources indexes
CREATE INDEX IF NOT EXISTS idx_content_sources_type ON content_sources(content_type);
CREATE INDEX IF NOT EXISTS idx_content_sources_status ON content_sources(status);
CREATE INDEX IF NOT EXISTS idx_content_sources_difficulty ON content_sources(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_content_sources_language ON content_sources(language);
CREATE INDEX IF NOT EXISTS idx_content_sources_scraped_at ON content_sources(scraped_at);
CREATE INDEX IF NOT EXISTS idx_content_sources_updated_at ON content_sources(updated_at);
CREATE INDEX IF NOT EXISTS idx_content_sources_hash ON content_sources(content_hash);
CREATE INDEX IF NOT EXISTS idx_content_sources_title_trgm ON content_sources USING gin(title gin_trgm_ops);

-- Topic relationships indexes
CREATE INDEX IF NOT EXISTS idx_topic_relationships_source ON topic_relationships(source_topic_id);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_target ON topic_relationships(target_topic_id);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_type ON topic_relationships(relationship_type);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_strength ON topic_relationships(strength);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_confidence ON topic_relationships(confidence);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_created_at ON topic_relationships(created_at);

-- Composite indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_topics_category_difficulty ON topics(category, difficulty_level);
CREATE INDEX IF NOT EXISTS idx_topics_status_updated ON topics(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_content_type_status ON content_sources(content_type, status);
CREATE INDEX IF NOT EXISTS idx_content_difficulty_language ON content_sources(difficulty_level, language);
CREATE INDEX IF NOT EXISTS idx_relationships_source_type ON topic_relationships(source_topic_id, relationship_type);
CREATE INDEX IF NOT EXISTS idx_relationships_target_type ON topic_relationships(target_topic_id, relationship_type);

-- Documents table indexes (if exists)
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at);
CREATE INDEX IF NOT EXISTS idx_documents_updated_at ON documents(updated_at);
CREATE INDEX IF NOT EXISTS idx_documents_title_trgm ON documents USING gin(title gin_trgm_ops);

-- Document chunks indexes for vector search
CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_chunk_index ON document_chunks(chunk_index);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Users table indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at);

-- Learning paths indexes
CREATE INDEX IF NOT EXISTS idx_learning_paths_user_id ON learning_paths(user_id);
CREATE INDEX IF NOT EXISTS idx_learning_paths_status ON learning_paths(status);
CREATE INDEX IF NOT EXISTS idx_learning_paths_created_at ON learning_paths(created_at);
CREATE INDEX IF NOT EXISTS idx_learning_paths_updated_at ON learning_paths(updated_at);

-- Analytics indexes
CREATE INDEX IF NOT EXISTS idx_analytics_user_id ON analytics(user_id);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON analytics(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON analytics(created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_user_event ON analytics(user_id, event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_date_event ON analytics(DATE(created_at), event_type);

-- Enable pg_trgm extension for text search if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Enable vector extension for similarity search if not already enabled
CREATE EXTENSION IF NOT EXISTS vector;

-- Analyze tables to update statistics
ANALYZE topics;
ANALYZE content_sources;
ANALYZE topic_relationships;
ANALYZE documents;
ANALYZE document_chunks;
ANALYZE users;
ANALYZE learning_paths;
ANALYZE analytics;