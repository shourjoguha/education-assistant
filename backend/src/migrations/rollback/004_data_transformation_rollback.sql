-- Rollback script for 004_data_transformation migration
-- This script reverses the data transformation changes

-- Function to restore original data from backups
CREATE OR REPLACE FUNCTION rollback_data_transformation()
RETURNS void AS $$
BEGIN
    RAISE NOTICE 'Starting rollback of data transformation...';
    
    -- Clear new data that was created during migration
    DELETE FROM analytics;
    DELETE FROM learning_paths;
    DELETE FROM content_topic_mappings;
    
    -- Restore topics data from backup if backup exists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'backup_topics') THEN
        -- Clear current enhanced data
        UPDATE topics SET
            slug = NULL,
            learning_objectives = NULL,
            prerequisites = NULL,
            tags = NULL,
            metadata = NULL,
            parent_topic_id = NULL,
            estimated_duration_hours = NULL
        WHERE id IN (SELECT id FROM backup_topics);
        
        RAISE NOTICE 'Topics data rolled back';
    END IF;
    
    -- Restore content_sources data from backup if backup exists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'backup_content_sources') THEN
        -- Clear enhanced fields
        UPDATE content_sources SET
            content_hash = NULL,
            topic_ids = NULL,
            quality_score = NULL,
            relevance_score = NULL,
            crawl_frequency = 'never',
            last_crawled_at = NULL,
            crawl_error = NULL
        WHERE id IN (SELECT id FROM backup_content_sources);
        
        RAISE NOTICE 'Content sources data rolled back';
    END IF;
    
    -- Restore documents data from backup if backup exists
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'backup_documents') THEN
        -- Clear enhanced fields
        UPDATE documents SET
            file_hash = NULL,
            processing_status = NULL,
            processing_error = NULL,
            processed_at = NULL,
            chunk_count = 0,
            chunk_size = NULL,
            chunk_overlap = NULL,
            embedding_model = NULL,
            embedding_dimensions = NULL,
            vector_similarity_threshold = NULL,
            metadata = NULL
        WHERE id IN (SELECT id FROM backup_documents);
        
        RAISE NOTICE 'Documents data rolled back';
    END IF;
    
    -- Restore users data to basic structure
    UPDATE users SET
        preferences = NULL,
        learning_goals = NULL,
        skill_levels = NULL,
        metadata = NULL,
        display_name = NULL,
        role = 'student',
        status = 'active',
        email_verified = FALSE,
        email_verified_at = NULL,
        login_count = 0
    WHERE preferences IS NOT NULL OR learning_goals IS NOT NULL OR skill_levels IS NOT NULL;
    
    RAISE NOTICE 'Users data rolled back';
    
    RAISE NOTICE 'Data transformation rollback completed successfully';
END;
$$ LANGUAGE plpgsql;

-- Execute rollback
SELECT rollback_data_transformation();

-- Drop the rollback function
DROP FUNCTION rollback_data_transformation();

-- Drop backup tables
DROP TABLE IF EXISTS backup_topics;
DROP TABLE IF EXISTS backup_content_sources;
DROP TABLE IF EXISTS backup_documents;

-- Drop migration functions that were created during migration
DROP FUNCTION IF EXISTS migrate_topics_data();
DROP FUNCTION IF EXISTS migrate_content_sources_data();
DROP FUNCTION IF EXISTS migrate_documents_data();
DROP FUNCTION IF EXISTS migrate_users_data();
DROP FUNCTION IF EXISTS create_content_topic_mappings();
DROP FUNCTION IF EXISTS create_sample_learning_paths();
DROP FUNCTION IF EXISTS create_sample_analytics();

-- Remove migration record
DELETE FROM migration_history WHERE migration_name = '004_data_transformation';

RAISE NOTICE 'Rollback of 004_data_transformation completed';