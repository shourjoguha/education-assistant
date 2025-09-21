-- Query Optimization Migration
-- Add materialized views and optimized queries

-- Materialized view for topic statistics
CREATE MATERIALIZED VIEW IF NOT EXISTS topic_stats AS
SELECT 
    t.id,
    t.name,
    t.category,
    t.difficulty_level,
    COUNT(DISTINCT tr_out.target_topic_id) as outgoing_relationships,
    COUNT(DISTINCT tr_in.source_topic_id) as incoming_relationships,
    COUNT(DISTINCT cs.id) as content_count,
    AVG(tr_out.strength) as avg_outgoing_strength,
    AVG(tr_in.strength) as avg_incoming_strength,
    MAX(cs.scraped_at) as latest_content_date
FROM topics t
LEFT JOIN topic_relationships tr_out ON t.id = tr_out.source_topic_id
LEFT JOIN topic_relationships tr_in ON t.id = tr_in.target_topic_id
LEFT JOIN content_topic_mappings ctm ON t.id = ctm.topic_id
LEFT JOIN content_sources cs ON ctm.content_id = cs.id
GROUP BY t.id, t.name, t.category, t.difficulty_level;

CREATE UNIQUE INDEX IF NOT EXISTS idx_topic_stats_id ON topic_stats(id);
CREATE INDEX IF NOT EXISTS idx_topic_stats_category ON topic_stats(category);
CREATE INDEX IF NOT EXISTS idx_topic_stats_difficulty ON topic_stats(difficulty_level);
CREATE INDEX IF NOT EXISTS idx_topic_stats_content_count ON topic_stats(content_count);

-- Materialized view for content statistics
CREATE MATERIALIZED VIEW IF NOT EXISTS content_stats AS
SELECT 
    cs.id,
    cs.url,
    cs.title,
    cs.content_type,
    cs.difficulty_level,
    cs.language,
    COUNT(DISTINCT ctm.topic_id) as topic_count,
    COUNT(DISTINCT dc.id) as chunk_count,
    AVG(CASE WHEN a.event_type = 'content_view' THEN 1 ELSE 0 END) as view_rate,
    MAX(a.created_at) as last_accessed
FROM content_sources cs
LEFT JOIN content_topic_mappings ctm ON cs.id = ctm.content_id
LEFT JOIN document_chunks dc ON cs.id = dc.content_id
LEFT JOIN analytics a ON cs.id::text = a.metadata->>'content_id'
GROUP BY cs.id, cs.url, cs.title, cs.content_type, cs.difficulty_level, cs.language;

CREATE UNIQUE INDEX IF NOT EXISTS idx_content_stats_id ON content_stats(id);
CREATE INDEX IF NOT EXISTS idx_content_stats_type ON content_stats(content_type);
CREATE INDEX IF NOT EXISTS idx_content_stats_topic_count ON content_stats(topic_count);

-- Materialized view for user learning progress
CREATE MATERIALIZED VIEW IF NOT EXISTS user_learning_progress AS
SELECT 
    u.id as user_id,
    u.email,
    COUNT(DISTINCT lp.id) as learning_paths_count,
    COUNT(DISTINCT CASE WHEN lp.status = 'completed' THEN lp.id END) as completed_paths,
    COUNT(DISTINCT CASE WHEN lp.status = 'in_progress' THEN lp.id END) as active_paths,
    COUNT(DISTINCT a.id) as total_activities,
    MAX(a.created_at) as last_activity,
    AVG(CASE WHEN a.event_type = 'topic_completed' THEN 1 ELSE 0 END) as completion_rate
FROM users u
LEFT JOIN learning_paths lp ON u.id = lp.user_id
LEFT JOIN analytics a ON u.id = a.user_id
GROUP BY u.id, u.email;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_progress_user_id ON user_learning_progress(user_id);
CREATE INDEX IF NOT EXISTS idx_user_progress_completion_rate ON user_learning_progress(completion_rate);

-- Function to refresh materialized views
CREATE OR REPLACE FUNCTION refresh_materialized_views()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY topic_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY content_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY user_learning_progress;
END;
$$ LANGUAGE plpgsql;

-- Function to get topic recommendations with optimized query
CREATE OR REPLACE FUNCTION get_topic_recommendations(
    p_topic_id INTEGER,
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE(
    topic_id INTEGER,
    topic_name VARCHAR,
    relationship_strength DECIMAL,
    content_count BIGINT,
    recommendation_score DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        t.id,
        t.name,
        COALESCE(tr.strength, 0) as relationship_strength,
        ts.content_count,
        (
            COALESCE(tr.strength, 0) * 0.4 +
            (ts.content_count::decimal / NULLIF(MAX(ts.content_count) OVER(), 0)) * 0.3 +
            (ts.incoming_relationships::decimal / NULLIF(MAX(ts.incoming_relationships) OVER(), 0)) * 0.3
        ) as recommendation_score
    FROM topics t
    JOIN topic_stats ts ON t.id = ts.id
    LEFT JOIN topic_relationships tr ON (
        (tr.source_topic_id = p_topic_id AND tr.target_topic_id = t.id) OR
        (tr.target_topic_id = p_topic_id AND tr.source_topic_id = t.id)
    )
    WHERE t.id != p_topic_id
        AND t.status = 'active'
    ORDER BY recommendation_score DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Function for optimized content search
CREATE OR REPLACE FUNCTION search_content(
    p_query TEXT,
    p_content_type VARCHAR DEFAULT NULL,
    p_difficulty_level INTEGER DEFAULT NULL,
    p_language VARCHAR DEFAULT 'en',
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE(
    content_id INTEGER,
    title VARCHAR,
    url VARCHAR,
    content_type VARCHAR,
    difficulty_level INTEGER,
    topic_count BIGINT,
    relevance_score DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        cs.id,
        cs.title,
        cs.url,
        cs.content_type,
        cs.difficulty_level,
        cst.topic_count,
        (
            similarity(cs.title, p_query) * 0.6 +
            similarity(COALESCE(cs.description, ''), p_query) * 0.4
        ) as relevance_score
    FROM content_sources cs
    JOIN content_stats cst ON cs.id = cst.id
    WHERE cs.status = 'active'
        AND cs.language = p_language
        AND (p_content_type IS NULL OR cs.content_type = p_content_type)
        AND (p_difficulty_level IS NULL OR cs.difficulty_level = p_difficulty_level)
        AND (
            cs.title % p_query OR 
            cs.description % p_query
        )
    ORDER BY relevance_score DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Function for vector similarity search optimization
CREATE OR REPLACE FUNCTION vector_similarity_search(
    p_embedding vector(1536),
    p_similarity_threshold DECIMAL DEFAULT 0.7,
    p_limit INTEGER DEFAULT 50
)
RETURNS TABLE(
    chunk_id INTEGER,
    document_id INTEGER,
    content TEXT,
    similarity_score DECIMAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        dc.id,
        dc.document_id,
        dc.content,
        (1 - (dc.embedding <=> p_embedding)) as similarity_score
    FROM document_chunks dc
    WHERE (1 - (dc.embedding <=> p_embedding)) >= p_similarity_threshold
    ORDER BY dc.embedding <=> p_embedding
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- Optimize PostgreSQL settings for better performance
-- These should be applied to postgresql.conf or via ALTER SYSTEM

-- Enable parallel query execution
-- max_parallel_workers_per_gather = 4
-- max_parallel_workers = 8

-- Optimize memory settings
-- shared_buffers = 256MB (25% of RAM for dedicated server)
-- effective_cache_size = 1GB (75% of RAM)
-- work_mem = 4MB
-- maintenance_work_mem = 64MB

-- Optimize checkpoint settings
-- checkpoint_completion_target = 0.9
-- wal_buffers = 16MB
-- default_statistics_target = 100

-- Enable query plan caching
-- plan_cache_mode = auto