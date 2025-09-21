-- Data Transformation Migration
-- Migrates existing data to new schema structure

-- Create temporary backup tables for existing data
CREATE TABLE IF NOT EXISTS backup_topics AS SELECT * FROM topics WHERE 1=0;
CREATE TABLE IF NOT EXISTS backup_content_sources AS SELECT * FROM content_sources WHERE 1=0;
CREATE TABLE IF NOT EXISTS backup_documents AS SELECT * FROM documents WHERE 1=0;

-- Function to safely migrate existing topics data
CREATE OR REPLACE FUNCTION migrate_topics_data()
RETURNS void AS $$
DECLARE
    topic_record RECORD;
    new_slug VARCHAR(255);
BEGIN
    -- Check if old topics table exists and has data
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'topics') THEN
        -- Backup existing data
        INSERT INTO backup_topics SELECT * FROM topics;
        
        -- Migrate topics with enhanced structure
        FOR topic_record IN 
            SELECT * FROM topics 
            WHERE id NOT IN (SELECT id FROM topics WHERE slug IS NOT NULL)
        LOOP
            -- Generate slug if missing
            new_slug := lower(regexp_replace(topic_record.name, '[^a-zA-Z0-9\s]', '', 'g'));
            new_slug := regexp_replace(new_slug, '\s+', '-', 'g');
            new_slug := trim(both '-' from new_slug);
            
            -- Ensure slug uniqueness
            WHILE EXISTS (SELECT 1 FROM topics WHERE slug = new_slug) LOOP
                new_slug := new_slug || '-' || floor(random() * 1000)::text;
            END LOOP;
            
            -- Update topic with new fields
            UPDATE topics SET
                slug = new_slug,
                learning_objectives = COALESCE(learning_objectives, '[]'::jsonb),
                prerequisites = COALESCE(prerequisites, '[]'::jsonb),
                tags = COALESCE(tags, '[]'::jsonb),
                metadata = COALESCE(metadata, '{}'::jsonb),
                status = COALESCE(status, 'active'),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = topic_record.id;
        END LOOP;
        
        RAISE NOTICE 'Topics migration completed';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to migrate content sources data
CREATE OR REPLACE FUNCTION migrate_content_sources_data()
RETURNS void AS $$
DECLARE
    content_record RECORD;
    content_hash_value VARCHAR(64);
BEGIN
    -- Check if old content_sources table exists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'content_sources') THEN
        -- Backup existing data
        INSERT INTO backup_content_sources SELECT * FROM content_sources;
        
        -- Migrate content sources with enhanced structure
        FOR content_record IN 
            SELECT * FROM content_sources 
            WHERE content_hash IS NULL OR content_hash = ''
        LOOP
            -- Generate content hash if missing
            content_hash_value := encode(sha256((content_record.url || ':' || content_record.title)::bytea), 'hex');
            
            -- Update content source with new fields
            UPDATE content_sources SET
                content_hash = content_hash_value,
                topic_ids = COALESCE(topic_ids, '[]'::jsonb),
                metadata = COALESCE(metadata, '{}'::jsonb),
                quality_score = CASE 
                    WHEN content_type IN ('documentation', 'research_paper', 'course') THEN 0.8
                    WHEN content_type IN ('tutorial', 'article') THEN 0.6
                    ELSE 0.5
                END,
                relevance_score = 0.5,
                crawl_frequency = COALESCE(crawl_frequency, 'never'),
                status = COALESCE(status, 'active'),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = content_record.id;
        END LOOP;
        
        RAISE NOTICE 'Content sources migration completed';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to migrate documents data
CREATE OR REPLACE FUNCTION migrate_documents_data()
RETURNS void AS $$
DECLARE
    doc_record RECORD;
    file_hash_value VARCHAR(64);
BEGIN
    -- Check if old documents table exists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'documents') THEN
        -- Backup existing data
        INSERT INTO backup_documents SELECT * FROM documents;
        
        -- Migrate documents with enhanced structure
        FOR doc_record IN 
            SELECT * FROM documents 
            WHERE file_hash IS NULL OR file_hash = ''
        LOOP
            -- Generate file hash if missing and content exists
            IF doc_record.content IS NOT NULL AND doc_record.content != '' THEN
                file_hash_value := encode(sha256(doc_record.content::bytea), 'hex');
            ELSE
                file_hash_value := encode(sha256((doc_record.title || ':' || COALESCE(doc_record.file_path, ''))::bytea), 'hex');
            END IF;
            
            -- Update document with new fields
            UPDATE documents SET
                file_hash = file_hash_value,
                processing_status = COALESCE(processing_status, 'pending'),
                chunk_size = COALESCE(chunk_size, 1000),
                chunk_overlap = COALESCE(chunk_overlap, 100),
                metadata = COALESCE(metadata, '{}'::jsonb),
                vector_similarity_threshold = COALESCE(vector_similarity_threshold, 0.7),
                status = COALESCE(status, 'active'),
                file_size = CASE 
                    WHEN content IS NOT NULL THEN length(content)
                    ELSE file_size
                END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = doc_record.id;
        END LOOP;
        
        RAISE NOTICE 'Documents migration completed';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to create content-topic mappings from existing relationships
CREATE OR REPLACE FUNCTION create_content_topic_mappings()
RETURNS void AS $$
DECLARE
    content_record RECORD;
    topic_id_value INTEGER;
BEGIN
    -- Create mappings from content_sources.topic_ids JSONB array
    FOR content_record IN 
        SELECT id, topic_ids FROM content_sources 
        WHERE topic_ids IS NOT NULL AND jsonb_array_length(topic_ids) > 0
    LOOP
        -- Extract each topic ID from the JSONB array
        FOR topic_id_value IN 
            SELECT jsonb_array_elements_text(content_record.topic_ids)::integer
        LOOP
            -- Insert mapping if it doesn't exist
            INSERT INTO content_topic_mappings (content_id, topic_id, relevance_score, mapping_method, confidence)
            VALUES (content_record.id, topic_id_value, 0.5, 'automatic', 0.5)
            ON CONFLICT (content_id, topic_id) DO NOTHING;
        END LOOP;
    END LOOP;
    
    RAISE NOTICE 'Content-topic mappings created';
END;
$$ LANGUAGE plpgsql;

-- Function to migrate user data with enhanced structure
CREATE OR REPLACE FUNCTION migrate_users_data()
RETURNS void AS $$
DECLARE
    user_record RECORD;
BEGIN
    -- Check if users table exists and needs migration
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users') THEN
        -- Update users with new fields
        UPDATE users SET
            preferences = COALESCE(preferences, '{
                "language": "en",
                "timezone": "UTC",
                "difficulty_preference": 3,
                "notification_settings": {
                    "email_notifications": true,
                    "push_notifications": false,
                    "learning_reminders": true,
                    "recommendation_updates": true
                },
                "privacy_settings": {
                    "profile_visibility": "public",
                    "learning_history_visible": true,
                    "allow_recommendations": true
                },
                "ui_preferences": {
                    "theme": "auto",
                    "compact_mode": false,
                    "show_difficulty_indicators": true
                }
            }'::jsonb),
            learning_goals = COALESCE(learning_goals, '[]'::jsonb),
            skill_levels = COALESCE(skill_levels, '{}'::jsonb),
            metadata = COALESCE(metadata, '{
                "onboarding_completed": false
            }'::jsonb),
            role = COALESCE(role, 'student'),
            status = COALESCE(status, 'active'),
            login_count = COALESCE(login_count, 0),
            display_name = COALESCE(display_name, CONCAT(COALESCE(first_name, ''), ' ', COALESCE(last_name, ''))),
            updated_at = CURRENT_TIMESTAMP
        WHERE preferences IS NULL OR learning_goals IS NULL OR skill_levels IS NULL;
        
        RAISE NOTICE 'Users migration completed';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Function to create sample learning paths
CREATE OR REPLACE FUNCTION create_sample_learning_paths()
RETURNS void AS $$
DECLARE
    user_record RECORD;
    programming_topics INTEGER[];
    math_topics INTEGER[];
BEGIN
    -- Get some topic IDs for sample paths
    SELECT ARRAY(SELECT id FROM topics WHERE category = 'programming' LIMIT 5) INTO programming_topics;
    SELECT ARRAY(SELECT id FROM topics WHERE category = 'mathematics' LIMIT 5) INTO math_topics;
    
    -- Create sample learning paths for existing users
    FOR user_record IN SELECT id FROM users WHERE role = 'student' LIMIT 10 LOOP
        -- Programming learning path
        IF array_length(programming_topics, 1) > 0 THEN
            INSERT INTO learning_paths (
                user_id, name, description, start_topic_id, end_topic_id,
                path_data, difficulty_level, estimated_duration_hours, status
            ) VALUES (
                user_record.id,
                'Programming Fundamentals',
                'A comprehensive path through programming basics',
                programming_topics[1],
                programming_topics[array_length(programming_topics, 1)],
                to_jsonb(programming_topics),
                2,
                40.0,
                'active'
            ) ON CONFLICT DO NOTHING;
        END IF;
        
        -- Mathematics learning path
        IF array_length(math_topics, 1) > 0 THEN
            INSERT INTO learning_paths (
                user_id, name, description, start_topic_id, end_topic_id,
                path_data, difficulty_level, estimated_duration_hours, status
            ) VALUES (
                user_record.id,
                'Mathematics Foundation',
                'Essential mathematics concepts',
                math_topics[1],
                math_topics[array_length(math_topics, 1)],
                to_jsonb(math_topics),
                3,
                60.0,
                'active'
            ) ON CONFLICT DO NOTHING;
        END IF;
    END LOOP;
    
    RAISE NOTICE 'Sample learning paths created';
END;
$$ LANGUAGE plpgsql;

-- Function to create sample analytics data
CREATE OR REPLACE FUNCTION create_sample_analytics()
RETURNS void AS $$
DECLARE
    user_record RECORD;
    topic_record RECORD;
BEGIN
    -- Create sample analytics events for existing users
    FOR user_record IN SELECT id FROM users LIMIT 20 LOOP
        -- Login events
        INSERT INTO analytics (user_id, event_type, event_data, session_id, created_at)
        VALUES (
            user_record.id,
            'user_login',
            '{"login_method": "email", "device_type": "desktop"}',
            'session_' || user_record.id || '_' || extract(epoch from now()),
            now() - interval '1 day' * floor(random() * 30)
        );
        
        -- Topic view events
        FOR topic_record IN SELECT id FROM topics ORDER BY random() LIMIT 3 LOOP
            INSERT INTO analytics (user_id, event_type, event_data, session_id, created_at)
            VALUES (
                user_record.id,
                'topic_viewed',
                jsonb_build_object('topic_id', topic_record.id, 'view_duration_seconds', floor(random() * 300) + 30),
                'session_' || user_record.id || '_' || extract(epoch from now()),
                now() - interval '1 hour' * floor(random() * 72)
            );
        END LOOP;
        
        -- Content interaction events
        INSERT INTO analytics (user_id, event_type, event_data, session_id, created_at)
        VALUES (
            user_record.id,
            'content_interaction',
            '{"interaction_type": "click", "content_type": "article"}',
            'session_' || user_record.id || '_' || extract(epoch from now()),
            now() - interval '1 hour' * floor(random() * 48)
        );
    END LOOP;
    
    RAISE NOTICE 'Sample analytics data created';
END;
$$ LANGUAGE plpgsql;

-- Execute all migration functions
DO $$
BEGIN
    RAISE NOTICE 'Starting data transformation migration...';
    
    -- Migrate core data
    PERFORM migrate_users_data();
    PERFORM migrate_topics_data();
    PERFORM migrate_content_sources_data();
    PERFORM migrate_documents_data();
    
    -- Create relationships and mappings
    PERFORM create_content_topic_mappings();
    
    -- Create sample data for new features
    PERFORM create_sample_learning_paths();
    PERFORM create_sample_analytics();
    
    RAISE NOTICE 'Data transformation migration completed successfully';
END;
$$;

-- Clean up temporary functions (optional - keep for debugging)
-- DROP FUNCTION IF EXISTS migrate_topics_data();
-- DROP FUNCTION IF EXISTS migrate_content_sources_data();
-- DROP FUNCTION IF EXISTS migrate_documents_data();
-- DROP FUNCTION IF EXISTS migrate_users_data();
-- DROP FUNCTION IF EXISTS create_content_topic_mappings();
-- DROP FUNCTION IF EXISTS create_sample_learning_paths();
-- DROP FUNCTION IF EXISTS create_sample_analytics();

-- Update statistics for query planner
ANALYZE users;
ANALYZE topics;
ANALYZE content_sources;
ANALYZE documents;
ANALYZE document_chunks;
ANALYZE topic_relationships;
ANALYZE content_topic_mappings;
ANALYZE learning_paths;
ANALYZE analytics;

-- Insert migration record
INSERT INTO migration_history (migration_name, rollback_sql, checksum) 
VALUES (
    '004_data_transformation',
    'DELETE FROM analytics; DELETE FROM learning_paths; DELETE FROM content_topic_mappings; UPDATE users SET preferences = NULL, learning_goals = NULL, skill_levels = NULL, metadata = NULL; UPDATE topics SET slug = NULL, learning_objectives = NULL, prerequisites = NULL, tags = NULL; UPDATE content_sources SET content_hash = NULL, topic_ids = NULL, quality_score = NULL, relevance_score = NULL; UPDATE documents SET file_hash = NULL, processing_status = NULL, chunk_size = NULL, chunk_overlap = NULL, vector_similarity_threshold = NULL;',
    '004_data_transformation_v1'
) ON CONFLICT (migration_name) DO NOTHING;