-- Education Assistant Database Schema

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table (for future auth implementation)
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE,
    name VARCHAR(255) NOT NULL,
    preferences JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Content sources table
CREATE TABLE content_sources (
    id SERIAL PRIMARY KEY,
    url VARCHAR(2048) NOT NULL,
    title VARCHAR(500),
    description TEXT,
    content_type VARCHAR(50) DEFAULT 'text', -- text, video, pdf, etc.
    scraped_at TIMESTAMP,
    content_hash VARCHAR(64), -- for deduplication
    status VARCHAR(20) DEFAULT 'pending', -- pending, processed, failed
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Topics table
CREATE TABLE topics (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    description TEXT,
    category VARCHAR(100),
    difficulty_level INTEGER DEFAULT 1, -- 1-5 scale
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Content-Topic relationships
CREATE TABLE content_topics (
    id SERIAL PRIMARY KEY,
    content_source_id INTEGER REFERENCES content_sources(id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES topics(id) ON DELETE CASCADE,
    relevance_score FLOAT DEFAULT 0.5, -- 0-1 relevance score
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(content_source_id, topic_id)
);

-- User learning progress (for future)
CREATE TABLE user_progress (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES topics(id) ON DELETE CASCADE,
    progress FLOAT DEFAULT 0.0, -- 0-1 completion ratio
    time_spent INTEGER DEFAULT 0, -- minutes
    last_accessed TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, topic_id)
);

-- Create indexes for better performance
CREATE INDEX idx_content_sources_url ON content_sources(url);
CREATE INDEX idx_content_sources_status ON content_sources(status);
CREATE INDEX idx_content_sources_type ON content_sources(content_type);
CREATE INDEX idx_topics_name ON topics(name);
CREATE INDEX idx_content_topics_content ON content_topics(content_source_id);
CREATE INDEX idx_content_topics_topic ON content_topics(topic_id);

-- Document processing tables
CREATE TABLE documents (
    id SERIAL PRIMARY KEY,
    file_path VARCHAR(1024) NOT NULL UNIQUE,
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(50) NOT NULL, -- pdf, doc, docx, md, txt
    file_size BIGINT,
    file_hash VARCHAR(64) NOT NULL, -- SHA-256 hash for change detection
    title VARCHAR(500),
    author VARCHAR(255),
    created_date TIMESTAMP,
    modified_date TIMESTAMP,
    processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processing_status VARCHAR(20) DEFAULT 'pending', -- pending, processing, completed, failed
    error_message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Document chunks for vector storage
CREATE TABLE document_chunks (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    content_type VARCHAR(50) DEFAULT 'text', -- text, code, heading, list
    page_number INTEGER,
    start_char INTEGER,
    end_char INTEGER,
    embedding vector(1536), -- OpenAI embedding dimension
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, chunk_index)
);

-- Document images/assets
CREATE TABLE document_assets (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    asset_type VARCHAR(50) NOT NULL, -- image, diagram, chart
    file_path VARCHAR(1024) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100),
    file_size BIGINT,
    page_number INTEGER,
    position_data JSONB, -- x, y, width, height if available
    alt_text TEXT,
    caption TEXT,
    extracted_text TEXT, -- OCR text if applicable
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Document-Topic relationships (enhanced)
CREATE TABLE document_topics (
    id SERIAL PRIMARY KEY,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    topic_id INTEGER REFERENCES topics(id) ON DELETE CASCADE,
    relevance_score FLOAT DEFAULT 0.5,
    confidence_score FLOAT DEFAULT 0.5,
    extraction_method VARCHAR(50) DEFAULT 'auto', -- auto, manual, nlp
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, topic_id)
);

-- Create indexes for vector similarity search
CREATE INDEX ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_documents_hash ON documents(file_hash);
CREATE INDEX idx_documents_status ON documents(processing_status);
CREATE INDEX idx_documents_type ON documents(file_type);
CREATE INDEX idx_chunks_document ON document_chunks(document_id);
CREATE INDEX idx_chunks_type ON document_chunks(content_type);
CREATE INDEX idx_assets_document ON document_assets(document_id);
CREATE INDEX idx_assets_type ON document_assets(asset_type);

-- Insert some sample topics
INSERT INTO topics (name, description, category, difficulty_level) VALUES
('Machine Learning', 'Introduction to machine learning concepts and algorithms', 'Computer Science', 3),
('Python Programming', 'Learn Python programming language fundamentals', 'Programming', 2),
('Data Structures', 'Understanding fundamental data structures', 'Computer Science', 2),
('Linear Algebra', 'Mathematical foundations for machine learning', 'Mathematics', 3),
('Web Development', 'Building web applications and websites', 'Programming', 2),
('Design Patterns', 'Software design patterns and architectural principles', 'Software Engineering', 3);
