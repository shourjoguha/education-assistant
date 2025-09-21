-- Refactored Schema Migration
-- Creates new table structures based on the refactored models

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;

-- Create users table with enhanced structure
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(30) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    display_name VARCHAR(150),
    role VARCHAR(20) DEFAULT 'student' CHECK (role IN ('student', 'educator', 'admin', 'moderator', 'guest')),
    status VARCHAR(30) DEFAULT 'pending_verification' CHECK (status IN ('active', 'inactive', 'suspended', 'pending_verification')),
    email_verified BOOLEAN DEFAULT FALSE,
    email_verified_at TIMESTAMP,
    last_login_at TIMESTAMP,
    login_count INTEGER DEFAULT 0,
    preferences JSONB DEFAULT '{}',
    learning_goals JSONB DEFAULT '[]',
    skill_levels JSONB DEFAULT '{}',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

-- Create topics table with enhanced structure
CREATE TABLE IF NOT EXISTS topics (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) UNIQUE NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    category VARCHAR(100) NOT NULL CHECK (category IN (
        'programming', 'mathematics', 'science', 'engineering', 'business',
        'design', 'language', 'arts', 'social-science', 'health', 'technology', 'other'
    )),
    difficulty_level INTEGER CHECK (difficulty_level BETWEEN 1 AND 5) NOT NULL,
    description TEXT,
    metadata JSONB DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'draft', 'archived')),
    created_by INTEGER REFERENCES users(id),
    parent_topic_id INTEGER REFERENCES topics(id),
    learning_objectives JSONB DEFAULT '[]',
    prerequisites JSONB DEFAULT '[]',
    estimated_duration_hours DECIMAL(5,2),
    tags JSONB DEFAULT '[]',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

-- Create content_sources table with enhanced structure
CREATE TABLE IF NOT EXISTS content_sources (
    id SERIAL PRIMARY KEY,
    url VARCHAR(2048) UNIQUE NOT NULL,
    title VARCHAR(500) NOT NULL,
    description TEXT,
    content_type VARCHAR(50) NOT NULL CHECK (content_type IN (
        'article', 'video', 'tutorial', 'documentation', 'book', 'course',
        'podcast', 'presentation', 'research_paper', 'blog_post', 'forum_post', 'wiki', 'other'
    )),
    difficulty_level INTEGER CHECK (difficulty_level BETWEEN 1 AND 5),
    language VARCHAR(2) DEFAULT 'en',
    metadata JSONB DEFAULT '{}',
    content_hash VARCHAR(64) NOT NULL,
    scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('active', 'inactive', 'pending', 'failed', 'archived', 'duplicate')),
    quality_score DECIMAL(3,2) CHECK (quality_score BETWEEN 0 AND 1),
    relevance_score DECIMAL(3,2) CHECK (relevance_score BETWEEN 0 AND 1),
    topic_ids JSONB DEFAULT '[]',
    crawl_frequency VARCHAR(20) DEFAULT 'never' CHECK (crawl_frequency IN ('never', 'daily', 'weekly', 'monthly', 'quarterly')),
    last_crawled_at TIMESTAMP,
    crawl_error VARCHAR(1000),
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

-- Create documents table with enhanced structure
CREATE TABLE IF NOT EXISTS documents (
    id SERIAL PRIMARY KEY,
    title VARCHAR(500) NOT NULL,
    content TEXT,
    content_type VARCHAR(50) DEFAULT 'text/plain' CHECK (content_type IN (
        'text/plain', 'text/html', 'text/markdown', 'application/pdf', 'application/json'
    )),
    file_path VARCHAR(1000),
    file_size BIGINT CHECK (file_size >= 0),
    file_hash VARCHAR(64),
    processing_status VARCHAR(20) DEFAULT 'pending' CHECK (processing_status IN (
        'pending', 'processing', 'completed', 'failed', 'chunked', 'embedded'
    )),
    processing_error VARCHAR(2000),
    processed_at TIMESTAMP,
    chunk_count INTEGER DEFAULT 0,
    chunk_size INTEGER DEFAULT 1000 CHECK (chunk_size BETWEEN 100 AND 10000),
    chunk_overlap INTEGER DEFAULT 100 CHECK (chunk_overlap BETWEEN 0 AND 500),
    metadata JSONB DEFAULT '{}',
    embedding_model VARCHAR(100),
    embedding_dimensions INTEGER CHECK (embedding_dimensions > 0),
    vector_similarity_threshold DECIMAL(3,2) DEFAULT 0.7 CHECK (vector_similarity_threshold BETWEEN 0 AND 1),
    content_source_id INTEGER REFERENCES content_sources(id),
    created_by INTEGER REFERENCES users(id),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived', 'deleted')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

-- Create document_chunks table for vector search
CREATE TABLE IF NOT EXISTS document_chunks (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    start_position INTEGER DEFAULT 0,
    end_position INTEGER DEFAULT 0,
    word_count INTEGER DEFAULT 0,
    embedding vector(1536), -- OpenAI embedding dimensions
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, chunk_index)
);

-- Create topic_relationships table with enhanced structure
CREATE TABLE IF NOT EXISTS topic_relationships (
    id SERIAL PRIMARY KEY,
    source_topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    target_topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) NOT NULL CHECK (relationship_type IN (
        'prerequisite', 'related', 'subtopic', 'similar', 'opposite', 'example', 'application'
    )),
    strength DECIMAL(3,2) DEFAULT 0.5 CHECK (strength BETWEEN 0 AND 1),
    confidence DECIMAL(3,2) DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
    metadata JSONB DEFAULT '{}',
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(source_topic_id, target_topic_id, relationship_type),
    CHECK (source_topic_id != target_topic_id)
);

-- Create content_topic_mappings table for many-to-many relationship
CREATE TABLE IF NOT EXISTS content_topic_mappings (
    id SERIAL PRIMARY KEY,
    content_id INTEGER NOT NULL REFERENCES content_sources(id) ON DELETE CASCADE,
    topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
    relevance_score DECIMAL(3,2) DEFAULT 0.5 CHECK (relevance_score BETWEEN 0 AND 1),
    mapping_method VARCHAR(50) DEFAULT 'manual' CHECK (mapping_method IN ('manual', 'automatic', 'ai_generated', 'user_feedback')),
    confidence DECIMAL(3,2) DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
    created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(content_id, topic_id)
);

-- Create learning_paths table
CREATE TABLE IF NOT EXISTS learning_paths (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    start_topic_id INTEGER REFERENCES topics(id),
    end_topic_id INTEGER REFERENCES topics(id),
    path_data JSONB NOT NULL DEFAULT '[]', -- Array of topic IDs in order
    difficulty_level INTEGER CHECK (difficulty_level BETWEEN 1 AND 5),
    estimated_duration_hours DECIMAL(6,2),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'cancelled')),
    progress_percentage DECIMAL(5,2) DEFAULT 0 CHECK (progress_percentage BETWEEN 0 AND 100),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP
);

-- Create analytics table for tracking user interactions
CREATE TABLE IF NOT EXISTS analytics (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(100) NOT NULL,
    event_data JSONB DEFAULT '{}',
    metadata JSONB DEFAULT '{}',
    session_id VARCHAR(255),
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create migration_history table to track applied migrations
CREATE TABLE IF NOT EXISTS migration_history (
    id SERIAL PRIMARY KEY,
    migration_name VARCHAR(255) UNIQUE NOT NULL,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    rollback_sql TEXT,
    checksum VARCHAR(64)
);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for updated_at columns
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_topics_updated_at BEFORE UPDATE ON topics FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_content_sources_updated_at BEFORE UPDATE ON content_sources FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_topic_relationships_updated_at BEFORE UPDATE ON topic_relationships FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_content_topic_mappings_updated_at BEFORE UPDATE ON content_topic_mappings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_learning_paths_updated_at BEFORE UPDATE ON learning_paths FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

CREATE INDEX IF NOT EXISTS idx_topics_name ON topics(name);
CREATE INDEX IF NOT EXISTS idx_topics_slug ON topics(slug);
CREATE INDEX IF NOT EXISTS idx_topics_category ON topics(category);
CREATE INDEX IF NOT EXISTS idx_topics_difficulty ON topics(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_topics_status ON topics(status);
CREATE INDEX IF NOT EXISTS idx_topics_parent ON topics(parent_topic_id);
CREATE INDEX IF NOT EXISTS idx_topics_created_by ON topics(created_by);

CREATE INDEX IF NOT EXISTS idx_content_sources_url_hash ON content_sources(content_hash);
CREATE INDEX IF NOT EXISTS idx_content_sources_type ON content_sources(content_type);
CREATE INDEX IF NOT EXISTS idx_content_sources_status ON content_sources(status);
CREATE INDEX IF NOT EXISTS idx_content_sources_difficulty ON content_sources(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_content_sources_language ON content_sources(language);
CREATE INDEX IF NOT EXISTS idx_content_sources_scraped_at ON content_sources(scraped_at);

CREATE INDEX IF NOT EXISTS idx_documents_file_hash ON documents(file_hash);
CREATE INDEX IF NOT EXISTS idx_documents_processing_status ON documents(processing_status);
CREATE INDEX IF NOT EXISTS idx_documents_content_source ON documents(content_source_id);
CREATE INDEX IF NOT EXISTS idx_documents_created_by ON documents(created_by);

CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_chunk_index ON document_chunks(chunk_index);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE INDEX IF NOT EXISTS idx_topic_relationships_source ON topic_relationships(source_topic_id);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_target ON topic_relationships(target_topic_id);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_type ON topic_relationships(relationship_type);
CREATE INDEX IF NOT EXISTS idx_topic_relationships_strength ON topic_relationships(strength);

CREATE INDEX IF NOT EXISTS idx_content_topic_mappings_content ON content_topic_mappings(content_id);
CREATE INDEX IF NOT EXISTS idx_content_topic_mappings_topic ON content_topic_mappings(topic_id);
CREATE INDEX IF NOT EXISTS idx_content_topic_mappings_relevance ON content_topic_mappings(relevance_score);

CREATE INDEX IF NOT EXISTS idx_learning_paths_user_id ON learning_paths(user_id);
CREATE INDEX IF NOT EXISTS idx_learning_paths_status ON learning_paths(status);
CREATE INDEX IF NOT EXISTS idx_learning_paths_start_topic ON learning_paths(start_topic_id);
CREATE INDEX IF NOT EXISTS idx_learning_paths_end_topic ON learning_paths(end_topic_id);

CREATE INDEX IF NOT EXISTS idx_analytics_user_id ON analytics(user_id);
CREATE INDEX IF NOT EXISTS idx_analytics_event_type ON analytics(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON analytics(created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_session_id ON analytics(session_id);

-- Create GIN indexes for JSONB columns
CREATE INDEX IF NOT EXISTS idx_users_preferences ON users USING GIN(preferences);
CREATE INDEX IF NOT EXISTS idx_users_learning_goals ON users USING GIN(learning_goals);
CREATE INDEX IF NOT EXISTS idx_users_skill_levels ON users USING GIN(skill_levels);
CREATE INDEX IF NOT EXISTS idx_topics_metadata ON topics USING GIN(metadata);
CREATE INDEX IF NOT EXISTS idx_topics_prerequisites ON topics USING GIN(prerequisites);
CREATE INDEX IF NOT EXISTS idx_topics_tags ON topics USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_content_sources_metadata ON content_sources USING GIN(metadata);
CREATE INDEX IF NOT EXISTS idx_content_sources_topic_ids ON content_sources USING GIN(topic_ids);
CREATE INDEX IF NOT EXISTS idx_documents_metadata ON documents USING GIN(metadata);
CREATE INDEX IF NOT EXISTS idx_learning_paths_path_data ON learning_paths USING GIN(path_data);
CREATE INDEX IF NOT EXISTS idx_analytics_event_data ON analytics USING GIN(event_data);

-- Create text search indexes
CREATE INDEX IF NOT EXISTS idx_topics_name_trgm ON topics USING gin(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_topics_description_trgm ON topics USING gin(description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_content_sources_title_trgm ON content_sources USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_content_sources_description_trgm ON content_sources USING gin(description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_documents_title_trgm ON documents USING gin(title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_document_chunks_content_trgm ON document_chunks USING gin(content gin_trgm_ops);

-- Insert migration record
INSERT INTO migration_history (migration_name, rollback_sql, checksum) 
VALUES (
    '003_refactored_schema',
    'DROP TABLE IF EXISTS analytics CASCADE; DROP TABLE IF EXISTS learning_paths CASCADE; DROP TABLE IF EXISTS content_topic_mappings CASCADE; DROP TABLE IF EXISTS topic_relationships CASCADE; DROP TABLE IF EXISTS document_chunks CASCADE; DROP TABLE IF EXISTS documents CASCADE; DROP TABLE IF EXISTS content_sources CASCADE; DROP TABLE IF EXISTS topics CASCADE; DROP TABLE IF EXISTS users CASCADE; DROP TABLE IF EXISTS migration_history CASCADE;',
    '003_refactored_schema_v1'
) ON CONFLICT (migration_name) DO NOTHING;